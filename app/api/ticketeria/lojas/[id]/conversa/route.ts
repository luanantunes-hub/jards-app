// POST /api/ticketeria/lojas/{id}/conversa: a conversa do chat (dúvida técnica, leitura dos números da casa, comparação com o mercado). Responde aos pedaços, uma linha
// de JSON por vez (EventoDaConversa). Quem pede precisa EDITAR a Ticketeria da organização: a resposta usa as vendas. Só leitura.
// Cada resposta pode pesquisar na internet, que é paga: por isso o limite por minuto e por dia.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { createAdminClient } from "@/lib/supabase/admin";
import { isRateLimited } from "@/lib/mcp/rateLimit";
import { dadosDosPaineis } from "@/lib/ticketeria/paineis-servidor";
import { resumoDaCasa, taxasEmTexto } from "@/lib/ticketeria/resumo-da-casa";
import { lembrancasDe } from "@/lib/ticketeria/meu-espaco-servidor";
import { conversar } from "@/lib/ticketeria/conversa-ia";
import { MAX_PERGUNTA, MAX_TURNOS, type EventoDaConversa, type Turno } from "@/lib/ticketeria/conversa";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
const DIA = 86_400_000;
const POR_MINUTO = 6, POR_DIA = 40;

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
function lerTurnos(v: unknown): Turno[] {
  if (!Array.isArray(v)) return [];
  return v.slice(-MAX_TURNOS).map(t => ({ pergunta: texto((t as Turno)?.pergunta, MAX_PERGUNTA), resposta: texto((t as Turno)?.resposta, 4000) })).filter(t => t.pergunta && t.resposta);
}

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "conversa", max: 30 });
  if (a.erro) return a.erro;
  const corpo = (await req.json().catch(() => null)) as { pergunta?: unknown; turnos?: unknown; tela?: unknown } | null;
  const pergunta = texto(corpo?.pergunta, MAX_PERGUNTA);
  if (!pergunta) return resposta({ error: "sem_pergunta" }, 400);
  if (isRateLimited(`conversa-ia:${a.user.id}`, POR_MINUTO) || isRateLimited(`conversa-dia:${a.user.id}`, POR_DIA, DIA)) return resposta({ error: "muitas_tentativas" }, 429);

  let resumo: string, taxas: string, lembrancas: string[];
  try {
    const agora = new Date().toISOString();
    const [dados, regras, custos, guardadas] = await Promise.all([
      dadosDosPaineis(createAdminClient(), a.loja.id),
      a.admin.from("ticketeria_taxas").select("loja_id, percentual_bps, fixo_centavos, quem_paga, vigente_desde").or(`loja_id.is.null,loja_id.eq.${a.loja.id}`).lte("vigente_desde", agora).order("vigente_desde", { ascending: false }),
      a.admin.from("ticketeria_custos_meio").select("meio, parcelas_de, parcelas_ate, percentual_bps, fixo_centavos, vigente_desde").lte("vigente_desde", agora).order("vigente_desde", { ascending: false }),
      lembrancasDe(a),
    ]);
    lembrancas = guardadas;
    resumo = resumoDaCasa(dados);
    // A regra da própria loja vale mais que a geral; de cada faixa de custo, a mais nova.
    const regra = regras.data?.find(r => r.loja_id === a.loja.id) ?? regras.data?.[0] ?? null;
    const vistas = new Set<string>();
    taxas = taxasEmTexto(regra, (custos.data ?? []).filter(c => { const k = `${c.meio}:${c.parcelas_de}`; return !vistas.has(k) && Boolean(vistas.add(k)); }));
  } catch (erro) {
    console.error("[ticketeria] conversa, números da casa:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha_ao_ler" }, 500);
  }

  const parar = new AbortController();
  req.signal.addEventListener("abort", () => parar.abort());
  const hoje = new Intl.DateTimeFormat("pt-BR", { dateStyle: "full", timeZone: "America/Sao_Paulo" }).format(new Date());
  const linhas = new TextEncoder();
  const fluxo = new ReadableStream<Uint8Array>({
    async start(saida) {
      const mandar = (e: EventoDaConversa) => saida.enqueue(linhas.encode(`${JSON.stringify(e)}\n`));
      try {
        for await (const e of conversar({ organizacao: a.loja.organization_id, pergunta, turnos: lerTurnos(corpo?.turnos), resumo, taxas, hoje, tela: texto(corpo?.tela, 40), lembrancas, sinal: parar.signal })) mandar(e);
      } catch (erro) {
        if (!parar.signal.aborted) { console.error("[ticketeria] conversa:", erro instanceof Error ? erro.message : erro); mandar({ t: "erro", motivo: "falha" }); }
      }
      try { saida.close(); } catch { /* quem pediu já foi embora */ }
    },
    cancel() { parar.abort(); },
  });
  return new Response(fluxo, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}

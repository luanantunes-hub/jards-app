// /api/ticketeria/lojas/{id}/paineis: os painéis do Início da Ticketeria.
// GET: o catálogo (cada painel pronto com o seu número de destaque), os eventos, a situação da conta de recebimento
//   a capa do próximo evento publicado com sessão por vir (o fundo do alto do Início; sem capa, a tela usa a foto padrão),
//   a próxima sessão (o subtítulo da saudação) e o primeiro nome de quem vê ("Boa noite, Luan").
// POST: um painel calculado, a partir de um painel pronto (id), de uma receita (um painel salvo) ou de uma pergunta.
//   A pergunta tenta primeiro o atalho local (sem custo); sem atalho, vai ao Claude, que só devolve a receita.
// Quem pede precisa EDITAR a Ticketeria da organização (as listas de compras têm nome de comprador). Só leitura.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { createAdminClient } from "@/lib/supabase/admin";
import type { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { isRateLimited } from "@/lib/mcp/rateLimit";
import { CATALOGO, PERIODOS, acharLocal, painelPronto, validarReceita, type Periodo, type Receita } from "@/lib/ticketeria/paineis";
import { calcularPainel, destaqueDoPainel } from "@/lib/ticketeria/paineis-calculo";
import { dadosDosPaineis } from "@/lib/ticketeria/paineis-servidor";
import { perguntarAoClaude } from "@/lib/ticketeria/paineis-ia";

export const dynamic = "force-dynamic";
const MAX_PERGUNTA = 300;

export async function GET(_req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "paineis", max: 60 });
  if (a.erro) return a.erro;
  try {
    const admin = createAdminClient();
    const [dados, { data: conta }, capa] = await Promise.all([
      dadosDosPaineis(admin, a.loja.id),
      a.admin.from("ticketeria_contas_asaas").select("situacao").eq("loja_id", a.loja.id).maybeSingle(),
      alto(a.admin, a.loja.id).catch(() => ({ capa: null, proxima: null })),
    ]);
    const { data: perfil } = await admin.from("profiles").select("full_name").eq("id", a.user.id).maybeSingle();
    const nomeCompleto = String(perfil?.full_name ?? a.user.user_metadata?.full_name ?? a.user.user_metadata?.name ?? "").trim();
    const nome = nomeCompleto.split(/\s+/)[0] || null;
    const catalogo = CATALOGO.filter(p => !p.precisaEvento).map(p => ({ id: p.id, titulo: p.receita.titulo, destaque: destaqueDoPainel(dados, p.receita) }));
    const situacao = conta?.situacao === "aprovada" || conta?.situacao === "pendente" || conta?.situacao === "bloqueada" ? conta.situacao : "sem_conta";
    const pagasHoje = calcularPainel(dados, { titulo: "", periodo: "hoje", evento: null, blocos: [{ tipo: "numero", medida: "pedidos", comparar: false }] }).blocos[0];
    return resposta({
      catalogo, eventos: dados.eventos, conta_situacao: situacao,
      tem_vendas: dados.pedidos.length > 0, pagas_hoje: pagasHoje.tipo === "numero" ? pagasHoje.valor : 0, capa: capa.capa, proxima: capa.proxima, nome,
    });
  } catch (erro) {
    console.error("[ticketeria] painéis:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha_ao_ler" }, 500);
  }
}

/** Só endereço https entra no fundo (vai para dentro de um url() de CSS). */
function enderecoSeguro(valor: string | null): string | null {
  if (!valor) return null;
  try {
    const u = new URL(valor);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** O alto do Início: a próxima sessão de um evento publicado e a capa do próximo evento que tenha imagem. */
async function alto(t: ReturnType<typeof clienteDaTicketeria>, lojaId: string): Promise<{ capa: { imagem: string; titulo: string } | null; proxima: { titulo: string; inicio: string } | null }> {
  const { data: eventos } = await t.from("ticketeria_eventos").select("id, titulo, imagem_url").eq("loja_id", lojaId).eq("situacao", "publicado");
  const lista = (eventos ?? []).map(e => ({ ...e, imagem: enderecoSeguro(e.imagem_url) }));
  if (!lista.length) return { capa: null, proxima: null };
  const { data: sessoes } = await t.from("ticketeria_sessoes").select("evento_id, inicio").in("evento_id", lista.map(e => e.id)).is("cancelada_em", null)
    .gte("inicio", new Date().toISOString()).order("inicio").limit(50);
  const primeira = sessoes?.[0];
  const doEvento = (id: string) => lista.find(e => e.id === id);
  const comCapa = (sessoes ?? []).map(s => doEvento(s.evento_id)).find(e => e?.imagem);
  return {
    proxima: primeira && doEvento(primeira.evento_id) ? { titulo: doEvento(primeira.evento_id)!.titulo, inicio: primeira.inicio } : null,
    capa: comCapa?.imagem ? { imagem: comCapa.imagem, titulo: comCapa.titulo } : null,
  };
}

type Corpo = { id?: unknown; receita?: unknown; pergunta?: unknown; aberto?: unknown; periodo?: unknown; evento?: unknown };

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "paineis", max: 60 });
  if (a.erro) return a.erro;
  let corpo: Corpo;
  try { corpo = (await req.json()) as Corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  try {
    const dados = await dadosDosPaineis(createAdminClient(), a.loja.id);
    const ids = dados.eventos.map(e => e.id);
    const periodo = typeof corpo.periodo === "string" && corpo.periodo in PERIODOS ? (corpo.periodo as Periodo) : undefined;
    const evento = corpo.evento === null ? null : typeof corpo.evento === "string" && ids.includes(corpo.evento) ? corpo.evento : undefined;
    const devolver = (receita: Receita, origem: { id?: string; novo?: boolean }, escolha: { periodo?: Periodo; evento?: string | null } = { periodo, evento }) =>
      resposta({ receita, ...origem, painel: calcularPainel(dados, receita, escolha) });

    if (typeof corpo.id === "string") {
      const pronto = painelPronto(corpo.id);
      return pronto ? devolver(pronto.receita, { id: pronto.id }) : resposta({ error: "painel_nao_encontrado" }, 404);
    }
    if (corpo.receita !== undefined) {
      const receita = validarReceita(corpo.receita, ids);
      return receita ? devolver(receita, { novo: true }) : resposta({ error: "receita_invalida" }, 400);
    }
    const pergunta = typeof corpo.pergunta === "string" ? corpo.pergunta.trim().slice(0, MAX_PERGUNTA) : "";
    if (!pergunta) return resposta({ error: "sem_pergunta" }, 400);

    const local = acharLocal(pergunta, dados.eventos);
    if (local) {
      const pronto = painelPronto(local.id)!;
      return devolver(pronto.receita, { id: pronto.id }, { periodo: local.periodo, evento: local.evento ?? null });
    }
    if (isRateLimited(`paineis-ia:${a.user.id}`, 15)) return resposta({ erro: "ocupada" });
    const aberto = corpo.aberto !== undefined ? validarReceita(corpo.aberto, ids) : null;
    const r = await perguntarAoClaude(pergunta, dados.eventos, aberto);
    if (r.tipo === "erro") return resposta({ erro: r.motivo });
    if (r.tipo === "fora") return resposta({ fora: true });
    if (r.tipo === "usar") {
      const pronto = painelPronto(r.id)!;
      return devolver(pronto.receita, { id: pronto.id }, { periodo: r.periodo, evento: r.evento ?? null });
    }
    return devolver(r.receita, { novo: true }, {});
  } catch (erro) {
    console.error("[ticketeria] painel:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha_ao_ler" }, 500);
  }
}

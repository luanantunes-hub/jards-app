// POST /api/ticketeria/lojas/{id}/publico/chat { frase, rascunho, montagem }: o que a frase pede no Público, lido pela IA quando o leitor do navegador
// (lib/ticketeria/chat-do-publico.ts) não deu conta, e o assunto e o texto do envio que ela escreve. Devolve { lido, eventos }, { montar }, { fora: true },
// { desligada: true }, { teto: true } ou { aviso }. Não lê contatos e não envia nada.

import { type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { jeitoNaIA } from "@/lib/ticketeria/divulgar-servidor";
import { enviosDaLoja } from "@/lib/ticketeria/envios-servidor";
import { TELA_DO_PUBLICO, lerMontagem } from "@/lib/ticketeria/montagem";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { entenderPublicoComClaude, type PedidoDoPublico } from "@/lib/ticketeria/publico-ia";

export const dynamic = "force-dynamic";
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "publico-ia", max: 20 });
  if (a.erro) return a.erro.status === 429 ? resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." }) : a.erro;
  let corpo: { frase?: unknown; rascunho?: unknown; montagem?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const frase = texto(corpo.frase, 600);
  if (!frase) return resposta({ error: "frase_vazia" }, 400);
  const [ev, { sessoes }, casa] = await Promise.all([
    a.ticketeria.from("ticketeria_eventos").select("id, titulo").eq("loja_id", a.loja.id).order("created_at", { ascending: false }).limit(80),
    enviosDaLoja(createAdminClient(), a.loja.id),
    jeitoNaIA(a),
  ]);
  const eventos = ev.data ?? [];
  const b = corpo.rascunho && typeof corpo.rascunho === "object" ? (corpo.rascunho as Record<string, unknown>) : null;
  const rascunho: PedidoDoPublico["rascunho"] = b ? { canal: b.canal === "whatsapp" ? "whatsapp" : "email", assunto: texto(b.assunto, 150), mensagem: texto(b.mensagem, 2000), sessao: texto(b.sessao, 40), quem: texto(b.quem, 200) } : null;
  const r = await entenderPublicoComClaude(a.loja.organization_id, { frase, hoje: hojeEmBrasilia(), eventos, sessoes, rascunho, casa, montagem: lerMontagem(TELA_DO_PUBLICO, corpo.montagem, eventos.map(e => e.id)) });
  if (r.tipo === "ok") return resposta({ lido: r.lido, eventos });
  if (r.tipo === "montar") return resposta({ montar: { ordem: r.ordem, trazer: r.trazer, nao_da: r.nao_da } });
  if (r.tipo === "fora") return resposta({ fora: true });
  if (r.motivo === "teto") return resposta({ teto: true });
  return resposta(r.motivo === "desligada" ? { desligada: true } : { aviso: "Não deu agora. Tente de novo." });
}

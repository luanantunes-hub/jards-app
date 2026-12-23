// POST /api/ticketeria/lojas/{id}/vendas/chat { frase, recorte, aberta, montagem }: o que a frase pede na tela de Pedidos, lido pela IA quando o leitor do navegador
// (lib/ticketeria/chat-dos-pedidos.ts) não deu conta. Devolve { entendido }, { montar }, { fora: true }, { desligada: true } ou { aviso }. Não lê compras e não executa nada.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { SEM_RECORTE, lerRecorteRecebido, sessoesDosPedidos } from "@/lib/ticketeria/chat-dos-pedidos";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { diaEHoraDoEvento } from "@/lib/ticketeria/pagamento/ingressos";
import { TELA_DE_PEDIDOS, lerMontagem } from "@/lib/ticketeria/montagem";
import { entenderPedidosComClaude } from "@/lib/ticketeria/pedidos-ia";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "pedidos-ia", max: 20 });
  if (a.erro) return a.erro.status === 429 ? resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." }) : a.erro;
  let corpo: { frase?: unknown; recorte?: unknown; aberta?: unknown; montagem?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const frase = typeof corpo.frase === "string" ? corpo.frase.trim().slice(0, 300) : "";
  if (!frase) return resposta({ error: "frase_vazia" }, 400);
  const [ev, lo] = await Promise.all([
    a.ticketeria.from("ticketeria_eventos").select("id, titulo").eq("loja_id", a.loja.id).order("created_at", { ascending: false }).limit(80),
    a.ticketeria.from("ticketeria_locais").select("id, fuso").eq("loja_id", a.loja.id),
  ]);
  const eventos = ev.data ?? [];
  const { data: linhas } = eventos.length ? await a.ticketeria.from("ticketeria_sessoes").select("id, evento_id, local_id, inicio").in("evento_id", eventos.map(e => e.id)).order("inicio", { ascending: false }).limit(80) : { data: [] };
  const sessoes = sessoesDosPedidos((linhas ?? []).map(s => ({ id: s.id, evento_id: s.evento_id, quando: diaEHoraDoEvento(s.inicio, lo.data?.find(l => l.id === s.local_id)?.fuso ?? "America/Sao_Paulo") })));
  const r = await entenderPedidosComClaude(a.loja.organization_id, frase, { eventos, sessoes, recorte: lerRecorteRecebido(corpo.recorte) ?? SEM_RECORTE, hoje: hojeEmBrasilia(), aberta: corpo.aberta === true, confirmando: false, espera: null }, lerMontagem(TELA_DE_PEDIDOS, corpo.montagem, eventos.map(e => e.id)));
  if (r.tipo === "ok") return resposta({ entendido: r.entendido });
  if (r.tipo === "montar") return resposta({ montar: { ordem: r.ordem, trazer: r.trazer, nao_da: r.nao_da } });
  if (r.tipo === "fora") return resposta({ fora: true });
  if (r.motivo === "teto") return resposta({ teto: true });
  return resposta(r.motivo === "desligada" ? { desligada: true } : { aviso: "Não deu agora. Tente de novo." });
}

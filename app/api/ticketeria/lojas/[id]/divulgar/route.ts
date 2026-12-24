// /api/ticketeria/lojas/{id}/divulgar: as peças de divulgação de um evento (lib/ticketeria/divulgar.ts).
// GET ?evento= → { fatos, pecas, guardadas, mudou, jeito }. POST { evento, peca?, ajuste?, pedido? } → a IA escreve todas ou uma, guarda e devolve { pecas, recusadas },
// { teto: true }, { desligada: true } ou { aviso }. PUT { evento, pecas } → guarda o que a pessoa mudou (ou o Desfazer). Quem pede precisa EDITAR a Ticketeria. Nada é publicado.

import { type NextRequest } from "next/server";
import { AJUSTES, MAX_DO_PEDIDO, PECAS, completar, lerPecas } from "@/lib/ticketeria/divulgar";
import { escreverPecas } from "@/lib/ticketeria/divulgar-ia";
import { fatosDoEvento, gravarPecas, lerJeitoDaCasa, lerPecasDoEvento } from "@/lib/ticketeria/divulgar-servidor";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Rota = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, rota: Rota) {
  const a = await autorizarLoja(rota, { chave: "divulgar", max: 60 });
  if (a.erro) return a.erro;
  const evento = req.nextUrl.searchParams.get("evento") ?? "";
  const fatos = UUID.test(evento) ? await fatosDoEvento(a, evento, req.nextUrl.origin) : null;
  if (!fatos) return resposta({ error: "evento_nao_encontrado" }, 404);
  const [{ pecas, mudou }, jeito] = await Promise.all([lerPecasDoEvento(a, evento, fatos), lerJeitoDaCasa(a)]);
  return resposta({ fatos, pecas: completar(pecas, fatos), guardadas: pecas.length > 0, mudou, jeito });
}

export async function POST(req: NextRequest, rota: Rota) {
  const a = await autorizarLoja(rota, { chave: "divulgar-ia", max: 20 });
  if (a.erro) return a.erro.status === 429 ? resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." }) : a.erro;
  const c = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const evento = typeof c.evento === "string" && UUID.test(c.evento) ? c.evento : "", peca = PECAS.find(p => p === c.peca), ajuste = AJUSTES.find(x => x === c.ajuste);
  const pedido = typeof c.pedido === "string" ? c.pedido.trim().slice(0, MAX_DO_PEDIDO) : "";
  const fatos = evento ? await fatosDoEvento(a, evento, req.nextUrl.origin) : null;
  if (!fatos) return resposta({ error: "evento_nao_encontrado" }, 404);
  const [{ pecas: guardadas, mudou }, jeito] = await Promise.all([lerPecasDoEvento(a, evento, fatos), lerJeitoDaCasa(a)]);
  const atuais = completar(guardadas, fatos);
  const r = await escreverPecas(a.loja.organization_id, { fatos, jeito, quais: peca ? [peca] : PECAS, ...(peca && (ajuste || pedido) ? { atual: atuais.find(p => p.peca === peca) } : {}), ...(ajuste ? { ajuste } : {}), ...(pedido ? { pedido } : {}) });
  if (r.tipo === "erro") return resposta(r.motivo === "teto" ? { teto: true } : r.motivo === "desligada" ? { desligada: true } : { aviso: "Não deu para escrever agora. Tente de novo." });
  if (r.pecas.length === 0) return resposta({ aviso: "O texto trazia algo que não está no cadastro do evento, e ficou de fora. Tente de novo ou diga o que contar." });
  const novas = atuais.map(p => r.pecas.find(n => n.peca === p.peca) ?? p);
  // Escrever todas zera o “mudou”; uma só, apenas se nada tinha mudado.
  const guardou = await gravarPecas(a, evento, novas, fatos, !peca || !mudou);
  return resposta({ pecas: novas, recusadas: r.recusadas, ...(guardou ? {} : { semGuardar: true }) });
}

export async function PUT(req: NextRequest, rota: Rota) {
  const a = await autorizarLoja(rota, { chave: "divulgar", max: 60 });
  if (a.erro) return a.erro;
  const c = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>, pecas = lerPecas(c.pecas);
  const fatos = typeof c.evento === "string" && UUID.test(c.evento) && pecas.length ? await fatosDoEvento(a, c.evento, req.nextUrl.origin) : null;
  if (!fatos) return resposta({ error: "pedido_invalido" }, 400);
  return (await gravarPecas(a, c.evento as string, pecas, fatos, false)) ? resposta({ pecas }) : resposta({ error: "falha_ao_gravar" }, 500);
}

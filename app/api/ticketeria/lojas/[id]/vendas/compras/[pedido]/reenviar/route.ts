// POST /api/ticketeria/lojas/{id}/vendas/compras/{pedido}/reenviar: manda de novo o e-mail dos ingressos ao endereço da compra (nunca a outro). Quem pede precisa EDITAR a
// Ticketeria, e o pedido precisa ser desta loja e estar pago. Um reenvio por minuto por pedido.

import { type NextRequest } from "next/server";
import { isRateLimited } from "@/lib/mcp/rateLimit";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { mandarIngressosDeNovo } from "@/lib/ticketeria/pagamento/envio-do-servidor";
import { ehIdDePedido } from "@/lib/ticketeria/pagamento/reembolso-pagina";

export const dynamic = "force-dynamic";

const AVISOS = {
  sem_ingressos: "Esta compra não tem ingressos para mandar.",
  sessao_cancelada: "A sessão desta compra foi cancelada, então os ingressos não valem mais.",
  falhou: "O e-mail não saiu agora. Tente de novo em instantes.",
};

export async function POST(_req: NextRequest, rota: { params: Promise<{ id: string; pedido: string }> }) {
  const a = await autorizarLoja(rota, { chave: "reenviar-ingressos", max: 20 });
  if (a.erro) return a.erro;
  const { pedido } = await rota.params;
  if (!ehIdDePedido(pedido)) return resposta({ error: "pedido_invalido" }, 400);
  const { data: compra } = await a.admin.from("ticketeria_pedidos").select("id, situacao").eq("id", pedido.toLowerCase()).eq("loja_id", a.loja.id).maybeSingle();
  if (!compra) return resposta({ error: "nao_encontrado", aviso: "Não achei essa compra." }, 404);
  if (compra.situacao !== "pago") return resposta({ error: "nao_pago", aviso: "Esta compra não está paga." }, 409);
  if (isRateLimited(`reenvio-do-pedido:${compra.id}`, 1)) return resposta({ error: "aguarde", aviso: "Os ingressos acabaram de ser mandados. Espere um minuto para mandar de novo." }, 429);
  const r = await mandarIngressosDeNovo(compra.id);
  return r === "enviado" ? resposta({ enviado: true }) : resposta({ error: r, aviso: AVISOS[r] }, r === "falhou" ? 502 : 409);
}

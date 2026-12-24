// POST /api/ticketeria/lojas/{id}/vendas/compras/{pedido}/reembolso: quem vende abre o reembolso de uma compra. NÃO estorna: manda ao e-mail da compra o mesmo link de
// confirmação do botão "Pedir reembolso" da página do pedido, e o dinheiro só volta quando quem comprou confirma. As travas são as do banco (7 dias, ingresso não usado,
// uma vez só, um link a cada 10 minutos). Quem pede precisa EDITAR a Ticketeria, e o pedido precisa ser desta loja.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { RECUSAS_PARA_QUEM_VENDE, ehIdDePedido, lerMotivoDaRecusa } from "@/lib/ticketeria/pagamento/reembolso-pagina";
import { pedirReembolsoPelaPagina } from "@/lib/ticketeria/pagamento/reembolso-pagina-servidor";

export const dynamic = "force-dynamic";

export async function POST(_req: NextRequest, rota: { params: Promise<{ id: string; pedido: string }> }) {
  const a = await autorizarLoja(rota, { chave: "abrir-reembolso", max: 10 });
  if (a.erro) return a.erro;
  const { pedido } = await rota.params;
  if (!ehIdDePedido(pedido)) return resposta({ error: "pedido_invalido" }, 400);
  const [{ data: compra }, { data: loja }] = await Promise.all([
    a.admin.from("ticketeria_pedidos").select("id").eq("id", pedido.toLowerCase()).eq("loja_id", a.loja.id).maybeSingle(),
    a.admin.from("ticketeria_lojas").select("nome").eq("id", a.loja.id).maybeSingle(),
  ]);
  if (!compra) return resposta({ error: "nao_encontrado", aviso: RECUSAS_PARA_QUEM_VENDE.nao_encontrado }, 404);
  const r = await pedirReembolsoPelaPagina(compra.id, loja?.nome || "Quem organiza o evento");
  const corpo = r.corpo as { error?: string; valido_ate?: string };
  if (r.status === 200) return resposta({ enviado: true, valido_ate: corpo.valido_ate });
  const motivo = lerMotivoDaRecusa(corpo.error);
  return resposta({ error: corpo.error ?? "falha", aviso: motivo ? RECUSAS_PARA_QUEM_VENDE[motivo] : "O link não saiu agora. Tente de novo em instantes." }, r.status);
}

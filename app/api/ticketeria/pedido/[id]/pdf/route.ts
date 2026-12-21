// GET /api/ticketeria/pedido/{id}/pdf: os ingressos do pedido em PDF (sem login; o id do pedido, um UUID sorteado, é a prova, como na página do pedido).
// Só os ingressos que valem entram (lib/ticketeria/ingresso-pdf.ts). 404 se o pedido não existe, não está pago ou não tem ingresso que valha.

import { ehIdDePedido } from "@/lib/ticketeria/pagamento/reembolso-pagina";
import { pdfDoPedido, respostaDoPdf } from "@/lib/ticketeria/ingresso-pdf-servidor";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!ehIdDePedido(id)) return respostaDoPdf(null);
  return respostaDoPdf(await pdfDoPedido(id.toLowerCase()));
}

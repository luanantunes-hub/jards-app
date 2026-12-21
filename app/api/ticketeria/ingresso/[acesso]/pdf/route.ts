// GET /api/ticketeria/ingresso/{acesso}/pdf: o ingresso que alguém passou para outra pessoa, em PDF (sem login; o acesso, um UUID sorteado que só foi ao
// e-mail de quem recebeu, é a prova, como na página /ingresso/{acesso}).

import { ehIdDePedido } from "@/lib/ticketeria/pagamento/reembolso-pagina";
import { pdfDoIngressoRecebido, respostaDoPdf } from "@/lib/ticketeria/ingresso-pdf-servidor";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ acesso: string }> }) {
  const { acesso } = await params;
  if (!ehIdDePedido(acesso)) return respostaDoPdf(null);
  return respostaDoPdf(await pdfDoIngressoRecebido(acesso.toLowerCase()));
}

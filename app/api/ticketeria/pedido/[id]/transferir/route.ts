// POST /api/ticketeria/pedido/{id}/transferir: o botão "Passar para outra pessoa" da página do pedido (sem login). O id do pedido (UUID sorteado) é a prova,
// como a página do pedido; o banco confere todo o resto.
//
//   { codigo: "ABCDEFGH23", nome: "Maria Souza", email: "maria@exemplo.com" }
//   → 200 { transferido: true, titular_nome, email_enviado }
//   → 400 / 404 / 409 { error, mensagem }     (lib/ticketeria/transferencia.ts)
//   → 429 pelo limite por IP de /api/ticketeria/pedido (proxy.ts)

import { NextResponse, type NextRequest } from "next/server";
import { ehIdDePedido } from "@/lib/ticketeria/pagamento/reembolso-pagina";
import { transferirIngressoDoPedido } from "@/lib/ticketeria/pagamento/transferencia-servidor";
import { RECUSAS_DA_TRANSFERENCIA } from "@/lib/ticketeria/transferencia";

export const dynamic = "force-dynamic";
const SEM_CACHE = { "cache-control": "no-store" };

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const naoAchou = RECUSAS_DA_TRANSFERENCIA.ingresso_nao_encontrado;
  if (!ehIdDePedido(id)) return NextResponse.json({ error: "ingresso_nao_encontrado", mensagem: naoAchou.mensagem }, { status: naoAchou.status, headers: SEM_CACHE });
  const texto = await req.text();
  if (texto.length > 2048) return NextResponse.json({ error: "corpo_invalido", mensagem: RECUSAS_DA_TRANSFERENCIA.corpo_invalido.mensagem }, { status: 400, headers: SEM_CACHE });
  let corpo: unknown = null;
  try { corpo = JSON.parse(texto); } catch { corpo = null; }
  const r = await transferirIngressoDoPedido(id.toLowerCase(), corpo);
  return NextResponse.json(r.corpo, { status: r.status, headers: SEM_CACHE });
}

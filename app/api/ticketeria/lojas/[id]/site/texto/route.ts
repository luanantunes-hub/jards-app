// POST /api/ticketeria/lojas/{id}/site/texto { texto, jeito, max }: uma sugestão da IA para um texto do site (mais curto, mais caloroso, mais claro, corrigido). Devolve
// { texto }, { desligada: true }, { teto: true } ou { aviso }. Não grava nada: quem troca o texto é a pessoa. Quem pede precisa EDITAR a Ticketeria.

import { type NextRequest } from "next/server";
import { jeitoNaIA } from "@/lib/ticketeria/divulgar-servidor";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { lerPedidoDeTexto } from "@/lib/ticketeria/texto-do-site";
import { reescreverTextoDoSite } from "@/lib/ticketeria/texto-do-site-ia";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "texto-do-site-ia", max: 20 });
  if (a.erro) return a.erro.status === 429 ? resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." }) : a.erro;
  const pedido = lerPedidoDeTexto(await req.json().catch(() => null));
  if (!pedido) return resposta({ error: "pedido_invalido" }, 400);
  const r = await reescreverTextoDoSite(a.loja.organization_id, { ...pedido, casa: await jeitoNaIA(a) });
  if (r.tipo === "texto") return resposta({ texto: r.texto });
  if (r.motivo === "teto") return resposta({ teto: true });
  if (r.motivo === "desligada") return resposta({ desligada: true });
  return resposta({ aviso: r.motivo === "nao_serviu" ? "A sugestão trazia algo que não está no seu texto, e ficou de fora. Tente de novo." : "Não deu agora. Tente de novo." });
}

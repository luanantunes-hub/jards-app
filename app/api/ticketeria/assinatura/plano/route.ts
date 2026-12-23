// O plano da Ticketeria e os limites de IA (6 horas, semana e mês) (Luan, 23/12/2026). O cartão do chat e Meu plano leem daqui.
//
// GET:  quanto da IA já foi em cada limite, qual deles acabou, qual o plano, e, para quem paga, quanto a troca para o de R$ 160 cobra AGORA.
// POST: faz a troca e cobra na hora, no cartão da assinatura; se o cartão recusar, nada muda. Quem está nos 30 dias de teste encerra o teste e paga o mês cheio:
//       sem isso, o teste levaria de graça a IA do plano maior.
// Só troca quem paga a assinatura: o cartão cobrado é o dessa pessoa. Quem não tem assinatura (cortesia) assina o de R$ 160 pelo checkout (/api/ticketeria/assinatura).

import { NextResponse, type NextRequest } from "next/server";
import Stripe from "stripe";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { novoStripe, PRECOS_MODULO } from "@/lib/stripe";
import { gastosDaCasa } from "@/lib/ticketeria/gasto-da-ia";
import { assinaturaDaCasa, type AssinaturaDaCasa } from "@/lib/ticketeria/plano-da-casa";
import { PLANOS, situacaoDosLimites } from "@/lib/ticketeria/teto-da-ia";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const responder = (corpo: object, status = 200) => NextResponse.json(corpo, { status, headers: { "cache-control": "no-store" } });

async function quemPede(organizacao: string): Promise<{ id: string; admin: boolean } | NextResponse> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return responder({ error: "Sua sessão expirou. Entre de novo." }, 401);
  if (!UUID.test(organizacao)) return responder({ error: "Organização não informada" }, 400);
  const { data, error } = await createAdminClient().from("organization_members").select("papel").eq("organization_id", organizacao).eq("user_id", user.id).maybeSingle();
  if (error) return responder({ error: "Não foi possível consultar o plano" }, 500);
  if (!data) return responder({ error: "Sem permissão" }, 403);
  return { id: user.id, admin: data.papel === "admin" };
}

/** Em teste, a troca encerra o teste e cobra o mês cheio; paga, cobra a diferença do que sobra do mês. As duas recomeçam o mês da assinatura hoje. */
const emTeste = (casa: AssinaturaDaCasa) => casa.assinatura.status === "trialing";
const clienteDa = (casa: AssinaturaDaCasa) => (typeof casa.assinatura.customer === "string" ? casa.assinatura.customer : casa.assinatura.customer.id);
const podeTrocar = (casa: AssinaturaDaCasa) => casa.plano === "base" && ["active", "trialing"].includes(casa.assinatura.status) && !casa.assinatura.cancel_at_period_end;

export async function GET(req: NextRequest) {
  const organizacao = req.nextUrl.searchParams.get("organization_id") ?? "";
  const quem = await quemPede(organizacao);
  if (quem instanceof NextResponse) return quem;
  const aVenda = Boolean(novoStripe() && PRECOS_MODULO.ticketeriaMais);
  try {
    const [gastos, casa] = await Promise.all([gastosDaCasa(organizacao), assinaturaDaCasa(organizacao)]);
    const plano = casa?.plano === "mais" && casa.assinatura.status === "active" ? "mais" : "base";
    const base = { plano, ...situacaoDosLimites(gastos, plano), preco: PLANOS[plano].preco, precoMais: PLANOS.mais.preco, aVenda };
    // Sem assinatura, quem administra assina pelo checkout.
    if (!casa) return responder({ ...base, subir: aVenda && quem.admin ? "assinar" : null });
    const pode = aVenda && podeTrocar(casa) && casa.quemPaga === quem.id;
    if (!pode) return responder({ ...base, subir: null });
    const previa = await novoStripe()!.invoices.createPreview({
      customer: clienteDa(casa), subscription: casa.assinatura.id,
      subscription_details: { items: [{ id: casa.itemId, price: PRECOS_MODULO.ticketeriaMais }], ...(emTeste(casa) ? { trial_end: "now" } : { billing_cycle_anchor: "now", proration_behavior: "always_invoice" }) },
    });
    return responder({ ...base, subir: "trocar", valorAgora: previa.amount_due / 100, emTeste: emTeste(casa) });
  } catch (erro) {
    console.error("[ticketeria] plano, leitura:", erro instanceof Error ? erro.message : erro);
    return responder({ error: "Não foi possível consultar o plano agora. Tente de novo." }, 502);
  }
}

export async function POST(req: NextRequest) {
  const corpo = (await req.json().catch(() => null)) as { organization_id?: unknown } | null;
  const organizacao = typeof corpo?.organization_id === "string" ? corpo.organization_id : "";
  const quem = await quemPede(organizacao);
  if (quem instanceof NextResponse) return quem;
  const stripe = novoStripe();
  if (!stripe || !PRECOS_MODULO.ticketeriaMais) return responder({ error: "O plano de R$ 160 ainda não está à venda" }, 503);
  try {
    const casa = await assinaturaDaCasa(organizacao);
    if (!casa) return responder({ error: "A organização ainda não tem assinatura" }, 409);
    if (casa.quemPaga !== quem.id) return responder({ error: "Só quem paga a assinatura troca de plano" }, 403);
    if (casa.plano === "mais") return responder({ ok: true });
    if (!podeTrocar(casa)) return responder({ error: "A assinatura está em atraso ou cancelada. Resolva em Gerenciar assinatura." }, 409);
    // error_if_incomplete: se a cobrança falhar, o Stripe recusa a troca e a assinatura fica como estava.
    await stripe.subscriptions.update(casa.assinatura.id, {
      items: [{ id: casa.itemId, price: PRECOS_MODULO.ticketeriaMais }],
      ...(emTeste(casa) ? { trial_end: "now" as const } : { billing_cycle_anchor: "now" as const, proration_behavior: "always_invoice" as const }),
      payment_behavior: "error_if_incomplete",
    });
    return responder({ ok: true });
  } catch (erro) {
    console.error("[ticketeria] plano, troca:", erro instanceof Error ? erro.message : erro);
    const recusado = erro instanceof Stripe.errors.StripeCardError;
    return responder({ error: recusado ? "O cartão recusou a cobrança. Em Meu plano, troque o cartão em Gerenciar assinatura e tente de novo." : "Não foi possível trocar de plano agora. Tente de novo em alguns minutos." }, recusado ? 402 : 502);
  }
}

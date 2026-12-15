// Quem paga o Starter sobe para o Pro sem falar com o suporte (15/12/2026).
// GET: quanto será cobrado agora (o Pro menos o que sobra do Starter; o mês da assinatura recomeça hoje).
// POST: faz a troca e cobra na hora; se o cartão recusar, nada muda.
// O plano e os créditos são gravados pelo webhook (customer.subscription.updated e invoice.paid).

import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import Stripe from "stripe";
import { novoStripe } from "@/lib/stripe";
import { centavosEmReais, itemDoPlano, motivoParaNaoSubir, precosDosPlanos } from "@/lib/stripe-planos";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

type Preparado =
  | { ok: false; resposta: NextResponse }
  | { ok: true; stripe: Stripe; assinatura: Stripe.Subscription; itemId: string; precoPro: string };

const falha = (error: string, status: number): Preparado => ({ ok: false, resposta: NextResponse.json({ error }, { status }) });

async function preparar(): Promise<Preparado> {
  const stripe = novoStripe();
  const precoPro = process.env.STRIPE_PRICE_PROFISSIONAL;
  if (!stripe || !precoPro) return falha("Pagamento não configurado.", 503);

  const cookieStore = await cookies();
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, { cookies: { getAll: () => cookieStore.getAll() } });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return falha("Sua sessão expirou. Entre de novo.", 401);

  // Só a própria assinatura: o perfil guarda a de quem paga.
  const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  const { data: perfil, error } = await admin.from("profiles")
    .select("stripe_customer_id, stripe_subscription_id").eq("id", user.id).maybeSingle();
  if (error) return falha("Não foi possível ler sua assinatura. Tente de novo.", 500);
  const assinaturaId = perfil?.stripe_subscription_id as string | null;
  if (!assinaturaId) return falha("Você não paga uma assinatura nesta conta.", 403);

  const assinatura = await stripe.subscriptions.retrieve(assinaturaId).catch(() => null);
  const cliente = typeof assinatura?.customer === "string" ? assinatura.customer : assinatura?.customer?.id;
  if (!assinatura || cliente !== perfil?.stripe_customer_id) return falha("Não foi possível ler sua assinatura. Fale com a gente.", 409);

  const item = itemDoPlano(assinatura.items.data, precosDosPlanos());
  const motivo = motivoParaNaoSubir(assinatura.status, item?.plano ?? null);
  if (motivo || !item) return falha(motivo ?? "Esta assinatura não é de um plano da Captação.", 409);
  return { ok: true, stripe, assinatura, itemId: item.itemId, precoPro };
}

const TROCA = { billing_cycle_anchor: "now", proration_behavior: "always_invoice" } as const;

export async function GET() {
  const preparado = await preparar();
  if (!preparado.ok) return preparado.resposta;
  const { stripe, assinatura, itemId, precoPro } = preparado;
  try {
    const previa = await stripe.invoices.createPreview({
      customer: typeof assinatura.customer === "string" ? assinatura.customer : assinatura.customer.id,
      subscription: assinatura.id,
      subscription_details: { items: [{ id: itemId, price: precoPro }], ...TROCA },
    });
    return NextResponse.json({ valorAgora: centavosEmReais(previa.amount_due) });
  } catch (erro) {
    console.error("[trocar-plano] prévia", erro);
    return NextResponse.json({ error: "Não foi possível calcular o valor agora. Tente de novo." }, { status: 502 });
  }
}

export async function POST() {
  const preparado = await preparar();
  if (!preparado.ok) return preparado.resposta;
  const { stripe, assinatura, itemId, precoPro } = preparado;
  try {
    // error_if_incomplete: se a cobrança falhar, o Stripe recusa a troca e a assinatura fica como estava.
    await stripe.subscriptions.update(assinatura.id, {
      items: [{ id: itemId, price: precoPro }],
      ...TROCA,
      payment_behavior: "error_if_incomplete",
    });
    return NextResponse.json({ ok: true });
  } catch (erro) {
    console.error("[trocar-plano] troca", erro);
    const recusado = erro instanceof Stripe.errors.StripeCardError;
    return NextResponse.json({
      error: recusado
        ? "O cartão recusou a cobrança. Troque o cartão em Gerenciar assinatura e tente de novo."
        : "Não foi possível trocar de plano agora. Tente de novo em alguns minutos.",
    }, { status: recusado ? 402 : 502 });
  }
}

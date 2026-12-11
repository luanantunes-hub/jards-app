import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type Stripe from "stripe";
import { novoStripe } from "@/lib/stripe";
import { MARCA_DO_CHECKOUT } from "@/supabase/functions/_shared/marca-checkout";

// No checkout embutido, o plano e o que ele libera ficam na coluna da página do Jards e o
// quadro da Stripe só mostra o pagamento: fundo branco, como o cartão em volta, e o botão
// no roxo noite dos botões do app.
const MARCA_DO_EMBUTIDO = { ...MARCA_DO_CHECKOUT, background_color: "#FFFFFF", button_color: "#1C0E33" } as const;

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

const PRICE_IDS: Record<string, string> = {
  basico: process.env.STRIPE_PRICE_BASICO!,
  profissional: process.env.STRIPE_PRICE_PROFISSIONAL!,
};

// Status em que a assinatura ainda existe no Stripe (cobrando ou aguardando pagamento).
const ASSINATURA_VIGENTE = ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"];

export async function HEAD() {
  const configured = !!process.env.STRIPE_SECRET_KEY;
  return new NextResponse(null, { status: configured ? 200 : 503 });
}

export async function POST(req: NextRequest) {
  const cookieStore = await cookies();
  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: { getAll: () => cookieStore.getAll() },
  });

  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });

  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return NextResponse.json({ error: "Sessão expirada" }, { status: 401 });

  // Quem já tem assinatura troca de plano pelo portal: um checkout novo criaria
  // uma segunda assinatura, cobrada junto com a primeira.
  const { data: perfil } = await supabase
    .from("profiles")
    .select("stripe_subscription_id, stripe_subscription_status")
    .eq("id", user.id)
    .maybeSingle();
  if (perfil?.stripe_subscription_id && ASSINATURA_VIGENTE.includes(perfil.stripe_subscription_status)) {
    return NextResponse.json({ error: "Você já tem uma assinatura. Para trocar de plano, fale com o suporte do Jards." }, { status: 409 });
  }

  const { plano, organization_id, embutido } = await req.json() as { plano: string; organization_id?: string; embutido?: boolean };
  const price_id = PRICE_IDS[plano];
  if (!price_id) return NextResponse.json({ error: "Plano inválido" }, { status: 400 });

  // A assinatura é da organização. O webhook (fn_process_stripe_billing_event) cobra a
  // organização da linha de créditos de quem paga ou, sem ela, a primeira em que a pessoa
  // é admin: assinar pela organização aberta só vale se a pessoa a administra, se ninguém
  // já paga por ela e se é essa a organização que o webhook vai cobrar.
  if (organization_id) {
    const { data: vinculo } = await supabase
      .from("organization_members")
      .select("papel")
      .eq("organization_id", organization_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (vinculo?.papel !== "admin") {
      return NextResponse.json({ error: "Quem administra a organização assina o plano." }, { status: 403 });
    }
    const { data: ativa } = await supabase.rpc("fn_org_assinatura_ativa", { p_organization_id: organization_id });
    if (ativa === true) {
      return NextResponse.json({ error: "A organização já tem uma assinatura ativa." }, { status: 409 });
    }
    const { data: linhaPropria } = await supabase
      .from("creditos")
      .select("organization_id")
      .eq("account_id", user.id)
      .order("created_at")
      .limit(1)
      .maybeSingle();
    const { data: primeiraAdmin } = linhaPropria
      ? { data: null }
      : await supabase
          .from("organization_members")
          .select("organization_id")
          .eq("user_id", user.id)
          .eq("papel", "admin")
          .order("created_at")
          .limit(1)
          .maybeSingle();
    const cobrada = linhaPropria?.organization_id ?? primeiraAdmin?.organization_id ?? null;
    if (cobrada !== organization_id) {
      return NextResponse.json({ error: "Esta assinatura seria cobrada em outra organização sua. Fale com o suporte para assinar esta." }, { status: 409 });
    }
  }

  const origin = req.headers.get("origin") ?? "http://localhost:3000";
  // A volta do pagamento passa pela tela que confere a compra e a avisa ao
  // Google Ads (com o aceite dos cookies); o Stripe preenche {CHECKOUT_SESSION_ID}.
  const destino = `/patrocinadores?welcome=paid&plan=${encodeURIComponent(plano)}`;
  const success_url = `${origin}/assinatura/concluida?session_id={CHECKOUT_SESSION_ID}&next=${encodeURIComponent(destino)}`;

  if (embutido) return checkoutEmbutido(user, price_id, success_url);

  const res = await fetch(`${SUPABASE_URL}/functions/v1/stripe-checkout`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
      apikey: SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({
      price_id,
      success_url,
      cancel_url: `${origin}/meu-plano?canceled=1`,
    }),
  });

  const json = await res.json();
  return NextResponse.json(json, { status: res.status });
}

// O checkout embutido abre dentro do Jards e devolve o client_secret, não um endereço.
// Por isso a sessão nasce aqui, com os mesmos dados da função stripe-checkout:
// mesmo cliente do perfil, mesmos metadados para o webhook e a mesma volta pela
// tela que confere a compra. A Stripe manda a página para return_url ao concluir.
async function checkoutEmbutido(user: { id: string; email?: string }, price_id: string, return_url: string) {
  const stripe = novoStripe();
  if (!stripe) return NextResponse.json({ error: "Pagamentos não configurados" }, { status: 503 });

  const admin = createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const { data: perfil, error: erroPerfil } = await admin
    .from("profiles").select("full_name, stripe_customer_id").eq("id", user.id).maybeSingle();
  if (erroPerfil) return NextResponse.json({ error: "Não foi possível abrir o pagamento" }, { status: 500 });

  try {
    let customerId = perfil?.stripe_customer_id as string | null;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: perfil?.full_name ?? user.email,
        metadata: { user_id: user.id },
      });
      customerId = customer.id;
      const { error } = await admin.from("profiles").update({ stripe_customer_id: customerId }).eq("id", user.id);
      if (error) throw error;
    }

    const parametros = {
      customer: customerId,
      mode: "subscription",
      ui_mode: "embedded_page",
      return_url,
      line_items: [{ price: price_id, quantity: 1 }],
      locale: "pt-BR",
      // A versão nova da API criaria a assinatura em cobrança "flexible"; fica a "classic"
      // de sempre, como na função stripe-checkout.
      subscription_data: { metadata: { user_id: user.id }, billing_mode: { type: "classic" } },
      metadata: { user_id: user.id },
    } satisfies Stripe.Checkout.SessionCreateParams;
    // Se o Stripe recusar o pedido com a aparência da marca, o pagamento abre com a padrão.
    // Outros erros (rede, limite) seguem adiante: repetir só abriria outra sessão.
    const sessao = await stripe.checkout.sessions.create({ ...parametros, branding_settings: MARCA_DO_EMBUTIDO })
      .catch((erroDaMarca: unknown) => {
        if ((erroDaMarca as { type?: string } | null)?.type !== "StripeInvalidRequestError") throw erroDaMarca;
        console.error("Checkout embutido sem a aparência da marca", erroDaMarca);
        return stripe.checkout.sessions.create(parametros);
      });
    if (!sessao.client_secret) throw new Error("Checkout embutido sem client_secret");
    return NextResponse.json({ client_secret: sessao.client_secret });
  } catch (error) {
    console.error("Checkout embutido", error);
    return NextResponse.json({ error: "Não foi possível abrir o pagamento" }, { status: 502 });
  }
}

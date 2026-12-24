// Assinatura da Ticketeria (mensalidade de 14/12/2026).
//
// GET: a situação da assinatura da organização, para Meu plano. Quem é da organização vê; o contrato só é lido pelo servidor.
//      Enquanto a Ticketeria está em construção (MODULOS_EM_CONSTRUCAO), só a organização que já tem o módulo a vê (visivel: false
//      esconde o cartão das outras).
// POST: abre o checkout do Stripe para o admin assinar, com 30 dias de teste no Stripe para quem nunca assinou a Ticketeria (o
//       cartão entra agora e a primeira cobrança vem no fim do teste). O webhook grava o contrato quando o Stripe confirma.

import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type Stripe from "stripe";
import { novoStripe, PRECOS_MODULO } from "@/lib/stripe";
import { MODULOS_EM_CONSTRUCAO } from "@/lib/modulos";
import type { AssinaturaDoModulo } from "@/lib/modulos-contrato";
import { descricaoDaTicketeria } from "@/lib/ticketeria/assinatura";
import { MODULO_TICKETERIA, PRECO_TICKETERIA_MENSAL, TESTE_TICKETERIA_DIAS } from "@/supabase/functions/_shared/cobranca-modulo";
import { MARCA_DO_CHECKOUT } from "@/supabase/functions/_shared/marca-checkout";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const adminClient = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

async function usuarioLogado() {
  const cookieStore = await cookies();
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { cookies: { getAll: () => cookieStore.getAll(), setAll: () => {} } });
  const { data: { user } } = await client.auth.getUser();
  return user;
}

const cobrancaConfigurada = () => !!novoStripe() && !!PRECOS_MODULO.ticketeria;

async function situacao(organizationId: string, userId: string) {
  const admin = adminClient();
  const [membro, contrato, organizacao] = await Promise.all([
    admin.from("organization_members").select("papel").eq("organization_id", organizationId).eq("user_id", userId).maybeSingle(),
    admin.from("organization_modulos")
      .select("status, cortesia_ate, past_due_since, vagas_cortesia, vagas_compradas, periodo_fim, encerrado_em, stripe_subscription_id, teste_gratis")
      .eq("organization_id", organizationId).eq("modulo", MODULO_TICKETERIA).maybeSingle(),
    admin.from("organizations").select("modulos_ativos, modulos_leitura").eq("id", organizationId).maybeSingle(),
  ]);
  const erro = membro.error ?? contrato.error ?? organizacao.error;
  if (erro) throw erro;
  if (!membro.data) return null;
  const dados = contrato.data as AssinaturaDoModulo | null;
  const modulos = [...((organizacao.data?.modulos_ativos as string[] | null) ?? []), ...((organizacao.data?.modulos_leitura as string[] | null) ?? [])];
  return {
    visivel: !MODULOS_EM_CONSTRUCAO.includes(MODULO_TICKETERIA) || !!dados || modulos.includes(MODULO_TICKETERIA),
    descricao: descricaoDaTicketeria(dados),
    status: dados?.status ?? null,
    admin: membro.data.papel === "admin",
    preco: PRECO_TICKETERIA_MENSAL,
    diasDeTeste: TESTE_TICKETERIA_DIAS,
    cobrancaConfigurada: cobrancaConfigurada(),
  };
}

export async function GET(req: NextRequest) {
  const user = await usuarioLogado();
  if (!user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const organizationId = req.nextUrl.searchParams.get("organization_id") ?? "";
  if (!UUID.test(organizationId)) return NextResponse.json({ error: "Organização não informada" }, { status: 400 });
  try {
    const resposta = await situacao(organizationId, user.id);
    if (!resposta) return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
    return NextResponse.json(resposta);
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar a assinatura" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = await usuarioLogado();
  if (!user) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const body = await req.json().catch(() => null) as { organization_id?: string; plano?: string } | null;
  const organizationId = body?.organization_id ?? "";
  if (!UUID.test(organizationId)) return NextResponse.json({ error: "Pedido de assinatura inválido" }, { status: 400 });

  const atual = await situacao(organizationId, user.id).catch(() => null);
  if (!atual) return NextResponse.json({ error: "Sem permissão" }, { status: 403 });
  if (!atual.visivel) return NextResponse.json({ error: "A Ticketeria ainda não está aberta" }, { status: 403 });
  if (!atual.admin) return NextResponse.json({ error: "Só quem administra a organização assina a Ticketeria" }, { status: 403 });
  if (!atual.descricao.podeAssinar) return NextResponse.json({ error: "A organização já tem a assinatura. Para mudar, use Gerenciar assinatura." }, { status: 409 });
  // O plano de R$ 160 começa pago: o teste é do plano comum.
  const mais = body?.plano === "mais";
  const preco = mais ? PRECOS_MODULO.ticketeriaMais : PRECOS_MODULO.ticketeria;
  const stripe = novoStripe();
  if (!stripe || !preco) return NextResponse.json({ error: "Cobrança da Ticketeria ainda não configurada" }, { status: 503 });

  const admin = adminClient();
  const { data: perfil, error: erroPerfil } = await admin.from("profiles").select("full_name, stripe_customer_id").eq("id", user.id).maybeSingle();
  if (erroPerfil) return NextResponse.json({ error: "Não foi possível abrir o pagamento" }, { status: 500 });

  try {
    // O cliente no Stripe é o da pessoa, como nas outras assinaturas: o portal mostra todas juntas.
    let customerId = perfil?.stripe_customer_id as string | null;
    if (!customerId) {
      const customer = await stripe.customers.create({ email: user.email, name: perfil?.full_name ?? user.email, metadata: { user_id: user.id } });
      customerId = customer.id;
      const { error } = await admin.from("profiles").update({ stripe_customer_id: customerId }).eq("id", user.id);
      if (error) throw error;
    }
    const origin = req.headers.get("origin") ?? req.nextUrl.origin;
    const destino = "/meu-plano?modulo=ticketeria&success=1";
    const metadata = { organization_id: organizationId, modulo: MODULO_TICKETERIA, user_id: user.id };
    const parametros = {
      customer: customerId,
      mode: "subscription",
      line_items: [{ price: preco, quantity: 1 }],
      success_url: `${origin}/assinatura/concluida?session_id={CHECKOUT_SESSION_ID}&next=${encodeURIComponent(destino)}`,
      cancel_url: `${origin}/meu-plano?modulo=ticketeria&canceled=1`,
      locale: "pt-BR",
      // O teste pede o cartão agora (payment_method_collection "always"): no fim dele o Stripe cobra sozinho.
      payment_method_collection: "always",
      subscription_data: { metadata, ...(atual.descricao.comTeste && !mais ? { trial_period_days: TESTE_TICKETERIA_DIAS } : {}) },
      metadata,
    } satisfies Stripe.Checkout.SessionCreateParams;
    const sessao = await stripe.checkout.sessions.create({ ...parametros, branding_settings: MARCA_DO_CHECKOUT })
      .catch((erroDaMarca: unknown) => {
        if ((erroDaMarca as { type?: string } | null)?.type !== "StripeInvalidRequestError") throw erroDaMarca;
        console.error("Checkout da Ticketeria sem a aparência da marca", erroDaMarca);
        return stripe.checkout.sessions.create(parametros);
      });
    if (!sessao.url) throw new Error("Checkout sem endereço");
    return NextResponse.json({ url: sessao.url });
  } catch (error) {
    console.error("Checkout da Ticketeria", error);
    return NextResponse.json({ error: "Não foi possível abrir o pagamento" }, { status: 502 });
  }
}

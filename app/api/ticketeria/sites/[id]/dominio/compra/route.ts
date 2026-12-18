// /api/ticketeria/sites/{id}/dominio/compra: o .com comprado pelo Jards para o site (17/12/2026).
//
//   POST  { dominio }              cobra R$ 67 no cartão da assinatura e compra o domínio na Vercel. Sem cartão salvo (ou se o banco
//                                  pedir confirmação), devolve { url } do pagamento da Stripe; a volta cai na Loja online com
//                                  ?dominio_compra=<id> e a tela chama o PUT. Só o admin da organização compra (é cobrança).
//   PUT   { id, desistir? }        leva a compra adiante (confere pagamento, pedido e DNS) e devolve como está. Com desistir, cancela
//                                  a compra que ainda espera o pagamento da Stripe (a pessoa voltou sem pagar).
//   PATCH { id, renovar }          liga ou desliga a renovação anual (só o admin).
//
// Respostas de erro: 409 site_ja_tem_dominio | dominio_indisponivel, 402 cartao_recusado, 403 so_administrador,
// 503 nao_configurado, 502 falha_no_pagamento.

import type { NextRequest } from "next/server";
import type Stripe from "stripe";
import { novoStripe } from "@/lib/stripe";
import { autorizarSite, corpoDe, ehUuid } from "@/lib/ticketeria/autorizar-site";
import { ehComVendavel, PRECO_DO_COM_CENTAVOS, precoComum } from "@/lib/ticketeria/dominio-compra";
import { avancarCompra, cartaoParaCobrar, cobrarNoCartao, type CompraDeDominio, type Fornecedores } from "@/lib/ticketeria/dominio-compra-servidor";
import { resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { compraConfigurada, livreNaVercel, precoNaVercel } from "@/lib/ticketeria/vercel-registrar";
import { MARCA_DO_CHECKOUT } from "@/supabase/functions/_shared/marca-checkout";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const VIVAS = ["cobrando", "registrando", "ativo"] as const;
const NAO_CONFIGURADO = { error: "nao_configurado", mensagem: "A compra de domínio ainda não foi ligada no servidor do Jards. Use “Já tenho um domínio” ou fale com o suporte." };

function fornecedores(): Fornecedores | null {
  const stripe = novoStripe();
  const config = compraConfigurada();
  return stripe && config ? { stripe, vercel: config.vercel, contato: config.contato } : null;
}

/** O que a tela recebe da compra (sem os ids da Stripe e do fornecedor). */
const paraATela = (c: CompraDeDominio) => ({
  id: c.id, dominio: c.dominio, situacao: c.situacao, preco_centavos: c.preco_centavos, expira_em: c.expira_em, renovar: c.renovar, renovacao_tentativas: c.renovacao_tentativas,
});

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const auth = await autorizarSite(rota, { chave: "dominio-compra", max: 6, soAdministrador: true });
  if ("erro" in auth) return auth.erro;
  const { site, user, servico, admin } = auth;
  const f = fornecedores();
  if (!f) return resposta(NAO_CONFIGURADO, 503);
  const dominio = String((await corpoDe(req)).dominio ?? "").trim().toLowerCase();
  if (!ehComVendavel(dominio)) return resposta({ error: "dominio_invalido", mensagem: "O Jards compra só endereços .com." }, 422);

  const { data: doSite } = await admin.from("ticketeria_dominio_compras").select("*").eq("site_id", site.id).in("situacao", [...VIVAS]).maybeSingle();
  if (doSite) {
    if (doSite.dominio === dominio) return resposta({ compra: paraATela(doSite) });
    return resposta({ error: "site_ja_tem_dominio", mensagem: `Este site já tem um endereço comprado: ${doSite.dominio}.` }, 409);
  }

  try {
    const [livre, preco] = await Promise.all([livreNaVercel(f.vercel, dominio), precoNaVercel(f.vercel, dominio)]);
    if (!livre || !precoComum(preco.compra, preco.renovacao) || preco.compra === null) {
      return resposta({ error: "dominio_indisponivel", mensagem: `${dominio} não está mais disponível. Escolha outro nome.` }, 409);
    }

    // O cliente da pessoa no Stripe (o mesmo do plano e do portal); cria se ainda não houver.
    const { data: perfil } = await servico.from("profiles").select("full_name, stripe_customer_id").eq("id", user.id).maybeSingle();
    const cartao = await cartaoParaCobrar(f.stripe, servico, site.organization_id, (perfil?.stripe_customer_id as string | null) ?? null);
    let cliente = cartao.cliente;
    if (!cliente) {
      const novo = await f.stripe.customers.create({ email: user.email, name: perfil?.full_name ?? user.email, metadata: { user_id: user.id } });
      cliente = novo.id;
      await servico.from("profiles").update({ stripe_customer_id: novo.id }).eq("id", user.id);
    }

    const { data: compra, error } = await admin.from("ticketeria_dominio_compras").insert({
      organization_id: site.organization_id, site_id: site.id, dominio, situacao: "cobrando", preco_centavos: PRECO_DO_COM_CENTAVOS, preco_fornecedor: preco.compra,
      stripe_customer_id: cliente, stripe_payment_method_id: cartao.cartao, criado_por: user.id,
    }).select("*").single();
    if (error || !compra) {
      if (error?.code === "23505") return resposta({ error: "dominio_indisponivel", mensagem: `${dominio} já está sendo comprado. Escolha outro nome.` }, 409);
      throw new Error(error?.message ?? "compra não gravada");
    }

    const metadata = { produto: "dominio", compra_id: compra.id, organization_id: site.organization_id, dominio };
    const descricao = `Domínio ${dominio} por 1 ano`;
    if (cartao.cartao) {
      const cobranca = await cobrarNoCartao(f.stripe, { cliente, cartao: cartao.cartao, centavos: PRECO_DO_COM_CENTAVOS, descricao, metadata, chave: `comprar-dominio:${compra.id}` });
      if (cobranca.ok) {
        await admin.from("ticketeria_dominio_compras").update({ situacao: "registrando", stripe_payment_intent_id: cobranca.pagamento }).eq("id", compra.id);
        const andou = await avancarCompra(servico, f, compra.id).catch(erro => { console.error("[dominio] avançar", erro); return null; });
        return resposta({ compra: paraATela(andou ?? { ...compra, situacao: "registrando" }) }, 201);
      }
      if (!cobranca.precisaDoCheckout) {
        await admin.from("ticketeria_dominio_compras").update({ situacao: "cancelado", erro: cobranca.erro }).eq("id", compra.id);
        return resposta({ error: "cartao_recusado", mensagem: `Não deu para cobrar: ${cobranca.erro}. Confira o cartão em Meu plano e tente de novo.` }, 402);
      }
    }

    // Sem cartão salvo, ou o banco pediu confirmação: o pagamento da Stripe, que também guarda o cartão para a renovação.
    const origem = req.headers.get("origin") ?? req.nextUrl.origin;
    const volta = `${origem}/ingressos/site?dominio_compra=${compra.id}`;
    const parametros = {
      customer: cliente,
      mode: "payment",
      line_items: [{ quantity: 1, price_data: { currency: "brl", unit_amount: PRECO_DO_COM_CENTAVOS, product_data: { name: descricao } } }],
      payment_intent_data: { setup_future_usage: "off_session", description: descricao, metadata },
      success_url: volta,
      cancel_url: `${volta}&cancelado=1`,
      locale: "pt-BR",
      client_reference_id: compra.id,
      metadata,
    } satisfies Stripe.Checkout.SessionCreateParams;
    const sessao = await f.stripe.checkout.sessions.create({ ...parametros, branding_settings: MARCA_DO_CHECKOUT })
      .catch((erroDaMarca: unknown) => {
        if ((erroDaMarca as { type?: string } | null)?.type !== "StripeInvalidRequestError") throw erroDaMarca;
        return f.stripe.checkout.sessions.create(parametros);
      });
    if (!sessao.url) throw new Error("checkout sem endereço");
    await admin.from("ticketeria_dominio_compras").update({ stripe_checkout_session_id: sessao.id }).eq("id", compra.id);
    return resposta({ url: sessao.url, compra: paraATela(compra) });
  } catch (erro) {
    console.error("[dominio] compra", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha_no_pagamento", mensagem: "Não foi possível fazer a compra agora. Nada foi cobrado. Tente de novo em instantes." }, 502);
  }
}

export async function PUT(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const auth = await autorizarSite(rota, { chave: "dominio-andamento", max: 30 });
  if ("erro" in auth) return auth.erro;
  const corpo = await corpoDe(req);
  const id = String(corpo.id ?? "");
  if (!ehUuid(id)) return resposta({ error: "compra_invalida" }, 400);
  const { data: compra } = await auth.admin.from("ticketeria_dominio_compras").select("*").eq("id", id).eq("site_id", auth.site.id).maybeSingle();
  if (!compra) return resposta({ error: "compra_nao_encontrada" }, 404);
  const f = fornecedores();
  if (!f) return resposta({ compra: paraATela(compra) });
  try {
    if (corpo.desistir === true && compra.situacao === "cobrando" && compra.stripe_checkout_session_id) {
      const sessao = await f.stripe.checkout.sessions.retrieve(compra.stripe_checkout_session_id);
      if (sessao.status === "open") await f.stripe.checkout.sessions.expire(sessao.id);
      if (sessao.payment_status !== "paid") {
        await auth.admin.from("ticketeria_dominio_compras").update({ situacao: "cancelado" }).eq("id", id);
        return resposta({ compra: paraATela({ ...compra, situacao: "cancelado" }) });
      }
    }
    const andou = await avancarCompra(auth.servico, f, id);
    return resposta({ compra: paraATela(andou ?? compra) });
  } catch (erro) {
    console.error("[dominio] andamento", erro instanceof Error ? erro.message : erro);
    return resposta({ compra: paraATela(compra) });
  }
}

export async function PATCH(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const auth = await autorizarSite(rota, { chave: "dominio-renovar", max: 10, soAdministrador: true });
  if ("erro" in auth) return auth.erro;
  const corpo = await corpoDe(req);
  const id = String(corpo.id ?? "");
  if (!ehUuid(id) || typeof corpo.renovar !== "boolean") return resposta({ error: "pedido_invalido" }, 400);
  const { data, error } = await auth.admin.from("ticketeria_dominio_compras").update({ renovar: corpo.renovar, renovacao_tentativas: 0, renovacao_tentada_em: null })
    .eq("id", id).eq("site_id", auth.site.id).eq("situacao", "ativo").select("*").maybeSingle();
  if (error) return resposta({ error: "Não foi possível salvar. Tente de novo." }, 500);
  if (!data) return resposta({ error: "compra_nao_encontrada" }, 404);
  return resposta({ compra: paraATela(data) });
}

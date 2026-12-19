import "server-only";
import { randomBytes } from "node:crypto";
import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { clienteDaTicketeria, type ClienteDaTicketeria } from "@/lib/ticketeria/cliente";
import type { BancoDaTicketeria } from "@/lib/ticketeria/banco";
import { MODULO_TICKETERIA } from "@/supabase/functions/_shared/cobranca-modulo";
import { diasAte, PRECO_MAXIMO_NA_VERCEL_USD, precoComum, proximaRenovacao, umAnoDepois } from "@/lib/ticketeria/dominio-compra";
import { cadastrarDominioNaVercel, pendenciasDoDominio, provaDeposseNoDns, situacaoNaVercel, type ConfigDaVercel } from "@/lib/ticketeria/vercel-dominios";
import { andamentoDoPedido, comprarNaVercel, livreNaVercel, precoNaVercel, renovarNaVercel, vencimentoNaVercel, type ContatoDoRegistro } from "@/lib/ticketeria/vercel-registrar";

// O caminho do dinheiro e do domínio na compra do .com pelo Jards (17/12/2026):
//   1. cobra o produtor na Stripe (cartão da assinatura; sem cartão salvo, abre o pagamento da Stripe);
//   2. só com o pagamento aprovado, compra o domínio na Vercel (cartão do Jards);
//   3. com o pedido concluído, liga o domínio ao site; se a compra falhar, devolve o dinheiro sozinho.
// A renovação repete o caminho um mês antes do vencimento. Tudo aqui roda com a chave de serviço.

type Admin = SupabaseClient<Database>;
export type Fornecedores = { stripe: Stripe; vercel: ConfigDaVercel; contato: ContatoDoRegistro };

const t = (admin: Admin): ClienteDaTicketeria => clienteDaTicketeria(admin);

export async function lerCompra(admin: Admin, id: string) {
  const { data, error } = await t(admin).from("ticketeria_dominio_compras").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export type CompraDeDominio = BancoDaTicketeria["public"]["Tables"]["ticketeria_dominio_compras"]["Row"];
type Linha = CompraDeDominio;
type Mudanca = BancoDaTicketeria["public"]["Tables"]["ticketeria_dominio_compras"]["Update"];

async function atualizar(admin: Admin, id: string, campos: Mudanca) {
  const { error } = await t(admin).from("ticketeria_dominio_compras").update(campos).eq("id", id);
  if (error) throw new Error(error.message);
}

const idDe = (valor: string | { id: string } | null | undefined): string | null => (typeof valor === "string" ? valor : valor?.id ?? null);

/** O cartão para cobrar o domínio: o da assinatura da Ticketeria da organização; senão o padrão do cliente da pessoa no Stripe. */
export async function cartaoParaCobrar(stripe: Stripe, admin: Admin, organizationId: string, clienteDaPessoa: string | null): Promise<{ cliente: string | null; cartao: string | null }> {
  // organization_modulos não está no tipo escrito à mão do banco (lib/supabase/types.ts): lida sem tipo, como em /api/ticketeria/assinatura.
  const { data: contrato } = await (admin as unknown as SupabaseClient).from("organization_modulos").select("stripe_subscription_id").eq("organization_id", organizationId).eq("modulo", MODULO_TICKETERIA).maybeSingle();
  const assinatura = (contrato?.stripe_subscription_id as string | null | undefined) ?? null;
  if (assinatura) {
    const sub = await stripe.subscriptions.retrieve(assinatura).catch(() => null);
    if (sub && sub.status !== "canceled") {
      const cliente = idDe(sub.customer);
      const cartao = idDe(sub.default_payment_method) ?? (cliente ? await cartaoPadrao(stripe, cliente) : null);
      if (cliente && cartao) return { cliente, cartao };
    }
  }
  if (clienteDaPessoa) return { cliente: clienteDaPessoa, cartao: await cartaoPadrao(stripe, clienteDaPessoa) };
  return { cliente: null, cartao: null };
}

async function cartaoPadrao(stripe: Stripe, cliente: string): Promise<string | null> {
  const c = await stripe.customers.retrieve(cliente).catch(() => null);
  if (!c || c.deleted) return null;
  return idDe(c.invoice_settings?.default_payment_method ?? null);
}

export type Cobranca = { ok: true; pagamento: string } | { ok: false; precisaDoCheckout: boolean; erro: string };

/** Cobra no cartão salvo, sem a pessoa digitar nada. Cartão que pede confirmação do banco vai para o pagamento da Stripe. */
export async function cobrarNoCartao(stripe: Stripe, dados: { cliente: string; cartao: string; centavos: number; descricao: string; metadata: Record<string, string>; chave: string }): Promise<Cobranca> {
  try {
    const pi = await stripe.paymentIntents.create({
      amount: dados.centavos, currency: "brl", customer: dados.cliente, payment_method: dados.cartao,
      off_session: true, confirm: true, description: dados.descricao, statement_descriptor_suffix: "DOMINIO", metadata: dados.metadata,
    }, { idempotencyKey: dados.chave });
    if (pi.status === "succeeded") return { ok: true, pagamento: pi.id };
    return { ok: false, precisaDoCheckout: pi.status === "requires_action" || pi.status === "requires_payment_method", erro: `pagamento ${pi.status}` };
  } catch (erro) {
    const e = erro as { type?: string; code?: string; decline_code?: string; message?: string };
    if (e.type === "StripeCardError") return { ok: false, precisaDoCheckout: true, erro: e.code === "authentication_required" ? "o banco pediu confirmação" : "o cartão recusou" };
    throw erro;
  }
}

/** Devolve o pagamento (compra que não deu certo). Pagamento já devolvido conta como devolvido. */
export async function devolver(stripe: Stripe, pagamento: string, motivo: string): Promise<boolean> {
  try {
    await stripe.refunds.create({ payment_intent: pagamento, metadata: { motivo: motivo.slice(0, 200) } }, { idempotencyKey: `devolver-dominio:${pagamento}` });
    return true;
  } catch (erro) {
    if ((erro as { code?: string }).code === "charge_already_refunded") return true;
    console.error("[dominio] falha ao devolver", pagamento, erro instanceof Error ? erro.message : erro);
    return false;
  }
}

/** Liga o domínio comprado ao site: cadastra no projeto da Vercel e cria (ou aponta) o domínio do site, ligado à compra. */
async function ligarAoSite(admin: Admin, vercel: ConfigDaVercel, compra: Linha): Promise<boolean> {
  const cadastro = await cadastrarDominioNaVercel(vercel, compra.dominio);
  if (!cadastro.ok) return false;
  const dominios = t(admin).from("ticketeria_site_dominios");
  const { data: existente } = await dominios.select("id, site_id").eq("dominio", compra.dominio).maybeSingle();
  if (existente && existente.site_id !== compra.site_id) return false;
  if (existente) {
    await dominios.update({ compra_id: compra.id }).eq("id", existente.id);
  } else {
    const { error } = await dominios.insert({ organization_id: compra.organization_id, site_id: compra.site_id, dominio: compra.dominio, situacao: "verificando", token_verificacao: randomBytes(16).toString("hex"), compra_id: compra.id, criado_por: compra.criado_por });
    if (error) return false;
  }
  return true;
}

/**
 * Confere um domínio do site e o deixa ativo quando está tudo certo. O comprado pelo Jards já tem a posse provada (não pede o TXT).
 * Devolve a situação nova e o que falta.
 */
export async function conferirDominioDoSite(admin: Admin, vercel: ConfigDaVercel, registro: { id: string; dominio: string; token_verificacao: string; compra_id: string | null }) {
  const [estado, prova] = await Promise.all([situacaoNaVercel(vercel, registro.dominio), registro.compra_id ? Promise.resolve(true) : provaDeposseNoDns(registro.dominio, registro.token_verificacao)]);
  const pendencias = pendenciasDoDominio(estado, prova);
  if (estado.cadastrado && !estado.verificado) pendencias.push("A Vercel ainda não verificou o domínio.");
  const ativo = pendencias.length === 0;
  const agora = new Date().toISOString();
  await t(admin).from("ticketeria_site_dominios").update({
    situacao: ativo ? "ativo" : "verificando", erro: ativo ? null : pendencias.join(" ").slice(0, 500), conferido_em: agora, ...(ativo ? { verificado_em: agora } : {}),
  }).eq("id", registro.id);
  return { situacao: ativo ? ("ativo" as const) : ("verificando" as const), pendencias, apontar: estado.apontar };
}

/** A compra deu errado depois de pagar: devolve o dinheiro e marca como falhou. */
async function falhar(admin: Admin, stripe: Stripe, compra: Linha, motivo: string) {
  const devolvido = compra.stripe_payment_intent_id ? await devolver(stripe, compra.stripe_payment_intent_id, motivo) : true;
  await atualizar(admin, compra.id, { situacao: "falhou", erro: `${motivo}${devolvido ? "" : " (a devolução falhou: conferir na Stripe)"}`.slice(0, 500) });
}

/**
 * Leva a compra um passo adiante, sem esperar: confere o pagamento da Stripe (quando foi pelo checkout), faz o pedido na Vercel,
 * confere o pedido e liga ao site. Pode ser chamada quantas vezes for (pela tela e pela rodada do servidor): cada passo só
 * acontece uma vez. Devolve a compra como ficou.
 */
export async function avancarCompra(admin: Admin, f: Fornecedores, id: string): Promise<Linha | null> {
  let compra = await lerCompra(admin, id);
  if (!compra) return null;

  if (compra.situacao === "cobrando" && compra.stripe_checkout_session_id) {
    const sessao = await f.stripe.checkout.sessions.retrieve(compra.stripe_checkout_session_id, { expand: ["payment_intent"] });
    if (sessao.payment_status === "paid") {
      const pi = sessao.payment_intent as Stripe.PaymentIntent | string | null;
      await atualizar(admin, compra.id, { situacao: "registrando", stripe_payment_intent_id: idDe(pi), stripe_payment_method_id: typeof pi === "object" && pi ? idDe(pi.payment_method) : null, erro: null });
    } else if (sessao.status === "expired") {
      await atualizar(admin, compra.id, { situacao: "cancelado" });
    }
    compra = (await lerCompra(admin, id))!;
  }

  if (compra.situacao === "registrando" && !compra.pedido_fornecedor) {
    // Confere de novo antes de gastar: o domínio pode ter sido tomado, ou o preço subido, entre a busca e o pagamento.
    const [livre, preco] = await Promise.all([livreNaVercel(f.vercel, compra.dominio), precoNaVercel(f.vercel, compra.dominio)]);
    if (!livre) { await falhar(admin, f.stripe, compra, "o domínio foi registrado por outra pessoa antes da compra"); return lerCompra(admin, id); }
    if (!precoComum(preco.compra, preco.renovacao) || preco.compra === null) { await falhar(admin, f.stripe, compra, "o preço do domínio mudou"); return lerCompra(admin, id); }
    const pedido = await comprarNaVercel(f.vercel, f.contato, compra.dominio, preco.compra);
    if (!pedido.ok) {
      if (pedido.definitivo) await falhar(admin, f.stripe, compra, pedido.erro);
      else await atualizar(admin, compra.id, { erro: pedido.erro });
      return lerCompra(admin, id);
    }
    await atualizar(admin, compra.id, { pedido_fornecedor: pedido.pedido, preco_fornecedor: preco.compra, erro: null });
    compra = (await lerCompra(admin, id))!;
  }

  if (compra.situacao === "registrando" && compra.pedido_fornecedor) {
    const andamento = await andamentoDoPedido(f.vercel, compra.pedido_fornecedor);
    if (andamento === "falhou") { await falhar(admin, f.stripe, compra, "a Vercel não concluiu a compra"); return lerCompra(admin, id); }
    if (andamento === "concluido") {
      const expira = (await vencimentoNaVercel(f.vercel, compra.dominio)) ?? umAnoDepois(new Date(compra.created_at)).toISOString();
      const ligado = await ligarAoSite(admin, f.vercel, compra);
      await atualizar(admin, compra.id, { situacao: "ativo", expira_em: expira, erro: ligado ? null : "comprado, mas ainda não ligado ao site" });
      compra = (await lerCompra(admin, id))!;
    }
  }

  // Comprado e ainda não no ar: liga (se faltou) e confere o domínio do site.
  if (compra.situacao === "ativo") {
    const { data: registro } = await t(admin).from("ticketeria_site_dominios").select("id, dominio, token_verificacao, compra_id, situacao").eq("compra_id", compra.id).maybeSingle();
    if (!registro) {
      if (await ligarAoSite(admin, f.vercel, compra)) await atualizar(admin, compra.id, { erro: null });
    } else if (registro.situacao !== "ativo") {
      await conferirDominioDoSite(admin, f.vercel, registro);
    }
  }
  return lerCompra(admin, id);
}

/** A renovação de uma compra ativa, quando chegou a hora: cobra o produtor e só então renova na Vercel. */
export async function renovarSePreciso(admin: Admin, f: Fornecedores, compra: Linha, agora: Date = new Date()): Promise<"nada" | "renovado" | "recusado" | "expirado"> {
  if (compra.situacao !== "ativo" || !compra.expira_em) return "nada";
  if (diasAte(compra.expira_em, agora) < 0) {
    const vence = await vencimentoNaVercel(f.vercel, compra.dominio).catch(() => null);
    if (vence && diasAte(vence, agora) >= 0) { await atualizar(admin, compra.id, { expira_em: vence }); return "nada"; }
    await atualizar(admin, compra.id, { situacao: "expirado" });
    return "expirado";
  }
  const proxima = proximaRenovacao(compra, agora);
  if (proxima.acao !== "cobrar") return "nada";

  const preco = await precoNaVercel(f.vercel, compra.dominio);
  if (preco.renovacao === null || preco.renovacao > PRECO_MAXIMO_NA_VERCEL_USD) {
    await atualizar(admin, compra.id, { renovacao_tentada_em: agora.toISOString(), erro: "o preço da renovação na Vercel passou do teto: conferir à mão" });
    return "recusado";
  }
  const cartao = compra.stripe_payment_method_id && compra.stripe_customer_id
    ? { cliente: compra.stripe_customer_id, cartao: compra.stripe_payment_method_id }
    : await cartaoParaCobrar(f.stripe, admin, compra.organization_id, compra.stripe_customer_id);
  const tentativa = compra.renovacao_tentativas + 1;
  const cobranca = cartao.cliente && cartao.cartao
    ? await cobrarNoCartao(f.stripe, {
      cliente: cartao.cliente, cartao: cartao.cartao, centavos: compra.preco_centavos, descricao: `Renovação do domínio ${compra.dominio} por 1 ano`,
      metadata: { produto: "dominio_renovacao", compra_id: compra.id, organization_id: compra.organization_id, dominio: compra.dominio },
      chave: `renovar-dominio:${compra.id}:${compra.expira_em}:${tentativa}`,
    })
    : ({ ok: false, precisaDoCheckout: true, erro: "sem cartão salvo" } as const);
  if (!cobranca.ok) {
    await atualizar(admin, compra.id, { renovacao_tentativas: tentativa, renovacao_tentada_em: agora.toISOString(), erro: `renovação: ${cobranca.erro}` });
    return "recusado";
  }
  const pedido = await renovarNaVercel(f.vercel, compra.dominio, preco.renovacao);
  if (!pedido.ok) {
    await devolver(f.stripe, cobranca.pagamento, pedido.erro);
    await atualizar(admin, compra.id, { renovacao_tentativas: tentativa, renovacao_tentada_em: agora.toISOString(), erro: `${pedido.erro} (cobrança devolvida)` });
    return "recusado";
  }
  await atualizar(admin, compra.id, {
    expira_em: umAnoDepois(new Date(compra.expira_em)).toISOString(), renovacao_payment_intent_id: cobranca.pagamento,
    renovacao_tentativas: 0, renovacao_tentada_em: null, erro: null,
  });
  return "renovado";
}

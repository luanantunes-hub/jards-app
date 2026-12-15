import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { dadosDoContrato, moduloDaAssinatura, parametrosDaCobranca, TESTE_TICKETERIA_DIAS, type AssinaturaStripe } from "../supabase/functions/_shared/cobranca-modulo";
import { descricaoDaTicketeria, temDireitoAoTeste } from "../lib/ticketeria/assinatura";
import type { AssinaturaDoModulo } from "../lib/modulos-contrato";

// A mensalidade da Ticketeria (14/12/2026): R$ 92,80, 30 dias de teste no Stripe com cartão, sem cobrança por pessoa.

const PRECOS = { modulo: "price_prestacao", vaga: "price_vaga", ticketeria: "price_ticketeria" };
const ORG = "8b0e7a52-1f7c-4a59-9a3d-2f6c1b0d4e11";
const USUARIO = "0c3a9f1e-5b2d-4c6e-8f7a-1d2e3f4a5b6c";
const assinatura = (campos: Partial<AssinaturaStripe> = {}): AssinaturaStripe => ({
  id: "sub_t", status: "trialing", customer: "cus_1",
  metadata: { organization_id: ORG, modulo: "ticketeria", user_id: USUARIO },
  items: { data: [{ id: "si_t", price: { id: "price_ticketeria" }, quantity: 1, current_period_end: 1_800_000_000 }] },
  ...campos,
});
const contrato = (campos: Partial<AssinaturaDoModulo>): AssinaturaDoModulo => ({
  status: "ativo", cortesia_ate: null, past_due_since: null, vagas_cortesia: 0, vagas_compradas: 0, periodo_fim: null, encerrado_em: null, stripe_subscription_id: "sub_t", ...campos,
});

test("a assinatura da Ticketeria é reconhecida pela marca do checkout ou pelo preço, sem confundir com a prestação", () => {
  assert.equal(moduloDaAssinatura(assinatura(), PRECOS), "ticketeria");
  assert.equal(moduloDaAssinatura(assinatura({ metadata: { organization_id: ORG } }), PRECOS), "ticketeria", "sem a marca, pelo preço");
  assert.equal(moduloDaAssinatura(assinatura({ metadata: { organization_id: ORG }, items: { data: [{ id: "si", price: "price_prestacao" }] } }), PRECOS), "prestacao");
  assert.equal(moduloDaAssinatura(assinatura({ metadata: {}, items: { data: [{ id: "si", price: "price_pro" }] } }), PRECOS), null, "o plano da captação não é de módulo");
  assert.equal(moduloDaAssinatura(assinatura({ metadata: { organization_id: ORG } }), { modulo: "price_prestacao", vaga: "" }), null, "sem o preço configurado, só a marca identifica");
});

test("a assinatura em teste vira o contrato da Ticketeria, sem usuários extras", () => {
  const lido = dadosDoContrato(assinatura(), PRECOS);
  assert.ok(lido.ok);
  assert.deepEqual(lido.dados, {
    organizationId: ORG, billingUserId: USUARIO, customerId: "cus_1", subscriptionId: "sub_t", itemModuloId: "si_t", itemVagasId: null, vagas: 0, modulo: "ticketeria",
    status: "trialing", periodoFim: new Date(1_800_000_000 * 1000).toISOString(),
  });
  const parametros = parametrosDaCobranca({ id: "evt_1", type: "customer.subscription.created" }, lido.dados);
  assert.equal(parametros.p_modulo, "ticketeria");
  assert.equal(parametros.p_vagas, 0);
  assert.equal(parametros.p_stripe_status, "trialing", "o banco grava 'teste'");
});

test("o que o cartão de Meu plano diz em cada situação", () => {
  const agora = new Date("2026-12-15T12:00:00Z");
  const sem = descricaoDaTicketeria(null, agora);
  assert.equal(sem.podeAssinar, true);
  assert.equal(sem.comTeste, true);
  assert.match(sem.detalhe, new RegExp(`${TESTE_TICKETERIA_DIAS} dias de teste gratuito`));

  const teste = descricaoDaTicketeria(contrato({ status: "teste", periodo_fim: "2027-01-14T12:00:00Z" }), agora);
  assert.equal(teste.titulo, "Em teste");
  assert.equal(teste.podeAssinar, false);
  assert.match(teste.detalhe, /14 de janeiro/);

  const cortesia = descricaoDaTicketeria(contrato({ status: "cortesia", cortesia_ate: "2027-03-01", stripe_subscription_id: null }), agora);
  assert.equal(cortesia.podeAssinar, true, "a cortesia pode virar assinatura");
  assert.equal(cortesia.comTeste, true);

  const cancelado = descricaoDaTicketeria(contrato({ status: "cancelado", encerrado_em: "2026-12-01T12:00:00Z" }), agora);
  assert.equal(cancelado.podeAssinar, true);
  assert.equal(cancelado.comTeste, false, "quem já assinou volta sem teste");

  const atraso = descricaoDaTicketeria(contrato({ status: "atraso", past_due_since: "2026-12-10T12:00:00Z" }), agora);
  assert.equal(atraso.titulo, "Pagamento em atraso");
  assert.match(atraso.detalhe, /25 de dezembro/, "15 dias de carência");
  assert.equal(temDireitoAoTeste(null), true);
  assert.equal(temDireitoAoTeste({ stripe_subscription_id: "sub_velha" }), false);
});

test("a migration da mensalidade só amplia a função da cobrança e o limite de pessoas da Ticketeria", async () => {
  const pasta = new URL("../supabase/migrations/", import.meta.url);
  const nome = (await readdir(pasta)).find(arquivo => /_ticketeria_mensalidade\.sql$/.test(arquivo));
  assert.ok(nome, "a migration existe");
  const sql = await readFile(new URL(nome, pasta), "utf8");
  assert.match(sql, /p_modulo not in \('prestacao', 'ticketeria'\)/);
  assert.match(sql, /array_append\(membro\.modulos_acesso, p_modulo\)/, "quem assinou ganha o módulo da assinatura");
  assert.match(sql, /when 'ticketeria' then coalesce\(\s*\(select case when contrato\.status = 'cortesia' then contrato\.vagas_cortesia else 500 end/, "assinatura sem limite de pessoas");
  assert.doesNotMatch(sql, /\b(drop|alter table|delete|truncate)\b/i, "aditiva");
  assert.match(sql, /grant execute on function public\.fn_processar_cobranca_modulo\([^)]*\)\s*to service_role/);
});

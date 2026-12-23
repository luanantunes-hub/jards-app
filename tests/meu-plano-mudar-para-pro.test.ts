import assert from "node:assert/strict";
import test from "node:test";
import { centavosEmReais, itemDoPlano, motivoParaNaoSubir, precosDosPlanos } from "../lib/stripe-planos";

// Subir do Starter para o Pro em Meu plano (15/12/2026).

const ENV = { STRIPE_PRICE_BASICO: "price_starter", STRIPE_PRICE_PROFISSIONAL: "price_pro" };

test("os preços à venda e o Starter antigo são reconhecidos", () => {
  const precos = precosDosPlanos(ENV);
  assert.equal(precos.price_starter, "basico");
  assert.equal(precos.price_pro, "profissional");
  assert.equal(precos.price_1RjVQUDvVxLOUZ9gZIsJxk5i, "basico", "quem paga R$ 62,90 também pode subir");
  assert.equal(precos[""], undefined, "variável vazia não vira preço");
  assert.deepEqual(Object.keys(precosDosPlanos({})), ["price_1RjVQUDvVxLOUZ9gZIsJxk5i"]);
});

test("o item trocado é o do plano, nunca o dos usuários extras", () => {
  const precos = precosDosPlanos(ENV);
  const itens = [{ id: "si_vagas", price: { id: "price_vaga" } }, { id: "si_plano", price: "price_starter" }];
  assert.deepEqual(itemDoPlano(itens, precos), { itemId: "si_plano", priceId: "price_starter", plano: "basico" });
  assert.equal(itemDoPlano([{ id: "si", price: "price_prestacao" }], precos), null, "assinatura de módulo não é plano");
});

test("só a assinatura ativa do Starter sobe para o Pro", () => {
  assert.equal(motivoParaNaoSubir("active", "basico"), null);
  assert.match(motivoParaNaoSubir("active", "profissional") ?? "", /já está no Pro/);
  assert.match(motivoParaNaoSubir("past_due", "basico") ?? "", /pagamento pendente/);
  assert.match(motivoParaNaoSubir("trialing", "basico") ?? "", /ativas/);
  assert.match(motivoParaNaoSubir("active", null) ?? "", /não é de um plano/);
});

test("centavos do Stripe viram reais", () => {
  assert.equal(centavosEmReais(4523), 45.23);
  assert.equal(centavosEmReais(null), 0);
});

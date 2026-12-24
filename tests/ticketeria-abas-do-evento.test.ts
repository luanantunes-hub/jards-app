import { test } from "node:test";
import assert from "node:assert/strict";
import { abaDoEndereco, abasDoEvento } from "@/lib/ticketeria/abas-do-evento";

// As subabas da página do evento: Sessões, Ingressos, Divulgar, Precificação…

test("quem edita vê as seis abas, na ordem; quem só lê não vê o Divulgar nem a Precificação", () => {
  assert.deepEqual(abasDoEvento(true).map(a => a.rotulo), ["Sessões", "Ingressos", "Página de compra", "Divulgar", "Porta", "Precificação"]);
  assert.deepEqual(abasDoEvento(false).map(a => a.rotulo), ["Sessões", "Ingressos", "Página de compra", "Porta"]);
});

test("a aba vem do endereço, com ou sem o #", () => {
  assert.equal(abaDoEndereco("#ingressos", true), "ingressos");
  assert.equal(abaDoEndereco("precificacao", true), "precificacao");
  assert.equal(abaDoEndereco("#sessoes", false), "sessoes");
});

test("sem endereço, com aba desconhecida ou que a pessoa não pode ver, abre em Sessões", () => {
  assert.equal(abaDoEndereco("", true), "sessoes");
  assert.equal(abaDoEndereco("#qualquer", true), "sessoes");
  assert.equal(abaDoEndereco("#divulgar", false), "sessoes", "o Divulgar é de quem edita");
  assert.equal(abaDoEndereco("#precificacao", false), "sessoes", "quem só lê não cai na Precificação");
});

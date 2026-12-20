import assert from "node:assert/strict";
import test from "node:test";
import { pedeEventoNovo } from "../lib/ticketeria/pede-evento";
import { NADA_EXTRAIDO, emendarEvento } from "../lib/ticketeria/extrair-evento";

// O chat do Início lê (painéis) e cria (o rascunho do evento): a frase que pede um evento não vira painel.

test("reconhece o pedido de evento novo e deixa as perguntas de painel passarem", () => {
  for (const f of ["Cria Hamlet sábado às 20h, R$ 50 com meia", "Novo evento: Hamlet dia 20 às 20h", "quero vender A Gaivota dia 10/01", "Abre a venda do show do Lenine dia 5", "cadastra o Festival de Inverno"]) assert.ok(pedeEventoNovo(f), f);
  for (const f of ["Vendas por canal no mês", "Novos compradores", "quero vender no balcão", "vender pelo Instagram", "Como está Hamlet?", "Compradores novos e os que voltaram", "quanto vendi hoje"]) assert.ok(!pedeEventoNovo(f), f);
});

test("a frase do Início vira rascunho com nome, dia, hora e preço", () => {
  const { rascunho } = emendarEvento(NADA_EXTRAIDO, "Novo evento: Hamlet dia 20/01 às 20h, R$ 50 com meia", [], "2026-12-18");
  assert.equal(rascunho.titulo, "Hamlet");
  assert.deepEqual([rascunho.datas, rascunho.horas, rascunho.preco, rascunho.meia], [["2027-01-20"], ["20:00"], 5000, true]);
});

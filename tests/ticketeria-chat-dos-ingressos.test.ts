import { test } from "node:test";
import assert from "node:assert/strict";
import { entenderNoCatalogo, type ContextoDoCatalogo } from "../lib/ticketeria/chat-dos-ingressos";

const HOJE = "2026-12-18";
const SETORES = [{ id: "pl", nome: "Plateia", arquivado: false }, { id: "ba", nome: "Balcão", arquivado: false }];
const INGRESSOS = [
  { id: "i1", setor_id: "pl", nome: "Inteira", categoria: "inteira" as const, meia_de: null, arquivado: false },
  { id: "m1", setor_id: "pl", nome: "Meia-entrada", categoria: "meia" as const, meia_de: "i1", arquivado: false },
  { id: "c1", setor_id: "ba", nome: "Cortesia", categoria: "cortesia" as const, meia_de: null, arquivado: false },
];
const LOTES = [
  { id: "l1", ingresso_id: "i1", nome: "1º lote", ordem: 0, vendas_inicio: null, vendas_fim: null },
  { id: "l2", ingresso_id: "i1", nome: "2º lote", ordem: 1, vendas_inicio: null, vendas_fim: null },
];
const ctx = (foco: ContextoDoCatalogo["foco"] = null, setores = SETORES): ContextoDoCatalogo => ({ ingressos: INGRESSOS, lotes: LOTES, setores, foco, hoje: HOJE });

test("chat dos ingressos: criar e mudar ingresso", () => {
  assert.deepEqual(entenderNoCatalogo("Ingresso inteira na Plateia, R$ 50, 200 por sessão, com meia", ctx()),
    { tipo: "novo-ingresso", setor: "pl", categoria: "inteira", nome: "Inteira", preco: 5000, quantidade: 200, meia: true, limite: null });
  assert.deepEqual(entenderNoCatalogo("Cortesia no Balcão, 20 por sessão", ctx()),
    { tipo: "novo-ingresso", setor: "ba", categoria: "cortesia", nome: "Cortesia", preco: 0, quantidade: 20, meia: false, limite: null });
  assert.deepEqual(entenderNoCatalogo("Cortesia, 20 por sessão", ctx(null, [SETORES[0]])),
    { tipo: "novo-ingresso", setor: "pl", categoria: "cortesia", nome: "Cortesia", preco: 0, quantidade: 20, meia: false, limite: null });
  assert.deepEqual(entenderNoCatalogo("novo ingresso R$ 40", ctx()), { aviso: "Diga o setor: \"na Plateia\"." });
  assert.deepEqual(entenderNoCatalogo("Novo ingresso na Plateia", ctx()), { aviso: "Diga o preço: \"R$ 50\"." });
  assert.deepEqual(entenderNoCatalogo("sem meia", ctx({ tipo: "ingresso", id: "i1" })), { tipo: "mudar-ingresso", ingresso: "i1", meia: false });
  assert.deepEqual(entenderNoCatalogo("até 4 por pedido", ctx({ tipo: "ingresso", id: "i1" })), { tipo: "mudar-ingresso", ingresso: "i1", limite: 4 });
  assert.deepEqual(entenderNoCatalogo("esconda a cortesia do público", ctx()), { tipo: "mudar-ingresso", ingresso: "c1", publico: false });
  assert.deepEqual(entenderNoCatalogo("Renomeie para Inteira VIP", ctx({ tipo: "ingresso", id: "i1" })), { tipo: "mudar-ingresso", ingresso: "i1", nome: "Inteira VIP" });
  assert.deepEqual(entenderNoCatalogo("apague", ctx({ tipo: "ingresso", id: "c1" })), { tipo: "apagar-ingresso", ingresso: "c1" });
  assert.equal(entenderNoCatalogo("Sessão sábado 20h", ctx()), null);
  assert.equal(entenderNoCatalogo("Publique", ctx()), null);
});

test("chat dos ingressos: lotes", () => {
  assert.deepEqual(entenderNoCatalogo("Lote 3 R$ 70, 100 por sessão", ctx({ tipo: "ingresso", id: "i1" })),
    { tipo: "novo-lote", ingresso: "i1", nome: null, preco: 7000, quantidade: 100, inicio: null, fim: null });
  assert.deepEqual(entenderNoCatalogo("R$ 55", ctx({ tipo: "lote", id: "l2" })), { tipo: "mudar-lote", lote: "l2", preco: 5500 });
  assert.deepEqual(entenderNoCatalogo("150 por sessão, até 20/12 às 23h", ctx({ tipo: "lote", id: "l1" })),
    { tipo: "mudar-lote", lote: "l1", quantidade: 150, fim: { dia: "2026-12-20", hora: "23:00" } });
  assert.deepEqual(entenderNoCatalogo("abre 21/12 às 10h", ctx({ tipo: "lote", id: "l2" })), { tipo: "mudar-lote", lote: "l2", inicio: { dia: "2026-12-21", hora: "10:00" } });
  assert.deepEqual(entenderNoCatalogo("R$ 70 na de 27/12", ctx({ tipo: "lote", id: "l1" })), { tipo: "preco-da-sessao", lote: "l1", dia: "2026-12-27", preco: 7000 });
  assert.deepEqual(entenderNoCatalogo("tire o preço da de 27/12", ctx({ tipo: "lote", id: "l1" })), { tipo: "preco-da-sessao", lote: "l1", dia: "2026-12-27", preco: null });
  assert.deepEqual(entenderNoCatalogo("renomeie para Promocional", ctx({ tipo: "lote", id: "l1" })), { tipo: "mudar-lote", lote: "l1", nome: "Promocional" });
  assert.deepEqual(entenderNoCatalogo("apague", ctx({ tipo: "lote", id: "l2" })), { tipo: "apagar-lote", lote: "l2" });
  assert.deepEqual(entenderNoCatalogo("apague o 2º lote da inteira", ctx()), { tipo: "apagar-lote", lote: "l2" });
});

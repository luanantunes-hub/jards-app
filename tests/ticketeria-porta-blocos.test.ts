import { test } from "node:test";
import assert from "node:assert/strict";
import { DA_PORTA, ehPortaPadrao, lembretesDoIngresso, lerPortaBlocos, MAX_BLOCOS_DA_PORTA } from "@/lib/ticketeria/porta-blocos";
import { DA_PAGINA_DE_COMPRA } from "@/lib/ticketeria/pagina-de-compra";
import { normalizar } from "@/lib/ticketeria/assistente";

test("porta em blocos: nula vira a de sempre; sempre um leitor, no máximo uma lista de entradas", () => {
  assert.deepEqual(lerPortaBlocos(null), [{ tipo: "conferir" }, { tipo: "recentes" }]);
  assert.ok(ehPortaPadrao(lerPortaBlocos(undefined)));
  const semLeitor = lerPortaBlocos([{ tipo: "aviso", texto: "Portas abrem às 19h30" }]);
  assert.deepEqual(semLeitor.map(b => b.tipo), ["conferir", "aviso"], "sem leitor, ele entra no começo");
  const repetidos = lerPortaBlocos([{ tipo: "recentes" }, { tipo: "conferir" }, { tipo: "recentes" }, { tipo: "conferir" }]);
  assert.deepEqual(repetidos.map(b => b.tipo), ["recentes", "conferir"]);
  assert.ok(!ehPortaPadrao(repetidos), "a ordem trocada já não é a de sempre");
});

test("porta em blocos: só passa o que está preenchido; o limite nunca corta o leitor", () => {
  const blocos = lerPortaBlocos([
    { tipo: "lembrete", ingresso: "Meia", texto: "Peça o documento da meia-entrada" },
    { tipo: "lembrete", ingresso: "", texto: "sem ingresso" },
    { tipo: "checklist", titulo: "Antes de abrir", itens: ["Celular carregado", "  ", 3, "Internet funcionando"] },
    { tipo: "aviso", texto: "  " },
    { tipo: "outro" },
  ]);
  assert.deepEqual(blocos.map(b => b.tipo), ["conferir", "lembrete", "checklist"]);
  const lista = blocos[2];
  assert.ok(lista.tipo === "checklist" && lista.itens.length === 2);
  const muitos = lerPortaBlocos(Array.from({ length: 30 }, (_, i) => ({ tipo: "aviso", texto: `Aviso ${i}` })));
  assert.equal(muitos.length, MAX_BLOCOS_DA_PORTA);
  assert.equal(muitos.filter(b => b.tipo === "conferir").length, 1);
});

test("porta em blocos: o lembrete aparece só para o ingresso dele", () => {
  const blocos = lerPortaBlocos([{ tipo: "lembrete", ingresso: "Meia", texto: "Peça o documento" }, { tipo: "lembrete", ingresso: "Cortesia", texto: "Confira o nome na lista" }]);
  assert.deepEqual(lembretesDoIngresso(blocos, "Meia"), ["Peça o documento"]);
  assert.deepEqual(lembretesDoIngresso(blocos, "Meia · Plateia"), ["Peça o documento"]);
  assert.deepEqual(lembretesDoIngresso(blocos, "Inteira"), []);
  assert.deepEqual(lembretesDoIngresso(blocos, "Semiárido"), [], "parte de palavra não conta");
  assert.deepEqual(lembretesDoIngresso(blocos, "cortesia"), ["Confira o nome na lista"]);
});

test("porta em blocos: o chat do evento reconhece pedidos da porta", () => {
  for (const f of ["Monte a porta", "Lembra a equipe de pedir o documento da meia", "Aviso: portas abrem às 19h30", "Põe um lembrete para a cortesia", "checklist antes de abrir", "melhora o check-in"]) {
    assert.ok(DA_PORTA.test(normalizar(f)), f);
  }
  for (const f of ["Sessão sábado 20h", "Meia R$ 25", "Monte a página de compra"]) {
    assert.ok(!DA_PORTA.test(normalizar(f)), f);
  }
  assert.ok(DA_PAGINA_DE_COMPRA.test(normalizar("Monte a página de compra")));
});

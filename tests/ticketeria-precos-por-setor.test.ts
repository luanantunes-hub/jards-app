import assert from "node:assert/strict";
import test from "node:test";
import type { IngressoPronto } from "@/lib/ticketeria/costume-da-casa";
import { SEM_AJUSTE, ajustarPrecos, faixaDePreco, linhasDePreco, mesmoPreco, passoDoPreco, precoAceito } from "@/lib/ticketeria/precos-por-setor";

// Luan, 24/12/2026: escolher o preço tem de ser "mais compreensível, mais simples, mais gostoso de usar".
const SETORES = [{ id: "p", nome: "Plateia", lugares: 200 }, { id: "b", nome: "Balcão", lugares: 80 }];
const lote = (preco_centavos: number, quantidade: number, vendas_fim: string | null = null) => ({ de: "x", nome: "1º lote", preco_centavos, quantidade, vendas_inicio: null, vendas_fim });
const ing = (setor_id: string, lotes: IngressoPronto["lotes"], x: Partial<IngressoPronto> = {}): IngressoPronto => ({ setor_id, nome: "Inteira", categoria: "inteira", limite_por_pedido: 6, publico: true, meia: "Meia-entrada", lotes, ...x });
const BASE = [ing("p", [lote(6000, 100, "2027-01-01T00:00:00Z"), lote(8000, 100, "2027-01-10T00:00:00Z")]), ing("p", [lote(0, 10)], { nome: "Cortesia", categoria: "cortesia", publico: false, meia: null }), ing("b", [lote(9000, 80)], { meia: null })];

test("sem mexer, vai exatamente o que a casa cobrou, com os lotes; dizer o mesmo preço também não muda nada", () => {
  assert.deepEqual(ajustarPrecos(SETORES, BASE, SEM_AJUSTE), { prontos: BASE, faltam: [] });
  assert.deepEqual(ajustarPrecos(SETORES, BASE, { precos: { p: 6000 } }).prontos, BASE);
  assert.deepEqual(linhasDePreco(SETORES, BASE).map(l => [l.nome, l.preco, l.depois]), [["Plateia", 6000, [8000]], ["Balcão", 9000, []]]);
});

test("trocar um preço vale para a venda toda daquele setor, e só dele", () => {
  const { prontos } = ajustarPrecos(SETORES, BASE, { precos: { p: 7000 } }), plateia = prontos.find(p => p.setor_id === "p" && p.categoria === "inteira")!;
  assert.deepEqual(plateia.lotes.map(l => [l.preco_centavos, l.quantidade, l.vendas_fim]), [[7000, 200, "2027-01-10T00:00:00Z"]]);
  assert.equal(plateia.limite_por_pedido, 6);
  assert.ok(prontos.some(p => p.categoria === "cortesia"), "a cortesia continua");
  assert.equal(prontos.find(p => p.setor_id === "b"), BASE[2]);
});

test("zero é entrada gratuita, sem meia; e volta a ser inteira quando ganha preço", () => {
  const gratis = ajustarPrecos(SETORES, BASE, { precos: { b: 0 }, meia: true }).prontos.find(p => p.setor_id === "b")!;
  assert.deepEqual([gratis.categoria, gratis.meia, gratis.lotes[0].preco_centavos, gratis.lotes[0].quantidade], ["gratuito", null, 0, 80]);
  assert.equal(ajustarPrecos([SETORES[1]], [gratis], { precos: { b: 4000 } }).prontos[0].categoria, "inteira");
});

test("casa nova: nada chutado; o setor sem preço fica em falta, e o que ganhou preço já nasce com meia", () => {
  assert.deepEqual(ajustarPrecos(SETORES, [], SEM_AJUSTE), { prontos: [], faltam: SETORES });
  const { prontos, faltam } = ajustarPrecos(SETORES, [], { precos: { p: 5000 } });
  assert.deepEqual([prontos.length, prontos[0].meia, prontos[0].lotes[0].quantidade, faltam.map(s => s.nome)], [1, "Meia-entrada", 200, ["Balcão"]]);
});

test("a meia liga e desliga para todos os que se pagam", () => {
  assert.deepEqual(ajustarPrecos(SETORES, BASE, { precos: {}, meia: true }).prontos.map(p => p.meia), ["Meia-entrada", null, "Meia-entrada"]);
  assert.ok(ajustarPrecos(SETORES, BASE, { precos: {}, meia: false }).prontos.every(p => p.meia === null));
});

test("preços iguais cabem numa linha só; com valores ou lotes diferentes, não", () => {
  const linhas = (b: IngressoPronto[]) => mesmoPreco(linhasDePreco(SETORES, b));
  assert.equal(linhas([]), true);
  assert.equal(linhas([ing("p", [lote(5000, 200)]), ing("b", [lote(5000, 80)])]), true);
  assert.equal(linhas([ing("p", [lote(5000, 100), lote(6000, 100)]), ing("b", [lote(5000, 80)])]), false);
  assert.equal(mesmoPreco(linhasDePreco([SETORES[0]], [])), false);
  assert.equal(faixaDePreco(BASE), "R$\u00a060 a R$\u00a090".replace(/\u00a0/g, faixaDePreco(BASE).includes("\u00a0") ? "\u00a0" : " "));
});

test("o mais e menos anda em valores redondos, chega ao grátis e nunca passa do que o banco aceita", () => {
  assert.deepEqual([passoDoPreco(6000, 1), passoDoPreco(6000, -1), passoDoPreco(3250, 1), passoDoPreco(3250, -1)], [6500, 5500, 3500, 3000]);
  assert.deepEqual([passoDoPreco(10_000, 1), passoDoPreco(10_000, -1), passoDoPreco(50_000, 1), passoDoPreco(50_000, -1)], [11_000, 9500, 55_000, 49_000]);
  assert.deepEqual([passoDoPreco(500, -1), passoDoPreco(0, 1), passoDoPreco(null, 1), passoDoPreco(10_000_000, 1)], [0, 500, 1000, 10_000_000]);
  for (let c = 0; c < 200_000; c = passoDoPreco(c, 1)) assert.ok(precoAceito(c), String(c));
  assert.equal(precoAceito(30), false);
});

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PolvoCarregando, TelaCarregando } from "../components/ticketeria/PolvoCarregando";
import { espinha, QUADROS, quadrosDoTentaculo, TENTACULOS, TENTACULOS_PEQUENOS } from "../lib/ticketeria/polvo";

const CONJUNTOS = [["grandes", TENTACULOS], ["pequenos", TENTACULOS_PEQUENOS]] as const;

test("polvo: a volta fecha sem salto e todos os quadros têm a mesma forma (senão o SVG pula em vez de se mover)", () => {
  for (const [nome, lista] of CONJUNTOS) for (const t of lista) {
    const { contorno, ventosas } = quadrosDoTentaculo(t);
    for (const quadros of [contorno, ventosas]) {
      assert.equal(quadros.length, QUADROS + 1);
      assert.equal(quadros[0], quadros[QUADROS], nome);
      assert.equal(new Set(quadros.map(q => q.replace(/-?[\d.]+/g, "").replace(/\s+/g, " "))).size, 1, nome);
      assert.doesNotMatch(quadros.join(""), /NaN|Infinity/);
    }
  }
});

test("polvo: os tentáculos guardam distância uns dos outros a volta inteira e cabem no desenho", () => {
  for (const [nome, lista] of CONJUNTOS) for (let q = 0; q < 48; q++) {
    const linhas = lista.map(t => espinha(t, q / 48));
    for (const p of linhas.flat()) {
      assert.ok(p.x - p.largura > -6 && p.x + p.largura < 126, `${nome}: saiu pelo lado`);
      assert.ok(p.y - p.largura > 0, `${nome}: saiu por cima`);
    }
    for (let i = 1; i < linhas.length; i++) for (const a of linhas[i - 1]) for (const b of linhas[i])
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > a.largura + b.largura + 4, `${nome}: ${i} ficou perto demais do vizinho`);
  }
});

test("polvo: a onda corre para a ponta; a base não sai do lugar", () => {
  const t = TENTACULOS[2];
  const quanto = (i: number) => { const xs = Array.from({ length: 24 }, (_, q) => espinha(t, q / 24).at(i)!.x); return Math.max(...xs) - Math.min(...xs); };
  assert.equal(quanto(0), 0);
  assert.ok(quanto(20) < quanto(45) && quanto(45) < quanto(75));
});

test("polvo: ventosas menores perto da ponta; no botão pequeno, três tentáculos sem ventosas", () => {
  const raios = [...quadrosDoTentaculo(TENTACULOS[2]).ventosas[0].matchAll(/A([\d.]+) /g)].map(m => Number(m[1])).filter((_, i) => i % 2 === 0);
  assert.equal(raios.length, 4);
  assert.deepEqual(raios, [...raios].sort((a, b) => b - a));
  const conta = (tamanho: number) => (renderToStaticMarkup(createElement(PolvoCarregando, { tamanho })).match(/<animate /g) ?? []).length;
  assert.equal(conta(72), 10);
  assert.equal(conta(24), 3);
});

test("polvo: anuncia o carregamento, cala quando é enfeite, não repete o nome do degradê e para para quem pede menos movimento", () => {
  assert.match(renderToStaticMarkup(createElement(TelaCarregando, {})), /role="status" aria-label="Carregando"/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(PolvoCarregando, { enfeite: true })), /role="status"/);
  const dois = renderToStaticMarkup(createElement("div", null, createElement(PolvoCarregando, {}), createElement(PolvoCarregando, {})));
  const nomes = [...dois.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(nomes).size, nomes.length);
  assert.match(readFileSync("app/globals.css", "utf8"), /prefers-reduced-motion: reduce\) \{\s*\.polvo-movendo \{ display: none; \}\s*\.polvo-parado \{ display: inline; \}/);
});

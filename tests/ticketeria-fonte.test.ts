import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// A Satoshi é a fonte do Jards inteiro, Ticketeria incluída (decisão do dono, 09/12/2026); a Plus Jakarta Sans leve de 20/11/2026 saiu.
const LAYOUTS = [
  "app/(dashboard)/ingressos/layout.tsx",
  "app/comprar/layout.tsx",
  "app/pedido/layout.tsx",
  "app/termos-de-compra/layout.tsx",
];

test("o painel e as páginas públicas da Ticketeria usam a classe da fonte própria", async () => {
  for (const arquivo of LAYOUTS) {
    const texto = await readFile(arquivo, "utf8");
    assert.match(texto, /CLASSE_FONTE_TICKETERIA/, arquivo);
  }
});

test("a Ticketeria não tem fonte própria: usa a Satoshi do resto do Jards", async () => {
  const fonte = await readFile("lib/ticketeria/fonte.ts", "utf8");
  assert.doesNotMatch(fonte, /Plus_Jakarta|next\/font/);
  const css = await readFile("app/globals.css", "utf8");
  assert.doesNotMatch(css, /font-jakarta|Valley Sans|fonts\.googleapis\.com\/css2\?family=Valley/);
  assert.doesNotMatch(css, /\.fonte-ticketeria \.font-(normal|medium|semibold|bold) \{/);
});

test("o app inteiro, as páginas públicas de proposta e o site usam a Satoshi", async () => {
  const layout = await readFile("app/layout.tsx", "utf8");
  assert.match(layout, /--font-satoshi/);
  assert.match(layout, /Satoshi-Regular\.woff2/);
  assert.match(layout, /fontFamily: "var\(--font-satoshi\)/);
  const css = await readFile("app/globals.css", "utf8");
  assert.match(css, /font-family: var\(--font-satoshi\), system-ui, sans-serif;\n  -webkit-font-smoothing/);
  const proposta = await readFile("app/p/[slug]/layout.tsx", "utf8");
  assert.match(proposta, /--font-satoshi/);
  for (const pagina of ["landing", "precos", "crm", "incentivadores", "prestacao-de-contas"]) {
    const html = await readFile(`public/${pagina}.html`, "utf8");
    assert.match(html, /font-family:'Satoshi'; src:url\('[^']*assets\/fontes\/satoshi-400\.woff2'\)/, pagina);
    assert.doesNotMatch(html, /Google Sans/, pagina);
  }
});

test("a Google Sans fica só como fonte do russo, sem pré-carga, e a Satoshi é a que vem na frente nos outros idiomas", async () => {
  const layout = await readFile("app/layout.tsx", "utf8");
  assert.match(layout, /preload: false/);
  const css = await readFile("app/globals.css", "utf8");
  assert.match(css, /\.fonte-ticketeria:lang\(ru\)[^{]*\{ font-family: var\(--font-google-sans\), var\(--font-satoshi\)/);
  assert.match(css, /\.fonte-ticketeria:lang\(ar\)[^{]*\{ font-family: var\(--font-noto-ar\), var\(--font-satoshi\)/);
});

test("os arquivos da Satoshi existem (app e site)", async () => {
  for (const arquivo of ["app/fonts/Satoshi-Regular.woff2", "app/fonts/Satoshi-Medium.woff2", "app/fonts/Satoshi-Bold.woff2", "public/assets/fontes/satoshi-400.woff2", "public/assets/fontes/satoshi-500.woff2", "public/assets/fontes/satoshi-700.woff2"]) {
    assert.ok((await readFile(arquivo)).byteLength > 10_000, arquivo);
  }
});

test("na Ticketeria todo rounded do painel vira 12px: o layout põe a classe no body e o CSS a usa", async () => {
  const css = await readFile("app/globals.css", "utf8");
  assert.match(css, /body\.cantos-ticketeria \.rounded \{ border-radius: 0\.75rem; \}/);
  const layout = await readFile("app/(dashboard)/layout.tsx", "utf8");
  assert.match(layout, /classList\.toggle\("cantos-ticketeria", menuFixoAberto\)/);
  assert.match(layout, /classList\.remove\("cantos-ticketeria"\)/);
});

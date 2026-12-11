import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { PRECOS_ANTERIORES } from "../supabase/functions/_shared/precos-anteriores";
import { PRECO_MENSAL } from "../lib/origem-cadastro";

const raiz = path.resolve(__dirname, "..");
const ler = (arquivo: string) => readFile(path.join(raiz, arquivo), "utf8");

test("quem assinou o Starter a R$ 62,90 continua reconhecido pelos dois webhooks", async () => {
  assert.deepEqual(PRECOS_ANTERIORES.price_1RjVQUDvVxLOUZ9gZIsJxk5i, { plano: "basico", valor: 62.9 });
  const [rota, funcao] = await Promise.all([
    ler("app/api/stripe/webhook/route.ts"),
    ler("supabase/functions/stripe-webhook/index.ts"),
  ]);
  // Sem isso, a renovação de quem paga o preço antigo falharia e o mês não creditaria os créditos.
  assert.match(rota, /\.\.\.Object\.fromEntries\(Object\.entries\(PRECOS_ANTERIORES\)\.map\(\(\[priceId, \{ plano \}\]\) => \[priceId, plano\]\)\),/);
  assert.match(rota, /\[process\.env\.STRIPE_PRICE_BASICO \?\? ""\]: +"basico",/);
  assert.match(funcao, /return PRECOS_ANTERIORES\[priceId\]\?\.plano \?\? null;/);
});

test("o Starter custa R$ 72,90 para quem assina agora, em todo lugar que mostra o preço", async () => {
  assert.equal(PRECO_MENSAL.basico, 72.9);
  const lugares = [
    "app/(dashboard)/meu-plano/page.tsx",
    "public/precos.html",
    "public/landing.html",
    "public/incentivadores.html",
    "supabase/functions/suporte-assistente/guia.ts",
  ];
  for (const arquivo of lugares) {
    const texto = await ler(arquivo);
    assert.match(texto, /72,90/, `${arquivo} mostra R$ 72,90`);
    // R$ 62,90 só aparece no guia, sobre quem já assinava.
    if (!arquivo.endsWith("guia.ts")) assert.doesNotMatch(texto, /62,90/, `${arquivo} ainda mostra R$ 62,90`);
  }
  assert.match(await ler("supabase/functions/suporte-assistente/guia.ts"), /Quem já assinava o Starter antes do aumento segue pagando R\$ 62,90/);
});

test("em Meu plano, quem paga o preço antigo vê o valor que paga", async () => {
  const meuPlano = await ler("app/(dashboard)/meu-plano/page.tsx");
  assert.match(meuPlano, /const precoDeQuemPaga = ehPagador && profile\?\.stripe_price_id \? PRECOS_ANTERIORES\[profile\.stripe_price_id\] : undefined;/);
  assert.match(meuPlano, /const precoAntigo = isAtual && precoDeQuemPaga\?\.plano === plan\.key \? precoDeQuemPaga\.valor : null;/);
  assert.match(meuPlano, /\{precoAntigo !== null \? reais\(precoAntigo\) : plan\.preco\}/);
  assert.match(meuPlano, /Seu preço de quando assinou, mantido enquanto a assinatura estiver ativa\./);
});

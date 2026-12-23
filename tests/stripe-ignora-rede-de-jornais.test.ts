import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ehDaRedeDeJornais } from "../supabase/functions/_shared/outros-produtos-stripe";

test("reconhece assinatura ou pagamento da rede de jornais pelo metadata.edicao", () => {
  assert.equal(ehDaRedeDeJornais({ metadata: { edicao: "madrinha", assinatura_id: "x" } }), true);
  assert.equal(ehDaRedeDeJornais({ metadata: { user_id: "u1" } }), false);
  assert.equal(ehDaRedeDeJornais({ metadata: { edicao: "  " } }), false);
  assert.equal(ehDaRedeDeJornais({ metadata: null }), false);
  assert.equal(ehDaRedeDeJornais(null), false);
});

test("a função stripe-webhook e a rota do app ignoram (200) os eventos da rede antes de gravar qualquer coisa", () => {
  for (const arquivo of ["supabase/functions/stripe-webhook/index.ts", "app/api/stripe/webhook/route.ts"]) {
    const fonte = readFileSync(join(process.cwd(), arquivo), "utf8");
    // eventos de assinatura: checados logo no começo
    assert.match(fonte, /startsWith\("customer\.subscription\."\) && ehDaRedeDeJornais\(/, arquivo);
    // faturas paga e com falha: checadas logo depois de ler a assinatura, antes do plano e do banco
    const faturas = fonte.match(/subscriptions\.retrieve\(subscriptionId\);\n\s+if \(ehDaRedeDeJornais\(subscription\)\) return ignorarRedeDeJornais\(event\);/g) ?? [];
    assert.equal(faturas.length, 2, arquivo);
  }
});

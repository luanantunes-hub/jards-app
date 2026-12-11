import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const ler = (arquivo: string) => readFile(path.join(root, arquivo), "utf8");

test("a sessão embutida nasce depois das mesmas checagens e com os dados do checkout por redirecionamento", async () => {
  const rota = await ler("app/api/stripe/checkout/route.ts");
  const desvio = rota.indexOf("if (embutido) return checkoutEmbutido(");
  assert.ok(desvio > 0, "a rota desvia para o checkout embutido");

  // Quem já assina, quem não administra e a organização errada continuam barrados antes.
  for (const regra of [
    "Você já tem uma assinatura.",
    "Quem administra a organização assina o plano.",
    "A organização já tem uma assinatura ativa.",
    "Esta assinatura seria cobrada em outra organização sua.",
  ]) {
    const posicao = rota.indexOf(regra);
    assert.ok(posicao > 0 && posicao < desvio, `"${regra}" vem antes do desvio`);
  }
  // A volta é a mesma tela que confere a compra.
  assert.ok(rota.indexOf("const success_url = ") < desvio);
  assert.match(rota, /checkoutEmbutido\(user, price_id, success_url\)/);

  const funcao = rota.slice(rota.indexOf("async function checkoutEmbutido"));
  assert.match(funcao, /ui_mode: "embedded_page"/);
  assert.match(funcao, /return_url,/);
  assert.doesNotMatch(funcao, /success_url|cancel_url/);
  assert.match(funcao, /mode: "subscription"/);
  assert.match(funcao, /locale: "pt-BR"/);
  assert.match(funcao, /subscription_data: \{ metadata: \{ user_id: user\.id \}, billing_mode: \{ type: "classic" \} \}/);
  assert.match(funcao, /metadata: \{ user_id: user\.id \},/);
  assert.match(funcao, /branding_settings: MARCA_DO_CHECKOUT/);
  assert.match(funcao, /StripeInvalidRequestError/);
  assert.match(funcao, /stripe_customer_id: customerId/);
  assert.match(funcao, /NextResponse\.json\(\{ client_secret: sessao\.client_secret \}\)/);
});

test("Meu plano abre o Pro dentro do Jards e mantém os outros planos na página da Stripe", async () => {
  const pagina = await ler("app/(dashboard)/meu-plano/page.tsx");

  assert.match(pagina, /if \(plano === "profissional"\) setCheckoutDoPro\(true\);\s*else void abrirNaStripe\(plano\);/);
  assert.match(pagina, /JSON\.stringify\(\{ plano: "profissional", organization_id: organizationId, embutido: true \}\)/);
  assert.match(pagina, /window\.location\.assign\(json\.url\)/);
  assert.match(pagina, /<CheckoutEmbutidoModal[\s\S]*?titulo="Assinar o Pro"[\s\S]*?pedirSessao=\{sessaoDoPro\}/);
  // A página da Stripe fica como alternativa quando o formulário não carrega.
  assert.match(pagina, /onAbrirNaStripe=\{\(\) => \{\s*setCheckoutDoPro\(false\);\s*void abrirNaStripe\("profissional"\);/);
  // Regras que barram a assinatura viram mensagem, sem oferecer a outra página.
  assert.match(pagina, /res\.status === 401 \|\| res\.status === 403 \|\| res\.status === 409\) throw new ErroDoPedido/);
});

test("o modal monta o checkout da Stripe, desmonta ao fechar e oferece a página da Stripe", async () => {
  const modal = await ler("components/modals/CheckoutEmbutidoModal.tsx");

  assert.match(modal, /loadStripe\(chave\)/);
  assert.match(modal, /process\.env\.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY/);
  assert.match(modal, /stripe\.createEmbeddedCheckoutPage\(\{\s*clientSecret,/);
  assert.match(modal, /checkout\.mount\(caixa\.current\)/);
  assert.match(modal, /checkout\?\.destroy\(\)/);
  assert.match(modal, /sessao\.current \?\?= pedirSessao\(\)/);
  assert.match(modal, /Abrir na página da Stripe/);
  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
});

test("a CSP libera o checkout embutido da Stripe", async () => {
  const config = await ler("next.config.ts");
  const diretiva = (nome: string) => {
    const linha = config.split("\n").find((l) => l.trimStart().match(new RegExp(`^["\`]${nome} `)));
    assert.ok(linha, `diretiva ${nome} encontrada`);
    return linha;
  };

  for (const dominio of ["https://js.stripe.com", "https://*.js.stripe.com", "https://checkout.stripe.com"]) {
    assert.ok(diretiva("script-src").includes(` ${dominio} `), `script-src com ${dominio}`);
    assert.ok(diretiva("frame-src").includes(` ${dominio} `), `frame-src com ${dominio}`);
  }
  for (const dominio of ["https://api.stripe.com", "https://checkout.stripe.com"]) {
    assert.ok(diretiva("connect-src").includes(` ${dominio} `), `connect-src com ${dominio}`);
  }
});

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
  // A marca de sempre, com o quadro da Stripe em branco e o botão no roxo noite do app.
  assert.match(rota, /const MARCA_DO_EMBUTIDO = \{ \.\.\.MARCA_DO_CHECKOUT, background_color: "#FFFFFF", button_color: "#1C0E33" \} as const;/);
  assert.match(funcao, /branding_settings: MARCA_DO_EMBUTIDO/);
  assert.match(funcao, /StripeInvalidRequestError/);
  assert.match(funcao, /stripe_customer_id: customerId/);
  assert.match(funcao, /NextResponse\.json\(\{ client_secret: sessao\.client_secret \}\)/);
});

test("os botões de upgrade levam direto ao checkout do Pro", async () => {
  const [layout, config, meuPlano] = await Promise.all([
    ler("app/(dashboard)/layout.tsx"),
    ler("next.config.ts"),
    ler("app/(dashboard)/meu-plano/page.tsx"),
  ]);

  // "Fazer upgrade" da barra lateral.
  const botao = layout.slice(layout.indexOf("function BotaoUpgrade"), layout.indexOf("// ─── Layout"));
  assert.match(botao, /href="\/meu-plano\/assinar"/);
  // Os avisos que mandam para /meu-plano?acao=assinar (comparativo, contatos, Claude/ChatGPT).
  assert.match(config, /source: "\/meu-plano",\s*has: \[\{ type: "query", key: "acao", value: "assinar" \}\],\s*destination: "\/meu-plano\/assinar",\s*permanent: false,/);
  // Em Meu plano, cada plano abre o checkout dele; o modal saiu.
  assert.match(meuPlano, /router\.push\(plano === "basico" \? "\/meu-plano\/assinar\?plano=basico" : "\/meu-plano\/assinar"\)/);
  assert.doesNotMatch(meuPlano, /CheckoutEmbutidoModal|embutido: true/);
});

test("a página do checkout abre o Pro, volta para os planos e só pede a sessão com a organização", async () => {
  const pagina = await ler("app/(dashboard)/meu-plano/assinar/page.tsx");

  assert.match(pagina, /href="\/meu-plano#planos"[\s\S]*?Voltar para os planos/);
  assert.match(pagina, /const plano: PlanoPago = params\.get\("plano"\) === "basico" \? "basico" : "profissional";/);
  assert.match(pagina, /\{ plano, organization_id: organizationId, embutido: true \}/);
  assert.match(pagina, /\{organizationId \? \(\s*<CheckoutEmbutido/);
  assert.match(pagina, /pedirSessao=\{\(\) => sessaoEmbutida\(plano, organizationId\)\}/);
  // A página da Stripe fica como alternativa quando o formulário não carrega.
  assert.match(pagina, /abrirNaStripe=\{\(\) => irParaPaginaDaStripe\(plano, organizationId\)\}/);
  assert.match(pagina, /window\.location\.assign\(json\.url\)/);
  // Regras que barram a assinatura viram mensagem, sem oferecer a outra página.
  assert.match(pagina, /res\.status === 401 \|\| res\.status === 403 \|\| res\.status === 409\) throw new ErroDoPedido/);
});

test("a coluna do checkout mostra os dois planos, troca de plano sem sair e diz o que ele libera", async () => {
  const [pagina, meuPlano] = await Promise.all([
    ler("app/(dashboard)/meu-plano/assinar/page.tsx"),
    ler("app/(dashboard)/meu-plano/page.tsx"),
  ]);

  // Escolher o plano aqui mesmo: o endereço muda e o pagamento reabre no outro plano.
  assert.match(pagina, /type="radio"[\s\S]*?onChange=\{\(\) => escolher\(chave\)\}/);
  assert.match(pagina, /router\.replace\(proximo === "basico" \? `\$\{pathname\}\?plano=basico` : pathname, \{ scroll: false \}\)/);
  assert.match(pagina, /key=\{`\$\{plano\}:\$\{organizationId\}`\}/);
  assert.match(pagina, /reais\(PRECO_MENSAL\[chave\]\)/);

  // Nome, créditos e frase de cada plano são os de Meu plano.
  for (const [nome, creditos, para] of [["Starter", 100, "Para captar sem os limites do Gratuito."], ["Pro", 200, "Para equipes que abrem muitas empresas."]] as const) {
    assert.ok(pagina.includes(`{ nome: "${nome}", creditos: ${creditos}, para: "${para}" }`), `${nome} na página do checkout`);
    assert.ok(meuPlano.includes(`label: "${nome}"`) && meuPlano.includes(`para: "${para}"`), `${nome} em Meu plano`);
    assert.ok(meuPlano.includes(`"${creditos} créditos a cada mês pago"`), `${creditos} créditos em Meu plano`);
  }
  // O preço da coluna (PRECO_MENSAL) é o mesmo dos cartões de Meu plano.
  const { PRECO_MENSAL } = await import("../lib/origem-cadastro");
  const valor = (reais: number) => reais.toLocaleString("pt-BR", { minimumFractionDigits: 2 });
  assert.ok(meuPlano.includes(`preco: "R$ ${valor(PRECO_MENSAL.basico)}"`), "preço do Starter igual em Meu plano");
  assert.ok(meuPlano.includes(`preco: "R$ ${valor(PRECO_MENSAL.profissional)}"`), "preço do Pro igual em Meu plano");

  assert.match(pagina, /O que você libera/);
  assert.match(pagina, /Cancele quando quiser/);
  // Numa coluna (celular): o plano, depois o pagamento e, por último, o que ele libera.
  const plano = pagina.indexOf('aria-labelledby="plano-escolhido"');
  const pagamento = pagina.indexOf('aria-label="Pagamento"');
  const libera = pagina.indexOf('aria-label="O que o plano libera"');
  assert.ok(plano > 0 && plano < pagamento && pagamento < libera);
});

test("o checkout embutido monta o formulário da Stripe, desmonta ao sair e oferece a página da Stripe", async () => {
  const componente = await ler("components/assinatura/CheckoutEmbutido.tsx");

  assert.match(componente, /loadStripe\(chave\)/);
  assert.match(componente, /process\.env\.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY/);
  assert.match(componente, /stripe\.createEmbeddedCheckoutPage\(\{\s*clientSecret,/);
  assert.match(componente, /checkout\.mount\(caixa\.current\)/);
  assert.match(componente, /checkout\?\.destroy\(\)/);
  assert.match(componente, /sessao\.current \?\?= pedirSessao\(\)/);
  assert.match(componente, /Abrir na página da Stripe/);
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

import { test } from "node:test";
import assert from "node:assert/strict";
import { chamadasDoEvento, chaveDoConsentimento, extrairPixel, frasesDosPixels, lerPixels, pixelValido, pixelsDoFormulario, temPixels } from "../lib/ticketeria/pixels";

// O que as redes entregam para colar no site, do jeito que o produtor copia.
const TRECHO_META = `<!-- Meta Pixel Code -->
<script>
!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '1234567890123456');
fbq('track', 'PageView');
</script>
<noscript><img height="1" width="1" style="display:none"
src="https://www.facebook.com/tr?id=1234567890123456&ev=PageView&noscript=1"/></noscript>`;

const TRECHO_TIKTOK = `<script>
!function (w, d, t) {
  w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];
  ttq.load('CQ1ABCDE2FGHIJ3KLMNO');
  ttq.page();
}(window, document, 'ttq');
</script>`;

const TRECHO_GA4 = `<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-7XK2P9QZ1L"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-7XK2P9QZ1L');
</script>`;

const TRECHO_GTM = `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-W4BCD7K');</script>`;

test("pixels: tira o código do trecho inteiro que cada rede entrega", () => {
  assert.equal(extrairPixel("meta", TRECHO_META), "1234567890123456");
  assert.equal(extrairPixel("tiktok", TRECHO_TIKTOK), "CQ1ABCDE2FGHIJ3KLMNO");
  assert.equal(extrairPixel("google", TRECHO_GA4), "G-7XK2P9QZ1L");
  assert.equal(extrairPixel("google", TRECHO_GTM), "GTM-W4BCD7K");
});

test("pixels: aceita o código sozinho, com espaços ou em minúsculas", () => {
  assert.equal(extrairPixel("meta", " 1234 5678 9012 345 "), "123456789012345");
  assert.equal(extrairPixel("tiktok", "cq1abcde2fghij3klmno"), "CQ1ABCDE2FGHIJ3KLMNO");
  assert.equal(extrairPixel("google", "g-7xk2p9qz1l"), "G-7XK2P9QZ1L");
  assert.equal(extrairPixel("google", "AW-123456789"), "AW-123456789");
});

test("pixels: recusa o que não é código da rede (nada de texto livre nos scripts)", () => {
  assert.equal(extrairPixel("meta", "meu pixel"), null);
  assert.equal(extrairPixel("meta", "12345"), null);
  assert.equal(extrairPixel("meta", "123456789012345');alert(1);//"), null);
  assert.equal(extrairPixel("tiktok", "CQ1A-<script>"), null);
  assert.equal(extrairPixel("google", "UA-12345-1"), null);
  assert.equal(extrairPixel("google", "https://exemplo.com"), null);
  assert.equal(extrairPixel("meta", ""), null);
});

test("pixels: a folha grava só o que foi preenchido e explica o campo errado", () => {
  assert.deepEqual(pixelsDoFormulario({ meta: TRECHO_META, tiktok: "", google: "  " }), { ok: true, pixels: { meta: "1234567890123456" } });
  assert.deepEqual(pixelsDoFormulario({}), { ok: true, pixels: {} });
  const errado = pixelsDoFormulario({ meta: "1234567890123456", tiktok: "não sei" });
  assert.equal(errado.ok, false);
  assert.match(!errado.ok ? errado.erro : "", /TikTok/);
});

test("pixels: a leitura do banco ignora o que estiver fora do formato", () => {
  assert.deepEqual(lerPixels({ meta: "1234567890123456", tiktok: "x", outro: "y" }), { meta: "1234567890123456" });
  assert.deepEqual(lerPixels(null), {});
  assert.deepEqual(lerPixels(["G-ABC12345"]), {});
  assert.equal(temPixels({}), false);
  assert.equal(temPixels({ google: "G-ABC12345" }), true);
  assert.equal(pixelValido("google", "GTM-W4BCD7K"), true);
});

test("pixels: a frase do cartão diz quais redes estão ligadas", () => {
  assert.match(frasesDosPixels({}), /Nenhum pixel ligado/);
  assert.equal(frasesDosPixels({ meta: "1234567890123456" }), "Meta recebe cada visita, início de compra e venda paga.");
  assert.equal(frasesDosPixels({ meta: "1234567890123456", tiktok: "CQ1ABCDE2FGHIJ3KLMNO", google: "G-7XK2P9QZ1L" }), "Meta, TikTok e Google recebem cada visita, início de compra e venda paga.");
});

test("pixels: a venda paga vai para cada rede com o nome dela, o valor em reais e o pedido", () => {
  const pixels = { meta: "1234567890123456", tiktok: "CQ1ABCDE2FGHIJ3KLMNO", google: "G-7XK2P9QZ1L" };
  const chamadas = chamadasDoEvento(pixels, { tipo: "compra", evento: "Macbeth", valorCentavos: 12990, quantidade: 2, pedido: "p-1" });
  assert.deepEqual(chamadas.map(c => [c.rede, c.nome]), [["meta", "Purchase"], ["tiktok", "CompletePayment"], ["google", "purchase"]]);
  assert.deepEqual(chamadas[0], { rede: "meta", nome: "Purchase", dados: { content_name: "Macbeth", content_type: "product", value: 129.9, currency: "BRL", num_items: 2 }, id: "p-1" });
  assert.equal(chamadas[1].id, "p-1");
  assert.deepEqual(chamadas[2].dados, { currency: "BRL", value: 129.9, transaction_id: "p-1", items: [{ item_name: "Macbeth", quantity: 2 }] });
});

test("pixels: ver e começar a compra só vão para as redes ligadas", () => {
  assert.deepEqual(chamadasDoEvento({ google: "G-7XK2P9QZ1L" }, { tipo: "ver", evento: "Hamlet" }), [{ rede: "google", nome: "view_item", dados: { currency: "BRL", items: [{ item_name: "Hamlet" }] } }]);
  const iniciar = chamadasDoEvento({ meta: "1234567890123456" }, { tipo: "iniciar", evento: "Hamlet", valorCentavos: 5000, quantidade: 1 });
  assert.deepEqual(iniciar.map(c => c.nome), ["InitiateCheckout"]);
  assert.equal(iniciar[0].dados.value, 50);
  assert.deepEqual(chamadasDoEvento({}, { tipo: "ver", evento: "Hamlet" }), []);
});

test("pixels: o aceite do comprador é por loja", () => {
  assert.notEqual(chaveDoConsentimento("loja-a"), chaveDoConsentimento("loja-b"));
});

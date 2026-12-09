import assert from "node:assert/strict";
import test from "node:test";
import { corpoParaGuardar, extractBodyText, LIMITE_DO_CORPO, textoDoHtml } from "../lib/email/corpo";

function base64Url(texto: string): string {
  return Buffer.from(texto, "utf-8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

test("e-mail longo é guardado inteiro, não cortado em 2.000 caracteres", () => {
  const longo = `Oi Marina,\n\n${"Segue o detalhamento da contrapartida. ".repeat(150)}\n\nAbraço`;
  assert.ok(longo.length > 5000);
  assert.equal(corpoParaGuardar(longo), longo);
});

test("só casos extremos passam do teto, e vazio vira nulo", () => {
  assert.equal(corpoParaGuardar("x".repeat(LIMITE_DO_CORPO + 10))?.length, LIMITE_DO_CORPO);
  assert.equal(corpoParaGuardar("   \n "), null);
  assert.equal(corpoParaGuardar(null), null);
});

test("Gmail: prefere o texto puro e acha a parte aninhada (multipart dentro de multipart)", () => {
  const payload = {
    mimeType: "multipart/mixed",
    parts: [
      {
        mimeType: "multipart/alternative",
        parts: [
          { mimeType: "text/plain", body: { data: base64Url("Olá, tudo bem? Segue a proposta.") } },
          { mimeType: "text/html", body: { data: base64Url("<p>Olá, <b>tudo bem</b>?</p>") } },
        ],
      },
      { mimeType: "application/pdf", body: { attachmentId: "abc" } },
    ],
  };
  assert.equal(extractBodyText(payload), "Olá, tudo bem? Segue a proposta.");
});

test("Gmail: e-mail só em HTML vira texto, em vez de ficar só com o trecho", () => {
  const html = "<html><head><style>p{color:red}</style></head><body><div>Oi Luan,</div><p>Recebemos o projeto &amp; vamos avaliar.<br>Até sexta&nbsp;dia 12.</p><ul><li>Contrapartida</li><li>Cronograma</li></ul></body></html>";
  const payload = { mimeType: "multipart/alternative", parts: [{ mimeType: "text/html", body: { data: base64Url(html) } }] };
  assert.equal(extractBodyText(payload), "Oi Luan,\nRecebemos o projeto & vamos avaliar.\nAté sexta dia 12.\n• Contrapartida\n• Cronograma");
});

test("Gmail: mensagem simples, sem partes", () => {
  assert.equal(extractBodyText({ mimeType: "text/plain", body: { data: base64Url("Só uma linha") } }), "Só uma linha");
  assert.equal(extractBodyText({ mimeType: "text/plain", body: {} }), null);
  assert.equal(extractBodyText(null), null);
});

test("HTML: entidades numéricas, comentários e scripts", () => {
  assert.equal(textoDoHtml("<!-- x --><script>alert(1)</script><p>Patroc&#237;nio &#x2014; ok</p>"), "Patrocínio — ok");
  assert.equal(textoDoHtml("<p>a</p><p></p><p></p><p></p><p>b</p>"), "a\n\nb");
});

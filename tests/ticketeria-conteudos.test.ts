import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ListaDeConteudo, PaginaDoItem } from "../components/ticketeria/ConteudosDoSite";
import { adivinharPlanilha, destinoDoItem, lerLinhas, lerPlanilha, lerTabelaColada, lerValor, MODELOS, montarCampos, paraOSite, singularDe, situacaoDoItem, lerItem, slugDoConteudo, soOQueEstaNoTexto, type LinhaDoItem } from "../lib/ticketeria/conteudos";
import { lerBloco, sitemapDoSite } from "../lib/ticketeria/site";

const ficha = (id: string) => MODELOS.find(m => m.id === id)!.ficha;
const linha = (id: string, resto = {}) => ({ id, slug: id, ordem: 0, ...ficha(id), ...resto });
const item = (slug: string, titulo: string, valores: object, resto: Partial<LinhaDoItem> = {}): LinhaDoItem => ({ id: slug, slug, titulo, valores, eventos: [], ordem: 0, no_ar: null, no_ar_em: null, created_at: "2026-12-01T00:00:00Z", ...resto });
const noAr = (titulo: string, valores: object, em = "2026-12-10T00:00:00Z") => ({ no_ar: { titulo, valores, eventos: [] }, no_ar_em: em });

test("cada campo aceita só o que serve nele", () => {
  const [foto, data, , texto] = ficha("noticias").campos, [link] = montarCampos(["Instagram"]);
  assert.deepEqual(lerValor(data, "24/12/2026"), { ok: true, valor: "2026-12-24" });
  assert.equal(lerValor(data, "amanhã").ok, false);
  assert.deepEqual(lerValor(link, "@teatro"), { ok: true, valor: "https://instagram.com/teatro" });
  for (const ruim of ["javascript:alert(1)", "http://x.com"]) assert.equal(lerValor(link, ruim).ok, false, ruim);
  assert.equal(lerValor(foto, "http://x.com/a.jpg").ok, false, "imagem só por https");
  assert.deepEqual(lerValor(texto, "a\r\n\r\n\r\n\r\nb"), { ok: true, valor: "a\n\nb" });
  assert.equal(singularDe("Exposições"), "exposição");
  assert.equal(slugDoConteudo("Notícias", ["noticias"]) === "noticias", false, "o endereço de uma página não se repete");
});

test("a lista colada vira itens: linhas, planilha e texto corrido", () => {
  const { campos } = ficha("elenco");
  assert.deepEqual(lerLinhas("1. Ana Lima - Ofélia\n• João Reis (Hamlet)\nBento Prado como Horácio", campos), [
    { titulo: "Ana Lima", valores: { papel: "Ofélia" } }, { titulo: "João Reis", valores: { papel: "Hamlet" } }, { titulo: "Bento Prado", valores: { papel: "Horácio" } }]);
  assert.equal(lerLinhas("Ana Lima vive Ofélia. João Reis é Hamlet e dirige a montagem.", campos), null, "texto corrido é para a IA");
  const t = lerTabelaColada("Artista\tPersonagem\nAna Lima\tOfélia\n\tHamlet", campos)!;
  assert.deepEqual(adivinharPlanilha(t.cabecalho, campos), ["titulo", "papel"]);
  const p = lerPlanilha(t.linhas, adivinharPlanilha(t.cabecalho, campos), campos);
  assert.deepEqual([p.itens, p.sem_titulo], [[{ titulo: "Ana Lima", valores: { papel: "Ofélia" } }], 1]);
});

test("a IA só separa o texto: o que ela inventar fica de fora", () => {
  const { campos } = ficha("elenco"), texto = "No palco, Ana Lima é Ofélia. Formada pela EAD, atua desde 2010.";
  assert.deepEqual(soOQueEstaNoTexto(texto, [{ titulo: "Ana Lima", valores: { papel: "Ofélia", biografia: "Premiada atriz paulista." } }, { titulo: "Carlos Reis", valores: {} }], campos), [{ titulo: "Ana Lima", valores: { papel: "Ofélia" } }]);
});

test("o site mostra a versão que foi ao ar, nunca o rascunho", () => {
  const linhas = [item("a", "Rascunho mexido", { resumo: "novo" }, noAr("Estreia de Hamlet", { resumo: "antigo", data: "2026-12-05" })), item("b", "Só rascunho", {})];
  const publico = paraOSite(linha("noticias"), linhas);
  assert.deepEqual(publico.itens.map(i => [i.titulo, i.valores.resumo]), [["Estreia de Hamlet", "antigo"]]);
  assert.deepEqual(paraOSite(linha("noticias"), linhas, true).itens.map(i => i.titulo).sort(), ["Rascunho mexido", "Só rascunho"], "a prévia mostra o rascunho");
  assert.deepEqual(linhas.map(l => situacaoDoItem(lerItem(l, ficha("noticias").campos), ficha("noticias").campos)), ["mudou", "rascunho"]);
});

test("a lista no site: as mais novas primeiro, o limite, “Ver tudo” e nada de código na página", () => {
  const c = paraOSite(linha("noticias"), ["2026-12-01", "2026-12-20", "2026-12-10"].map((data, i) => item(`n${i}`, "", {}, noAr(`Dia ${data.slice(8)}`, { data, texto: "Texto" }))));
  const h = renderToStaticMarkup(createElement(ListaDeConteudo, { conteudo: c, titulo: "Notícias", layout: "cartoes", limite: 2, base: "" }));
  assert.ok(h.indexOf("Dia 20") < h.indexOf("Dia 10") && !h.includes("Dia 01"));
  assert.ok(h.includes('href="/noticias/n1"') && h.includes("Ver tudo em Notícias") && h.includes('href="/noticias"'));
  assert.equal(renderToStaticMarkup(createElement(ListaDeConteudo, { conteudo: c, titulo: "", layout: "lista", base: "" })).includes("Ver tudo"), false, "sem limite, já está tudo ali");
  const mal = paraOSite(linha("noticias"), [item("x", "", {}, noAr("<script>x</script>", { texto: "<img onerror=x>" }))]);
  assert.doesNotMatch(renderToStaticMarkup(createElement(PaginaDoItem, { conteudo: mal, item: mal.itens[0], base: "" })), /<script|<img/);
});

test("o cartão leva à página do item, ao site do patrocinador, ou a lugar nenhum", () => {
  const e = linha("elenco"), p = linha("patrocinadores");
  assert.deepEqual(destinoDoItem(e, { slug: "ana", valores: { papel: "Ofélia", biografia: "…" } }, "/previa-site/1"), { href: "/previa-site/1/elenco/ana", fora: false });
  assert.equal(destinoDoItem(e, { slug: "ana", valores: { papel: "Ofélia" } }, ""), null);
  assert.deepEqual(destinoDoItem(p, { slug: "x", valores: { site: "https://x.com" } }, ""), { href: "https://x.com", fora: true });
});

test("o bloco e o sitemap", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.ok(lerBloco({ tipo: "conteudos", titulo: "Notícias", conteudo_id: id, layout: "cartoes", limite: 3 }).ok);
  for (const errado of [{ layout: "mural" }, { limite: 99 }, { conteudo_id: "x" }]) assert.equal(lerBloco({ tipo: "conteudos", titulo: "", conteudo_id: id, layout: "lista", limite: 0, ...errado }).ok, false, JSON.stringify(errado));
  const xml = sitemapDoSite("x.com", [{ slug: "noticias", publicada_em: null }], [], [{ caminho: "noticias", atualizado_em: null }, { caminho: "noticias/reforma", atualizado_em: "2026-12-20T10:00:00Z" }]);
  assert.equal(xml.match(/x\.com\/noticias</g)?.length, 1, "a página com o mesmo endereço não se repete");
  assert.ok(xml.includes("<loc>https://x.com/noticias/reforma</loc><lastmod>2026-12-20</lastmod>"));
});

test("o servidor público não lê o rascunho, e a tela não confirma nada pela IA", async () => {
  const servidor = await readFile("lib/ticketeria/conteudos-servidor.ts", "utf8");
  const publica = servidor.slice(servidor.indexOf('t.select("id, slug, ordem, no_ar'), servidor.indexOf('t.select("id, slug, ordem, no_ar') + 200);
  assert.doesNotMatch(publica.split("\n")[0], /titulo|valores/);
  for (const n of servidor.split("export async function").slice(1).filter(f => f.includes("ticketeria_conteudos"))) assert.match(n, /\.eq\("loja_id", lojaId\)/);
  const tela = await readFile("components/ticketeria/ConteudosPeloChat.tsx", "utf8");
  assert.match(tela, /x\.tipo === "sim"\) return false/);
  for (const a of ["ConteudosPeloChat", "PecasDosConteudos"]) assert.doesNotMatch(await readFile(`components/ticketeria/${a}.tsx`, "utf8"), /RightSheet|window\.confirm|role="dialog"|createPortal|<select/, a);
});

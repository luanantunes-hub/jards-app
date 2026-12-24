import assert from "node:assert/strict";
import test from "node:test";
import { destinoEscrito, escreverTextoRico, formatarTrecho, htmlDoTexto, lerDestino, lerTextoRico, partesDoHtml, semMarcas, type No, type Parte, type Trecho } from "../lib/ticketeria/texto-rico";
import { dadosEstruturadosDoEvento, descricaoResumida } from "../lib/ticketeria/evento-site";

const p = (...trechos: (Trecho | string)[]): Parte => ({ tipo: "paragrafo", trechos: trechos.map(t => (typeof t === "string" ? { texto: t } : t)) });

/** Um leitor de HTML de brinquedo, o bastante para os testes: sem navegador, os mesmos nós. */
function nos(html: string): No {
  const raiz = { nodeType: 1, nodeName: "DIV", nodeValue: null, childNodes: [] as No[] }, pilha: { nodeName: string; childNodes: No[] }[] = [raiz];
  const solta = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&nbsp;/g, "\u00a0").replace(/&amp;/g, "&");
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<\/(\w+)>|<(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g)) {
    if (m[1]) { while (pilha.length > 1 && pilha.pop()!.nodeName !== m[1].toUpperCase()); continue; }
    const pai = pilha.at(-1)!;
    if (m[4]) { pai.childNodes.push({ nodeType: 3, nodeName: "#text", nodeValue: solta(m[4]), childNodes: [] }); continue; }
    if (!m[2]) continue;
    const at = Object.fromEntries([...m[3].matchAll(/([\w-]+)="([^"]*)"/g)].map(a => [a[1], solta(a[2])]));
    const n = { nodeType: 1, nodeName: m[2].toUpperCase(), nodeValue: null, childNodes: [] as No[], getAttribute: (k: string) => at[k] ?? null };
    pai.childNodes.push(n);
    if (!/^(?:br|meta|img|hr)$/i.test(m[2])) pilha.push(n);
  }
  return raiz;
}
const colar = (html: string) => escreverTextoRico(partesDoHtml(nos(html)));

test("as marcas viram peças: negrito, itálico, os dois, link, subtítulo e lista", () => {
  assert.deepEqual(lerTextoRico("## Como chegar\n\nA **entrada** é _gratuita_ e ***não***\nprecisa de [reserva](https://x.com/a_b_c).\n\n- Metrô\n- **Ônibus** 42"), [
    { tipo: "subtitulo", trechos: [{ texto: "Como chegar" }] },
    p("A ", { texto: "entrada", negrito: true }, " é ", { texto: "gratuita", italico: true }, " e ", { texto: "*não", negrito: true }, "*\nprecisa de ", { texto: "reserva", link: "https://x.com/a_b_c" }, "."),
    { tipo: "lista", itens: [[{ texto: "Metrô" }], [{ texto: "Ônibus", negrito: true }, { texto: " 42" }]] },
  ]);
  assert.deepEqual(lerTextoRico("**_juntos_** e [**forte** e fraco](/quem-somos)"), [p({ texto: "juntos", negrito: true, italico: true }, " e ", { texto: "forte", negrito: true, link: "/quem-somos" }, { texto: " e fraco", link: "/quem-somos" })]);
});

test("o texto de antes, sem marca nenhuma, continua igual", () => {
  for (const t of ["Uma casa de 1920.\n\nAberta de terça a domingo,\ndas 14h às 22h.", "2 * 3 * 4 = 24", "@casa_do_teatro e @_fulano_", "Fale em contato_da_casa@x.com", "R$ 40 (meia: R$ 20)", "https://x.com/_a_/b", "[a confirmar]", "** e __", "#teatro #dança", "snake_case_aqui", "5 - 3 = 2", "C:\\pasta"]) {
    const partes = lerTextoRico(t);
    assert.equal(partes.flatMap(x => (x.tipo === "lista" ? x.itens.flat() : x.trechos)).every(x => !x.negrito && !x.italico && !x.link), true, t);
    assert.equal(semMarcas(t), t);
    assert.equal(escreverTextoRico(partes), t);
  }
});

test("só https, e-mail e página do próprio site viram link", () => {
  assert.equal(lerDestino("https://x.com/a(b)"), "https://x.com/a%28b%29");
  assert.equal(lerDestino("www.teatro.com.br/agenda"), "https://www.teatro.com.br/agenda");
  assert.equal(lerDestino("http://x.com"), "https://x.com/");
  assert.equal(lerDestino("ana@x.com.br"), "mailto:ana@x.com.br");
  assert.equal(lerDestino("/quem-somos"), "/quem-somos");
  assert.equal(lerDestino("/e/hamlet"), "/e/hamlet");
  for (const ruim of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "//mal.com", "/\\mal.com", "/../x", "vbscript:x", "file:///etc", "https://u:s@x.com", "ingressos", "", "a@b.com?bcc=x@y.com", "/a?b=javascript:"]) assert.equal(lerDestino(ruim), null, ruim);
  assert.deepEqual(lerTextoRico("[clique](javascript:alert(1))")[0], p("[clique](javascript:alert(1))"), "o que não é link fica escrito, sem virar link");
  assert.equal(destinoEscrito("https://www.x.com/"), "x.com"); assert.equal(destinoEscrito("mailto:a@x.com"), "a@x.com"); assert.equal(destinoEscrito("/"), "/");
});

test("escrever e ler de volta dá o mesmo, também com sinais que parecem marcas", () => {
  const casos: Parte[][] = [
    [p({ texto: "a", negrito: true }, " ", { texto: "b", italico: true, negrito: true }, " c")],
    [p("_isto não é itálico_ e **nem negrito** nem [link](https://x.com)")],
    [p("- não é lista\n# nem subtítulo\n• nem isto")],
    [p({ texto: "dois", negrito: true, link: "https://x.com/" }, { texto: " juntos", link: "https://x.com/" })],
    [{ tipo: "subtitulo", trechos: [{ texto: "Um " }, { texto: "só", italico: true }] }, { tipo: "lista", itens: [[{ texto: "a" }], [{ texto: "b", negrito: true }]] }, p("fim")],
  ];
  for (const c of casos) assert.deepEqual(lerTextoRico(escreverTextoRico(c)), c, escreverTextoRico(c));
  assert.equal(escreverTextoRico([p({ texto: "b é de ", negrito: true, link: "/pagina" }, { texto: "a9", negrito: true })]), "[**b é de**](/pagina) **a9**");
  // Itálico no meio de uma palavra não se guarda, para “nome_de_arquivo” nunca virar itálico; a letra fica.
  assert.equal(escreverTextoRico([p("im", { texto: "possível", italico: true }, "mente")]), "impossívelmente");
  // Espaço dentro da marca sai dela; parágrafo vazio não fica.
  assert.equal(escreverTextoRico([p("a", { texto: " b ", negrito: true }, "c"), p(" "), { tipo: "lista", itens: [[]] }]), "a **b** c");
});

test("mil textos ao acaso: escrever e ler nunca perde uma letra, e a segunda volta não muda nada", () => {
  let s = 11;
  const ate = (n: number) => (s = (s * 48271) % 2147483647) % n, bolsa = ["a", "é", "9", " ", "*", "**", "_", "[", "]", "(", ")", "\\", "-", "#", " de ", "https://x.com/a_b", "\n", "!", "•"];
  for (let i = 0; i < 1000; i++) {
    const trechos = Array.from({ length: 1 + ate(5) }, (): Trecho => ({ texto: Array.from({ length: 1 + ate(6) }, () => bolsa[ate(bolsa.length)]).join("").replace(/\n+/g, "\n"), ...(ate(3) ? {} : { negrito: true }), ...(ate(4) ? {} : { italico: true }), ...(ate(5) ? {} : { link: "/pagina" }) }));
    const texto = escreverTextoRico([{ tipo: "paragrafo", trechos }]), letras = (t: string) => t.replace(/\s+/g, "");
    assert.equal(letras(semMarcas(texto)), letras(trechos.map(t => t.texto).join("")), JSON.stringify([trechos, texto]));
    assert.equal(escreverTextoRico(lerTextoRico(texto)), texto, JSON.stringify(texto));
  }
});

test("o campo de escrita: o que sai do HTML é o que entrou, e o HTML não carrega código", () => {
  const t = "## Título\n\nUm **forte** e _leve_\ncom [link](https://x.com/?a=1&b=2)\n\n- a\n- b <script>\n\nFim & \"aspas\"";
  const html = htmlDoTexto(lerTextoRico(t));
  assert.equal(colar(html), t);
  assert.doesNotMatch(html, /<script/);
  assert.match(html, /&lt;script&gt;/);
  assert.equal(htmlDoTexto([]), "<p><br></p>");
});

test("colar do Google Docs, do Word e de um site: fica a forma e cai o resto", () => {
  assert.equal(colar('<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal"><h2><span style="font-weight:400">Sobre a peça</span></h2><p><span style="font-weight:700">Hamlet</span><span style="font-weight:400"> volta </span><span style="font-style:italic">em cartaz</span></p><br><ul><li><p><span>Sexta</span></p></li><li><p><span>Sábado</span></p></li></ul></b>'), "## Sobre a peça\n\n**Hamlet** volta _em cartaz_\n\n- Sexta\n- Sábado");
  assert.equal(colar('<style>p{color:red}</style><!--x--><p class="MsoNormal"><b>Aviso</b>&nbsp;importante</p><p class="MsoNormal">&nbsp;</p><h1><b>Datas</b></h1><script>alert(1)</script><p>Veja <a href="https://x.com">aqui</a> ou <a href="javascript:alert(1)">ali</a><img src="x" onerror="alert(1)"></p>'), "**Aviso** importante\n\n## Datas\n\nVeja [aqui](https://x.com/) ou ali");
  assert.equal(colar("texto solto<div>outra linha</div><div><br></div><div>mais<br>uma</div>"), "texto solto\n\noutra linha\n\nmais\numa");
  assert.equal(colar("<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>"), "- a\n- b\n- c");
  assert.equal(colar("<table><tr><td>Sexta</td><td>20h</td></tr><tr><td>Sábado</td><td>21h</td></tr></table>"), "Sexta 20h\n\nSábado 21h");
});

test("o chat muda a forma de um trecho, sem ligar para acento ou maiúscula", () => {
  const t = "A Entrada Gratuita vale hoje.\n\nComo chegar:\nDesça no metrô. Entrada gratuita!";
  assert.deepEqual(formatarTrecho(t, "entrada gratuita", { marca: "negrito", liga: true }), { texto: "A **Entrada Gratuita** vale hoje.\n\nComo chegar:\nDesça no metrô. **Entrada gratuita**!", vezes: 2 });
  assert.equal(formatarTrecho(t, "trada", { marca: "negrito", liga: true }).vezes, 0, "pedaço de palavra não conta");
  assert.equal(formatarTrecho("a **b c** d", "b", { marca: "negrito", liga: false }).texto, "a b **c** d");
  assert.equal(formatarTrecho("a **b** _c_", null, { marca: "negrito", liga: false }).texto, "a b _c_");
  assert.equal(formatarTrecho("Desça no metrô", "metro", { marca: "link", destino: "https://x.com/" }).texto, "Desça no [metrô](https://x.com/)");
  assert.equal(formatarTrecho("no [metrô](https://x.com/)", "metrô", { marca: "link", destino: null }).texto, "no metrô");
  assert.equal(formatarTrecho(t, "como chegar", { marca: "subtitulo", liga: true }).texto, "A Entrada Gratuita vale hoje.\n\n## Como chegar\n\nDesça no metrô. Entrada gratuita!");
  assert.equal(formatarTrecho("## Datas\n\nx", "datas", { marca: "subtitulo", liga: false }).texto, "Datas\n\nx");
});

test("fora do site (Google, listas), a descrição do evento sai sem as marcas", () => {
  const descricao = "## Sobre\n\nUma **tragédia** de [Shakespeare](https://x.com/).\n\n- Livre";
  const dados = JSON.stringify(dadosEstruturadosDoEvento({ titulo: "Macbeth", descricao, imagem: null, sessoes: [{ id: "s", inicio: "2027-01-10T23:00:00Z", quando: "", local: "Teatro", estado: "aberta", a_partir_de_centavos: 6000, poucos: false, url: "u" }] as never }, "https://t.com.br/macbeth", "Teatro"));
  for (const texto of [descricaoResumida(descricao)!, dados]) { assert.match(texto, /tragédia de Shakespeare/); assert.doesNotMatch(texto, /\*\*|## |\]\(/); }
});

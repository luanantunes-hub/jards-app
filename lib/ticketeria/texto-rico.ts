// O texto com forma do site da casa: negrito, itálico, link, subtítulo e lista. Fica guardado como o texto de sempre, com marcas simples (um pedaço do Markdown), que a
// pessoa nunca vê: **negrito**, _itálico_, [palavras](https://…), “## ” no começo de um subtítulo e “- ” em cada item da lista. Assim o que já estava escrito continua valendo,
// a IA lê e escreve sem HTML, e o site nunca recebe código: as marcas viram peças, e só link conferido vira link. Só lógica, sem tela. Testes: tests/ticketeria-texto-rico.test.ts.

import { lerUrlHttps } from "@/lib/ticketeria/site";

export type Trecho = { texto: string; negrito?: true; italico?: true; link?: string };
export type Parte = { tipo: "paragrafo" | "subtitulo"; trechos: Trecho[] } | { tipo: "lista"; itens: Trecho[][] };

const LETRA = /[\p{L}\p{N}]/u;
const ESCAPAVEL = /[\\*_[\]#•-]/;

/** Para onde um link leva: https, e-mail ou uma página do próprio site (/quem-somos). Aceita “teatro.com.br” sem o https. Nada além disso vira link. */
export function lerDestino(bruto: string): string | null {
  const t = bruto.trim().replace(/^mailto:/i, "");
  if (/^[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/i.test(t) && t.length <= 254 && !/[()<>"?&]/.test(t)) return `mailto:${t}`;
  if (t === "/" || /^\/[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*){0,2}$/.test(t)) return t;
  const u = lerUrlHttps(/^https:\/\//i.test(t) ? t : /^http:\/\//i.test(t) ? t.replace(/^http/i, "https") : /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:[/?#]\S*)?$/i.test(t) ? `https://${t}` : "");
  return u.ok && u.url.length <= 500 ? u.url.replace(/[()*[\]\\]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`) : null;
}
/** O endereço como a pessoa o lê: sem https:// nem mailto:. */
export const destinoEscrito = (d: string) => d.replace(/^mailto:|^https:\/\/(?:www\.)?/, "").replace(/(?<=.)\/$/, "");

// ─── Ler ────────────────────────────────────────────────────────────────────

const igual = (a: Trecho, b: Trecho) => Boolean(a.negrito) === Boolean(b.negrito) && Boolean(a.italico) === Boolean(b.italico) && a.link === b.link;
function juntar(trechos: readonly Trecho[]): Trecho[] {
  const r: Trecho[] = [];
  for (const t of trechos) {
    if (t.texto === "") continue;
    const u = r.at(-1);
    if (u && igual(u, t)) u.texto += t.texto; else r.push({ ...t });
  }
  return r;
}
/** Onde a marca aberta em `de` se fecha; -1 se não se fecha (aí ela é só um sinal no texto). */
function fechamento(s: string, de: number, marca: "**" | "_"): number {
  if (!s[de] || /\s/.test(s[de])) return -1;
  for (let j = de; j < s.length; j++) {
    if (s[j] === "\\") { j++; continue; }
    if (s.startsWith("](", j)) { const f = s.indexOf(")", j); if (f > 0) { j = f; continue; } }
    if (j > de && s.startsWith(marca, j) && !/\s/.test(s[j - 1]) && (marca === "**" || !LETRA.test(s[j + 1] ?? ""))) return j;
  }
  return -1;
}
function lerTrechos(s: string, est: Omit<Trecho, "texto"> = {}): Trecho[] {
  const r: Trecho[] = [], por = (texto: string) => r.push({ ...est, texto });
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\" && ESCAPAVEL.test(s[i + 1] ?? "")) { por(s[++i]); continue; }
    if (c === "*" && s[i + 1] === "*" && !est.negrito) {
      const f = fechamento(s, i + 2, "**");
      if (f > 0) { r.push(...lerTrechos(s.slice(i + 2, f), { ...est, negrito: true })); i = f + 1; continue; }
    }
    if (c === "_" && !est.italico && !(i > 0 && (LETRA.test(s[i - 1]) || /[@/]/.test(s[i - 1])))) {
      const f = fechamento(s, i + 1, "_");
      if (f > 0) { r.push(...lerTrechos(s.slice(i + 1, f), { ...est, italico: true })); i = f; continue; }
    }
    if (c === "[" && !est.link) {
      const m = /^\[((?:\\.|[^\]\\\n])+)\]\(([^()\s]+)\)/.exec(s.slice(i)), link = m && lerDestino(m[2]);
      if (m && link) { r.push(...lerTrechos(m[1], { ...est, link })); i += m[0].length - 1; continue; }
    }
    por(c);
  }
  return juntar(r);
}

const SUBTITULO = /^#{1,4}\s+(?=\S)/, ITEM = /^\s*[-•*]\s+(?=\S)/;
/** As partes do texto: uma linha em branco separa os parágrafos; dentro de um parágrafo, a quebra de linha fica. */
export function lerTextoRico(texto: string): Parte[] {
  const partes: Parte[] = [];
  let solto: string[] = [];
  const fechar = () => { const t = solto.join("\n").trim(); solto = []; if (t) partes.push({ tipo: "paragrafo", trechos: lerTrechos(t) }); };
  let lista: Trecho[][] | null = null;
  for (const linha of texto.replace(/\r\n?/g, "\n").split("\n")) {
    if (ITEM.test(linha)) {
      fechar();
      if (!lista) partes.push({ tipo: "lista", itens: (lista = []) });
      lista.push(lerTrechos(linha.replace(ITEM, "").trim()));
      continue;
    }
    // Uma linha em branco entre dois itens não parte a lista em duas.
    if (linha.trim() === "") { fechar(); continue; }
    lista = null;
    if (SUBTITULO.test(linha)) { fechar(); partes.push({ tipo: "subtitulo", trechos: lerTrechos(linha.replace(SUBTITULO, "").trim()) }); continue; }
    solto.push(linha);
  }
  fechar();
  return partes;
}

export const textoDosTrechos = (t: readonly Trecho[]) => t.map(x => x.texto).join("");
/** O texto sem as marcas, para onde só cabe letra: o cartão, o nome do bloco no chat, o buscador. */
export const semMarcas = (texto: string) => lerTextoRico(texto).map(p => (p.tipo === "lista" ? p.itens.map(textoDosTrechos).join("\n") : textoDosTrechos(p.trechos))).join("\n\n");

// ─── Escrever ───────────────────────────────────────────────────────────────

/** O espaço da ponta de um trecho não leva negrito nem itálico, e só fica no link se o vizinho é do mesmo link: um link com uma palavra em negrito continua um link só. */
function apararUmaVez(trechos: readonly Trecho[]): Trecho[] {
  const juntos = juntar(trechos), comum = (texto: string, a: Trecho, b?: Trecho): Trecho => ({ texto, ...(a.link && a.link === b?.link ? { link: a.link } : {}) });
  return juntar(juntos.flatMap((t, i) => {
    if (!t.negrito && !t.italico && !t.link) return [t];
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t.link ? t.texto.replace(/\s*\n\s*/g, " ") : t.texto)!, antes = juntos[i - 1], depois = juntos[i + 1];
    return m[2] === "" ? [antes ? comum(m[1], comum("", t, antes), depois) : { texto: m[1] }] : [comum(m[1], t, antes), { ...t, texto: m[2] }, comum(m[3], t, depois)];
  }));
}
/** Tirar a marca de um espaço muda o vizinho dele: repete até não haver mais o que tirar. */
function aparar(trechos: readonly Trecho[]): Trecho[] {
  let r = juntar(trechos);
  for (;;) { const n = apararUmaVez(r); if (mesmos(n, r)) return r; r = n; }
}
type Marca = "link" | "negrito" | "italico";
function escreverTrechos(trechos: readonly Trecho[], escapar: boolean, marcas: readonly Marca[] = ["link", "negrito", "italico"]): string {
  const [marca, ...resto] = marcas;
  if (!marca) return trechos.map(t => (escapar ? t.texto.replace(/[\\*_[\]]/g, "\\$&") : t.texto)).join("");
  let r = "";
  for (let i = 0; i < trechos.length;) {
    let j = i + 1;
    while (j < trechos.length && trechos[j][marca] === trechos[i][marca]) j++;
    const dentro = escreverTrechos(trechos.slice(i, j), escapar, resto), v = trechos[i][marca];
    r += !v ? dentro : marca === "link" ? `[${dentro}](${v})` : marca === "negrito" ? `**${dentro}**` : `_${dentro}_`;
    i = j;
  }
  return r;
}
const mesmos = (a: readonly Trecho[], b: readonly Trecho[]) => a.length === b.length && a.every((t, i) => t.texto === b[i].texto && igual(t, b[i]));
/** Um parágrafo em texto. Só põe barra antes de um sinal quando ele seria lido como marca; o itálico no meio de uma palavra não se guarda. */
function escreverLinha(trechos: readonly Trecho[]): string {
  const limpos = aparar(trechos);
  for (const lista of [limpos, juntar(limpos.map(({ italico: _, ...t }) => t))]) for (const escapar of [false, true]) {
    const s = escreverTrechos(lista, escapar);
    if (mesmos(lerTrechos(s), lista)) return s.split("\n").map(l => (SUBTITULO.test(l) || ITEM.test(l) ? l.replace(/^(\s*)/, "$1\\") : l)).join("\n").trim();
  }
  return textoDosTrechos(limpos).replace(/[\\*_[\]]/g, "\\$&").trim();
}
export function escreverTextoRico(partes: readonly Parte[]): string {
  return partes.map(p => {
    if (p.tipo === "lista") return p.itens.map(i => escreverLinha(i).replace(/\s*\n\s*/g, " ")).filter(Boolean).map(i => `- ${i}`).join("\n");
    const t = escreverLinha(p.trechos).replace(/\n[^\S\n]*(?=\n)/g, "");
    return p.tipo === "subtitulo" && t ? `## ${t.replace(/\s*\n\s*/g, " ")}` : t;
  }).filter(Boolean).join("\n\n");
}

// ─── O editor: texto → HTML → texto ─────────────────────────────────────────

const seguro = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const htmlDosTrechos = (trechos: readonly Trecho[]) => trechos.map(t => {
  let h = seguro(t.texto).replace(/\n/g, "<br>");
  if (t.italico) h = `<em>${h}</em>`;
  if (t.negrito) h = `<strong>${h}</strong>`;
  return t.link ? `<a href="${seguro(t.link)}">${h}</a>` : h;
}).join("");
/** O HTML do campo de escrita, feito só das nossas peças. */
export const htmlDoTexto = (partes: readonly Parte[]) => partes.map(p => (p.tipo === "lista" ? `<ul>${p.itens.map(i => `<li>${htmlDosTrechos(i)}</li>`).join("")}</ul>` : p.tipo === "subtitulo" ? `<h3>${htmlDosTrechos(p.trechos)}</h3>` : `<p>${htmlDosTrechos(p.trechos)}</p>`)).join("") || "<p><br></p>";

/** O pouco de um nó do navegador de que a leitura precisa. */
export type No = { nodeType: number; nodeName: string; nodeValue: string | null; childNodes: ArrayLike<No>; getAttribute?: (nome: string) => string | null };
const FORA = new Set(["STYLE", "SCRIPT", "HEAD", "META", "TITLE", "LINK", "TEMPLATE", "NOSCRIPT", "TEXTAREA", "SELECT", "BUTTON", "SVG", "IFRAME", "OBJECT"]);
const DE_BLOCO = new Set(["P", "DIV", "SECTION", "ARTICLE", "HEADER", "FOOTER", "MAIN", "ASIDE", "BLOCKQUOTE", "PRE", "UL", "OL", "TABLE", "TBODY", "TR", "FIGURE", "FIGCAPTION", "HR", "DL", "DT", "DD", "ADDRESS"]);
/** Lê o que está no campo, ou o que foi colado do Word, do Google Docs ou de um site: fica a forma que conhecemos e cai o resto (cores, letras, imagens, código). */
export function partesDoHtml(raiz: No): Parte[] {
  const partes: Parte[] = [];
  let atual: Trecho[] = [], tipo: "paragrafo" | "subtitulo" | "item" = "paragrafo";
  const fechar = () => {
    // Espaços repetidos são do HTML; a quebra de linha (<br>) é da pessoa.
    let t = aparar(atual), antes = "\n";
    t = juntar(t.map(x => { const texto = [...x.texto].filter(c => { const fica = !(c === " " && (antes === " " || antes === "\n")); if (fica) antes = c; return fica; }).join(""); return { ...x, texto }; }));
    if (t[0]) t[0].texto = t[0].texto.replace(/^\s+/, "");
    const fim = t.at(-1); if (fim) fim.texto = fim.texto.replace(/\s+$/, "");
    t = juntar(t.map(x => ({ ...x, texto: x.texto.replace(/ \n/g, "\n") })));
    if (textoDosTrechos(t).trim()) {
      const u = partes.at(-1);
      if (tipo === "item") { if (u?.tipo === "lista") u.itens.push(t); else partes.push({ tipo: "lista", itens: [t] }); }
      else if (tipo === "subtitulo") partes.push({ tipo, trechos: juntar(t.map(({ negrito: _, ...x }) => x)) });
      else partes.push({ tipo, trechos: t });
    }
    atual = [];
  };
  const andar = (n: No, est: Omit<Trecho, "texto">, noItem: boolean) => {
    if (n.nodeType === 3) { atual.push({ ...est, texto: (n.nodeValue ?? "").replace(/[\s\u00a0\u200b\ufeff]+/g, m => (/^[\u200b\ufeff]+$/.test(m) ? "" : " ")) }); return; }
    if (n.nodeType !== 1 && n.nodeType !== 9 && n.nodeType !== 11) return;
    const nome = n.nodeName.toUpperCase();
    if (FORA.has(nome)) return;
    if (nome === "BR") { atual.push({ texto: "\n" }); return; }
    const estilo = n.getAttribute?.("style") ?? "", peso = /font-weight:\s*(\w+)/i.exec(estilo)?.[1].toLowerCase(), inclina = /font-style:\s*(\w+)/i.exec(estilo)?.[1].toLowerCase();
    const e = { ...est };
    const por = (m: "negrito" | "italico", liga: boolean | null) => { if (liga) e[m] = true; else if (liga === false) delete e[m]; };
    // O Google Docs embrulha tudo num <b> de peso normal: o estilo vale mais que a etiqueta.
    por("negrito", peso ? peso === "bold" || peso === "bolder" || Number(peso) >= 600 : nome === "B" || nome === "STRONG" ? true : null);
    por("italico", inclina ? inclina === "italic" || inclina === "oblique" : nome === "I" || nome === "EM" ? true : null);
    if (nome === "A") { const d = lerDestino(n.getAttribute?.("href") ?? ""); if (d) e.link = d; }
    const filhos = (dentro = noItem) => { for (let i = 0; i < n.childNodes.length; i++) andar(n.childNodes[i], e, dentro); };
    if (nome === "LI") { fechar(); tipo = "item"; filhos(true); tipo = "item"; fechar(); tipo = "paragrafo"; return; }
    if (/^H[1-6]$/.test(nome) && !noItem) { fechar(); tipo = "subtitulo"; filhos(); fechar(); tipo = "paragrafo"; return; }
    if (DE_BLOCO.has(nome) || /^H[1-6]$/.test(nome)) {
      // Um parágrafo dentro de um item da lista é o próprio item.
      if (noItem && nome !== "UL" && nome !== "OL") { atual.push({ texto: " " }); filhos(); atual.push({ texto: " " }); return; }
      fechar(); filhos(false); fechar(); return;
    }
    if (nome === "TD" || nome === "TH") { filhos(); atual.push({ texto: " " }); return; }
    filhos();
  };
  andar(raiz, {}, false);
  fechar();
  return partes;
}

// ─── Mudar a forma de um trecho pelo que ele diz (o chat) ───────────────────

export type Forma = { marca: "negrito" | "italico"; liga: boolean } | { marca: "link"; destino: string | null } | { marca: "subtitulo"; liga: boolean };
/** Uma letra por letra, sem acento nem maiúscula: as posições não mudam. */
const plano = (t: string) => [...t.normalize("NFC")].map(c => { const s = c.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); return s.length === c.length ? s : c; }).join("").replace(/[\u2018\u2019\u201c\u201d"]/g, "'");
function procurar(texto: string, alvo: string): number[] {
  const t = plano(texto), a = plano(alvo.trim()), r: number[] = [];
  if (!a || t.length !== texto.length) return r;
  for (let i = t.indexOf(a); i >= 0; i = t.indexOf(a, i + a.length)) if (!LETRA.test(t[i - 1] ?? "") && !LETRA.test(t[i + a.length] ?? "")) r.push(i);
  return r;
}
function pintar(trechos: readonly Trecho[], de: number, ate: number, forma: Exclude<Forma, { marca: "subtitulo" }>): Trecho[] {
  let em = 0;
  return juntar(trechos.flatMap(t => {
    const a = Math.min(Math.max(de - em, 0), t.texto.length), b = Math.min(Math.max(ate - em, 0), t.texto.length);
    em += t.texto.length;
    if (a >= b) return [t];
    const meio: Trecho = { ...t, texto: t.texto.slice(a, b) };
    if (forma.marca === "link") { if (forma.destino) meio.link = forma.destino; else delete meio.link; }
    else if (forma.liga) meio[forma.marca] = true; else delete meio[forma.marca];
    return [{ ...t, texto: t.texto.slice(0, a) }, meio, { ...t, texto: t.texto.slice(b) }];
  }));
}
/** Põe ou tira a forma de um trecho, onde ele aparecer; sem `alvo`, no texto inteiro. `vezes` = 0: o trecho não está ali. */
export function formatarTrecho(texto: string, alvo: string | null, forma: Forma): { texto: string; vezes: number } {
  let vezes = 0;
  const partes = lerTextoRico(texto.normalize("NFC"));
  const nosTrechos = (t: Trecho[]): Trecho[] => {
    if (forma.marca === "subtitulo") return t;
    const inteiro = textoDosTrechos(t), onde = alvo === null ? [0] : procurar(inteiro, alvo), tamanho = alvo === null ? inteiro.length : alvo.trim().normalize("NFC").length;
    vezes += onde.length;
    return onde.reduce((l, i) => pintar(l, i, i + tamanho, forma), t);
  };
  const novas = partes.flatMap((p): Parte[] => {
    if (forma.marca !== "subtitulo") return [p.tipo === "lista" ? { ...p, itens: p.itens.map(nosTrechos) } : { ...p, trechos: nosTrechos(p.trechos) }];
    if (p.tipo === "subtitulo") {
      if (forma.liga || (alvo !== null && !procurar(textoDosTrechos(p.trechos), alvo).length)) return [p];
      vezes++;
      return [{ tipo: "paragrafo", trechos: p.trechos }];
    }
    if (p.tipo !== "paragrafo" || !forma.liga || alvo === null) return [p];
    // A linha que diz isso vira o subtítulo; o que vem antes e depois segue em parágrafos.
    const linhas = escreverLinha(p.trechos).split("\n"), i = linhas.findIndex(l => plano(textoDosTrechos(lerTrechos(l)).trim()).replace(/[:.]$/, "") === plano(alvo.trim()).replace(/[:.]$/, ""));
    if (i < 0) return [p];
    vezes++;
    const par = (l: string[]): Parte[] => (l.length ? [{ tipo: "paragrafo", trechos: lerTrechos(l.join("\n")) }] : []);
    return [...par(linhas.slice(0, i)), { tipo: "subtitulo", trechos: lerTrechos(linhas[i].replace(/[:.]\s*$/, "")) }, ...par(linhas.slice(i + 1))];
  });
  return { texto: vezes ? escreverTextoRico(novas) : texto, vezes };
}

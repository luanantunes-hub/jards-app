// “Deixe em negrito entrada gratuita”, “ponha um link em Bilheteria para teatro.com.br”, “transforme Como chegar em subtítulo”: o pedido de forma num texto, do jeito que as
// pessoas falam. Lê a frase e aplica; cada tela diz em que textos. Só lógica. Testes: tests/ticketeria-chat-da-forma.test.ts.

import { fraseComoVeio, limparFrase } from "@/lib/ticketeria/chat-de-tela";
import { destinoEscrito, formatarTrecho, lerDestino, type Forma } from "@/lib/ticketeria/texto-rico";

export type PedidoDeForma = {
  formas: Forma[]; /** As palavras que mudam, como a pessoa escreveu; null: ela não disse quais. */ alvo: string | null;
  /** O link foi pedido sem endereço. */ semDestino?: true; /** “no bloco 3”, “no segundo texto”: onde procurar. */ onde: string | null;
};

const PONHA = "(?:deix\\w*|coloqu\\w*|coloc\\w*|ponh\\w*|por|poe|pass\\w*|bot[ae]\\w*|mud\\w*|destaqu\\w*|quero|faca|fazer?|marqu\\w*|marca\\w*|us[ae]\\w*|cri\\w*|acrescent\\w*|adicion\\w*|inclu\\w*|transform\\w*|vir\\w*)";
const TIRE = "(?:tir[ae]\\w*|remov\\w*|apag\\w*|sem)";
const MARCA = "(negrito|italico)(?:\\s+e\\s+(?:em\\s+)?(negrito|italico))?";
const EM = "(?:em|n[ao]s?|d[aeo]s?|sobre|para|pra)";
const CORTESIA = /^(?:(?:por\s+favor|voce|pode|poderia|consegue|quero\s+que|eu\s+quero)\s+)+/;
/** De que outra coisa a frase pode estar falando: o rodapé, o menu e o botão têm links deles. */
const OUTRA_COISA = /^(?:o\s+|a\s+|os\s+|as\s+)?(?:rodape|menu|cabecalho|botao|botoes|imagem|foto|site|pagina|galeria|video|mapa|redes?\s+socia\w+|bio)\b/;
const LUGAR = /\s+(?:n[ao]|d[ao])\s+((?:(?:primeir|segund|terceir|ultim)[oa]\s+)?(?:bloco\s+\d+|texto|paragrafo|resposta|descricao|biografia|pagina))$/;
const VAGO = /^(?:(?:tod[ao]s?\s+)?(?:[oa]s?\s+|est[ea]s?\s+|ess[ea]s?\s+)?(?:(?:primeir|segund|terceir|quart|ultim)[oa]\s+)?(?:textos?|paragrafos?|bloco(?:\s+\d+)?|resposta|descricao|biografia|tudo)(?:\s+(?:inteir[oa]|tod[oa]))?|tudo|isso|isto|aqui|ele|ela)$/;

export function lerPedidoDeForma(frase: string, paginas: readonly { titulo: string; slug: string }[] = []): PedidoDeForma | null {
  let veio = fraseComoVeio(frase), f = limparFrase(frase);
  if (f.length !== veio.length || /\n/.test(frase.trim()) || !/\b(?:negrito|negrite|negritar|italico|subtitulo|link|linke|linkar|leve|levar|leva)\b/.test(f)) return null;
  const corta = (n: number) => { veio = veio.slice(n); f = f.slice(n); };
  corta(CORTESIA.exec(f)?.[0].length ?? 0);

  // O endereço é a última palavra da frase, ou a página que ela cita no fim.
  let destino: string | null = null;
  const ultima = /\S+$/.exec(veio)?.[0] ?? "", limpa = ultima.replace(/[,;:)]+$/, ""), d = /[./@]/.test(limpa) ? lerDestino(limpa) : null;
  if (d) { destino = d; f = f.slice(0, -ultima.length).trim(); veio = veio.slice(0, f.length); }
  else {
    for (const p of [...paginas].sort((a, b) => b.titulo.length - a.titulo.length)) {
      const m = new RegExp(`\\s+(?:para|pra|a|ate)\\s+(?:a\\s+)?(?:pagina\\s+)?(?:d[aeo]s?\\s+|[ao]s?\\s+)?${limparFrase(p.titulo).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`).exec(f);
      if (m) { destino = p.slug === "inicio" ? "/" : `/${p.slug}`; f = f.slice(0, m.index); veio = veio.slice(0, m.index); break; }
    }
  }

  // “…em negrito no bloco 3”.
  const noFim = LUGAR.exec(f);
  if (noFim) { f = f.slice(0, noFim.index); veio = veio.slice(0, noFim.index); }
  /** O pedaço da frase que diz as palavras, sem “a palavra” na frente nem “no bloco 3” atrás. */
  const pedir = (m: RegExpExecArray, grupo: number, formas: Forma[], resto: Partial<PedidoDeForma> = {}): PedidoDeForma | null => {
    const dito = m[grupo] ?? "";
    let em = dito ? m.index + m[0].lastIndexOf(dito) : 0, fim = em + dito.length, onde: string | null = noFim?.[1] ?? null;
    // Entre o verbo e a marca, a mesma palavra pode aparecer antes: procura a partir do começo certo.
    if (dito && grupo === 1) { em = m.index + m[0].indexOf(dito); fim = em + dito.length; }
    const lugar = LUGAR.exec(f.slice(em, fim));
    if (lugar) { onde = lugar[1]; fim = em + lugar.index; }
    const capa = /^(?:(?:[ao]s?\s+)?(?:palavras?|frases?|trechos?|express(?:ao|oes)|linhas?|parte)\s+(?:que\s+diz(?:em)?\s+|d[aeo]\s+)?|onde\s+(?:esta|diz)\s+)/.exec(f.slice(em, fim));
    if (capa) em += capa[0].length;
    const alvo = veio.slice(em, fim).trim();
    if (formas[0].marca === "link" && OUTRA_COISA.test(limparFrase(alvo))) return null;
    if (alvo === "" || VAGO.test(limparFrase(alvo))) return { formas, alvo: null, onde: onde ?? (limparFrase(alvo) || null), ...resto };
    return { formas, alvo, onde, ...resto };
  };
  const marcas = (m: RegExpExecArray, a: number, liga: boolean): Forma[] => [m[a], m[a + 1]].filter(Boolean).map(x => ({ marca: x as "negrito" | "italico", liga }));
  let m: RegExpExecArray | null;

  // Negrito e itálico.
  if ((m = new RegExp(`^${TIRE}\\s+(?:o\\s+)?${MARCA}(?:\\s+${EM}\\s+(.+))?$`).exec(f))) return pedir(m, 3, marcas(m, 1, false));
  if ((m = new RegExp(`^${TIRE}\\s+(.+?)\\s+d[eo]\\s+${MARCA}$`).exec(f))) return pedir(m, 1, marcas(m, 2, false));
  if ((m = new RegExp(`^${PONHA}\\s+(.+?)\\s+(?:em|com|de|n[oa])\\s+${MARCA}$`).exec(f))) return pedir(m, 1, marcas(m, 2, true));
  if ((m = new RegExp(`^(?:${PONHA}\\s+)?(?:em\\s+|o\\s+|um\\s+)?${MARCA}\\s*(?::|\\s${EM}\\s|\\s)\\s*(.+)$`).exec(f))) return pedir(m, 3, marcas(m, 1, true));
  if ((m = /^negrit(?:e|ar?)\s+(.+)$/.exec(f))) return pedir(m, 1, [{ marca: "negrito", liga: true }]);
  if ((m = new RegExp(`^(.+?)\\s+em\\s+${MARCA}$`).exec(f))) return pedir(m, 1, marcas(m, 2, true));

  // Subtítulo.
  const sub = (liga: boolean): Forma[] => [{ marca: "subtitulo", liga }];
  if ((m = new RegExp(`^${PONHA}\\s+(.+?)\\s+(?:em|como|vir(?:ar|e)|ser|n?um)\\s+(?:um\\s+)?subtitulo$`).exec(f)) || (m = /^(.+?)\s+(?:e|vira|como|deve\s+ser|vai\s+ser)\s+(?:um\s+)?subtitulo$/.exec(f))) return pedir(m, 1, sub(true));
  if ((m = new RegExp(`^(?:${PONHA}\\s+)(?:em|como)\\s+subtitulo\\s*:?\\s+(.+)$`).exec(f))) return pedir(m, 1, sub(true));
  if ((m = new RegExp(`^${TIRE}\\s+(.+?)\\s+d[eo]\\s+subtitulo$`).exec(f))) return pedir(m, 1, sub(false));

  // Link.
  if ((m = new RegExp(`^${TIRE}\\s+(?:o\\s+|os\\s+)?links?(?:\\s+${EM}\\s+(.+))?$`).exec(f))) return pedir(m, 1, [{ marca: "link", destino: null }]);
  const link: Forma[] = [{ marca: "link", destino }], falta: Partial<PedidoDeForma> = destino ? {} : { semDestino: true };
  const PARA = "(?:\\s+(?:(?:que\\s+)?(?:lev\\w+|apont\\w+)\\s+(?:para|pra|a)|para|pra|com|ate|:))?";
  if ((m = new RegExp(`^${PONHA}\\s+(?:um\\s+|o\\s+)?link\\s+${EM}\\s+(.+?)${PARA}$`).exec(f))) return pedir(m, 1, link, falta);
  if ((m = new RegExp(`^${PONHA}\\s+(.+?)\\s+(?:com|como|em|n?um)\\s+(?:um\\s+)?link${PARA}$`).exec(f))) return pedir(m, 1, link, falta);
  if ((m = new RegExp(`^link(?:e|ar?)\\s+(.+?)${PARA}$`).exec(f))) return pedir(m, 1, link, falta);
  if (destino && (m = new RegExp(`^(?:${PONHA}\\s+)?(.+?)\\s+(?:lev\\w+|deve\\s+levar)\\s+(?:para|pra|a)$`).exec(f))) return pedir(m, 1, link);
  return null;
}

/** Aplica o pedido num texto. Sem palavras ditas, vale para o texto inteiro. “A entrada gratuita” também acha “Entrada gratuita”. */
export function aplicarForma(texto: string, p: PedidoDeForma): { texto: string; vezes: number } {
  const alvos = p.alvo === null ? [null] : [p.alvo, p.alvo.replace(/^(?:[oa]s?|uma?)\s+/i, "")];
  for (const alvo of alvos) {
    let t = texto, vezes = 0;
    for (const forma of p.formas) { const r = formatarTrecho(t, alvo, forma); t = r.texto; vezes = Math.max(vezes, r.vezes); }
    if (vezes) return { texto: t, vezes };
  }
  return { texto, vezes: 0 };
}

/** O que aconteceu, para a marca com Desfazer. */
export function frasesDaForma(p: PedidoDeForma): string {
  const alvo = p.alvo ?? "o texto", f = p.formas[0], nomes = p.formas.map(x => (x.marca === "italico" ? "itálico" : x.marca)).join(" e ");
  if (f.marca === "link") return f.destino ? `${alvo} leva para ${destinoEscrito(f.destino)}` : `Link tirado: ${alvo}`;
  if (f.marca === "subtitulo") return f.liga ? `Subtítulo: ${alvo}` : `Texto comum: ${alvo}`;
  return f.liga ? `Em ${nomes}: ${alvo}` : `Sem ${nomes}: ${alvo}`;
}

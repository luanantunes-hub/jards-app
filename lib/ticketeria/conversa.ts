import { normalizar } from "@/lib/ticketeria/paineis";

// A conversa do chat da Ticketeria (Luan, 23/12/2026): dúvida técnica (“o que é ponto de equilíbrio?”), leitura dos números da casa (“por que as vendas caíram?”)
// comparação com o mercado (“minha lotação está boa?”) e estimativa do que ainda não existe (“quanto venderia um show de jazz?”). Aqui, sem servidor: o que é conversa e não painel nem comando, e como a resposta é lida para a tela.
// Quem responde é lib/ticketeria/conversa-ia.ts; o cartão é components/ticketeria/ConversaDoChat.tsx.

export type Fonte = { n: number; titulo: string; url: string };
/** O que a rota manda, uma linha de JSON por vez. `limpa`: o que veio antes era só o aviso de que ia pesquisar. */
export type EventoDaConversa =
  | { t: "procura"; q: string } | { t: "limpa" } | { t: "texto"; v: string } | { t: "fonte"; fonte: Fonte } | { t: "fim" }
  | { t: "erro"; motivo: "desligada" | "ocupada" | "falha" | "teto" };
export type Turno = { pergunta: string; resposta: string };
export const MAX_PERGUNTA = 300;
export const MAX_TURNOS = 6;

const limpa = (frase: string) => normalizar(frase).replace(/[“”"']/g, "").replace(/\s+/g, " ").trim();
const semTitulos = (f: string, titulos: readonly string[]) => titulos.map(t => limpa(t)).filter(t => t.length >= 3).reduce((s, t) => s.split(t).join(" "), f).replace(/\s+/g, " ").trim();

// “Mercado Pago” e “Mercado Municipal” são nomes, não o mercado.
const DE_FORA = /\bbench?\s?mark\w*|\bmercado\b(?!\s+(?:pago|livre|municipal|central|publico|novo|velho|modelo))|\b(?:media|padrao|referencia|numeros|dados|tendencias?)\s+(?:do|da|de|dos|das|no|na)\s+(?:setor|mercado|brasil|pais|teatros?|casas?|eventos|shows?|segmento|area)\b|\b(?:no|do|o) setor(?: cultural| de eventos| de shows| de teatro)\b|\bconcorr\w+|\b(?:outr[oa]s|demais)\s+(?:casas?|teatros?|produtor\w*|produtoras?|espacos culturais|ticketeiras?|bilheterias)\b|\b(?:sympla|eventim|ticketmaster|ingresse|eventbrite|ingresso\.com|bileto|fever|shotgun)\b/;
const EXPLICAR = /^(?:me\s+)?(?:expli\w+|ensin\w+|defin\w+)\b|^(?:o\s+)?que\s+(?:e|sao|significa\w*|quer dizer)\b|^(?:como\s+(?:funciona\w*|calcul\w+|se calcula|faco|fazer|posso|devo|melhor\w+|aument\w+|reduz\w+|diminu\w+|vend\w+ mais|precific\w+|defin\w+|negoci\w+|evit\w+|divulg\w+))\b|^(?:por\s?que|pq|porque)\b|^(?:qual|quais)\s+(?:e\s+|sao\s+)?(?:a|as|o|os)?\s*(?:diferencas?|vantage\w+|riscos?|lei|leis|regras?|melhor(?:es)?|formulas?|estrategias?)\b/;
const OPINAR = /\bvale a pena\b|^(?:devo|deveria|sera que|e melhor|compensa)\b|\b(?:esta|estao|ta|e|sao|foi)\s+(?:bom|boa|bons|boas|ruim|ruins|normal|normais|car[oa]s?|barat[oa]s?|alt[oa]s?|baix[oa]s?|acima|abaixo)\b|\bo que (?:voce|vc) (?:acha|faria|recomenda|sugere)\b|\b(?:me\s+)?(?:recomend\w+|aconselh\w+)\b|\b(?:lei|legislacao|imposto|issqn|iss|ecad|nota fiscal|alvara|meia[- ]entrada (?:e|por) lei|codigo do consumidor|procon|lgpd)\b.*\?$/;
/** Imaginar o que ainda não existe: estimar a demanda, o público ou o preço de um show novo. Nenhum painel responde; a conversa estima. (“Previsão de vendas”, sozinha, abre as vendas do evento.) */
const IMAGINAR = /\bdemanda\b|\bprevis(?:ao|oes)\b(?!\s*(?:de vendas?)?[?.!\s]*$)|\b(?:prever|preveja|preve)\b|\b(?:estimativas?|estim(?:e|ar|a))\b|\bsimul(?:e|ar|a|acao|acoes)\b|\bviabilidade\b|\be se (?:eu|a gente|nos)\b|\bainda nao (?:existe|existem|criei|marquei|anunciei|lancei|fiz)\b|\b(?:venderia|viria|lotaria|encheria|esgotaria|renderia|arrecadaria|faturaria|cobraria|caberia)m?\b|\bquanto (?:eu )?(?:devo |posso |deveria |da para )?cobrar\b|\bpreco ideal\b/;
/** Começa mandando mexer na tela ou num cadastro: comando, mesmo que cite uma palavra de conversa. */
const COMANDO = /^(?:por favor\s+)?(?:ponh\w*|poe|por(?!\s*que\b)|bot\w*|coloc\w*|tir[ae]\w*|remov\w*|lev[ae]\w*|mand[ae]\w*|reenvi\w*|desfa[zc]\w*|volt[ae]\w*|cri[ae]\w*|abr[aei]\w*|renome\w*|arquiv\w*|cancel[ae]\w*|apag\w*|paus[ae]\w*|mud[ae]\w*|troqu?[ae]\w*|filtr\w*|reembols[ae]\w*|novo|nova)\b/;

/** A frase é para conversar, e não para montar um painel nem mexer na tela. `titulos`: os eventos da casa, que podem ter “mercado” no nome. */
export function pareceConversa(frase: string, titulos: readonly string[] = []): boolean {
  const f = semTitulos(limpa(frase), titulos);
  if (!f || COMANDO.test(f)) return false;
  return DE_FORA.test(f) || EXPLICAR.test(f) || OPINAR.test(f) || IMAGINAR.test(f);
}

/** Com a conversa aberta, “e no Rio?”, “mas isso é por sessão?”: continua o assunto em vez de virar pedido à tela. */
export function continuaConversa(frase: string): boolean {
  const f = limpa(frase);
  return !COMANDO.test(f) && /^(?:e|mas|entao|ou|isso|esse|essa|nesse|nessa|desse|dessa|qual (?:a )?fonte|de onde|tem certeza|detalh\w+|resum\w+|continue)\b/.test(f);
}

/** É uma pergunta, mesmo sem palavra conhecida: serve quando nenhum leitor da tela a entendeu. */
export const ehPergunta = (frase: string) => /\?\s*$/.test(frase) || /^(?:qual|quais|quant[oa]s?|como|quando|onde|quem|por ?que|pq|o que|que|sera|devo|posso|existe|tem)\b/.test(limpa(frase));

/** A sugestão pede um painel ou um gráfico: vai para quem monta a tela, não para a conversa. */
export const pedePainel = (frase: string) => /\b(?:painel|paineis|grafico|graficos)\b/.test(limpa(frase)) || COMANDO.test(limpa(frase));

/** A saída pronta de um acompanhamento quando a frase era uma pergunta que a tela não atende. */
export const conversarSobre = (frase: string) => ({ rotulo: "Conversar sobre isso", frase: `me explique: ${frase.trim()}`.slice(0, MAX_PERGUNTA) });

/** O fim da resposta: as próximas perguntas, numa linha só dela. Enquanto o texto ainda chega, a linha pela metade já fica de fora. */
export function separarSeguir(texto: string): { corpo: string; seguir: string[] } {
  const i = texto.search(/(?:^|\n)\s*\**SEGUIR\b/);
  if (i < 0) return { corpo: texto.replace(/\n\s*\**S(?:E(?:G(?:U(?:I)?)?)?)?$/, "").trimEnd(), seguir: [] };
  const seguir = texto.slice(i).replace(/^\s*\**SEGUIR\**\s*:?\**/, "").split(/[|\n]/).map(s => s.replace(/\[\[\d+\]\]/g, "").replace(/^[\s\-•*]+|[\s*]+$/g, "")).filter(s => s.length > 3 && s.length <= 90);
  return { corpo: texto.slice(0, i).trimEnd(), seguir: seguir.slice(0, 3) };
}

export type Pedaco = { tipo: "texto"; v: string; forte?: boolean } | { tipo: "fonte"; n: number };
export type BlocoDaConversa = { tipo: "paragrafo"; pedacos: Pedaco[] } | { tipo: "titulo"; pedacos: Pedaco[] } | { tipo: "lista"; itens: Pedaco[][] } | { tipo: "tabela"; cabeca: Pedaco[][]; linhas: Pedaco[][][] };

export function lerPedacos(linha: string): Pedaco[] {
  const saida: Pedaco[] = [];
  for (const parte of linha.split(/(\[\[\d+\]\]|\*\*[^*]+\*\*)/)) {
    if (!parte) continue;
    const fonte = /^\[\[(\d+)\]\]$/.exec(parte);
    if (fonte) { const n = Number(fonte[1]); if (!saida.some((p, i) => i >= saida.length - 3 && p.tipo === "fonte" && p.n === n)) saida.push({ tipo: "fonte", n }); }
    else if (/^\*\*[^*]+\*\*$/.test(parte)) saida.push({ tipo: "texto", v: parte.slice(2, -2), forte: true });
    else saida.push({ tipo: "texto", v: parte.replace(/\*\*/g, "") });
  }
  return saida;
}

const celulas = (l: string) => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => lerPedacos(c.trim()));
const ehTabela = (l: string) => /^\s*\|.*\|/.test(l);
const ehRisco = (l: string) => /^\s*\|?[\s:|-]+$/.test(l) && l.includes("-");

/** O texto da resposta em blocos: parágrafo, lista, tabela (a casa ao lado do mercado). Só isso; nada de HTML. */
export function lerBlocosDaConversa(corpo: string): BlocoDaConversa[] {
  const blocos: BlocoDaConversa[] = [];
  // A IA às vezes escreve <br>: vira quebra de linha; outra marca de HTML some.
  const linhas = corpo.replace(/<br\s*\/?>/gi, "\n").replace(/<\/?[a-z][^>\n]{0,60}>/gi, "").split("\n");
  for (let i = 0; i < linhas.length; i++) {
    const l = linhas[i];
    if (!l.trim()) continue;
    if (ehTabela(l)) {
      const tabela: string[] = [];
      while (i < linhas.length && ehTabela(linhas[i])) tabela.push(linhas[i++]);
      i--;
      const uteis = tabela.filter(x => !ehRisco(x)).map(celulas);
      if (uteis.length > 1) blocos.push({ tipo: "tabela", cabeca: uteis[0], linhas: uteis.slice(1) });
      continue;
    }
    const item = /^\s*(?:[-•*]|\d+[.)])\s+(.*)$/.exec(l);
    if (item) {
      const ultimo = blocos.at(-1);
      if (ultimo?.tipo === "lista" && linhas[i - 1]?.trim()) ultimo.itens.push(lerPedacos(item[1]));
      else blocos.push({ tipo: "lista", itens: [lerPedacos(item[1])] });
      continue;
    }
    const titulo = /^\s*#{1,6}\s+(.*)$/.exec(l);
    blocos.push(titulo ? { tipo: "titulo", pedacos: lerPedacos(titulo[1]) } : { tipo: "paragrafo", pedacos: lerPedacos(l.trim()) });
  }
  return blocos;
}

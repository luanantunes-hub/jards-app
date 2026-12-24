// "Descreva a sala e ela aparece desenhada" (padrão de shapeof.ai: a pessoa diz o resultado e confere o rascunho). Lê a frase sem IA ("plateia de 10 fileiras de 20 com corredor, 8 mesas de 6 na
// frente e pista para 300"), vira partes, e as partes viram blocos, mesas, camarotes e pistas no desenho, já com o setor de cada uma. Nada é gravado aqui: o desenho fica na tela, com Desfazer, até a
// pessoa salvar. O que o leitor não entende a IA reescreve nestas mesmas formas (COMANDOS.sala). Só lógica. Testes: tests/ticketeria-descrever-sala.test.ts.

import { NUMERO, fraseComoVeio, juntarNomes, lerNumero, limparFrase, plural } from "@/lib/ticketeria/chat-de-tela";
import { ESPACO_ENTRE_PARTES, atribuirSetor, caixaDoDesenho, comPalcoDoDesenho, desenhoVazio, maisUmaPista, posicionarPista, resolverConflitos, tirarPista, type DesenhoDaSala } from "@/lib/ticketeria/desenho-da-sala";
import { MAX_FILEIRAS, MAX_LUGARES_NA_FILEIRA } from "@/lib/ticketeria/mapa";
import { CAMAROTE_MAX, MAX_BLOCOS, MESA_MAX, MESA_MIN, blocoNovo, calcularLayout, colunasDoCamarote, modeloArena, modeloContinental, modeloCorredorCentral, modeloLeque, modeloTresBlocos, palcoAcima, raioDaMesa, type Bloco, type FormaDoGrupo, type Layout } from "@/lib/ticketeria/mapa-layout";
import { encaixa } from "@/lib/ticketeria/mapa-layout-editor";

export type LugarDaParte = "depois" | "frente" | "lados";
export type ParteDaSala = { /** Como a pessoa a chamou; null = o nome de costume. */ nome: string | null; onde: LugarDaParte } & (
  | { forma: "fileiras"; fileiras: number; /** Em cada fileira, da frente para trás. */ lugares: number[]; estilo: "reto" | "corredor" | "tres" | "leque" | "arena" }
  | { forma: "mesa" | "camarote"; quantos: number; lugares: number }
  | { forma: "pista"; pessoas: number });
export type PedidoDaSala = { tipo: "desenhar"; partes: ParteDaSala[]; doZero: boolean } | { tipo: "tirar"; forma: "mesa" | "camarote" | "fileiras" | "pista" } | { tipo: "limpar" };

const LUGARES = "(?:lugares?|cadeiras?|poltronas?|assentos?|pessoas?|cads?)";
const CADA = "(?:\\s+(?:em\\s+)?(?:cada(?:\\s+(?:uma|um|fileira|mesa))?|por\\s+(?:fileira|fila|mesa|camarote)))?";
const FILEIRAS = "(?:fileiras?|filas?|carreiras?|linhas?)";
const MILHAR = "(?:\\d{1,3}(?:\\.\\d{3})+|\\d{1,3}\\s*mil|\\d{1,6}|mil)";
const milhar = (t: string) => (t === "mil" ? 1000 : /mil$/.test(t) ? Number(t.replace(/\s*mil$/, "")) * 1000 : Number(t.replace(/\./g, "")));

/** Cada jeito de dizer uma parte, com o que ela vira. A ordem importa: a mais específica primeiro. */
const FORMAS: readonly { re: RegExp; ler: (m: RegExpExecArray) => ParteLida | null }[] = [
  // "200 lugares em 10 fileiras"
  { re: new RegExp(`(?<![\\d.])(\\d{1,4})\\s+${LUGARES}\\s+(?:(?:distribuid|dividid|separad)[oa]s\\s+)?em\\s+(${NUMERO})\\s+${FILEIRAS}`, "g"), ler: m => { const total = Number(m[1]), n = lerNumero(m[2]); return n >= 1 && total >= n ? { forma: "fileiras", fileiras: n, lugares: repartir(total, n) } : null; } },
  // "fileiras de A a J com 20 lugares"
  { re: new RegExp(`${FILEIRAS}\\s+(?:d[ae]\\s+)?([a-z])\\s+(?:a|ate)\\s+(?:a\\s+)?([a-z])\\b\\s*,?\\s*(?:de|com|tendo)?\\s*(${NUMERO})\\b(?:\\s+${LUGARES})?${CADA}`, "g"), ler: m => { const n = m[2].charCodeAt(0) - m[1].charCodeAt(0) + 1; return n >= 1 ? { forma: "fileiras", fileiras: n, lugares: Array(n).fill(lerNumero(m[3])) } : null; } },
  // "10 fileiras de 20", "10 fileiras com 20 cadeiras cada"
  { re: new RegExp(`\\b(${NUMERO})\\s+${FILEIRAS}(?:\\s+(?:retas?|curvas?|numeradas?))?\\s*,?\\s*(?:de|com|x|por|tendo)?\\s*(?:cada\\s+(?:uma\\s+)?(?:com|de)\\s+)?(${NUMERO})\\b(?:\\s+${LUGARES})?${CADA}`, "g"), ler: m => { const n = lerNumero(m[1]); return { forma: "fileiras", fileiras: n, lugares: Array(Math.max(0, n)).fill(lerNumero(m[2])) }; } },
  // "8 mesas de 6"
  { re: new RegExp(`\\b(${NUMERO})\\s+mes(?:a|inha)s?(?:\\s+(?:redondas?|bistro))?(?:\\s*(?:de|com|para|pra)\\s+(?:cada\\s+(?:uma\\s+)?com\\s+)?(${NUMERO})\\b(?:\\s+${LUGARES})?${CADA})?`, "g"), ler: m => ({ forma: "mesa", quantos: lerNumero(m[1]), lugares: m[2] ? lerNumero(m[2]) : 4 }) },
  { re: new RegExp(`\\b(${NUMERO})\\s+(?:camarotes?|frisas?|bangalos?|lounges?)(?:\\s*(?:de|com|para|pra)\\s+(${NUMERO})\\b(?:\\s+${LUGARES})?${CADA})?`, "g"), ler: m => ({ forma: "camarote", quantos: lerNumero(m[1]), lugares: m[2] ? lerNumero(m[2]) : 6 }) },
  // "300 pessoas em pé"
  { re: new RegExp(`(?<![\\d.])(${MILHAR})\\s+(?:${LUGARES}\\s+)?em\\s+pe\\b`, "g"), ler: m => ({ forma: "pista", pessoas: milhar(m[1]) }) },
  // "pista premium para 300", "área em pé de 1.000"
  { re: new RegExp(`\\b(pista(?:\\s+(?!para|pra|de\\b|com\\b|e\\b)[a-z]+){0,2}|area\\s+em\\s+pe|em\\s+pe)\\s+(?:para|pra|de|com)\\s+(?:ate\\s+)?(${MILHAR})(?:\\s+${LUGARES})?`, "g"), ler: m => ({ forma: "pista", pessoas: milhar(m[2]), nomeNaFrase: /^pista\s+\S/.test(m[1]) ? m[1].length : 0 }) },
  // "10 x 20"
  { re: /(?<![\d.,])(\d{1,2})\s*x\s*(\d{1,2})(?![\d.,])/g, ler: m => ({ forma: "fileiras", fileiras: Number(m[1]), lugares: Array(Number(m[1])).fill(Number(m[2])) }) },
];
type ParteLida = ({ forma: "fileiras"; fileiras: number; lugares: number[] } | { forma: "mesa" | "camarote"; quantos: number; lugares: number } | { forma: "pista"; pessoas: number; /** O nome vem escrito no começo do trecho ("pista premium"), com este tamanho. */ nomeNaFrase?: number });

/** 205 em 10 fileiras: as de trás levam o que sobra. */
function repartir(total: number, n: number): number[] {
  const base = Math.floor(total / n), sobra = total % n;
  return Array.from({ length: n }, (_, i) => base + (i >= n - sobra ? 1 : 0));
}

const MODO = /\bcorredor(?:es)?\b|\bleque\b|\bcurv[ao]s?\b|\barco\b|\bmeia[\s-]lua\b|\barena\b|\bpalco\s+(?:no\s+meio|no\s+centro|central)\b|\b(?:tres|3)\s+blocos\b|\blaterais?\b|\bdos?\s+lados?\b|\bde\s+cada\s+lado\b|\bem\s+volta\b|\b(?:na|bem\s+na|mais\s+(?:a|na))\s+frente\b|\b(?:no\s+fundo|atras|em\s+cima)\b|\bret[ao]s?\b/;
const SEPARA = /\s*(?:[,;:.]|\be\b|\bmais\b|\bdepois\b|\balem\s+d[aeo]s?\b|\btambem\b)\s*/;
// O que sobra em volta de um nome de setor: verbos, artigos e ligações.
const COMECO = /^(?:(?:quero|queria|pode|vamos|a\s+sala\s+(?:tem|e)|ela\s+tem|aqui\s+tem|tem|temos|sao|desenh\w*|mont\w*|ponh\w*|coloc\w*|cri[ae]\w*|acrescent\w*|adicion\w*|faca|faz\w*|inclu\w*|refa\w*|troqu\w*|com|uma?|uns|umas|[oa]s?|n[oa]s?|em|setor(?:es)?|area|do\s+setor|d[aeo]s?|tudo|por|do\s+zero|de\s+novo|sala|para|pra|que|seja[m]?|sendo)\s+)+/;
const FIM = /\s+(?:com|de|tem|tendo|para|pra|em|n[oa]s?|d[aeo]s?|uma?|sao|sendo|seja|:)$/;
const NAO_E_NOME = /^(?:|com|de|em|sala|teatro|espaco|casa|palco|frente|fundo|meio|lado|lados|laterais|volta|mais|e|a|o|as|os|uma?|quero|tem|tudo|zero|so|cada|numerad[oa]s?|marcad[oa]s?|sentad[oa]s?|fileiras?|mesas?|camarotes?|desenh\w*|mont\w*|ponh\w*|coloc\w*|acrescent\w*|adicion\w*|refa\w*|faca|cri[ae]\w*|inclu\w*|nela|nele|aqui|ai|por favor)$/;

/** O nome de setor dentro de um pedaço de frase, com a escrita de quem falou. `inicio`: onde o pedaço começa. */
function acharNome(f: string, bruto: string, inicio: number, fim: number, { depois }: { depois: boolean }): string | null {
  let a = inicio, b = fim;
  const cortar = () => { while (a < b && f[a] === " ") a++; while (b > a && f[b - 1] === " ") b--; };
  cortar();
  if (depois) {
    // "… na plateia", "… no setor VIP": só vale com a ligação.
    const liga = /^(?:n[oa]s?|para\s+[oa]|do|da|chamad[oa]s?(?:\s+de)?|com\s+o\s+nome(?:\s+de)?)\s+(?:setor\s+|area\s+)?/.exec(f.slice(a, b));
    if (!liga) return null;
    a += liga[0].length;
  } else {
    for (let m = COMECO.exec(`${f.slice(a, b)} `); m; m = COMECO.exec(`${f.slice(a, b)} `)) { a = Math.min(b, a + m[0].length); if (a >= b) return null; }
    for (let m = FIM.exec(` ${f.slice(a, b)}`); m; m = FIM.exec(` ${f.slice(a, b)}`)) { b -= Math.min(b - a, m[0].length); if (a >= b) return null; }
  }
  cortar();
  const nome = f.slice(a, b);
  if (NAO_E_NOME.test(nome) || nome.split(" ").length > 4 || !/^[\p{L}\p{N}][\p{L}\p{N} ºª-]*$/u.test(nome) || /^\d+$/.test(nome)) return null;
  const escrito = bruto.slice(a, b);
  return escrito === escrito.toLowerCase() ? escrito.charAt(0).toUpperCase() + escrito.slice(1) : escrito;
}

/** O que a frase pede para o desenho da sala. Null: não fala de fileiras, mesas, camarotes nem pistas (ou não deu para ler). */
export function lerDescricaoDaSala(frase: string): PedidoDaSala | null {
  const f = limparFrase(frase), bruto = fraseComoVeio(frase);
  if (!f || f.length !== bruto.length) return null;
  const nega = /\b(?:nao|nunca)\b/.test(f);
  const achados: { i: number; fim: number; parte: ParteLida }[] = [];
  for (const { re, ler } of FORMAS) for (const m of f.matchAll(re)) {
    const i = m.index, fim = i + m[0].length;
    if (achados.some(x => i < x.fim && fim > x.i)) continue;
    const parte = ler(m as RegExpExecArray);
    if (parte) achados.push({ i, fim, parte });
  }
  achados.sort((x, y) => x.i - y.i);
  if (achados.length === 0) {
    if (nega || frase.includes("?")) return null;
    if (/^(?:limp\w*|apag\w*|tir\w*|zer\w*|comec\w*)\s+(?:tudo|a\s+sala(?:\s+toda)?|o\s+(?:desenho|mapa)(?:\s+todo)?|de\s+novo|do\s+zero)$/.test(f)) return { tipo: "limpar" };
    const tirar = /^(?:tir\w*|apag\w*|remov\w*|sem)\s+(?:tod[oa]s\s+)?(?:[oa]s?\s+)?(mesas?|camarotes?|fileiras?|pistas?)$/.exec(f)?.[1];
    return tirar ? { tipo: "tirar", forma: tirar.startsWith("mesa") ? "mesa" : tirar.startsWith("cama") ? "camarote" : tirar.startsWith("fil") ? "fileiras" : "pista" } : null;
  }
  if (nega) return null;
  const doZero = /^(?:refa\w*|recomec\w*)\b|\bdo\s+zero\b|\btudo\s+de\s+novo\b|^(?:troqu\w*|troc\w*)\s+tudo\b|\bno\s+lugar\s+de\s+tudo\b/.test(f);
  // Entre uma parte e outra, cada pedaço da frase é um jeito da parte de antes ("com corredor") ou o nome da próxima ("e um balcão de").
  const jeito = achados.map(() => ""), nome: (string | null)[] = achados.map(() => null);
  for (let k = 0; k <= achados.length; k++) {
    let a = k === 0 ? 0 : achados[k - 1].fim;
    const b = k === achados.length ? f.length : achados[k].i;
    const pedacos: { a: number; b: number }[] = [];
    while (a < b) {
      const s = SEPARA.exec(f.slice(a, b));
      const ate = s ? a + s.index : b;
      pedacos.push({ a, b: ate });
      a = s ? ate + Math.max(1, s[0].length) : b;
    }
    pedacos.forEach((p, i) => {
      const texto = f.slice(p.a, p.b), ultimo = i === pedacos.length - 1 && k < achados.length;
      const colado = k > 0 && i === 0;
      if (k > 0 && MODO.test(texto) && !(ultimo && /\b(?:com|de|para|tem|em|uma?)$/.test(texto) && !/corredor/.test(texto) && i > 0)) { jeito[k - 1] += ` ${texto}`; if (colado) nome[k - 1] ??= acharNome(f, bruto, p.a, p.b, { depois: true }); return; }
      if (colado) { const dele = acharNome(f, bruto, p.a, p.b, { depois: true }); if (dele) { nome[k - 1] ??= dele; return; } }
      if (ultimo) { if (MODO.test(texto)) jeito[k] += ` ${texto}`; nome[k] = acharNome(f, bruto, p.a, p.b, { depois: false }); }
    });
  }
  const partes = achados.flatMap(({ i, parte }, k): ParteDaSala[] => {
    const j = jeito[k], onde: LugarDaParte = /\blaterais?\b|\blados?\b|\bem\s+volta\b/.test(j) ? "lados" : /\bfrente\b/.test(j) ? "frente" : "depois";
    const chamada = nome[k] && MODO.test(limparFrase(nome[k]!)) ? null : nome[k];
    if (parte.forma === "pista") {
      const { nomeNaFrase, ...resto } = parte, escrito = nomeNaFrase ? bruto.slice(i, i + nomeNaFrase) : null;
      return resto.pessoas >= 1 && resto.pessoas <= 200_000 ? [{ ...resto, nome: escrito ? escrito.charAt(0).toUpperCase() + escrito.slice(1) : chamada, onde }] : [];
    }
    if (parte.forma !== "fileiras") return parte.quantos >= 1 && parte.lugares >= 1 ? [{ ...parte, nome: chamada, onde }] : [];
    if (parte.fileiras < 1 || parte.lugares.some(n => n < 1)) return [];
    const semCorredor = /\bsem\s+corredor/.test(j);
    const estilo = /\barena\b|\bpalco\s+(?:no|central)/.test(`${j} ${f}`) && achados.length === 1 ? "arena" : /\bleque\b|\bcurv|\barco\b|\bmeia[\s-]lua\b/.test(j) ? "leque" : /\b(?:dois|2|duas)\s+corredores\b|\b(?:tres|3)\s+blocos\b/.test(j) ? "tres" : /\bcorredor/.test(j) && !semCorredor ? "corredor" : "reto";
    return [{ ...parte, estilo, nome: chamada, onde }];
  });
  return partes.length ? { tipo: "desenhar", partes, doZero } : null;
}

/** Com o desenho aberto: "desfaça" e "salve a sala". */
export function comandoDoDesenho(frase: string): "desfazer" | "salvar" | null {
  const f = limparFrase(frase);
  if (/^(?:desfa\w*|volt(?:e|a|ar))(?:\s+(?:isso|atras|o\s+(?:ultimo|desenho)))?$/.test(f)) return "desfazer";
  return /^(?:(?:pode\s+)?salv\w*(?:\s+(?:a\s+sala|o\s+(?:desenho|mapa)))?|pronto|ficou\s+(?:bom|otimo)|pode\s+gravar)$/.test(f) ? "salvar" : null;
}

// ─── Do pedido para o desenho ───────────────────────────────────────────────

/** Um setor da sala, já criado ou ainda em rascunho (`novo`: só é criado quando a pessoa salva a sala). */
export type SetorNoDesenho = { id: string; nome: string; numerado: boolean; lugares: number; novo?: true };
export type SalaDesenhada = { desenho: DesenhoDaSala; /** Os setores que a descrição pediu e a sala não tinha. */ novos: SetorNoDesenho[]; /** O que entrou, em palavras. */ feito: string; avisos: string[] };

const DE_COSTUME = { fileiras: "Plateia", mesa: "Mesas", camarote: "Camarotes", pista: "Pista" } as const;
const FOLGA_DA_MESA = 1.4;
const mesmo = (a: string, b: string) => limparFrase(a) === limparFrase(b);
export const idDeRascunho = (nome: string, usados: readonly string[]) => { const base = `novo-${limparFrase(nome).replace(/[^a-z0-9]+/g, "-")}`; let id = base; for (let n = 2; usados.includes(id); n++) id = `${base}-${n}`; return id; };

/** Põe as partes no desenho: cada uma centrada atrás do que já existe (ou na frente, ou dos lados, se a pessoa disse), com o setor dela. */
export function desenharPartes(antes: DesenhoDaSala, pedido: Extract<PedidoDaSala, { tipo: "desenhar" }>, setores: readonly SetorNoDesenho[]): SalaDesenhada {
  let d: DesenhoDaSala = pedido.doZero ? { ...desenhoVazio(), cores: antes.cores, ...(antes.fundo ? { fundo: antes.fundo } : {}) } : antes;
  const novos: SetorNoDesenho[] = [], avisos: string[] = [], feito: string[] = [];
  const setorDe = (p: ParteDaSala, lugares: number): SetorNoDesenho => {
    const todos = [...setores, ...novos], nome = p.nome ?? DE_COSTUME[p.forma];
    const achado = todos.find(s => mesmo(s.nome, nome));
    if (achado) return achado;
    // Sem nome na frase e um setor só, ainda sem nada no desenho: as fileiras são dele.
    if (!p.nome && p.forma === "fileiras" && todos.length === 1 && !d.blocos.some(b => b.setor === todos[0].id) && !/\b(?:pista|em pe|area)\b/.test(limparFrase(todos[0].nome))) return todos[0];
    const novo: SetorNoDesenho = { id: idDeRascunho(nome, todos.map(s => s.id)), nome: nome.slice(0, 120), numerado: p.forma !== "pista", lugares, novo: true };
    novos.push(novo);
    return novo;
  };

  for (const p of pedido.partes) {
    if (p.forma === "pista") {
      const setor = setorDe(p, p.pessoas);
      if (d.blocos.some(b => b.setor === setor.id)) { avisos.push(`${setor.nome} já tem lugares marcados e não vira pista.`); continue; }
      if (!setor.novo && setor.lugares !== p.pessoas) avisos.push(`${setor.nome} já existe, com ${plural(setor.lugares, "pessoa", "pessoas")}. Para mudar, toque nela na lista de setores.`);
      const caixa = caixaDoDesenho(tirarPista(d, setor.id));
      d = maisUmaPista(tirarPista(d, setor.id), setor.id, setor.lugares);
      const area = d.areas.find(a => a.setor === setor.id);
      if (!area) { avisos.push("Não cabem mais pistas nesta sala."); continue; }
      const meio = caixa ? (caixa.x0 + caixa.x1) / 2 : 0;
      if (caixa) d = posicionarPista(d, setor.id, meio - area.largura / 2, p.onde === "frente" ? caixa.y0 - ESPACO_ENTRE_PARTES - area.altura : area.y);
      feito.push(`${setor.nome} para ${plural(setor.lugares, "pessoa", "pessoas")}`);
      continue;
    }
    const livres = MAX_BLOCOS - d.blocos.length;
    if (p.forma === "fileiras") {
      const fileiras = Math.min(p.fileiras, MAX_FILEIRAS), lugares = p.lugares.slice(0, fileiras).map(n => Math.min(n, MAX_LUGARES_NA_FILEIRA)), maior = Math.max(...lugares);
      if (fileiras < p.fileiras) avisos.push(`Um setor tem no máximo ${MAX_FILEIRAS} fileiras.`);
      if (p.lugares.some(n => n > MAX_LUGARES_NA_FILEIRA)) avisos.push(`Uma fileira tem no máximo ${MAX_LUGARES_NA_FILEIRA} lugares.`);
      const arena = p.estilo === "arena" && d.blocos.length + d.areas.length === 0 && fileiras * 4 <= MAX_FILEIRAS;
      const lateral = Math.max(2, Math.round(maior / 4));
      const modelo: Layout = arena ? modeloArena(fileiras, maior, Math.max(4, Math.round(maior * 0.7)))
        : p.estilo === "leque" ? modeloLeque(fileiras, lugares[0], 0, Math.max(12, Math.ceil(maior / 2)))
        : p.estilo === "tres" && maior >= 8 ? modeloTresBlocos(fileiras, lateral, maior - 2 * lateral)
        : p.estilo === "corredor" ? modeloCorredorCentral(fileiras, maior) : modeloContinental(fileiras, maior);
      if (modelo.blocos.length > livres) { avisos.push(`A sala tem no máximo ${MAX_BLOCOS} blocos.`); continue; }
      // As fileiras com números diferentes (a conta não fechou redonda) seguem a lista.
      const blocos = modelo.blocos.length === 1 && new Set(lugares).size > 1 ? [{ ...modelo.blocos[0], fileiras: modelo.blocos[0].fileiras.map((x, i) => ({ ...x, lugares: lugares[i] ?? maior })) }] : modelo.blocos;
      const total = blocos.reduce((s, b) => s + b.fileiras.reduce((t, x) => t + x.lugares, 0), 0);
      const setor = setorDe(p, total);
      d = colocar(tirarPista(d, setor.id), { ...modelo, blocos }, p.onde === "lados" ? "depois" : p.onde, setor.id, arena);
      feito.push(`${plural(fileiras, "fileira", "fileiras")} de ${new Set(lugares).size > 1 ? `${Math.min(...lugares)} a ${maior}` : maior} em ${setor.nome}`);
      continue;
    }
    const quantos = Math.min(p.quantos, livres);
    if (quantos < p.quantos) avisos.push(quantos > 0 ? `Coube${quantos === 1 ? "" : "ram"} ${quantos} de ${p.quantos}: a sala tem no máximo ${MAX_BLOCOS} blocos.` : `A sala tem no máximo ${MAX_BLOCOS} blocos.`);
    if (quantos < 1) continue;
    const lugares = Math.max(p.forma === "mesa" ? MESA_MIN : 1, Math.min(p.forma === "mesa" ? MESA_MAX : CAMAROTE_MAX, p.lugares));
    if (lugares !== p.lugares) avisos.push(p.forma === "mesa" ? `Uma mesa tem de ${MESA_MIN} a ${MESA_MAX} lugares.` : `Um camarote tem até ${CAMAROTE_MAX} lugares.`);
    const setor = setorDe(p, quantos * lugares);
    d = colocarGrupos(tirarPista(d, setor.id), p.forma, quantos, lugares, p.onde, setor.id);
    feito.push(`${p.forma === "mesa" ? plural(quantos, "mesa", "mesas") : plural(quantos, "camarote", "camarotes")} de ${lugares}`);
  }
  if (!d.palco && d.blocos.length + d.areas.length > 0) d = { ...d, palco: d.blocos.length ? palcoAcima(d.blocos) : { x: 0, y: 0, largura: 6, altura: 1.6, rotulo: "Palco" } };
  return { desenho: comPalcoDoDesenho(resolverConflitos(d)), novos: novos.filter(s => d.blocos.some(b => b.setor === s.id) || d.areas.some(a => a.setor === s.id)), feito: juntarNomes(feito), avisos };
}

const proximosIds = (d: DesenhoDaSala, quantos: number): string[] => { const usados = new Set(d.blocos.map(b => b.id)), ids: string[] = []; for (let n = 1; ids.length < quantos; n++) if (!usados.has(`b${n}`)) ids.push(`b${n}`); return ids; };

/** Os blocos de um modelo, centrados atrás (ou na frente) do que já existe. */
function colocar(d: DesenhoDaSala, modelo: Layout, onde: "depois" | "frente", setor: string, comPalco: boolean): DesenhoDaSala {
  const caixa = caixaDoDesenho(d), dele = calcularLayout({ ...modelo, palco: null }).caixa, ids = proximosIds(d, modelo.blocos.length);
  const dx = caixa ? encaixa((caixa.x0 + caixa.x1) / 2 - (dele.x0 + dele.x1) / 2) : 0;
  const dy = caixa ? encaixa(onde === "frente" ? caixa.y0 - ESPACO_ENTRE_PARTES - dele.y1 : caixa.y1 + ESPACO_ENTRE_PARTES - dele.y0) : 0;
  const novos = modelo.blocos.map((b, i) => ({ ...b, id: ids[i], setor: null, x: b.x + dx, y: b.y + dy }));
  return atribuirSetor({ ...d, blocos: [...d.blocos, ...novos], palco: comPalco && !caixa ? modelo.palco : d.palco }, ids, setor);
}

/** As mesas ou os camarotes, em filas da largura do que já existe, ou metade de cada lado. */
function colocarGrupos(d: DesenhoDaSala, forma: FormaDoGrupo, quantos: number, lugares: number, onde: LugarDaParte, setor: string): DesenhoDaSala {
  const colunas = colunasDoCamarote(lugares, forma === "camarote" ? Math.min(lugares, lugares > 9 ? 4 : 3) : undefined);
  const largura = forma === "mesa" ? 2 * raioDaMesa(lugares) + 1 : colunas * 1.25 + 0.5, altura = forma === "mesa" ? largura : Math.ceil(lugares / colunas) * 1.25 + 0.5;
  const px = largura + FOLGA_DA_MESA, py = altura + FOLGA_DA_MESA;
  const caixa = caixaDoDesenho(d), meio = caixa ? (caixa.x0 + caixa.x1) / 2 : 0;
  const lugar: { x: number; y: number }[] = [];
  // Numa sala ainda vazia, "nas laterais" deixa o meio livre para a plateia que vem depois.
  const lados = caixa ?? { x0: -10, x1: 10, y0: 0 };
  if (onde === "lados" && quantos > 1) {
    const esquerda = Math.ceil(quantos / 2);
    for (let i = 0; i < quantos; i++) { const naEsquerda = i < esquerda, k = naEsquerda ? i : i - esquerda; lugar.push({ x: naEsquerda ? lados.x0 - 2 - largura / 2 : lados.x1 + 2 + largura / 2, y: lados.y0 + altura / 2 + k * py }); }
  } else {
    const alvo = Math.max(caixa ? caixa.x1 - caixa.x0 : 0, Math.ceil(Math.sqrt(quantos * 1.8)) * px);
    const porFila = Math.max(1, Math.min(quantos, Math.floor((alvo + FOLGA_DA_MESA) / px))), filas = Math.ceil(quantos / porFila);
    const topo = !caixa ? 0 : onde === "frente" ? caixa.y0 - ESPACO_ENTRE_PARTES - (filas * py - FOLGA_DA_MESA) : caixa.y1 + ESPACO_ENTRE_PARTES;
    for (let i = 0; i < quantos; i++) { const fila = Math.floor(i / porFila), nesta = Math.min(porFila, quantos - fila * porFila); lugar.push({ x: meio + (i % porFila - (nesta - 1) / 2) * px, y: topo + altura / 2 + fila * py }); }
  }
  const nomes = new Set(d.blocos.flatMap(b => b.fileiras.map(f => f.nome))), prefixo = forma === "mesa" ? "M" : "C", ids = proximosIds(d, quantos);
  let n = 0;
  const novos: Bloco[] = lugar.map((l, i) => {
    do n++; while (nomes.has(`${prefixo}${n}`));
    return blocoNovo({ id: ids[i], setor, x: Math.round(l.x * 2) / 2, y: Math.round(l.y * 2) / 2, fileiras: [{ nome: `${prefixo}${n}`, lugares }], grupo: { forma, inteiro: forma === "camarote", ...(forma === "camarote" ? { colunas } : {}) } });
  });
  return { ...d, blocos: [...d.blocos, ...novos] };
}

/** "Tire as mesas", "limpe a sala". O mesmo desenho, se não havia nada a tirar. */
export function tirarDoDesenho(d: DesenhoDaSala, pedido: Exclude<PedidoDaSala, { tipo: "desenhar" }>): DesenhoDaSala {
  if (pedido.tipo === "limpar") return d.blocos.length + d.areas.length ? { ...d, blocos: [], areas: [], palco: null } : d;
  if (pedido.forma === "pista") return d.areas.length ? { ...d, areas: [] } : d;
  const blocos = d.blocos.filter(b => (pedido.forma === "fileiras" ? Boolean(b.grupo) : b.grupo?.forma !== pedido.forma));
  return blocos.length === d.blocos.length ? d : { ...d, blocos, palco: blocos.length + d.areas.length ? d.palco : null };
}

/** De onde uma sala vazia pode partir: cada começo é uma descrição, desenhada em miniatura no cartão. */
export const COMECOS_DE_SALA = [
  { nome: "Teatro", frase: "Plateia de 10 fileiras de 20 com corredor e balcão de 4 fileiras de 20 com corredor" },
  { nome: "Cinema", frase: "Plateia de 12 fileiras de 15 com corredor" },
  { nome: "Casa com mesas", frase: "Mesas: 16 mesas de 4; camarotes: 4 camarotes de 8 nas laterais" },
  { nome: "Pista", frase: "Pista para 500" },
] as const;

export const EXEMPLOS_DE_SALA = ["10 fileiras de 20 com corredor no meio", "Plateia de 12 fileiras de 24 e balcão de 4 fileiras de 20", "12 mesas de 6 e 4 camarotes de 8 nas laterais", "Pista para 500 e 6 camarotes de 10"] as const;

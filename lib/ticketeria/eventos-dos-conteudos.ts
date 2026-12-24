// A ligação entre os conteúdos da casa e os eventos: quem está em Hamlet, que notícia é de Hamlet. A página do evento mostra sozinha o que está ligado a ele. Aqui: os nomes dos
// eventos (dois podem se chamar igual) e a leitura das frases (“ligue a Maria ao Hamlet”, “todo o elenco está em Hamlet”, “quem está em Hamlet?”). Só lógica.
// O banco: ticketeria_conteudo_itens.eventos (rascunho) e no_ar.eventos (o que o site mostra). Testes: tests/ticketeria-eventos-dos-conteudos.test.ts.

import { acharPorNome, escaparTexto, juntarNomes, limparFrase, type OpcaoDoChat } from "@/lib/ticketeria/chat-de-tela";
import type { Conteudo, Item } from "@/lib/ticketeria/conteudos";

/** `nome` não se repete: dois Hamlet viram “Hamlet · mar/2026” e “Hamlet · sem data”. */
export type EventoDaCasa = { id: string; titulo: string; nome: string };
/** O limite do banco. */
export const MAX_EVENTOS_DO_ITEM = 20;

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export type LinhaDoEvento = { id: string; titulo: string; /** Os inícios das sessões que valem. */ inicios: readonly string[] };
/** Os eventos para escolher: os que ainda vão acontecer (o mais próximo antes), depois os sem data, depois os que já passaram (o último antes). */
export function eventosDaCasa(linhas: readonly LinhaDoEvento[], agora: string): EventoDaCasa[] {
  const com = linhas.map(l => { const s = [...l.inicios].sort(), proxima = s.find(i => i > agora); return { ...l, quando: proxima ?? s.at(-1) ?? null, grupo: proxima ? 0 : s.length ? 2 : 1 }; });
  com.sort((a, b) => a.grupo - b.grupo || (a.grupo === 2 ? (b.quando ?? "").localeCompare(a.quando ?? "") : (a.quando ?? "").localeCompare(b.quando ?? "")) || a.titulo.localeCompare(b.titulo, "pt-BR"));
  const usados = new Set<string>(), igual = (t: string) => com.filter(x => limparFrase(x.titulo) === limparFrase(t)).length > 1;
  return com.map(({ id, titulo, quando }) => {
    const base = igual(titulo) ? `${titulo} · ${quando ? `${MESES[Number(quando.slice(5, 7)) - 1]}/${quando.slice(0, 4)}` : "sem data"}` : titulo;
    let nome = base;
    for (let n = 2; usados.has(nome); n++) nome = `${base} (${n})`;
    usados.add(nome);
    return { id, titulo, nome };
  });
}
export const nomesDosEventos = (ids: readonly string[], eventos: readonly EventoDaCasa[]) => eventos.filter(e => ids.includes(e.id)).map(e => e.nome);

/** Os eventos de um item depois de ligar ou desligar um. O que já não existe na casa sai junto. */
export function comEvento(ids: readonly string[], evento: string, liga: boolean, eventos: readonly EventoDaCasa[]): string[] {
  const vivos = ids.filter(i => i !== evento && eventos.some(e => e.id === i));
  return liga ? (ids.includes(evento) ? [...ids] : [...vivos, evento].slice(0, MAX_EVENTOS_DO_ITEM)) : vivos;
}
/** Quem muda, agrupado pelo que passa a ter: cada grupo é uma gravação. */
export function gruposDaLigacao(itens: readonly Pick<Item, "id" | "eventos">[], evento: string, liga: boolean, eventos: readonly EventoDaCasa[]): { ids: string[]; eventos: string[] }[] {
  const grupos = new Map<string, { ids: string[]; eventos: string[] }>();
  for (const i of itens) {
    if (i.eventos.includes(evento) === liga) continue;
    const novos = comEvento(i.eventos, evento, liga, eventos);
    if (liga && !novos.includes(evento)) continue;
    const chave = novos.join(), g = grupos.get(chave) ?? { ids: [], eventos: novos };
    g.ids.push(i.id); grupos.set(chave, g);
  }
  return [...grupos.values()];
}

// ─── A frase ────────────────────────────────────────────────────────────────

const formas = (t: string) => { const n = limparFrase(t); return [...new Set([n, n.replace(/^(?:o|a|os|as|um|uma)\s+/, "")])].filter(x => x.length >= 2); };
const O_EVENTO = "(?:(?:(?:o|a|est[ea]|ess[ea])\\s+)?(?:pagina|evento|espetaculo|peca|show|montagem|temporada|festival|concerto|musical)\\s+(?:(?:d[aeo]|chamad[ao])\\s+)?(?:(?:evento|espetaculo|peca|show)\\s+(?:d[aeo]\\s+)?)?)?(?:(?:o|a|os|as)\\s+)?";

/** O evento no FIM da frase: o texto dele e quais eventos têm esse nome. O nome mais comprido vale antes. */
function eventoNoFim(f: string, eventos: readonly EventoDaCasa[]): { fonte: string; quais: EventoDaCasa[] } | null {
  const nomes = eventos.flatMap(e => [e.nome, e.titulo].flatMap(formas)).sort((a, b) => b.length - a.length);
  const achado = nomes.find(n => f === n || (f.endsWith(n) && /[^\p{L}\p{N}]/u.test(f.charAt(f.length - n.length - 1))));
  if (!achado) return null;
  const peloNome = eventos.filter(e => formas(e.nome).includes(achado));
  return { fonte: escaparTexto(achado), quais: peloNome.length ? peloNome : eventos.filter(e => formas(e.titulo).includes(achado)) };
}

/** “Ana Lima em Hamlet” → “Ana Lima” e o Hamlet; as posições são as da frase limpa. Com dois do mesmo nome, vale o mais próximo: a tela mostra e a pessoa troca. */
export function separarEvento(limpa: string, eventos: readonly EventoDaCasa[]): { ate: number; evento: string } | null {
  const ev = eventoNoFim(limpa, eventos);
  const m = ev && new RegExp(`^(.+?)[\\s,]+(?:em|no|na|do|da|de|para|pra|ao|a)\\s+${O_EVENTO}${ev.fonte}$`).exec(limpa);
  return m ? { ate: m[1].length, evento: ev.quais[0].id } : null;
}
/** Um evento citado no título de uma notícia: “Estreia de Hamlet”. Nome curto demais não conta. */
export function eventoCitado(texto: string, eventos: readonly EventoDaCasa[]): string | null {
  const f = limparFrase(texto);
  const achou = [...eventos].sort((a, b) => b.titulo.length - a.titulo.length).find(e => { const n = limparFrase(e.titulo); return n.length >= 4 && new RegExp(`(?<![\\p{L}\\p{N}])${escaparTexto(n)}(?![\\p{L}\\p{N}])`, "u").test(f); });
  return achou?.id ?? null;
}

export type LigacaoLida = { tipo: "ligar"; ids: string[]; evento: string; liga: boolean } | { tipo: "filtrar"; evento: string | null } | { tipo: "duvida"; pergunta: string; opcoes: OpcaoDoChat[] };
const PEDE = String.raw`(?:por\s+favor\s+)?(?:(?:eu\s+)?(?:quero|queria|preciso(?:\s+de)?|gostaria\s+de|vamos|da\s+para|pode|favor)\s+)?`;
const LIGA = "(?:ligu?\\w*|vincul\\w*|associ\\w*|relacion\\w*|conect\\w*|junt[ae]\\w*|marc\\w*|marqu\\w*)", POE = "(?:ponh\\w*|por|coloqu\\w*|coloc\\w*|bot[ae]\\w*|inclu\\w*|adicion\\w*|acrescent\\w*|lev[ae]\\w*|escal\\w*|mostr\\w*|coloqu\\w*)";
const DESLIGA = "(?:deslig\\w*|desvincul\\w*|desassoci\\w*|solt\\w*|separ\\w*)", TIRA = "(?:tir[ae]\\w*|remov\\w*|retir\\w*)";
const ESTA = "(?:esta|estao|e|sao|faz(?:em)?(?:\\s+parte)?|atua\\w*|participa\\w*|trabalha\\w*|entra\\w*|aparece\\w*|fica\\w*|vai|vao|pertence\\w*|fala\\w*)", EM = "(?:em|no|na|nos|nas|d[aeo]s?|aos?|as?|com|sobre|para|pra)";

export type ContextoDaLigacao = {
  aberto: Conteudo; /** O que está na tela: “todos” são estes. */ itens: readonly Item[]; /** Todos os do cadastro: um nome vale mesmo com a lista filtrada. */ todos: readonly Item[]; item: Item | null;
  eventos: readonly EventoDaCasa[]; /** O filtro ligado. */ doEvento: string | null; /** As palavras que dizem “um item”, em regex. */ nomesDoItem: string; /** O pedaço como a pessoa escreveu. */ como: (pedaco: string) => string;
};

/** null = a frase não fala de ligação. */
export function lerLigacao(frase: string, ctx: ContextoDaLigacao): LigacaoLida | null {
  const f = frase.replace(/\s+(?:mesmo|ne|agora|hoje|por\s+favor)$/, "");
  const { aberto, itens, todos, item, eventos } = ctx, cadastro = escaparTexto(limparFrase(aberto.nome));
  const duvida = (pergunta: string, opcoes: OpcaoDoChat[] = []): LigacaoLida => ({ tipo: "duvida", pergunta, opcoes: opcoes.slice(0, 4) });
  if (ctx.doEvento && /^(?:(?:mostr\w*|ver|veja|volt\w*\s+(?:a|para))\s+)?(?:tudo|todos|todas|todo\s+mundo|a\s+lista\s+(?:toda|inteira)|sem\s+filtro|tir[ae]\w*\s+o\s+filtro|limp\w*\s+o\s+filtro)(?:\s+(?:os|as)\s+\w+)?$/.test(f)) return { tipo: "filtrar", evento: null };

  const ESTE = new RegExp(`^(?:est[ea]|ess[ea]|isso|isto|el[ea]|[ao])?(?:\\s*(?:${ctx.nomesDoItem}))?$`);
  const TODOS = new RegExp(`^(?:tudo|todos|todas|todo\\s+mundo|(?:tod[ao]s?\\s+)?(?:(?:o|a|os|as|est[ea]s?|ess[ea]s?)\\s+)?(?:${cadastro}|pessoal|turma|lista|itens|pessoas|(?:${ctx.nomesDoItem})s)(?:\\s+(?:tod[ao]s?|inteir[ao]))?)$`);
  /** De quem a frase fala; string = o nome que não achou. */
  const quem = (alvo: string): Item[] | string | "?" => {
    const a = alvo.trim();
    if (item && ESTE.test(a)) return [item];
    if (a === "") return "?";
    if (TODOS.test(a)) return [...itens];
    const um = (t: string) => { const limpo = t.replace(new RegExp(`^(?:(?:o|a|os|as)\\s+)?(?:(?:${ctx.nomesDoItem})\\s+)?(?:(?:o|a)\\s+)?`), "") || t; return acharPorNome(todos, limpo, i => [i.titulo]); };
    const inteiro = um(a);
    if (inteiro.length === 1) return inteiro;
    const partes = a.split(/\s*,\s*(?:e\s+)?|\s+e\s+/).filter(Boolean), achados: Item[] = [];
    if (partes.length > 1) for (const p of partes) { const l = um(p); if (l.length !== 1) return p; achados.push(l[0]); }
    return partes.length > 1 ? [...new Map(achados.map(i => [i.id, i])).values()] : a;
  };
  const responder = (alvo: string, liga: boolean, quais: readonly EventoDaCasa[], porCerto: boolean): LigacaoLida | null => {
    const dizer = (nome: string, e: EventoDaCasa) => (liga ? `ligue ${nome} ao evento ${e.nome}` : `desligue ${nome} do evento ${e.nome}`);
    const lista = quem(alvo);
    if (typeof lista === "string") {
      // “Ponha Pedro Paulo no Hamlet”, sem Pedro no cadastro, é gente nova: outro leitor cuida.
      if (!porCerto) return null;
      if (!todos.length) return duvida(`Ainda não há nada em ${aberto.nome} para ligar.`);
      const parecidos = lista === "?" ? [] : acharPorNome(todos, lista, i => [i.titulo]), dito = ctx.como(lista).replace(/^(?:o|a|os|as)\s+/i, "");
      const novo = lista !== "?" && !parecidos.length && liga && aberto.jeito === "retratos" && /^\p{Lu}/u.test(dito) ? [{ rotulo: `Cadastrar ${dito}`, frase: `cadastre ${dito} em ${quais[0].nome}` }] : [];
      return duvida(lista === "?" ? `Quem ou o quê de ${aberto.nome}?` : parecidos.length ? "Qual deles?" : `Não achei “${dito}” em ${aberto.nome}.`,
        [...novo, ...(lista === "?" && itens.length > 1 ? [{ rotulo: `Tudo em ${aberto.nome}`, frase: dizer("todos", quais[0]) }] : []), ...(parecidos.length ? parecidos : todos).map(i => ({ rotulo: i.titulo, frase: dizer(i.titulo, quais[0]) }))]);
    }
    if (!lista.length) return duvida(`Ainda não há nada em ${aberto.nome} para ligar.`);
    // Dois eventos com o mesmo nome: ao desligar, vale o que está ligado.
    const servem = liga ? quais : quais.filter(e => lista.some(i => i.eventos.includes(e.id)));
    if (!servem.length) return duvida(`${lista.length === 1 ? lista[0].titulo : "Ninguém daqui"} não está em ${quais[0].titulo}.`);
    if (servem.length > 1) return duvida(`Qual ${servem[0].titulo}?`, servem.map(e => ({ rotulo: e.nome, frase: dizer(lista.length === 1 ? lista[0].titulo : ctx.como(alvo.trim()), e) })));
    return { tipo: "ligar", ids: lista.map(i => i.id), evento: servem[0].id, liga };
  };

  const ev = eventoNoFim(f, eventos);
  if (!ev) {
    // “Bota a Maria e o João nos dois espetáculos”: fala de gente que já está aqui e de evento, sem o nome. Não é gente nova.
    const vago = new RegExp(`^${PEDE}(?:${POE}|${LIGA})\\s+(.+?)\\s+${EM}\\s+(?:(?:os|as|um|uma|outr[ao]s?|dois|duas|ambos|ambas|todos|todas|mesm[ao]s?|n?est[ea]s?|n?ess[ea]s?)\\s+)*(?:evento|espetaculo|peca|show|montagem|montagen)s?$`).exec(f), gente = vago && quem(vago[1]);
    if (Array.isArray(gente) && gente.length && eventos.length) return duvida(/s$/.test(f) ? "Um evento por vez. Qual primeiro?" : "A qual evento?", eventos.map(e => ({ rotulo: e.nome, frase: `ligue ${gente.length === itens.length && gente.length > 1 ? "todos" : juntarNomes(gente.map(i => i.titulo))} ao evento ${e.nome}` })));
    // Pede para ligar, sem dizer (ou sem existir) o evento.
    const m = new RegExp(`^${PEDE}${LIGA}\\s+(.+?)(?:\\s+(?:ao?s?|com|em|n[oa])\\s+(?:um\\s+|outro\\s+|algum\\s+)?(?:evento\\s*)?(.*))?$`).exec(f);
    if (!m || !/\bevento\b/.test(f) && typeof quem(m[1]) === "string") return null;
    if (!eventos.length) return duvida("A casa ainda não tem eventos. Crie um em Programação e volte aqui.", [{ rotulo: "Abrir a programação", frase: "abra a programação" }]);
    const alvo = quem(m[1]), nome = Array.isArray(alvo) ? (alvo.length === 1 ? alvo[0].titulo : "todos") : item?.titulo ?? "todos";
    return duvida(m[2] ? `Não achei o evento “${ctx.como(m[2])}”. Qual deles?` : "A qual evento?", eventos.map(e => ({ rotulo: e.nome, frase: `ligue ${nome} ao evento ${e.nome}` })));
  }
  // “Apague a Estreia de Hamlet”: o evento está no nome da notícia, não na ligação.
  const noTitulo = todos.some(i => { const t = limparFrase(i.titulo); return t !== limparFrase(ev.quais[0].titulo) && f.endsWith(t) && new RegExp(`${ev.fonte}$`).test(t); });
  if (noTitulo) return null;
  const E = `${O_EVENTO}${ev.fonte}$`, le = (r: string) => new RegExp(`^${r}`).exec(f);

  const nega = le(`(.*?)\\s*\\b(?:nao\\s+${ESTA}(?:\\s+mais)?|saiu|sairam|sai|saem|deixou|deixaram)\\s+(?:${EM}\\s+)?${E}`) ?? le(`${PEDE}${DESLIGA}\\s+(?:(.+?)\\s+)?${EM}\\s+${E}`) ?? le(`${PEDE}${TIRA}\\s+(?:(.+?)\\s+)?${EM}\\s+${E}`);
  if (nega) return responder(nega[1] ?? "", false, ev.quais, true);

  // “Quem está em Hamlet?”, “só os de Hamlet”, “mostre o elenco de Hamlet”.
  const GRUPO = `(?:quem|quais|tudo|todos|todas|(?:(?:o|a|os|as|quais|que)\\s+)?(?:${cadastro}|pessoas|itens|gente|(?:${ctx.nomesDoItem})s?)|os|as|o|a)`;
  const filtra = le(`${PEDE}(?:me\\s+)?(?:(?:mostr\\w*|ver|veja|list\\w*|filtr\\w*|procur\\w*|busc\\w*|abr\\w*)\\s+)?(?:(?:so|somente|apenas)\\s+)?${GRUPO}\\s+(?:que\\s+)?(?:${ESTA}\\s+)?(?:em|no|na|d[aeo]s?|sobre|ligad[ao]s?\\s+ao?|por)\\s+${E}`)
    ?? le(`${PEDE}(?:filtr\\w*|(?:mostr\\w*\\s+)?(?:so|somente|apenas))\\s+(?:(?:por|pel[ao]|em|no|na|d[aeo])\\s+)?${E}`) ?? le(`quem\\s+(?:e\\s+que\\s+)?(?:faz|interpreta|encena|monta)\\s+${E}`) ?? le(`(?:em|no|na|do|da)\\s+${E}`);
  const afirma = /^(?:tod[ao]s?|tudo)\b/.test(f) || (new RegExp(`\\b${ESTA}\\s+`).test(f) && !/^(?:quem|quais|que|mostr|ver|veja|list|so|somente|apenas|filtr)\b/.test(f));
  if (filtra && !afirma && !(item && /^(?:em|no|na|do|da)\s/.test(f))) {
    if (ev.quais.length === 1) return { tipo: "filtrar", evento: ev.quais[0].id };
    const com = ev.quais.filter(e => todos.some(i => i.eventos.includes(e.id)));
    return com.length === 1 ? { tipo: "filtrar", evento: com[0].id } : duvida(`Qual ${ev.quais[0].titulo}?`, ev.quais.map(e => ({ rotulo: e.nome, frase: `mostre só os de ${e.nome}` })));
  }

  const certo = le(`${PEDE}${LIGA}\\s+(?:(.+?)\\s+)?${EM}\\s+${E}`);
  if (certo) return responder(certo[1] ?? "", true, ev.quais, true);
  const diz = le(`(?:(.+?)\\s+)?${ESTA}\\s+(?:parte\\s+)?${EM}\\s+${E}`) ?? le(`${PEDE}${POE}\\s+(?:(.+?)\\s+)?${EM}\\s+${E}`) ?? (item ? le(`()(?:em|no|na|do|da)\\s+${E}`) : null);
  return diz ? responder(diz[1] ?? "", true, ev.quais, false) : null;
}

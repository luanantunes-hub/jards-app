// O assistente da Programação (pedido do dono, 18/12/2026): uma IA pequena, no cabeçalho da lista de eventos, que cria e edita
// evento e informa sobre ele numa frase. Nada de texto longo nem de janela: ela entende o pedido, responde numa linha e propõe
// uma ação, que só acontece quando a pessoa confirma. Este arquivo é só lógica (sem banco): entender a frase com atalhos locais,
// sem custo, e escrever as frases. A rota é app/api/ticketeria/lojas/[id]/assistente; a IA (quando o atalho não entende) está
// em assistente-ia.ts. Testes: tests/ticketeria-assistente.test.ts.

import type { SituacaoDoEvento } from "@/lib/ticketeria/estados";

export type EventoDoAssistente = { id: string; titulo: string; situacao: SituacaoDoEvento };

/** Quando a sessão por vir acontece (ou se não há nenhuma). */
export type Quando = "hoje" | "semana" | "mes" | "sem_sessao";
/** A ordem da lista. */
export type Ordem = "vendas" | "data" | "nome";
/**
 * O recorte da lista de eventos que o chat moldou (Luan, 18/12/2026: "a lista é uma view filtrada por IA"). Cada parte vira uma peça
 * em cima da lista, que a pessoa tira ou troca.
 */
export type Recorte = { situacao: SituacaoDoEvento | null; quando: Quando | null; ordem: Ordem | null };
export const QUANDOS: readonly Quando[] = ["hoje", "semana", "mes", "sem_sessao"];
export const ORDENS: readonly Ordem[] = ["vendas", "data", "nome"];
export const recorteVazio = (r: Recorte) => !r.situacao && !r.quando && !r.ordem;

/** O recorte que a frase pede ("rascunhos", "com sessão esta semana", "do mais vendido"), lido de uma frase já normalizada. */
export function lerRecorte(f: string): Recorte {
  const situacao = f.match(/\b(rascunho|publicado|cancelado)s?\b/);
  const quando: Quando | null =
    /\bsem sess(?:ao|oes)\b|\bsem data\b/.test(f) ? "sem_sessao"
    : /\bhoje\b/.test(f) ? "hoje"
    : /\bsemana\b/.test(f) ? "semana"
    : /\bmes\b/.test(f) ? "mes"
    : null;
  const ordem: Ordem | null =
    /\bmais vend\w*|\bvende(?:m)? mais\b|\bvendas?\b|\bvendid\w*/.test(f) ? "vendas"
    : /\b(?:alfabetic\w*|por nome|de a a z|a-z)\b/.test(f) ? "nome"
    : /\b(?:mais proxim\w*|por data|pela data|proxim\w*)\b/.test(f) ? "data"
    : null;
  return { situacao: situacao ? SITUACOES[situacao[1]] : null, quando, ordem };
}

/** As colunas da lista de eventos, ao lado do nome (Luan, 18/12/2026: "as colunas deveriam ser editáveis… tudo pelo chat"). */
export type Coluna = "quando" | "onde" | "preco" | "sessoes" | "vendidos" | "situacao";
export const COLUNAS: readonly Coluna[] = ["quando", "onde", "preco", "sessoes", "vendidos", "situacao"];
export const COLUNAS_PADRAO: readonly Coluna[] = ["quando", "onde", "preco"];
/** Pôr e tirar colunas; `so` = deixar só as citadas ("deixa só a data"). Vale para a lista de eventos e para a de espaços. */
export type PedidoDeColunas<C extends string = Coluna> = { mostrar: C[]; tirar: C[]; so: boolean };

const PALAVRAS_DA_COLUNA: readonly [Coluna, RegExp][] = [
  ["sessoes", /\b(?:quantas sess\w*|numero de sess\w*|sess(?:ao|oes))\b/],
  ["preco", /\b(?:precos?|valor(?:es)?|quanto custa\w*)\b/],
  ["vendidos", /\b(?:vendid\w*|vendas?|ocupacao|ingressos)\b/],
  ["situacao", /\b(?:situac\w*|status)\b/],
  ["onde", /\b(?:onde|local|lugar|cidades?)\b/],
  ["quando", /\b(?:datas?|quando|proxima sessao|horas?|horarios?)\b/],
];

/** As colunas citadas na frase (já normalizada), na ordem em que aparecem. `antes`: uma expressão que vale primeiro ("próxima sessão" é a data). */
function colunasCitadas<C extends string>(f: string, palavras: readonly [C, RegExp][], antes?: readonly [RegExp, C]): C[] {
  const achadas: [number, C][] = [];
  let resto = antes ? f.replace(antes[0], m => { achadas.push([f.indexOf(m), antes[1]]); return " ".repeat(m.length); }) : f;
  for (const [coluna, re] of palavras) {
    const m = resto.match(re);
    if (m && !achadas.some(([, c]) => c === coluna)) { achadas.push([m.index ?? 0, coluna]); resto = resto.replace(re, " ".repeat(m[0].length)); }
  }
  return achadas.sort((a, b) => a[0] - b[0]).map(([, c]) => c);
}

const VERBO_DE_TIRAR = /^(?:pode )?(?:tira|tire|tirar|esconde|esconda|esconder|oculta|oculte|ocultar|remove|remova|remover)\b/;
const VERBO_DE_MOSTRAR = /^(?:pode )?(?:mostra|mostre|mostrar|exibe|exiba|exibir|poe|ponha|por|coloca|coloque|colocar|inclui|inclua|incluir|adiciona|adicione|adicionar|quero ver|deixa|deixe|deixar|ver)\b/;

/**
 * Pôr ou tirar colunas de uma lista ("mostra quantas sessões", "tira o onde", "deixa só a data"). Só vale quando a frase fala de
 * coluna, ou começa com o verbo e cita uma coluna sem citar um item da lista (`citaItem`) nem pedir outra coisa (`pedeOutraCoisa`:
 * "mostra os mais vendidos" é ordem, não coluna).
 */
export function lerPedidoDeColunas<C extends string>(f: string, palavras: readonly [C, RegExp][], { citaItem, pedeOutraCoisa, antes }: { citaItem: boolean; pedeOutraCoisa: boolean; antes?: readonly [RegExp, C] }): PedidoDeColunas<C> | null {
  const tirar = VERBO_DE_TIRAR.test(f);
  const falaDeColuna = /\bcolunas?\b/.test(f);
  if (!falaDeColuna && (citaItem || !(tirar || VERBO_DE_MOSTRAR.test(f)))) return null;
  if (!falaDeColuna && !tirar && pedeOutraCoisa) return null;
  // "Tira a data e põe a cidade": cada parte com o seu verbo.
  const partes = f.split(/\s*(?:,|\be\b(?=\s+(?:poe|ponha|coloca|coloque|mostra|mostre|tira|tire|esconde|esconda|inclui|inclua|adiciona|adicione)\b))\s*/);
  const mostrar: C[] = [], tira: C[] = [];
  let tirando = tirar;
  for (const parte of partes) {
    if (VERBO_DE_TIRAR.test(parte)) tirando = true;
    else if (VERBO_DE_MOSTRAR.test(parte)) tirando = false;
    for (const c of colunasCitadas(parte, palavras, antes)) (tirando ? tira : mostrar).push(c);
  }
  if (!mostrar.length && !tira.length) return null;
  return { mostrar, tirar: tira, so: !tirar && /\b(?:so|somente|apenas)\b/.test(f) };
}

/** As colunas da lista de eventos que a frase pede. */
export const lerColunas = (f: string, citaEvento: boolean) =>
  lerPedidoDeColunas(f, PALAVRAS_DA_COLUNA, { citaItem: citaEvento, pedeOutraCoisa: !recorteVazio(lerRecorte(f)), antes: [/\bproxima sessao\b/g, "quando"] });

/** As colunas depois do pedido. */
export function aplicarColunas<C extends string>(atuais: readonly C[], pedido: PedidoDeColunas<C>): C[] {
  const base = pedido.so ? [] : atuais.filter(c => !pedido.tirar.includes(c));
  return [...base, ...pedido.mostrar.filter(c => !base.includes(c))];
}

/** O pedido de colunas vindo de fora (da IA), só com as colunas que a lista tem. */
export function validarColunas<C extends string>(r: Record<string, unknown>, validas: readonly C[]): PedidoDeColunas<C> | null {
  const lista = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((c): c is C => validas.includes(c as C)))] : []);
  const mostrar = lista(r.mostrar), tirar = lista(r.tirar);
  return mostrar.length || tirar.length ? { mostrar, tirar, so: r.so === true } : null;
}

/** O que a pessoa pediu. `hora` null na sessão: vale a hora da última sessão do evento. */
export type Intencao =
  | { acao: "informar"; evento: string }
  | { acao: "filtrar"; recorte: Recorte }
  | { acao: "colunas"; colunas: PedidoDeColunas }
  | { acao: "criar"; titulo: string }
  | { acao: "renomear"; evento: string; titulo: string }
  | { acao: "sessao"; evento: string; dia: string; hora: string | null };

export const MAX_TITULO = 200;
const DIAS_DA_SEMANA = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const SITUACOES: Record<string, SituacaoDoEvento> = { rascunho: "rascunho", publicado: "publicado", cancelado: "cancelado" };

/** Minúsculas e sem acento, com o mesmo comprimento do texto (para recortar o original nas mesmas posições). */
export function normalizar(texto: string): string {
  return [...texto.normalize("NFC")].map(c => { const r = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(); return r.length === c.length ? r : c; }).join("");
}

export const limparTitulo = (t: string) => t.trim().replace(/^["“'‘]+|["”'’.!?]+$/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_TITULO);

/** O evento (ou espaço) citado na frase: o título mais longo que aparece nela (ou a frase inteira dentro de um título, com 4 letras ou mais). */
export function acharEvento<T extends { titulo: string }>(frase: string, eventos: readonly T[]): T | null {
  const f = normalizar(frase);
  // O título vale como palavra inteira; título de uma ou duas letras só se for a frase toda.
  const citados = eventos.filter(e => {
    const t = normalizar(e.titulo).trim();
    if (!t) return false;
    if (t.length < 3) return f.trim() === t;
    // O artigo do começo do título é opcional ("sessão do Auto da Compadecida").
    const semArtigo = t.replace(/^(?:o|a|os|as|um|uma)\s+/, "");
    return [t, semArtigo].some(nome => nome.length >= 3 && new RegExp(`(^|[^\\p{L}\\p{N}])${nome.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^\\p{L}\\p{N}]|$)`, "u").test(f));
  }).sort((a, b) => b.titulo.length - a.titulo.length);
  if (citados[0]) return citados[0];
  const curta = f.trim();
  if (curta.length >= 4) return eventos.find(e => normalizar(e.titulo).includes(curta) && normalizar(e.titulo).trim().length >= 3) ?? null;
  return null;
}

const dataUTC = (dia: string) => new Date(`${dia}T12:00:00Z`);
export const somarDias = (dia: string, n: number) => { const d = dataUTC(dia); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const doisDigitos = (n: number) => String(n).padStart(2, "0");

/** O dia citado ("hoje", "amanhã", "domingo", "22/03", "dia 22"), a partir de `hoje` (AAAA-MM-DD, no fuso da casa). */
export function lerDia(frase: string, hoje: string): string | null {
  const f = normalizar(frase);
  if (/\bdepois de amanha\b/.test(f)) return somarDias(hoje, 2);
  if (/\bamanha\b/.test(f)) return somarDias(hoje, 1);
  if (/\bhoje\b/.test(f)) return hoje;
  const data = f.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (data) {
    const [dd, mm] = [Number(data[1]), Number(data[2])];
    let ano = data[3] ? Number(data[3].length === 2 ? `20${data[3]}` : data[3]) : Number(hoje.slice(0, 4));
    let dia = `${ano}-${doisDigitos(mm)}-${doisDigitos(dd)}`;
    if (!data[3] && dia < hoje) { ano += 1; dia = `${ano}-${doisDigitos(mm)}-${doisDigitos(dd)}`; }
    const d = dataUTC(dia);
    return d.getUTCDate() === dd && d.getUTCMonth() + 1 === mm ? dia : null;
  }
  const semana = DIAS_DA_SEMANA.findIndex(nome => new RegExp(`\\b(?:${nome}|${nome.slice(0, 3)})\\b`).test(f));
  if (semana >= 0) {
    const hojeNaSemana = dataUTC(hoje).getUTCDay();
    return somarDias(hoje, ((semana - hojeNaSemana + 7) % 7) || 7);
  }
  const soDia = f.match(/\bdia (\d{1,2})\b/);
  if (soDia) {
    const dd = Number(soDia[1]);
    for (let meses = 0; meses < 3; meses++) {
      const base = dataUTC(`${hoje.slice(0, 7)}-01`);
      base.setUTCMonth(base.getUTCMonth() + meses, dd);
      const dia = base.toISOString().slice(0, 10);
      if (base.getUTCDate() === dd && dia >= hoje) return dia;
    }
  }
  return null;
}

/** A hora citada ("20h", "18:30", "às 21", "20h30"), como HH:MM. */
export function lerHora(frase: string): string | null {
  const f = normalizar(frase);
  const m = f.match(/\b(\d{1,2})\s*(?:h|:)\s*(\d{2})?\b/) ?? f.match(/\bas (\d{1,2})\b/);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  return h <= 23 && min <= 59 ? `${doisDigitos(h)}:${doisDigitos(min)}` : null;
}

/** O atalho local: entende os pedidos mais comuns sem custo. Null quando não entende (aí vai à IA). */
export function acharIntencao(frase: string, eventos: readonly EventoDoAssistente[], hoje: string): Intencao | null {
  const original = frase.normalize("NFC").trim();
  const f = normalizar(original);
  if (!f) return null;

  const renomear = f.match(/\b(?:renomear|renomeia|renomeie|(?:troca|trocar|troque|muda|mudar|mude) o (?:nome|titulo))\b(.*?)\bpara\b/);
  if (renomear) {
    const evento = acharEvento(renomear[1], eventos);
    const titulo = limparTitulo(original.slice((renomear.index ?? 0) + renomear[0].length));
    return evento && titulo ? { acao: "renomear", evento: evento.id, titulo } : null;
  }

  // Colunas antes de sessão e de criar: "mostra quantas sessões" não é sessão nova, e "adiciona a coluna cidade" não é evento novo.
  const colunas = lerColunas(f, Boolean(acharEvento(f, eventos)));
  if (colunas) return { acao: "colunas", colunas };

  if (/\bsess(?:ao|oes)\b/.test(f)) {
    const evento = acharEvento(f.replace(/\bsess(?:ao|oes)\b/g, " "), eventos);
    // O título sai da frase antes de ler o dia e a hora ("Noite de Sábado" não é um sábado).
    const nome = evento ? normalizar(evento.titulo).trim() : "";
    const resto = evento ? f.replace(nome, " ").replace(nome.replace(/^(?:o|a|os|as|um|uma)\s+/, ""), " ") : f;
    const dia = lerDia(resto, hoje);
    if (evento && dia) return { acao: "sessao", evento: evento.id, dia, hora: lerHora(resto) };
    // Sem evento citado, "sessão" fala da lista ("o que tem sessão esta semana"): segue para o recorte.
    if (evento) return null;
  }

  const criar = f.match(/^(?:quero )?(?:criar?|crie|cadastrar?|cadastre|novo evento|nova pe[cç]a|adicionar?|adicione)\b(?:\s+(?:o|um|uma))?(?:\s+novo)?(?:\s+(?:evento|espetaculo|show|peca))?(?:\s+(?:chamad[oa]|com o nome|de nome))?[\s:]*/);
  if (criar) {
    const titulo = limparTitulo(original.slice(criar[0].length));
    return titulo ? { acao: "criar", titulo } : null;
  }

  const evento = acharEvento(f, eventos);
  const recorte = lerRecorte(f);
  if (!evento && !recorteVazio(recorte)) return { acao: "filtrar", recorte };
  return evento ? { acao: "informar", evento: evento.id } : null;
}

// ─── Validação ──────────────────────────────────────────────────────────────

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A intenção vinda de fora (da IA ou do "confirmar" da tela), conferida campo a campo contra os eventos da loja. */
export function validarIntencao(bruta: unknown, eventos: readonly EventoDoAssistente[], hoje: string): Intencao | null {
  if (!bruta || typeof bruta !== "object") return null;
  const r = bruta as Record<string, unknown>;
  const evento = typeof r.evento === "string" && eventos.some(e => e.id === r.evento) ? r.evento : null;
  const titulo = typeof r.titulo === "string" ? limparTitulo(r.titulo) : "";
  switch (r.acao) {
    case "informar": return evento ? { acao: "informar", evento } : null;
    case "filtrar": {
      const recorte: Recorte = {
        situacao: typeof r.situacao === "string" && r.situacao in SITUACOES ? SITUACOES[r.situacao] : null,
        quando: QUANDOS.find(q => q === r.quando) ?? null,
        ordem: ORDENS.find(o => o === r.ordem) ?? null,
      };
      return recorteVazio(recorte) ? null : { acao: "filtrar", recorte };
    }
    case "colunas": {
      const colunas = validarColunas(r, COLUNAS);
      return colunas ? { acao: "colunas", colunas } : null;
    }
    case "criar": return titulo ? { acao: "criar", titulo } : null;
    case "renomear": return evento && titulo ? { acao: "renomear", evento, titulo } : null;
    case "sessao": {
      const dia = typeof r.dia === "string" && DIA.test(r.dia) && r.dia >= hoje && r.dia <= somarDias(hoje, 730) ? r.dia : null;
      const hora = typeof r.hora === "string" && HORA.test(r.hora) ? r.hora : null;
      return evento && dia ? { acao: "sessao", evento, dia, hora } : null;
    }
    default: return null;
  }
}

// Os conteúdos da casa: o cadastro que a pessoa monta (Notícias, Elenco, Oficinas…) e os itens dele, que o site mostra em mais de um lugar sem ninguém escrever duas
// vezes. Aqui: os campos, a leitura do que vem do banco e da tela, os modelos, a lista colada e o que cada cartão do site mostra. Só lógica, sem banco nem tela.
// O banco: ticketeria_conteudos e ticketeria_conteudo_itens (rascunho nas colunas, o que está no ar em `no_ar`). Testes: tests/ticketeria-conteudos.test.ts.

import { semMarcas } from "@/lib/ticketeria/texto-rico";
import { lerCsv, lerDia } from "@/lib/ticketeria/historico";
import { JEITOS_DOS_CONTEUDOS, lerUrlHttps, slugDaPagina, type JeitoDosConteudos } from "@/lib/ticketeria/site";

export const TIPOS_DE_CAMPO = ["curto", "longo", "imagem", "data", "link"] as const;
export type TipoDeCampo = (typeof TIPOS_DE_CAMPO)[number];
export const ROTULO_DO_TIPO_DE_CAMPO: Record<TipoDeCampo, string> = { curto: "Texto curto", longo: "Texto longo", imagem: "Imagem", data: "Data", link: "Link" };
export type Jeito = JeitoDosConteudos;
export const ORDENS = ["recentes", "nome", "manual"] as const;
export type Ordem = (typeof ORDENS)[number];
export const ROTULO_DA_ORDEM: Record<Ordem, string> = { recentes: "os mais recentes primeiro", nome: "por nome", manual: "na ordem que eu puser" };

export type Campo = { id: string; nome: string; tipo: TipoDeCampo };
export type Imagem = { url: string; alt: string };
export type Valores = Record<string, string | Imagem>;
export type Conteudo = { id: string; nome: string; singular: string; slug: string; campos: Campo[]; jeito: Jeito; ordenar: Ordem; no_menu: boolean; ordem: number };
/** O que o site mostra de um item: a cópia feita quando a pessoa o pôs no ar. */
export type NoAr = { titulo: string; valores: Valores; eventos: string[] };
export type Item = { id: string; slug: string; titulo: string; valores: Valores; eventos: string[]; ordem: number; no_ar: NoAr | null; no_ar_em: string | null; criado_em: string };
/** A ficha de um conteúdo que ainda não existe. */
export type Ficha = Pick<Conteudo, "nome" | "singular" | "campos" | "jeito" | "ordenar" | "no_menu">;
export type ItemLido = { titulo: string; valores: Valores; /** Os eventos em que ele aparece. */ eventos?: string[] };

export const MAX_CONTEUDOS = 20;
export const MAX_CAMPOS = 12;
/** Por conteúdo. O Supabase devolve no máximo 1.000 linhas por consulta. */
export const MAX_ITENS = 500;
export const MAX_ITENS_COLADOS = 200;
export const MAX_DO_CAMPO: Record<TipoDeCampo, number> = { curto: 200, longo: 12000, imagem: 500, data: 10, link: 500 };
export const MAX_TITULO = 160;

export const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const objeto = (v: unknown): Record<string, unknown> => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const umaLinha = (t: string) => t.replace(/\s+/g, " ").trim();
const maiuscula = (t: string) => t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1);

// ─── Ler ────────────────────────────────────────────────────────────────────

/** O id de um campo, pelo nome: fica o mesmo quando o campo muda de nome, para os valores não se perderem. */
export function idDoCampo(nome: string, usados: readonly string[]): string {
  const base = semAcento(nome).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 30) || "campo";
  if (!usados.includes(base)) return base;
  for (let n = 2; ; n++) if (!usados.includes(`${base}_${n}`)) return `${base}_${n}`;
}

const TIPO_PELO_NOME: [TipoDeCampo, RegExp][] = [
  ["imagem", /\b(?:fotos?|fotografias?|imagem|imagens|capa|logos?|logotipos?|marca|retratos?|ilustracao|cartaz)\b/],
  ["link", /\b(?:links?|sites?|url|instagram|insta|facebook|linkedin|youtube|spotify|lattes|portfolio|pagina|video|inscricao\s+online)\b/],
  ["data", /\b(?:data|dia|estreia|nascimento|inicio|termino|publicad[ao]\s+em)\b/],
  ["longo", /\b(?:biografias?|bio|textos?|descric(?:ao|oes)|sinopses?|historias?|curriculos?|conteudo|minibio|release|materia|corpo|sobre|ementa|depoimento|relato|programa)\b/],
];
/** O tipo de um campo pelo nome dele: “foto” é imagem, “biografia” é texto longo; na dúvida, texto curto. */
export const tipoPeloNome = (nome: string): TipoDeCampo => TIPO_PELO_NOME.find(([, r]) => r.test(semAcento(nome)))?.[0] ?? "curto";

export function campoNovo(nome: string, usados: readonly string[], tipo: TipoDeCampo = tipoPeloNome(nome)): Campo {
  return { id: idDoCampo(nome, usados), nome: maiuscula(umaLinha(nome)).slice(0, 40), tipo };
}
/** Os campos com nome, sem repetir. O título não é campo: todo item tem um. */
export function montarCampos(nomes: readonly (string | { nome: string; tipo: TipoDeCampo })[]): Campo[] {
  const campos: Campo[] = [];
  for (const n of nomes) {
    const nome = umaLinha(typeof n === "string" ? n : n.nome);
    if (nome === "" || /^(?:nome|titulo)$/.test(semAcento(nome)) || campos.some(c => semAcento(c.nome) === semAcento(nome)) || campos.length >= MAX_CAMPOS) continue;
    campos.push(campoNovo(nome, campos.map(c => c.id), typeof n === "string" ? undefined : n.tipo));
  }
  return campos;
}

export function lerCampos(json: unknown): Campo[] {
  const campos: Campo[] = [];
  for (const bruto of Array.isArray(json) ? json : []) {
    const c = objeto(bruto);
    if (typeof c.id !== "string" || !/^[a-z0-9_]{1,40}$/.test(c.id) || typeof c.nome !== "string" || !umaLinha(c.nome) || campos.some(x => x.id === c.id)) continue;
    campos.push({ id: c.id, nome: umaLinha(c.nome).slice(0, 40), tipo: (TIPOS_DE_CAMPO as readonly unknown[]).includes(c.tipo) ? (c.tipo as TipoDeCampo) : "curto" });
  }
  return campos.slice(0, MAX_CAMPOS);
}

export type LeituraDoValor = { ok: true; valor: string | Imagem | null } | { ok: false; erro: string };
/** Confere o que a pessoa pôs num campo. `null` = vazio. */
export function lerValor(campo: Campo, bruto: unknown): LeituraDoValor {
  const max = MAX_DO_CAMPO[campo.tipo];
  if (campo.tipo === "imagem") {
    const i = typeof bruto === "string" ? { url: bruto, alt: "" } : objeto(bruto);
    if (typeof i.url !== "string" || i.url.trim() === "") return { ok: true, valor: null };
    const u = lerUrlHttps(i.url);
    return u.ok ? { ok: true, valor: { url: u.url, alt: typeof i.alt === "string" ? umaLinha(i.alt).slice(0, 200) : "" } } : { ok: false, erro: "O endereço da imagem precisa começar com https://." };
  }
  const t = typeof bruto === "string" ? bruto.trim() : "";
  if (t === "") return { ok: true, valor: null };
  if (campo.tipo === "data") { const d = lerData(t); return d ? { ok: true, valor: d } : { ok: false, erro: "Escreva a data como 24/12/2026." }; }
  if (campo.tipo === "link") {
    const u = lerUrlHttps(/^[a-z]+:/i.test(t) ? t : t.startsWith("@") ? `https://instagram.com/${t.slice(1)}` : `https://${t}`);
    return u.ok && /\.[a-z]{2,}/i.test(u.url) && u.url.length <= max ? { ok: true, valor: u.url } : { ok: false, erro: "O link precisa ser um endereço, como https://exemplo.com.br." };
  }
  const limpo = campo.tipo === "curto" ? umaLinha(t) : t.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n");
  return limpo.length > max ? { ok: false, erro: `${campo.nome} pode ter até ${max.toLocaleString("pt-BR")} letras.` } : { ok: true, valor: limpo };
}

/** Os valores de um item, só dos campos que existem e só o que serve. */
export function lerValores(campos: readonly Campo[], json: unknown): Valores {
  const v = objeto(json), saida: Valores = {};
  for (const c of campos) { const r = lerValor(c, v[c.id]); if (r.ok && r.valor !== null) saida[c.id] = r.valor; }
  return saida;
}

export type LinhaDoConteudo = { id: string; nome: string; singular: string; slug: string; campos: unknown; jeito: string; ordenar: string; no_menu: boolean; ordem: number };
export const lerConteudo = (l: LinhaDoConteudo): Conteudo => ({
  id: l.id, nome: l.nome, singular: l.singular, slug: l.slug, campos: lerCampos(l.campos), no_menu: l.no_menu, ordem: l.ordem,
  jeito: (JEITOS_DOS_CONTEUDOS as readonly string[]).includes(l.jeito) ? (l.jeito as Jeito) : "cartoes", ordenar: (ORDENS as readonly string[]).includes(l.ordenar) ? (l.ordenar as Ordem) : "recentes",
});
const uuids = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
export function lerNoAr(campos: readonly Campo[], json: unknown): NoAr | null {
  const n = objeto(json);
  return typeof n.titulo === "string" && n.titulo.trim() ? { titulo: n.titulo, valores: lerValores(campos, n.valores), eventos: uuids(n.eventos) } : null;
}
export type LinhaDoItem = { id: string; slug: string; titulo: string; valores: unknown; eventos: string[] | null; ordem: number; no_ar: unknown; no_ar_em: string | null; created_at: string };
export const lerItem = (l: LinhaDoItem, campos: readonly Campo[]): Item => ({
  id: l.id, slug: l.slug, titulo: l.titulo, valores: lerValores(campos, l.valores), eventos: uuids(l.eventos), ordem: l.ordem, no_ar: lerNoAr(campos, l.no_ar), no_ar_em: l.no_ar_em, criado_em: l.created_at,
});

export type SituacaoDoItem = "rascunho" | "no_ar" | "mudou";
export const ROTULO_DA_SITUACAO_DO_ITEM: Record<SituacaoDoItem, string> = { rascunho: "Rascunho", no_ar: "No ar", mudou: "Mudou" };
const igual = (campos: readonly Campo[], a: Valores, b: Valores) => campos.every(c => JSON.stringify(a[c.id] ?? null) === JSON.stringify(b[c.id] ?? null));
/** “Mudou”: está no ar, mas o rascunho já é outro. */
export function situacaoDoItem(item: Item, campos: readonly Campo[]): SituacaoDoItem {
  if (!item.no_ar) return "rascunho";
  return item.no_ar.titulo === item.titulo && igual(campos, item.no_ar.valores, item.valores) && JSON.stringify(item.no_ar.eventos) === JSON.stringify(item.eventos) ? "no_ar" : "mudou";
}

// ─── Datas ──────────────────────────────────────────────────────────────────

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_ESCRITOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
/** “24/12/2026”, “2026-12-24” ou “24 de dezembro de 2026” em AAAA-MM-DD. Sem o ano, não adivinha. */
export function lerData(texto: string): string | null {
  const m = /^(\d{1,2})[ºo°]?\s+(?:de\s+)?([a-z]{3,9})\.?\s+(?:de\s+)?(\d{4})$/.exec(semAcento(texto));
  if (!m) return lerDia(texto);
  const mes = MESES.findIndex(x => x === m[2] || x.slice(0, 3) === m[2]);
  return mes < 0 ? null : lerDia(`${m[1]}/${mes + 1}/${m[3]}`);
}
/** AAAA-MM-DD → “24 de dezembro de 2026”. */
export function dataPorExtenso(iso: string): string {
  const [a, m, d] = iso.split("-").map(Number);
  return MESES_ESCRITOS[m - 1] ? `${d === 1 ? "1º" : d} de ${MESES_ESCRITOS[m - 1]} de ${a}` : iso;
}
export const dataCurta = (iso: string) => iso.split("-").reverse().join("/");

// ─── O que o cartão mostra, e a ordem ───────────────────────────────────────

export type Resumo = { imagem: Imagem | null; data: string | null; texto: string | null };
/** O cartão de um item: a primeira imagem, a primeira data e o primeiro texto curto (sem ele, o começo do longo). */
export function resumoDoItem(campos: readonly Campo[], valores: Valores): Resumo {
  const achar = (tipo: TipoDeCampo) => campos.filter(c => c.tipo === tipo).map(c => valores[c.id]).find(v => v !== undefined);
  const texto = achar("curto") ?? achar("longo"), imagem = achar("imagem"), data = achar("data");
  const t = typeof texto === "string" ? umaLinha(achar("curto") === undefined ? semMarcas(texto) : texto) : "";
  return { imagem: imagem && typeof imagem !== "string" ? imagem : null, data: typeof data === "string" ? data : null, texto: t === "" ? null : t.length > 180 ? `${t.slice(0, 177).replace(/\s+\S*$/, "")}…` : t };
}

type Ordenavel = { titulo: string; valores: Valores; ordem: number; quando: string };
/** A ordem escolhida. “Recentes” usa a primeira data do item; sem ela, quando foi ao ar (ou nasceu). */
export function ordenarItens<T extends Ordenavel>(itens: readonly T[], { campos, ordenar }: Pick<Conteudo, "campos" | "ordenar">): T[] {
  const nome = (a: T, b: T) => a.titulo.localeCompare(b.titulo, "pt-BR", { numeric: true });
  const data = (i: T) => resumoDoItem(campos, i.valores).data ?? i.quando.slice(0, 10);
  return [...itens].sort((a, b) => (ordenar === "nome" ? nome(a, b) : ordenar === "manual" ? a.ordem - b.ordem || nome(a, b) : data(b).localeCompare(data(a)) || b.quando.localeCompare(a.quando) || nome(a, b)));
}
export const itensEmOrdem = (itens: readonly Item[], c: Conteudo): Item[] => ordenarItens(itens.map(i => ({ ...i, quando: i.no_ar_em ?? i.criado_em })), c).map(({ quando: _, ...i }) => i);

// ─── Os modelos ─────────────────────────────────────────────────────────────

export type Modelo = { id: string; frase: string; chamam: RegExp; ficha: Ficha };
const ficha = (nome: string, singular: string, campos: string[], resto: Partial<Ficha> = {}): Ficha => ({ nome, singular, campos: montarCampos(campos), jeito: "cartoes", ordenar: "recentes", no_menu: false, ...resto });
export const MODELOS: readonly Modelo[] = [
  { id: "noticias", frase: "Estreias, prêmios, avisos ao público", chamam: /\b(?:noticias?|novidades?|blog|materias?|imprensa)\b/, ficha: ficha("Notícias", "notícia", ["Foto", "Data", "Resumo", "Texto"], { no_menu: true }) },
  { id: "elenco", frase: "Quem está no palco, com foto e papel", chamam: /\b(?:elencos?|atores|atrizes|artistas|bailarin[oa]s|musicos|integrantes)\b/, ficha: ficha("Elenco", "pessoa do elenco", ["Foto", "Papel", "Biografia"], { jeito: "retratos", ordenar: "manual" }) },
  { id: "equipe", frase: "Direção, produção, técnica", chamam: /\b(?:equipes?|ficha\s+tecnica|time|quem\s+somos|colaborador\w*|funcionari[oa]s|professor\w*)\b/, ficha: ficha("Equipe", "pessoa da equipe", ["Foto", "Função", "Biografia"], { jeito: "retratos", ordenar: "manual" }) },
  { id: "oficinas", frase: "Cursos e oficinas, com data e inscrição", chamam: /\b(?:oficinas?|cursos?|aulas?|workshops?|formac(?:ao|oes))\b/, ficha: ficha("Oficinas", "oficina", ["Foto", "Data", "Com quem", "Descrição", "Link de inscrição"], { no_menu: true }) },
  { id: "temporadas", frase: "O que já passou pela casa", chamam: /\b(?:temporadas?|montagens|espetaculos?|repertorio|historico|acervo|pecas)\b/, ficha: ficha("Temporadas", "temporada", ["Cartaz", "Ano", "Direção", "Sinopse"], { ordenar: "manual" }) },
  { id: "patrocinadores", frase: "Marcas que apoiam, com logo e link", chamam: /\b(?:patrocinador\w*|parceir\w*|apoiador\w*|apoios?|marcas)\b/, ficha: ficha("Patrocinadores", "patrocinador", ["Logo", "Cota", "Site"], { ordenar: "manual" }) },
];

/** Quem sobe ao palco: é o que o Google mostra como os artistas do evento. A equipe técnica não entra. */
export const ehElenco = (nome: string) => MODELOS.find(m => m.id === "elenco")!.chamam.test(semAcento(nome));

/** O singular de um nome em português: “Oficinas” → “oficina”, “Exposições” → “exposição”. A pessoa pode trocar. */
export function singularDe(nome: string): string {
  const n = umaLinha(nome).toLocaleLowerCase("pt-BR");
  const [primeira, ...resto] = n.split(" ");
  const p = primeira.replace(/(?:ões|ães|ãos)$/, "ão").replace(/ais$/, "al").replace(/éis$/, "el").replace(/óis$/, "ol").replace(/uis$/, "ul").replace(/ns$/, "m").replace(/([rzn])es$/, "$1").replace(/([aeiouãéêíóôúg])s$/, "$1");
  return [p || primeira, ...resto].join(" ");
}

export const mesmaFicha = (a: Ficha, b: Ficha) => JSON.stringify(a) === JSON.stringify(b);
/** Os campos numa frase: “foto, papel e biografia”. */
export const camposPorExtenso = (campos: readonly Campo[]) => { const n = campos.map(c => c.nome.toLocaleLowerCase("pt-BR")); return n.length < 2 ? n[0] ?? "" : `${n.slice(0, -1).join(", ")} e ${n.at(-1)}`; };

/** O endereço de um conteúdo: não pode ser o de uma página do site, porque é nele que a lista abre. */
export const slugDoConteudo = (nome: string, usados: Iterable<string>) => { const s = slugDaPagina(nome, new Set([...usados, "inicio", "e"])); return s.length < 2 ? `${s}-lista` : s; };
export function slugDoItem(titulo: string, usados: ReadonlySet<string>): string {
  const base = semAcento(titulo).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/g, "") || "item";
  if (!usados.has(base)) return base;
  for (let n = 2; ; n++) if (!usados.has(`${base}-${n}`)) return `${base}-${n}`;
}

// ─── A lista colada ─────────────────────────────────────────────────────────

export type ListaLida = { itens: ItemLido[]; /** Quantas linhas ficaram de fora por não ter título. */ sem_titulo: number; /** O que veio e não serviu no campo (“Data: amanhã”). */ avisos: string[]; truncada: boolean };
/** Coluna → campo ("titulo" é o título; null = não usar). */
export type MapaDaPlanilha = (string | null)[];

const DE_TITULO = /^(?:nome(?:\s+(?:completo|artistico))?|titulo|manchete|artista|ator|atriz|pessoa|oficina|curso|empresa|marca|espetaculo|peca|noticia)$/;
/** Que coluna é que campo, pelo cabeçalho. Sem coluna de título, a primeira livre é o título. */
export function adivinharPlanilha(cabecalho: readonly string[], campos: readonly Campo[]): MapaDaPlanilha {
  const usados = new Set<string>();
  const mapa: MapaDaPlanilha = cabecalho.map(h => {
    const n = semAcento(h);
    const c = campos.find(x => !usados.has(x.id) && semAcento(x.nome) === n) ?? campos.find(x => !usados.has(x.id) && n.length > 2 && (n.includes(semAcento(x.nome)) || semAcento(x.nome).includes(n)));
    if (c) usados.add(c.id);
    return c?.id ?? null;
  });
  const titulo = cabecalho.findIndex((h, i) => mapa[i] === null && DE_TITULO.test(semAcento(h)));
  const onde = titulo >= 0 ? titulo : mapa.indexOf(null);
  if (onde >= 0) mapa[onde] = "titulo";
  // “Personagem” não é “Papel” pelo nome, mas se sobrou uma coluna e um campo do tipo dela, é ele.
  const soltas = mapa.flatMap((m, i) => (m === null ? [i] : [])), livres = campos.filter(c => !usados.has(c.id));
  for (const i of soltas) { const tipo = tipoPeloNome(cabecalho[i]), iguais = livres.filter(c => c.tipo === tipo && !usados.has(c.id)); if (iguais.length === 1 && soltas.filter(s => tipoPeloNome(cabecalho[s]) === tipo).length === 1) { mapa[i] = iguais[0].id; usados.add(iguais[0].id); } }
  return mapa;
}

export function lerPlanilha(linhas: readonly (readonly string[])[], mapa: MapaDaPlanilha, campos: readonly Campo[]): ListaLida {
  const avisos = new Set<string>(), itens: ItemLido[] = [];
  let sem_titulo = 0;
  for (const linha of linhas.slice(0, MAX_ITENS_COLADOS)) {
    const titulo = umaLinha(linha[mapa.indexOf("titulo")] ?? "").slice(0, MAX_TITULO);
    if (titulo === "") { if (linha.some(c => c.trim())) sem_titulo++; continue; }
    const valores: Valores = {};
    mapa.forEach((alvo, i) => {
      const campo = campos.find(c => c.id === alvo);
      if (!campo) return;
      const r = lerValor(campo, linha[i] ?? "");
      if (!r.ok) avisos.add(`${campo.nome}: “${umaLinha(linha[i]).slice(0, 40)}” não serviu`);
      else if (r.valor !== null) valores[campo.id] = r.valor;
    });
    itens.push({ titulo, valores });
  }
  return { itens, sem_titulo, avisos: [...avisos].slice(0, 5), truncada: linhas.length > MAX_ITENS_COLADOS };
}

/** Texto copiado de uma planilha: tem cabeçalho e a mesma quantidade de colunas nas linhas. */
export function lerTabelaColada(texto: string, campos: readonly Campo[]): { cabecalho: string[]; linhas: string[][] } | null {
  const primeira = texto.trim().split(/\r?\n/, 1)[0] ?? "";
  if (!/\t|;/.test(primeira)) return null;
  const { cabecalho, linhas } = lerCsv(texto.trim());
  if (cabecalho.length < 2 || !linhas.length || linhas.some(l => l.length !== cabecalho.length)) return null;
  const nomes = cabecalho.map(semAcento), conhecidos = campos.map(c => semAcento(c.nome));
  const temCabecalho = nomes.some(n => DE_TITULO.test(n) || conhecidos.includes(n));
  // Sem cabeçalho, a ordem das colunas é a do cadastro: título, depois os campos de texto.
  return temCabecalho ? { cabecalho, linhas } : { cabecalho: ["Título", ...campos.filter(c => c.tipo !== "imagem").map(c => c.nome)].slice(0, cabecalho.length), linhas: [cabecalho, ...linhas] };
}

const MARCADOR = /^\s*(?:[-*•·–—]\s+|\d{1,3}[.)]\s+)/;
const DIVIDE = /\s+[-–—|]\s+|\s*:\s+|\t+|\s*;\s*|\s*,\s+/;
/**
 * Uma linha por item: “Maria Silva - Ofélia”, “Maria Silva (Ofélia)”, “Maria Silva como Ofélia”, “Ofélia: Maria Silva” não (o nome vem antes). O que vem depois do nome entra no
 * primeiro campo de texto curto. Texto corrido (linha comprida, parágrafos) devolve null: é trabalho para a IA.
 */
export function lerLinhas(texto: string, campos: readonly Campo[]): ItemLido[] | null {
  const linhas = texto.split(/\r?\n/).map(l => l.replace(MARCADOR, "").trim()).filter(l => l !== "");
  if (!linhas.length || linhas.some(l => l.length > 140 || /[.!?]\s+\p{Lu}/u.test(l))) return null;
  const curto = campos.find(c => c.tipo === "curto");
  const itens = linhas.slice(0, MAX_ITENS_COLADOS).map(l => {
    const m = /^(.+?)\s*\(([^()]+)\)$/.exec(l) ?? /^(.+?)\s+como\s+(.+)$/i.exec(l);
    const corte = m ? null : DIVIDE.exec(l);
    const [titulo, resto] = m ? [m[1], m[2]] : corte ? [l.slice(0, corte.index), l.slice(corte.index + corte[0].length)] : [l, ""];
    return { titulo: umaLinha(titulo).slice(0, MAX_TITULO), resto: umaLinha(resto).slice(0, MAX_DO_CAMPO.curto) };
  });
  if (itens.some(i => i.titulo === "") || (!curto && itens.some(i => i.resto))) return null;
  return itens.map(i => ({ titulo: i.titulo, valores: i.resto && curto ? { [curto.id]: i.resto } : {} }));
}

/** O que a IA tirou de um texto só vale se estiver no texto: nome, papel e frase são copiados, nunca escritos por ela. */
export function soOQueEstaNoTexto(texto: string, itens: readonly { titulo: string; valores: Record<string, string> }[], campos: readonly Campo[]): ItemLido[] {
  const plano = (t: string) => semAcento(t).replace(/[^a-z0-9]+/g, " ").trim(), fonte = ` ${plano(texto)} `;
  const esta = (t: string) => plano(t) !== "" && fonte.includes(` ${plano(t)} `);
  return itens.slice(0, MAX_ITENS_COLADOS).flatMap(i => {
    if (!esta(i.titulo)) return [];
    const valores: Valores = {};
    for (const c of campos) {
      const v = i.valores[c.id];
      // Texto longo pode juntar parágrafos do original: confere frase a frase.
      if (!v || !(esta(v) || (c.tipo === "longo" && v.split(/(?<=[.!?])\s+|\n+/).every(esta)))) continue;
      const r = lerValor(c, v);
      if (r.ok && r.valor !== null) valores[c.id] = r.valor;
    }
    return [{ titulo: umaLinha(i.titulo).slice(0, MAX_TITULO), valores }];
  });
}

// ─── No site ────────────────────────────────────────────────────────────────

export type ItemPublico = { slug: string; titulo: string; valores: Valores; eventos: string[]; ordem: number; quando: string };
export type ConteudoPublico = Pick<Conteudo, "id" | "nome" | "singular" | "slug" | "campos" | "jeito"> & { itens: ItemPublico[] };
/** As linhas do banco viram o que o site mostra: só o que está no ar; na prévia (`rascunho`), tudo, como está escrito agora. */
export function paraOSite(linha: LinhaDoConteudo, itens: readonly LinhaDoItem[], rascunho = false): ConteudoPublico {
  const c = lerConteudo(linha);
  const lidos = itens.flatMap((l): ItemPublico[] => {
    const i = lerItem(l, c.campos), v = rascunho ? i : i.no_ar;
    return v ? [{ slug: i.slug, titulo: v.titulo, valores: v.valores, eventos: v.eventos, ordem: i.ordem, quando: i.no_ar_em ?? i.criado_em }] : [];
  });
  return { id: c.id, nome: c.nome, singular: c.singular, slug: c.slug, campos: c.campos, jeito: c.jeito, itens: ordenarItens(lidos, c) };
}
/** Para onde o cartão leva: a página do item; o endereço dele, quando só há isso para ver (a marca de um patrocinador); ou lugar nenhum, quando a página não diria nada além do cartão. */
export function destinoDoItem(c: Pick<ConteudoPublico, "slug" | "campos">, item: Pick<ItemPublico, "slug" | "valores">, base: string): { href: string; fora: boolean } | null {
  const cheios = c.campos.filter(x => item.valores[x.id] !== undefined), links = cheios.filter(x => x.tipo === "link");
  if (cheios.some(x => x.tipo === "longo") || links.length > 1 || cheios.filter(x => x.tipo === "curto").length > 1 || cheios.filter(x => x.tipo === "imagem").length > 1) return { href: enderecoDoItem(base, c.slug, item.slug), fora: false };
  return links.length ? { href: item.valores[links[0].id] as string, fora: true } : null;
}
export const enderecoDoItem = (base: string, conteudo: string, item: string) => `${base === "/" ? "" : base}/${conteudo}/${item}`;

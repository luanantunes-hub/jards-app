// O evento novo descrito numa frase (Luan, 18/12/2026: "se a pessoa digitar tudo devemos extrair as informações"). A pessoa escreve
// "Hamlet no Teatro Guaíra, 20 e 21/12 às 20h, 300 lugares, R$ 50 com meia" e o painel de evento novo já sai preenchido; ela confere
// e cria. Só lógica, sem banco nem IA: o que a frase não diz fica null e o campo fica vazio. A IA (quando ligada) só completa o que
// este atalho não achou (assistente-ia.ts). Testes: tests/ticketeria-extrair-evento.test.ts.

import { acharEvento, lerDia, normalizar, somarDias } from "@/lib/ticketeria/assistente";
import { centavosDe, UFS_DO_COMECAR } from "@/lib/ticketeria/comecar";

export type EspacoConhecido = { id: string; titulo: string; cidade: string | null; uf: string | null };

export type EventoExtraido = {
  titulo: string | null;
  /** Um espaço já cadastrado, citado pelo nome. */
  espaco: string | null;
  /** Um espaço que ainda não existe ("no Teatro Municipal"), com a cidade e o estado se a frase disse. */
  espacoNovo: string | null;
  cidade: string | null;
  uf: string | null;
  /** Os dias (AAAA-MM-DD), em ordem, sem repetir. */
  datas: string[];
  hora: string | null;
  lugares: number | null;
  /** Em centavos; 0 = gratuito. */
  preco: number | null;
  meia: boolean | null;
};

export const NADA_EXTRAIDO: EventoExtraido = { titulo: null, espaco: null, espacoNovo: null, cidade: null, uf: null, datas: [], hora: null, lugares: null, preco: null, meia: null };

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MES = `(${MESES.join("|")}|${MESES.map(m => m.slice(0, 3)).join("|")})`;
/** Palavras que abrem o nome de um lugar ("no Teatro…", "na Casa…"); sem elas, "em Curitiba" é a cidade. */
const LUGAR = /^(?:teatro|casa|sala|espaco|auditorio|centro|galpao|bar|arena|parque|praca|igreja|clube|cine|cinema|estadio|ginasio|anfiteatro|concha|museu|biblioteca|sesc|circo|boate|pub|bistro|cafe|restaurante|associacao|instituto|fundacao|memorial|palacio|quadra|largo|sitio|fazenda|chacara|hotel|pavilhao|armazem|usina|fabrica|estacao|ponto|rua|avenida|lona|tenda)\b/;
const UFS = new Set(UFS_DO_COMECAR);
const dois = (n: number) => String(n).padStart(2, "0");

/** A data de dd/mm (do ano que vem, quando já passou e o ano não foi dito); null se não existir. */
function dataDe(dd: number, mm: number, ano: number | null, hoje: string): string | null {
  let a = ano ?? Number(hoje.slice(0, 4));
  let dia = `${a}-${dois(mm)}-${dois(dd)}`;
  if (ano === null && dia < hoje) { a += 1; dia = `${a}-${dois(mm)}-${dois(dd)}`; }
  const d = new Date(`${dia}T12:00:00Z`);
  return d.getUTCDate() === dd && d.getUTCMonth() + 1 === mm ? dia : null;
}

/** Os números de uma lista de dias ("20, 21 e 22", "20 a 22"): a faixa vira todos os dias dela. */
function diasDaLista(lista: string): number[] {
  const faixa = lista.match(/^(\d{1,2})\s*(?:a|ate|-)\s*(\d{1,2})$/);
  if (faixa) { const [de, ate] = [Number(faixa[1]), Number(faixa[2])]; return ate >= de && ate - de < 60 ? Array.from({ length: ate - de + 1 }, (_, i) => de + i) : []; }
  return (lista.match(/\d{1,2}/g) ?? []).map(Number);
}

export function lerDatas(f: string, hoje: string): string[] {
  const achadas: string[] = [];
  let resto = f;
  // "20, 21 e 22/12", "20/12 e 21/12", "20/12/2027".
  resto = resto.replace(/\b((?:\d{1,2}\s*(?:,|e|a|ate)\s*)*)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g, (_m, antes: string, dd: string, mm: string, aa?: string) => {
    const ano = aa ? Number(aa.length === 2 ? `20${aa}` : aa) : null;
    const lista = `${antes ?? ""}${dd}`.trim();
    for (const n of /\b(?:a|ate)\b/.test(antes ?? "") ? diasDaLista(lista.replace(/\s*,\s*/g, " ")) : diasDaLista(lista)) { const d = dataDe(n, Number(mm), ano, hoje); if (d) achadas.push(d); }
    return " ";
  });
  // "20 de dezembro", "dias 20, 21 e 22 de dez", "de 20 a 22 de janeiro".
  resto = resto.replace(new RegExp(`\\b((?:\\d{1,2}\\s*(?:,|e|a|ate)\\s*)*\\d{1,2})\\s+de\\s+${MES}(?:\\s+de\\s+(\\d{4}))?\\b`, "g"), (_m, lista: string, mes: string, aa?: string) => {
    const mm = MESES.findIndex(m => m === mes || m.slice(0, 3) === mes) + 1;
    for (const n of diasDaLista(lista.trim())) { const d = dataDe(n, mm, aa ? Number(aa) : null, hoje); if (d) achadas.push(d); }
    return " ";
  });
  // "dias 20 e 21" (sem mês): cada um no próximo mês em que cabe.
  const soDias = resto.match(/\bdias? ((?:\d{1,2}\s*(?:,|e)\s*)*\d{1,2})\b/);
  if (soDias) for (const n of diasDaLista(soDias[1])) { const d = lerDia(`dia ${n}`, hoje); if (d) achadas.push(d); }
  // "amanhã", "sábado", "hoje".
  if (!achadas.length) { const d = lerDia(resto, hoje); if (d) achadas.push(d); }
  return [...new Set(achadas)].filter(d => d >= hoje && d <= somarDias(hoje, 730)).sort();
}

export function lerHoraDoEvento(f: string): string | null {
  const m = f.match(/\b(\d{1,2})\s*(?:h|:)\s*(\d{2})?(?!\d)/) ?? f.match(/\b(?:as|a partir das)\s+(\d{1,2})(?:\s*horas?)?\b(?!\s*(?:lugares|ingressos|pessoas|reais|\/))/) ?? f.match(/\b(\d{1,2})\s*horas?\b/);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? 0);
  if (h >= 1 && h <= 11 && /\bda noite\b/.test(f)) h += 12;
  return h <= 23 && min <= 59 ? `${dois(h)}:${dois(min)}` : null;
}

export function lerLugares(f: string): number | null {
  const m = f.match(/\b(\d{1,3}(?:\.\d{3})+|\d{1,6})\s*(?:lugares|ingressos|pessoas|assentos|cadeiras|vagas|convidados)\b/) ?? f.match(/\b(?:capacidade|lotacao)(?:\s+(?:de|para|maxima))?\s*(?:de\s+)?(\d{1,3}(?:\.\d{3})+|\d{1,6})\b/);
  if (!m) return null;
  const n = Number(m[1].replace(/\./g, ""));
  return n >= 1 && n <= 200_000 ? n : null;
}

export function lerPreco(f: string): number | null {
  if (/\b(?:gratuit[oa]s?|gratis|de graca|entrada (?:franca|livre|gratuita)|sem cobranca|free)\b/.test(f)) return 0;
  const m = f.match(/r\$\s*(\d[\d.]*(?:,\d{1,2})?)/) ?? f.match(/\b(\d[\d.]*(?:,\d{1,2})?)\s*(?:reais|real)\b/) ?? f.match(/\b(?:ingresso|inteira|entrada|preco|valor)s?\s*(?:a|de|por|:)?\s*(\d[\d.]*(?:,\d{1,2})?)\b(?!\s*(?:lugares|pessoas|\/|h\b))/);
  if (!m) return null;
  const c = centavosDe(m[1]);
  return c !== null && c <= 10_000_000 ? c : null;
}

const capitalizado = (palavra: string) => /^[\p{Lu}\d]/u.test(palavra);
const LIGA = new Set(["de", "da", "do", "das", "dos", "e", "d'"]);

/** As palavras com maiúscula a partir de `inicio` no texto original (com "de", "da"... no meio), parando na pontuação. */
function nomeProprio(original: string, inicio: number): string {
  const palavras = original.slice(inicio).split(/(?=[,;.!?()\n])|\s+/);
  const nome: string[] = [];
  for (const p of palavras) {
    if (!p || /^[,;.!?()\n]/.test(p)) break;
    if (capitalizado(p)) nome.push(p);
    else if (LIGA.has(p.toLowerCase()) && nome.length) nome.push(p);
    else break;
  }
  while (nome.length && LIGA.has(nome[nome.length - 1].toLowerCase())) nome.pop();
  return nome.join(" ");
}

/** O que a frase diz do evento novo. `hoje` é AAAA-MM-DD no fuso da casa. */
export function extrairEvento(texto: string, espacos: readonly EspacoConhecido[], hoje: string): EventoExtraido {
  const original = texto.normalize("NFC").replace(/\s+/g, " ").trim();
  if (!original) return NADA_EXTRAIDO;
  const f = normalizar(original);

  // O espaço: um cadastrado, citado pelo nome; senão "no/na/em <Lugar com maiúscula>".
  const conhecido = acharEvento(original, espacos.filter(e => normalizar(e.titulo).trim().length >= 3));
  let espacoNovo: string | null = null;
  let cidade: string | null = null;
  let uf: string | null = null;
  let inicioDoLugar = -1;
  for (const m of f.matchAll(/\b(?:no|na|nos|nas|em|local:?)\s+/g)) {
    const depois = f.slice((m.index ?? 0) + m[0].length);
    const nome = nomeProprio(original, (m.index ?? 0) + m[0].length);
    if (!nome) continue;
    if (!conhecido && LUGAR.test(depois) && !espacoNovo) { espacoNovo = nome; inicioDoLugar = m.index ?? 0; continue; }
    if (/^em$/.test(m[0].trim()) && !LUGAR.test(depois) && !cidade && !UFS.has(nome)) cidade = nome.replace(/\s*[-/]\s*[A-Z]{2}$/, "");
  }
  // "Curitiba/PR", "Curitiba - PR", "Curitiba, PR".
  const comUf = original.match(/([\p{Lu}][\p{L}'’.-]*(?:\s+(?:d[aeo]s?\s+)?[\p{Lu}][\p{L}'’.-]*)*)\s*(?:\/|-|,)\s*([A-Z]{2})\b/u);
  if (comUf && UFS.has(comUf[2])) { uf = comUf[2]; if (!cidade && comUf[1] !== espacoNovo) cidade = comUf[1].replace(/^(?:em|no|na)\s+/i, ""); }
  if (!uf) { const sigla = original.match(/(?:^|[\s,(/-])([A-Z]{2})(?=$|[\s,).])/); if (sigla && UFS.has(sigla[1])) uf = sigla[1]; }
  if (conhecido) { cidade = null; uf = null; }

  // O título: o começo da frase, até a primeira vírgula ou a primeira pista de quando ou onde.
  let corte = original.length;
  const pistas = [
    /,|;|\s[-–]\s/,
    /\s(?:dia|dias|amanha|hoje|sabado|domingo|segunda|terca|quarta|quinta|sexta|as|a partir das?)\s/,
    /\s\d{1,2}\/\d{1,2}/,
    new RegExp(`\\s\\d{1,2}\\s+de\\s+${MES}\\b`),
    /\s\d{1,2}\s*h\b/,
  ];
  for (const p of pistas) { const m = f.match(p); if (m && (m.index ?? corte) < corte && (m.index ?? 0) > 0) corte = m.index!; }
  if (inicioDoLugar > 0 && inicioDoLugar < corte) corte = inicioDoLugar;
  if (conhecido) { const i = f.indexOf(normalizar(conhecido.titulo)); const antes = i > 0 ? f.slice(0, i).match(/\s(?:no|na|nos|nas|em)\s*$/) : null; if (antes && i - antes[0].length < corte) corte = i - antes[0].length; }
  const titulo = original.slice(0, corte)
    .replace(/^(?:quero\s+)?(?:criar|crie|cadastrar|cadastre|novo|nova)\s+(?:o\s+|um\s+|uma\s+)?(?:evento|espetaculo|espetáculo|show|peça|peca)?\s*(?:chamad[oa]\s+)?:?\s*/i, "")
    .replace(/^["“'‘]+|["”'’.!?:]+$/g, "").trim().slice(0, 200) || null;

  return {
    titulo,
    espaco: conhecido?.id ?? null,
    espacoNovo,
    cidade,
    uf,
    datas: lerDatas(f, hoje),
    hora: lerHoraDoEvento(f.replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ")),
    lugares: lerLugares(f),
    preco: lerPreco(f),
    meia: /\bsem meia\b/.test(f) ? false : /\bmeia(?:[- ]entrada)?\b/.test(f) ? true : null,
  };
}

// ─── O rascunho do evento, feito pelo chat ──────────────────────────────────
// "Tudo vira chat" (dono, 18/12/2026): o evento novo aparece na lista como rascunho, e cada frase seguinte no chat o corrige
// ("às 21h", "no Teatro X", "e dia 22", "tira o dia 21", "sem meia", "o nome é Hamlet 2027"). "Cria" grava; "descarta" desiste.

export type ComandoDoRascunho = "criar" | "descartar" | null;

/** "Pode criar", "cria", "confirma", "ok": grava. "Descarta", "cancela", "esquece": desiste. Outra coisa: emenda. */
export function comandoDoRascunho(frase: string): ComandoDoRascunho {
  const f = normalizar(frase).trim().replace(/[.!]+$/, "");
  if (/^(?:pode\s+)?(?:cri[ae]r?|confirm[ae]r?|confirmo|grav[ae]r?|salv[ae]r?)(?:\s+(?:o\s+)?evento)?(?:\s+(?:ai|agora|ja))?$|^(?:ok|isso|sim|pronto|fechado|beleza|perfeito)$/.test(f)) return "criar";
  if (/^(?:descart[ae]r?|cancel[ae]r?|esquec[ae]r?|deix[ae]\s+pra\s+la|desist[oa]|apag[ae]r?)(?:\s+(?:o\s+)?(?:evento|rascunho))?$/.test(f)) return "descartar";
  return null;
}

/** O rascunho depois da frase; `mudou` diz se a frase trouxe algo que o rascunho entendeu. Rascunho sem nome: a frase é a descrição inteira. */
export function emendarEvento(atual: EventoExtraido, frase: string, espacos: readonly EspacoConhecido[], hoje: string): { rascunho: EventoExtraido; mudou: boolean } {
  const x = extrairEvento(frase, espacos, hoje);
  if (!atual.titulo) {
    const r = { ...atual, ...Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null && !(Array.isArray(v) && v.length === 0))) } as EventoExtraido;
    return { rascunho: r, mudou: JSON.stringify(r) !== JSON.stringify(atual) };
  }
  const f = normalizar(frase).trim();
  const r: EventoExtraido = { ...atual };
  const nome = frase.trim().match(/^(?:o\s+)?(?:nome|t[íi]tulo)\s*(?:[ée]|:|ser[áa])?\s+(.+)$|^(?:(?:se\s+)?chama(?:-se)?|renomei[ea](?:\s+para)?|muda\s+o\s+nome\s+para)\s+(.+)$/i);
  if (nome) r.titulo = (nome[1] ?? nome[2]).replace(/^["“'‘]+|["”'’.!?]+$/g, "").trim().slice(0, 200) || r.titulo;
  if (x.espaco) { r.espaco = x.espaco; r.espacoNovo = null; r.cidade = null; r.uf = null; }
  else if (x.espacoNovo) { r.espaco = null; r.espacoNovo = x.espacoNovo; r.cidade = x.cidade; r.uf = x.uf; }
  else { if (x.cidade) r.cidade = x.cidade; if (x.uf) r.uf = x.uf; }
  if (x.datas.length) {
    if (/^(?:tir[ae]r?|remov[ae]r?|sem|menos)\b/.test(f)) r.datas = r.datas.filter(d => !x.datas.includes(d));
    else if (/^(?:e|mais)\b|\b(?:tambem|outra sessao|mais uma)\b/.test(f)) r.datas = [...new Set([...r.datas, ...x.datas])].sort();
    else r.datas = x.datas;
  }
  if (x.hora) r.hora = x.hora;
  if (x.lugares) r.lugares = x.lugares;
  if (x.preco !== null) r.preco = x.preco;
  if (x.meia !== null) r.meia = x.meia;
  return { rascunho: r, mudou: JSON.stringify(r) !== JSON.stringify(atual) };
}

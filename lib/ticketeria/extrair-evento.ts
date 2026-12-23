// O evento novo descrito numa frase (Luan, 18/12/2026: "se a pessoa digitar tudo devemos extrair as informações"). A pessoa escreve
// "Hamlet no Teatro Guaíra, 20 e 21/12 às 20h, 300 lugares, R$ 50 com meia" e o painel de evento novo já sai preenchido; ela confere
// e cria. Só lógica, sem banco nem IA: o que a frase não diz fica null e o campo fica vazio. A IA (quando ligada) só completa o que
// este atalho não achou (assistente-ia.ts). Testes: tests/ticketeria-extrair-evento.test.ts.

import { acharEvento, lerDia, normalizar, somarDias } from "@/lib/ticketeria/assistente";
import { centavosDe, UFS_DO_COMECAR } from "@/lib/ticketeria/comecar";
import { feriadosNacionais, pascoa } from "@/lib/prestacao/calendario";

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
  /** A temporada ("estreia 7/1 e vai até 13/5"): os dias saem dela, filtrados pelos dias da semana (semana null = a frase não
   *  disse, e o acompanhamento pergunta; os 7 = todo dia, dito). null = dias soltos. */
  periodo: Periodo | null;
  /** O evento que já existe e que a frase muda ("Shapiro na casa norte mudou de nome…"); null = evento novo. Vem do servidor. */
  evento: { id: string; titulo: string } | null;
  /** A primeira hora (a de `horas[0]`), para quem só precisa de uma. */
  hora: string | null;
  /** Todas as horas de sessão do dia ("às 15h e às 16h"), em ordem. */
  horas: string[];
  /** Quanto dura cada sessão, em minutos ("uma hora e meia" = 90). */
  duracao: number | null;
  lugares: number | null;
  /** Em centavos; 0 = gratuito. */
  preco: number | null;
  meia: boolean | null;
};

/**
 * A temporada. `ate` null = a frase não disse até quando (o acompanhamento pergunta). `semanas`: quantas a frase pediu ("sete
 * semanas"). `pular`: carnaval e feriados nacionais ficam fora. `conferido`: a pessoa já respondeu se estende a temporada
 * para repor o que foi pulado.
 */
export type Periodo = { de: string; ate: string | null; semana: number[] | null; semanas: number | null; pular: ("carnaval" | "feriados")[]; conferido: boolean };

export const NADA_EXTRAIDO: EventoExtraido = { titulo: null, espaco: null, espacoNovo: null, cidade: null, uf: null, datas: [], periodo: null, evento: null, hora: null, horas: [], duracao: null, lugares: null, preco: null, meia: null };

const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MES = `(${MESES.join("|")}|${MESES.map(m => m.slice(0, 3)).join("|")})`;
const MES_SEM_GRUPO = `(?:${MESES.join("|")}|${MESES.map(m => m.slice(0, 3)).join("|")})`;
/** Palavras que abrem o nome de um lugar ("no Teatro…", "na Casa…"); sem elas, "em Curitiba" é a cidade. */
const LUGAR = /^(?:teatro|shopping|mall|galeria|estudio|livraria|cervejaria|casa|sala|espaco|auditorio|centro|galpao|bar|arena|parque|praca|igreja|clube|cine|cinema|estadio|ginasio|anfiteatro|concha|museu|biblioteca|sesc|circo|boate|pub|bistro|cafe|restaurante|associacao|instituto|fundacao|memorial|palacio|quadra|largo|sitio|fazenda|chacara|hotel|pavilhao|armazem|usina|fabrica|estacao|ponto|rua|avenida|lona|tenda)\b/;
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

// ─── Temporada: "estreia dia 7 de janeiro e vai até 13 de maio", "de 7/1 a 13/5", "entre 7/1 e 13/5" ──────────────
const UMA_DATA = `\\d{1,2}(?:\\/\\d{1,2}(?:\\/\\d{2,4})?|\\s+de\\s+${MES_SEM_GRUPO}(?:\\s+de\\s+\\d{4})?)`;
const ANTES_DA_DATA = "(?:o\\s+)?(?:dia\\s+)?";
const FAIXA = new RegExp(
  `\\bentre\\s+${ANTES_DA_DATA}(${UMA_DATA})\\s+e\\s+${ANTES_DA_DATA}(${UMA_DATA})`
  + `|(${UMA_DATA})(?:\\s*,)?\\s+(?:e\\s+)?(?:(?:vai|segue|fica)(?:\\s+em\\s+cartaz)?\\s+|em\\s+cartaz\\s+)?(?:ate|a)\\s+${ANTES_DA_DATA}(${UMA_DATA})`);
/** O maior número de dias de uma temporada lida numa frase. */
const MAX_DIAS = 400;

/** Uma data escrita ("7/1", "7/1/2027", "7 de janeiro"), no próximo dia que cabe a partir de `desde`. */
function umaData(t: string, desde: string): string | null {
  const n = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (n) return dataDe(Number(n[1]), Number(n[2]), n[3] ? Number(n[3].length === 2 ? `20${n[3]}` : n[3]) : null, desde);
  const e = t.match(new RegExp(`^(\\d{1,2})\\s+de\\s+${MES}(?:\\s+de\\s+(\\d{4}))?$`));
  if (!e) return null;
  return dataDe(Number(e[1]), MESES.findIndex(m => m === e[2] || m.slice(0, 3) === e[2]) + 1, e[3] ? Number(e[3]) : null, desde);
}

const NOME_DO_DIA = "(?:domingos?|segundas?|tercas?|quartas?|quintas?|sextas?|sabados?)(?:-feiras?)?";
const numeroDoDia = (nome: string): number => (nome.startsWith("dom") ? 0 : nome.startsWith("seg") ? 1 : nome.startsWith("ter") ? 2 : nome.startsWith("quar") ? 3 : nome.startsWith("qui") ? 4 : nome.startsWith("sex") ? 5 : 6);

/**
 * Os dias da semana de uma temporada: "de quinta a domingo", "às sextas e sábados", "fins de semana", "exceto segunda",
 * "de terça a domingo"; os 7 para "todos os dias". null quando a frase não fala de dias da semana.
 */
export function lerDiasDaSemana(f: string): number[] | null {
  if (/\b(?:todos os dias|todo dia|diariamente)\b/.test(f)) return [0, 1, 2, 3, 4, 5, 6];
  if (/\bdias uteis\b/.test(f)) return [1, 2, 3, 4, 5];
  const fim = /\bfins? de semana\b/.test(f);
  const faixa = f.match(new RegExp(`\\b(?:de\\s+)?(${NOME_DO_DIA})\\s+(?:a|ate)\\s+(${NOME_DO_DIA})\\b`));
  let dias: number[] = [];
  if (faixa) {
    const [de, ate] = [numeroDoDia(faixa[1]), numeroDoDia(faixa[2])];
    for (let d = de; ; d = (d + 1) % 7) { dias.push(d); if (d === ate) break; }
  }
  const fora = f.match(new RegExp(`\\b(?:exceto|menos|fora|sem|fechado)\\s+(?:(?:a|as|o|os|na|nas|no|nos|aos?)\\s+)?((?:${NOME_DO_DIA}(?:\\s*(?:,|e)\\s*)?)+)`));
  const semFaixa = (faixa ? f.replace(faixa[0], " ") : f).replace(fora?.[0] ?? "\u0000", " ");
  dias.push(...[...semFaixa.matchAll(new RegExp(`\\b${NOME_DO_DIA}\\b`, "g"))].map(m => numeroDoDia(m[0])));
  if (fim) dias.push(6, 0);
  if (fora) {
    const tirar = new Set([...fora[1].matchAll(new RegExp(`${NOME_DO_DIA}`, "g"))].map(m => numeroDoDia(m[0])));
    dias = (dias.length ? dias : [0, 1, 2, 3, 4, 5, 6]).filter(d => !tirar.has(d));
  }
  const unicos = [...new Set(dias)].sort((a, b) => a - b);
  return unicos.length ? unicos : null;
}

/** Os dias que a temporada pula: o fim de semana e os dias do carnaval (sábado a quarta de cinzas) e os feriados nacionais. */
export function diasPulados(pular: readonly ("carnaval" | "feriados")[], de: string, ate: string): Set<string> {
  const fora = new Set<string>();
  for (let ano = Number(de.slice(0, 4)); ano <= Number(ate.slice(0, 4)); ano++) {
    if (pular.includes("carnaval")) { const p = pascoa(ano); for (let i = -50; i <= -46; i++) fora.add(somarDias(p, i)); }
    if (pular.includes("feriados")) for (const f of feriadosNacionais(ano)) fora.add(f.data);
  }
  return fora;
}

/** Os dias de uma temporada, do primeiro ao último, só nos dias da semana pedidos (null = todos), sem os dias pulados. */
export function diasDoPeriodo(periodo: Periodo, comPulos = true): string[] {
  if (!periodo.ate) return [];
  const fora = comPulos ? diasPulados(periodo.pular, periodo.de, periodo.ate) : new Set<string>();
  const dias: string[] = [];
  for (let d = periodo.de, i = 0; d <= periodo.ate && i < MAX_DIAS; d = somarDias(d, 1), i++) {
    if ((!periodo.semana || periodo.semana.length === 7 || periodo.semana.includes(new Date(`${d}T12:00:00Z`).getUTCDay())) && !fora.has(d)) dias.push(d);
  }
  return dias;
}

const NUMEROS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12 };
const QUANTAS = "(\\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)";
const numero = (t: string) => NUMEROS[t] ?? Number(t);
/** "sete semanas", "4 fins de semana", "por 3 semanas". */
export function lerSemanas(f: string): number | null {
  const m = f.match(new RegExp(`\\b${QUANTAS}\\s+(?:semanas|fins? de semana)\\b`));
  const n = m ? numero(m[1]) : null;
  return n && n >= 1 && n <= 52 ? n : null;
}
/** "pulando carnaval e feriados", "sem os feriados", "exceto o carnaval". */
export function lerPulos(f: string): ("carnaval" | "feriados")[] {
  const pulos: ("carnaval" | "feriados")[] = [];
  const pula = "\\b(?:pulando|pula|pular|sem|exceto|menos|fora|tirando|tira|evitando|nao (?:tem|ter|havera) sessao (?:no|nos|em))\\b[^.;!?]*";
  if (new RegExp(`${pula}\\bcarnaval\\b`).test(f)) pulos.push("carnaval");
  if (new RegExp(`${pula}\\bferiados?\\b`).test(f)) pulos.push("feriados");
  return pulos;
}
const ORDEM_DA_SEMANA: Record<string, number> = { primeira: 1, "1a": 1, segunda: 2, "2a": 2, terceira: 3, "3a": 3, quarta: 4, "4a": 4 };
/** O começo da temporada sem o dia exato: "a partir da primeira semana de fevereiro", "do início de março", "a partir de abril". */
const COMECO = new RegExp(`\\b(?:a partir d[aeo]s?|comecando (?:em|n[ao]|na)|desde|estreia(?:ndo)? (?:em|n[ao]))\\s+(?:(primeira|1a|segunda|2a|terceira|3a|quarta|4a|ultima)\\s+semana\\s+de\\s+${MES}|(?:inicio|comeco)\\s+de\\s+${MES}|${MES}\\b(?!\\s+de\\s+\\d)|(?:o\\s+)?(?:dia\\s+)?(${UMA_DATA}))`);

/** A temporada da frase ("de 7/1 até 13/5", "a partir da primeira semana de fevereiro, sete semanas") e a frase sem ela. */
export function lerPeriodo(f: string, hoje: string): { periodo: Periodo | null; resto: string } {
  const comum = { semana: lerDiasDaSemana(f), semanas: lerSemanas(f), pular: lerPulos(f), conferido: false };
  const m = f.match(FAIXA);
  if (m) {
    const de = umaData((m[1] ?? m[3]).replace(/\s+/g, " ").trim(), hoje);
    const ate = de ? umaData((m[2] ?? m[4]).replace(/\s+/g, " ").trim(), de) : null;
    if (de && ate && ate > de && de <= somarDias(hoje, 730)) return { periodo: { ...comum, de, ate: ate > somarDias(de, MAX_DIAS - 1) ? somarDias(de, MAX_DIAS - 1) : ate }, resto: f.replace(m[0], " ") };
  }
  const c = f.match(COMECO);
  if (!c) return { periodo: null, resto: f };
  let de: string | null = null;
  const mesDe = (nome: string) => MESES.findIndex(x => x === nome || x.slice(0, 3) === nome) + 1;
  if (c[1] && c[2]) {
    const mes = mesDe(c[2]);
    if (c[1] === "ultima") { const fim = dataDe(1, mes === 12 ? 1 : mes + 1, null, hoje); de = fim ? somarDias(fim, -7) : null; }
    else de = dataDe(1 + (ORDEM_DA_SEMANA[c[1]] - 1) * 7, mes, null, hoje);
  } else if (c[3] || c[4]) de = dataDe(1, mesDe((c[3] ?? c[4])!), null, hoje);
  else if (c[5]) de = umaData(c[5].replace(/\s+/g, " ").trim(), hoje);
  if (!de || de > somarDias(hoje, 730)) return { periodo: null, resto: f };
  // Até quando: "até 13/5" na frase, ou as semanas pedidas; sem nenhum dos dois, fica em aberto (o acompanhamento pergunta).
  const ateDito = f.replace(c[0], " ").match(new RegExp(`\\bate\\s+${ANTES_DA_DATA}(${UMA_DATA})`));
  const ate = ateDito ? umaData(ateDito[1].replace(/\s+/g, " ").trim(), de) : comum.semanas ? somarDias(de, comum.semanas * 7 - 1) : null;
  return { periodo: { ...comum, de, ate }, resto: f.replace(c[0], " ").replace(ateDito?.[0] ?? "\u0000", " ") };
}

/** O nome novo de um evento que já existe ("mudou de nome para Shapiro, again", "agora se chama X", "renomeie para X"). */
export function lerNovoNome(original: string): string | null {
  const m = original.match(/(?:mudou\s+(?:de|o)\s+nome\s+para|(?:agora|passa\s+a|passou\s+a|vai)\s+se\s+chamar|agora\s+se\s+chama|renomei[ea](?:\s+\S+)?\s+para|novo\s+nome(?:\s+[ée])?:?)\s+["“'‘]?(.+?)["”'’]?(?:\.(?:\s|$)|;|\n|$)/i);
  return m ? m[1].trim().slice(0, 200) || null : null;
}

export function lerDatas(f: string, hoje: string): string[] {
  const achadas: string[] = [];
  let resto = f;
  // A temporada vira todos os dias dela (nos dias da semana ditos).
  const temporada = lerPeriodo(resto, hoje);
  if (temporada.periodo) { achadas.push(...diasDoPeriodo(temporada.periodo)); resto = temporada.resto; }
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

// ─── Duração: "duração de uma hora e meia", "1h30 de duração", "dura 90 minutos" ─────────────────────────────────
const QUANTO = "(?:\\d{1,2}|uma?|duas|dois|tres|quatro|cinco)";
const TEMPO = `(?:${QUANTO}\\s*(?:horas?|h)(?:\\s*(?:e\\s*)?(?:meia|\\d{1,2})(?:\\s*(?:min|minutos))?)?|hora\\s+e\\s+meia|meia\\s+hora|\\d{2,3}\\s*(?:min|minutos)|\\d{1,2}:\\d{2})`;
const DURACAO = new RegExp(`\\b(?:(?:com\\s+)?(?:duracao|dura|durando)(?:\\s+(?:de|total de|aproximada de))?\\s*:?\\s*(?:cerca\\s+de\\s+)?(${TEMPO})|(${TEMPO})\\s+de\\s+duracao)\\b`);
const NUMERO_ESCRITO: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5 };

/** A duração de cada sessão, em minutos, e a frase sem ela (assim "1h30" não vira hora e "meia" não vira meia-entrada). */
export function lerDuracao(f: string): { minutos: number | null; resto: string } {
  const m = f.match(DURACAO);
  if (!m) return { minutos: null, resto: f };
  const t = (m[1] ?? m[2]).trim();
  let minutos: number | null = null;
  if (/^meia\s+hora$/.test(t)) minutos = 30;
  else if (/^hora\s+e\s+meia$/.test(t)) minutos = 90;
  else if (/^\d{1,2}:\d{2}$/.test(t)) { const [h, mi] = t.split(":").map(Number); minutos = h * 60 + mi; }
  else if (/^\d{2,3}\s*(?:min|minutos)$/.test(t)) minutos = Number(t.match(/\d+/)![0]);
  else {
    const p = t.match(new RegExp(`^(${QUANTO})\\s*(?:horas?|h)(?:\\s*(?:e\\s*)?(meia|\\d{1,2}))?`));
    if (p) minutos = (NUMERO_ESCRITO[p[1]] ?? Number(p[1])) * 60 + (p[2] === "meia" ? 30 : p[2] ? Number(p[2]) : 0);
  }
  return { minutos: minutos && minutos >= 5 && minutos <= 24 * 60 ? minutos : null, resto: f.replace(m[0], " ") };
}

/** Todas as horas de sessão ("às 15h e às 16h", "15h, 17h e 19h30"), em ordem, sem repetir. */
export function lerHorasDoEvento(f: string): string[] {
  const horas = [...f.matchAll(/\b(\d{1,2})\s*(?:h|:)\s*(\d{2})?(?!\d)/g)].map(m => {
    let h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h >= 1 && h <= 11 && /\bda noite\b/.test(f)) h += 12;
    return h <= 23 && min <= 59 ? `${dois(h)}:${dois(min)}` : null;
  }).filter((h): h is string => h !== null);
  if (!horas.length) { const uma = lerHoraDoEvento(f); return uma ? [uma] : []; }
  return [...new Set(horas)].sort();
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
    /\s(?:estreia|estreiam|estreando|em cartaz|temporada)\b/,
    /\s(?:entre|de|desde|a partir de)\s+(?:o\s+)?(?:dia\s+)?\d/,
  ];
  for (const p of pistas) { const m = f.match(p); if (m && (m.index ?? corte) < corte && (m.index ?? 0) > 0) corte = m.index!; }
  if (inicioDoLugar > 0 && inicioDoLugar < corte) corte = inicioDoLugar;
  if (conhecido) { const i = f.indexOf(normalizar(conhecido.titulo)); const antes = i > 0 ? f.slice(0, i).match(/\s(?:no|na|nos|nas|em)\s*$/) : null; if (antes && i - antes[0].length < corte) corte = i - antes[0].length; }
  const titulo = original.slice(0, corte)
    .replace(/^(?:quero\s+)?(?:criar|crie|cadastrar|cadastre|novo|nova)\s+(?:o\s+|um\s+|uma\s+)?(?:evento|espetaculo|espetáculo|show|peça|peca)?\s*(?:chamad[oa]\s+)?:?\s*/i, "")
    .replace(/^["“'‘]+|["”'’.!?:]+$/g, "").trim().slice(0, 200) || null;

  const { minutos: duracao, resto: semDuracao } = lerDuracao(f);
  const { periodo } = lerPeriodo(semDuracao, hoje);
  const horas = lerHorasDoEvento(semDuracao.replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " "));
  return {
    titulo: lerNovoNome(original) ?? titulo,
    evento: null,
    espaco: conhecido?.id ?? null,
    espacoNovo,
    cidade,
    uf,
    datas: lerDatas(semDuracao, hoje),
    periodo,
    hora: horas[0] ?? null,
    horas,
    duracao,
    lugares: lerLugares(semDuracao),
    preco: lerPreco(semDuracao),
    meia: /\bsem meia\b/.test(semDuracao) ? false : /\bmeia(?:[- ]entrada)?\b(?!\s+hora)/.test(semDuracao) ? true : null,
  };
}

// ─── O rascunho do evento, feito pelo chat ──────────────────────────────────
// "Tudo vira chat" (dono, 18/12/2026): o evento novo aparece na lista como rascunho, e cada frase seguinte no chat o corrige
// ("às 21h", "no Teatro X", "e dia 22", "tira o dia 21", "sem meia", "o nome é Hamlet 2027"). "Cria" grava; "descarta" desiste.

export type ComandoDoRascunho = "criar" | "descartar" | null;

/** "Pode criar", "cria", "confirma", "ok": grava. "Descarta", "cancela", "esquece": desiste. Outra coisa: emenda. */
export function comandoDoRascunho(frase: string): ComandoDoRascunho {
  const f = normalizar(frase).trim().replace(/[.!]+$/, "");
  if (/^(?:pode\s+)?(?:cri[ae]r?|confirm[ae]r?|confirmo|grav[ae]r?|salv[ae]r?|aplic[ae]r?|aplico)(?:\s+(?:o\s+)?(?:evento|cupom|as mudancas|tudo))?(?:\s+(?:ai|agora|ja))?$|^(?:ok|isso|sim|pronto|fechado|beleza|perfeito)$/.test(f)) return "criar";
  if (/^(?:descart[ae]r?|cancel[ae]r?|esquec[ae]r?|deix[ae]\s+pra\s+la|desist[oa]|apag[ae]r?)(?:\s+(?:o\s+)?(?:evento|cupom|rascunho))?$/.test(f)) return "descartar";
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
  // Só os dias da semana ("só de quinta a domingo", "exceto segunda") refazem os dias da temporada que já está no rascunho.
  const semana = lerDiasDaSemana(f);
  const novoNome = lerNovoNome(frase);
  if (novoNome) r.titulo = novoNome;
  // A temporada que já está no rascunho se ajusta pelas frases curtas do acompanhamento: dias da semana, "4 semanas",
  // "estende 1 semana", "até 13/5", "pula o carnaval", "assim está bom".
  const p = r.periodo;
  if (p && !x.periodo) {
    const semanas = lerSemanas(f);
    const estende = f.match(new RegExp(`\\b(?:estend\\w*|aument\\w*|mais|acrescent\\w*)\\s+${QUANTAS}\\s+semanas?\\b`));
    const ateDito = f.match(new RegExp(`\\bate\\s+${ANTES_DA_DATA}(${UMA_DATA})`));
    const pulos = lerPulos(f);
    let q: Periodo = p;
    if (semana && !/\d/.test(f.replace(/\b\d{1,2}\s+(?:semanas?|fins? de semana)\b/, ""))) q = { ...q, semana };
    if (estende && q.ate) q = { ...q, ate: somarDias(q.ate, numero(estende[1]) * 7), semanas: q.semanas ? q.semanas + numero(estende[1]) : null, conferido: true };
    else if (semanas) q = { ...q, semanas, ate: somarDias(q.de, semanas * 7 - 1) };
    if (ateDito) { const ate = umaData(ateDito[1].replace(/\s+/g, " ").trim(), q.de); if (ate && ate > q.de) q = { ...q, ate }; }
    if (pulos.length) q = { ...q, pular: [...new Set([...q.pular, ...pulos])] };
    if (/^(?:assim (?:esta|ta) bom|pode ser assim|mant[ea]\w*|deixa assim|nao estend\w*|sem estender)\b/.test(f)) q = { ...q, conferido: true };
    if (q !== p) { r.periodo = q; r.datas = diasDoPeriodo(q); }
  }
  if (r.periodo !== p) { /* já ajustado acima */ }
  else if (x.datas.length) {
    if (/^(?:tir[ae]r?|remov[ae]r?|sem|menos)\b/.test(f)) r.datas = r.datas.filter(d => !x.datas.includes(d));
    else if (/^(?:e|mais)\b|\b(?:tambem|outra sessao|mais uma)\b/.test(f)) r.datas = [...new Set([...r.datas, ...x.datas])].sort();
    else { r.datas = x.datas; r.periodo = x.periodo; }
  }
  if (x.horas.length) {
    // "tira as 16h", "e às 18h", senão troca as horas.
    if (/^(?:tir[ae]r?|remov[ae]r?|sem|menos)\b/.test(f)) r.horas = r.horas.filter(h => !x.horas.includes(h));
    else if (/^(?:e|mais)\b|\b(?:tambem|outra sessao|mais uma)\b/.test(f)) r.horas = [...new Set([...r.horas, ...x.horas])].sort();
    else r.horas = x.horas;
    r.hora = r.horas[0] ?? null;
  }
  if (x.duracao) r.duracao = x.duracao;
  if (x.lugares) r.lugares = x.lugares;
  if (x.preco !== null) r.preco = x.preco;
  if (x.meia !== null) r.meia = x.meia;
  return { rascunho: r, mudou: JSON.stringify(r) !== JSON.stringify(atual) };
}

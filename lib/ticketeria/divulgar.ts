// “Divulgar” (Luan, 24/12/2026; padrão “Transform” do shapeof.ai): um evento vira a legenda do Instagram, a mensagem de WhatsApp, o e-mail e o texto para a imprensa. A IA
// escreve só o convite; data, hora, lugar, preço, classificação e link saem do cadastro, montados aqui, e acompanham o cadastro quando ele muda. O que ela escrever com
// número, nome ou promessa que não está no cadastro não passa. Sem a IA, o texto sai da descrição do evento. Só lógica: roda no navegador, no servidor e nos testes.

import { enderecoDeDivulgacao } from "@/lib/ticketeria/divulgacao";
import { MAX_ASSUNTO } from "@/lib/ticketeria/envios";
import type { Jeito } from "@/lib/ticketeria/jeito-da-casa";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";

export const PECAS = ["instagram", "whatsapp", "email", "imprensa"] as const;
/** O id é também o canal do link: a venda aparece no Marketing com ele. */
export type QualPeca = (typeof PECAS)[number];
export const NOME_DA_PECA: Record<QualPeca, string> = { instagram: "Instagram", whatsapp: "WhatsApp", email: "E-mail", imprensa: "Imprensa" };
export const MAX_DO_TEXTO: Record<QualPeca, number> = { instagram: 1500, whatsapp: 900, email: 2500, imprensa: 4000 };
/** O e-mail tem assunto e a imprensa tem título; as outras, só o texto. */
export const NOME_DO_TITULO: Partial<Record<QualPeca, string>> = { email: "Assunto", imprensa: "Título" };
export type Peca = { peca: QualPeca; titulo: string; texto: string; de: "ia" | "cadastro" | "mao" };

export type SessaoDosFatos = { id: string; /** AAAA-MM-DD e HH:MM, no fuso do local. */ dia: string; hora: string; local: string; endereco: string | null; cidade: string | null; aVenda: boolean };
export type FatosDoEvento = {
  casa: string; titulo: string; artista: string | null; /** Sem as marcas de negrito e link. */ descricao: string; classificacao: string | null;
  sessoes: SessaoDosFatos[]; preco: { menor: number; unico: boolean } | null;
  /** A página do evento no site da casa, se está no ar. */ site: string | null; origem: string; ano: number;
};

// ─── O que vem do cadastro ───────────────────────────────────────────────────

const SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"], PLURAL = ["domingos", "segundas", "terças", "quartas", "quintas", "sextas", "sábados"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const emDias = (dia: string) => Date.parse(`${dia}T00:00:00Z`) / 86_400_000, daSemana = (dia: string) => new Date(`${dia}T00:00:00Z`).getUTCDay();
const juntar = (l: readonly string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} e ${l[l.length - 1]}`);
export const horaEscrita = (h: string) => { const [a, b] = h.split(":"); return `${Number(a)}h${b === "00" ? "" : b}`; };
function diaEscrito(dia: string, ano: number, comSemana = true): string {
  const [a, m, d] = dia.split("-").map(Number);
  return `${comSemana ? `${SEMANA[daSemana(dia)]}, ` : ""}${d === 1 ? "1º" : d} de ${MESES[m - 1]}${a === ano ? "" : ` de ${a}`}`;
}
/** As datas de um lugar, por extenso: até 6 dias, um por linha; temporada que se repete toda semana, o período e os dias; o resto, o período e quantas sessões são. */
export function datasEscritas(sessoes: readonly Pick<SessaoDosFatos, "dia" | "hora">[], ano: number): string[] {
  const porDia = new Map<string, string[]>();
  for (const s of [...sessoes].sort((a, b) => `${a.dia}${a.hora}`.localeCompare(`${b.dia}${b.hora}`))) porDia.set(s.dia, [...(porDia.get(s.dia) ?? []), horaEscrita(s.hora)]);
  const dias = [...porDia];
  if (dias.length === 0) return [];
  if (dias.length <= 6) return dias.map(([d, h]) => maiuscula(`${diaEscrito(d, ano)}, às ${juntar([...new Set(h)])}`));
  const de = dias[0][0], ate = dias[dias.length - 1][0], periodo = `De ${diaEscrito(de, ate.slice(0, 4) === de.slice(0, 4) ? Number(de.slice(0, 4)) : ano, false)} a ${diaEscrito(ate, ano, false)}`;
  const semanas = new Map<number, { dias: string[]; horas: Set<string> }>();
  for (const [d, h] of dias) { const s = daSemana(d), x = semanas.get(s) ?? { dias: [], horas: new Set() }; x.dias.push(d); x.horas.add(juntar([...new Set(h)])); semanas.set(s, x); }
  // Toda semana mesmo: sem buraco no meio e sem faltar a primeira nem a última.
  const regular = [...semanas.values()].every(x => x.horas.size === 1 && x.dias.length > 1 && x.dias.every((d, i) => i === 0 || emDias(d) - emDias(x.dias[i - 1]) === 7) && emDias(x.dias[0]) - emDias(de) < 7 && emDias(ate) - emDias(x.dias[x.dias.length - 1]) < 7);
  if (!regular) return [`${periodo}, em ${sessoes.length} sessões`];
  const porHora = new Map<string, number[]>();
  for (const s of [...semanas.keys()].sort((a, b) => (a || 7) - (b || 7))) { const h = [...semanas.get(s)!.horas][0]; porHora.set(h, [...(porHora.get(h) ?? []), s]); }
  return [periodo, ...[...porHora].map(([h, s]) => maiuscula(`${s.length === 7 ? "todos os dias" : juntar(s.map(x => PLURAL[x]))}, às ${h}`))];
}
const reais = (centavos: number) => formatarMoeda(centavos).replace(/\u00a0/g, " ").replace(/,00$/, "");
export function precoEscrito(p: FatosDoEvento["preco"]): string | null {
  if (!p) return null;
  if (p.menor === 0) return p.unico ? "Entrada gratuita" : "Há ingressos gratuitos";
  return p.unico ? `Ingressos: ${reais(p.menor)}` : `Ingressos a partir de ${reais(p.menor)}`;
}
/** O link da peça, com o canal dela. Uma sessão à venda: a compra. Várias: a página do evento no site; sem site, a próxima à venda, dita pelo dia. */
export function linkDaPeca(f: FatosDoEvento, peca: QualPeca): { url: string; rotulo: string } | null {
  const vendendo = f.sessoes.filter(s => s.aVenda);
  if (!vendendo.length) return null;
  if (vendendo.length > 1 && f.site) return { url: `${f.site}?canal=${peca}`, rotulo: "Ingressos" };
  const [a, m, d] = vendendo[0].dia.split("-");
  return { url: enderecoDeDivulgacao(f.origem, vendendo[0].id, peca, ""), rotulo: f.sessoes.length > 1 ? `Ingressos para ${Number(d)}/${Number(m)}${Number(a) === f.ano ? "" : `/${a}`}, às ${horaEscrita(vendendo[0].hora)}` : "Ingressos" };
}
/** As linhas do cadastro que fecham cada peça. `semLink`: quem vai para o Público, onde o botão de comprar entra sozinho. */
export function fichaDaPeca(f: FatosDoEvento, peca: QualPeca, semLink = false): string[] {
  const lugares = new Map<string, SessaoDosFatos[]>();
  for (const s of f.sessoes) { const l = [s.local, peca === "imprensa" ? s.endereco : null, s.cidade].filter(Boolean).join(", "); lugares.set(l, [...(lugares.get(l) ?? []), s]); }
  const link = linkDaPeca(f, peca), nome = [f.titulo, f.artista && !f.titulo.toLowerCase().includes(f.artista.toLowerCase()) ? f.artista : null].filter(Boolean).join(", ");
  return [
    peca === "imprensa" ? "Serviço" : null,
    peca === "whatsapp" ? `*${nome}*` : nome,
    ...[...lugares].flatMap(([l, s]) => [...datasEscritas(s, f.ano), l]),
    precoEscrito(f.preco),
    f.classificacao ? `Classificação: ${f.classificacao.toLowerCase()}` : null,
    !link || semLink ? null : peca === "instagram" ? "Ingressos no link da bio" : `${link.rotulo}: ${link.url}`,
  ].filter((l): l is string => Boolean(l));
}
/** Hashtags saem do nome do evento, de quem se apresenta e da cidade: nada de tema inventado. */
export function hashtags(f: FatosDoEvento): string {
  const uma = (t: string | null | undefined) => { const p = (t ?? "").replace(/\/[A-Z]{2}$/, "").match(/[\p{L}\d]+/gu) ?? []; return p.length ? `#${p.map(maiuscula).join("")}` : ""; };
  // Nome comprido (“Macbeth, a tragédia escocesa”) vira a parte antes da vírgula ou dos dois-pontos.
  return [...new Set([uma(f.titulo.split(/[,:(]| [–—-] /)[0]), uma(f.artista), uma(f.sessoes[0]?.cidade), uma(f.casa)].filter(t => t.length > 3 && t.length <= 31))].slice(0, 4).join(" ");
}
/** A peça inteira, pronta para colar. */
export function pecaInteira(p: Peca, f: FatosDoEvento, jeito: Pick<Jeito, "hashtags">): string {
  return [p.peca === "imprensa" ? p.titulo : "", p.texto, fichaDaPeca(f, p.peca).join("\n"), p.peca === "instagram" && jeito.hashtags ? hashtags(f) : ""].filter(Boolean).join("\n\n");
}
/** O e-mail e o WhatsApp levados ao Público, onde o link de cada pessoa entra sozinho. */
export type EnvioTrazido = { canal: "email" | "whatsapp"; assunto: string; mensagem: string; sessao: string };
export function envioDaPeca(p: Peca, f: FatosDoEvento): EnvioTrazido | null {
  const sessao = f.sessoes.find(s => s.aVenda);
  if (!sessao || (p.peca !== "email" && p.peca !== "whatsapp")) return null;
  return { canal: p.peca, assunto: (p.titulo || f.titulo).slice(0, MAX_ASSUNTO), mensagem: `Oi, {nome}!\n\n${p.texto}\n\n${fichaDaPeca(f, p.peca, true).join("\n")}`, sessao: sessao.id };
}
export const CHAVE_DO_ENVIO_TRAZIDO = "ticketeria-envio-trazido";
export function lerEnvioTrazido(bruto: string | null): EnvioTrazido | null {
  try {
    const e = JSON.parse(bruto ?? "null") as Record<string, unknown> | null;
    return e && (e.canal === "email" || e.canal === "whatsapp") && [e.assunto, e.mensagem, e.sessao].every(x => typeof x === "string") ? (e as EnvioTrazido) : null;
  } catch { return null; }
}

// ─── Sem a IA ────────────────────────────────────────────────────────────────

/** O começo de um texto em frases inteiras, sem passar de `max`. */
export function comecoInteiro(texto: string, max: number): string {
  const t = texto.trim();
  if (t.length <= max) return t;
  let fim = 0;
  for (const m of t.matchAll(/[.!?…]+["”’)]*(?=\s|$)|\n\n/g)) { const ate = m.index + (m[0] === "\n\n" ? 0 : m[0].length); if (ate > max) break; fim = ate; }
  return fim ? t.slice(0, fim).trim() : `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}
export const MIN_DA_DESCRICAO = 40;
/** O que a IA tem para contar; sem isto, ela só poderia inventar. */
export const temDoQueFalar = (f: Pick<FatosDoEvento, "descricao">) => f.descricao.trim().length >= MIN_DA_DESCRICAO;
const COMECO: Record<QualPeca, number> = { instagram: 500, whatsapp: 220, email: 700, imprensa: 4000 };
export function pecaDoCadastro(peca: QualPeca, f: FatosDoEvento): Peca {
  const cidade = f.sessoes[0]?.cidade?.replace(/\/[A-Z]{2}$/, "");
  const chamada = f.sessoes.some(s => s.aVenda) ? `Os ingressos para ${f.titulo} estão à venda.` : `${f.titulo}${cidade ? ` chega a ${cidade}` : " vem aí"}.`;
  return { peca, titulo: NOME_DO_TITULO[peca] ? `${f.titulo}${cidade ? ` em ${cidade}` : ""}`.slice(0, MAX_ASSUNTO) : "", texto: f.descricao.trim() ? comecoInteiro(f.descricao, COMECO[peca]) : chamada, de: "cadastro" };
}

// ─── Conferir o que a IA escreveu ────────────────────────────────────────────

const plano = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const numeros = (t: string) => [...t.matchAll(/\d+/g)].map(m => m[0].replace(/^0+(?=\d)/, ""));
/** Dia e prazo mudam com o cadastro; elogio, oferta e escassez ninguém prometeu. Só passam se estiverem no que a casa escreveu. */
const SO_SE_ESTIVER = [
  /(?:segunda|terca|quarta|quinta|sexta)s?-feiras?/, /sabados?/, /domingos?/, /(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)/,
  /hoje/, /amanha/, /(?:nest[ea]|dest[ea]|est[ea]|proxim[oa]) (?:semana|fim de semana|mes|ano|noite|sexta|quinta|quarta|terca|segunda)/,
  /ultim[oa]s? (?:ingressos?|vagas?|lugares?|chances?|dias?|oportunidades?|apresentac(?:ao|oes)|sess(?:ao|oes))/, /poucos? (?:ingressos?|lugares?|dias?)/, /poucas? (?:vagas?|apresentacoes|sessoes)/, /esgot\w*/,
  /descontos?/, /promoc(?:ao|oes)/, /gratis/, /gratuit\w*/, /meia-entrada/, /premiad\w*/, /aclamad\w*/, /consagrad\w*/, /renomad\w*/, /sucesso/, /inedit\w*/, /primeira vez/, /de volta/, /nova temporada/, /estrei\w*/, /curtissima temporada|curta temporada/,
  /unic[oa] (?:apresentacao|sessao|noite|data)/, /(?:minutos?|horas?) de duracao/, /reais/,
];
const LIVRES = new Set(["instagram", "whatsapp", "brasil", "bio"]);
export type Conferencia = { ok: true } | { ok: false; /** O que não está no cadastro, como a IA escreveu. */ sobra: string[] };
/** O texto da IA só tem o que está em `base` (o cadastro, o pedido e o nome da casa)? */
export function conferirTexto(texto: string, base: string, max: number): Conferencia {
  const t = texto.trim(), b = plano(base), sobra: string[] = [];
  if (!t || t.length > max) return { ok: false, sobra: [t ? "passou do tamanho" : "veio vazio"] };
  const n = new Set(numeros(base)), palavras = new Set(b.match(/[a-z0-9]+/g) ?? []);
  sobra.push(...numeros(t).filter(x => !n.has(x)));
  sobra.push(...(t.match(/https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+\.\w+|#[\p{L}\d_]+/gu) ?? []).filter(x => !b.includes(plano(x))));
  const p = plano(t);
  for (const re of SO_SE_ESTIVER) for (const m of p.matchAll(new RegExp(`(?<![a-z])(?:${re.source})(?![a-z])`, "g"))) if (!b.includes(m[0])) sobra.push(m[0]);
  // Nome no meio da frase que a casa não escreveu: quase sempre alguém que não está no elenco.
  for (const m of t.matchAll(/(?<=[\p{L}\d,;)”"’] ["“‘(]?)\p{Lu}[\p{L}’'-]*/gu)) {
    const partes = plano(m[0]).match(/[a-z0-9]+/g) ?? [];
    if (partes.some(x => x.length > 1 && !palavras.has(x) && !LIVRES.has(x))) sobra.push(m[0]);
  }
  return sobra.length ? { ok: false, sobra: [...new Set(sobra)].slice(0, 8) } : { ok: true };
}
export const baseDosFatos = (f: FatosDoEvento, pedido = "") => [f.casa, f.titulo, f.artista, f.descricao, ...f.sessoes.flatMap(s => [s.local, s.cidade]), pedido].filter(Boolean).join("\n");

// ─── O que se guarda e o que se pede ─────────────────────────────────────────

const limpo = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max) : "");
export function lerPecas(bruto: unknown): Peca[] {
  const l = Array.isArray(bruto) ? bruto : [];
  return PECAS.flatMap(peca => {
    const x = l.find(i => i && typeof i === "object" && (i as Peca).peca === peca) as Record<string, unknown> | undefined, texto = limpo(x?.texto, MAX_DO_TEXTO[peca]);
    return x && texto ? [{ peca, titulo: NOME_DO_TITULO[peca] ? limpo(x.titulo, MAX_ASSUNTO).replace(/\n/g, " ") : "", texto, de: x.de === "ia" || x.de === "cadastro" ? x.de : "mao" }] : [];
  });
}
/** As peças guardadas, com as que faltam tiradas do cadastro: a tela nunca abre vazia. */
export const completar = (guardadas: readonly Peca[], f: FatosDoEvento): Peca[] => PECAS.map(q => guardadas.find(p => p.peca === q) ?? pecaDoCadastro(q, f));
/** Muda quando muda o que os textos contam (nome, quem se apresenta, descrição). Data, preço e lugar não entram: esses se atualizam sozinhos. */
export function marcaDoCadastro(f: Pick<FatosDoEvento, "titulo" | "artista" | "descricao">): string {
  let h = 5381;
  for (const c of `${f.titulo}|${f.artista ?? ""}|${f.descricao}`) h = (h * 33 + c.codePointAt(0)!) >>> 0;
  return h.toString(36);
}
export const linhaDasPecas = (eventoId: string) => `pc:${eventoId}`;
export const LINHA_DO_JEITO = "casa:jeito";

export const AJUSTES = ["curto", "caloroso", "outra"] as const;
export type Ajuste = (typeof AJUSTES)[number];
export const NOME_DO_AJUSTE: Record<Ajuste, string> = { curto: "Mais curto", caloroso: "Mais caloroso", outra: "Outra versão" };
export const MAX_DO_PEDIDO = 300;

const DA_PECA: readonly [QualPeca, RegExp][] = [
  ["imprensa", /\b(?:imprensa|release|jornal(?:istas?)?|materia)\b/], ["email", /\b(?:e-?mails?)\b/], ["whatsapp", /\b(?:whats(?:app)?|zap)\b/], ["instagram", /\b(?:insta(?:gram)?|legenda|post(?:agem)?)\b/],
];
/** A frase dita na página do evento que pede a divulgação; `pedido` é o que ela quer dizer na peça. Null = não é disso que a frase fala. */
export function pedeDivulgacao(frase: string): { peca?: QualPeca; ajuste?: Ajuste; pedido?: string } | null {
  const original = frase.normalize("NFC").replace(/\s+/g, " ").trim(), f = plano(original);
  if (/^(?:como|quanto|quantos|quantas|qual|quais|quem|onde|quando|por\s?que|o\s+que)\b/.test(f) || /:\s*\S/.test(f) && /^(?:descricao|aviso|titulo|artista|cartaz)\b/.test(f)) return null;
  const peca = DA_PECA.find(([, re]) => re.test(f))?.[0];
  const divulga = /^(?:(?:quero|preciso|vamos|pode|me ajud[ae] a|bora)\s+)?(?:divulg\w+|promov\w+)\b/.test(f) || /\b(?:pecas?|textos?|material|mensage(?:m|ns))\s+(?:de|da|para|pra)\s+(?:a\s+)?divulgacao\b/.test(f);
  const escreve = /^(?:(?:quero|preciso|pode|me)\s+)*(?:escrev\w+|cri[ae]r?|fa(?:z|ca|zer)|mont[ae]r?|ger[ae]r?|prepar[ae]r?|refa(?:z|ca|zer)|deix[ae]r?|mud[ae]r?|encurt[ae]r?|quero|preciso)\b/.test(f);
  const nomeia = /^(?:[ao]s?\s+|um[a]?\s+)?(?:legenda|post(?:agem)?|release|texto (?:para|pra) (?:a |o )?(?:imprensa|insta|whats|zap|jornal)|mensagem (?:de|do|no|para o|pro) (?:whats|zap)|e-?mail (?:de|para|pra))/.test(f);
  if (!divulga && !(peca && (escreve || nomeia))) return null;
  const ajuste = /\bmais\s+(?:curt|enxut|breve)|\bencurt|\bmenor\b/.test(f) ? "curto" as const : /\bmais\s+(?:calor|convidativ|proxim|quente)/.test(f) ? "caloroso" as const : /\b(?:outra|outro|de novo|refa(?:z|ca|zer))\b/.test(f) ? "outra" as const : undefined;
  // O que sobra além de “escreva a legenda do Instagram” é o que a pessoa quer dizer.
  const resto = f.replace(/\b(?:quero|preciso|vamos|pode|me|ajud[ae]|bora|divulg\w+|promov\w+|escrev\w+|cri[ae]r?|fa(?:z|ca|zer)|mont[ae]r?|ger[ae]r?|prepar[ae]r?|refa(?:z|ca|zer)|deix[ae]r?|mud[ae]r?|encurt[ae]r?|mais|curt[ao]|enxut[ao]|breve|menor|caloros[ao]|convidativ[ao]|outr[ao]|versao|de novo|por favor|pecas?|textos?|material|mensage(?:m|ns)|legenda|post(?:agem)?|release|imprensa|jornal(?:istas?)?|materia|e-?mails?|whats(?:app)?|zap|insta(?:gram)?|evento|show|peca|espetaculo|festa|este|esse|isso|aqui|um|uma|a|o|as|os|de|do|da|dos|das|no|na|para|pra|pro|com|e)\b/g, " ").replace(/[^\p{L}\d]+/gu, " ").trim();
  return { ...(peca ? { peca } : {}), ...(ajuste ? { ajuste } : {}), ...(resto && peca ? { pedido: original.slice(0, MAX_DO_PEDIDO) } : {}) };
}

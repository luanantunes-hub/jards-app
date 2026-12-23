// O chat de Marketing: lê a frase sem IA. “Gastei 150 no Instagram com stories do lote 2, de 10 a 12/12” abre a ação já escrita; “apague a ação X” e “desconecte o Meta Ads”
// esperam o sim da pessoa. Pergunta sobre números não é daqui: vira gráfico na tela. Só lógica. Testes: tests/ticketeria-chat-do-marketing.test.ts.

import { normalizar } from "@/lib/ticketeria/assistente";
import { acharPorNome, bateComTracos, citadoNaFrase, ehNao, ehSim, escaparTexto, fraseComoVeio, juntarNomes, lerTracos, limparFrase, type ComumDoChat } from "@/lib/ticketeria/chat-de-tela";
import { CANAL_DA_IMPRENSA, type CamposDaAcao, type SessaoParaDivulgar } from "@/lib/ticketeria/divulgacao";

export type ProvedorDaFrase = "meta" | "google_ads" | "ga4";
export type AcaoDoContexto = { id: string; nome: string; veiculo?: string | null };
export type AbertoNoMarketing = "acao_nova" | "acao" | "link" | "data" | "simular" | "planejar" | "importar" | "conta" | "curva" | null;
export type ContextoDoMarketing = { acoes: readonly AcaoDoContexto[]; sessoes: readonly SessaoParaDivulgar[]; hoje: string; /** O que está aberto na página, para a frase completar. */ aberto: AbertoNoMarketing };
export type EntendidoNoMarketing = ComumDoChat
  | { tipo: "aba"; aba: string }
  | { tipo: "registrar"; campos: Partial<CamposDaAcao> } | { tipo: "abrir_acao"; id: string } | { tipo: "mudar_acao"; id: string; campos: Partial<CamposDaAcao> } | { tipo: "apagar_acao"; id: string; /** A pessoa já disse sim. */ certo: boolean }
  /** Completa ou corrige o que está aberto. */ | { tipo: "completar"; campos: Partial<CamposDaAcao> }
  | { tipo: "link"; sessao?: string; canal?: string; acao?: string } | { tipo: "importar"; de: "vendas" | "gasto" } | { tipo: "data"; dia?: string; nome?: string }
  | { tipo: "simular"; valor?: string } | { tipo: "planejar"; eventoId?: string; total?: string; inicio?: string } | { tipo: "curva" } | { tipo: "expectativa"; n: number }
  | { tipo: "conexao"; provedor: ProvedorDaFrase; fazer: "conectar" | "conta" | "ler" | "desconectar"; certo: boolean };

const ABAS: Record<string, RegExp> = { origem: /^(?:de onde vieram|origem)$/, acoes: /^(?:acoes(?: e gastos?)?|gastos?)$/, conexoes: /^conex(?:oes|ao)$/, historico: /^historico$/, modelo: /^modelo$/ };
/** "Abra as conexões", "histórico": a aba pedida, só quando a frase inteira é isso. */
export function abaPedida(frase: string): string | null {
  const f = normalizar(frase).replace(/[.!?]+$/, "").replace(/\s+/g, " ").trim().replace(/^(?:quero\s+)?(?:(?:mostr\w*|abr\w*|ver|veja|va|vai|ir)\s+)?(?:(?:para|pra|as?|os?|na|no|em)\s+)*(?:aba\s+(?:d[aeo]s?\s+)?)?/, "");
  return Object.entries(ABAS).find(([, re]) => re.test(f))?.[0] ?? null;
}
export const pedeLink = (frase: string) => /^(?:quero\s+|preciso\s+(?:de\s+)?)?(?:(?:cri\w*|ger\w*|faca|fazer|faz|novo|me\s+(?:da|de|mand\w+|pass\w+))\b.*\blinks?\b|(?:o\s+|um\s+)?link\s+(?:d[aeo]|para|pra|pro)\b)/.test(normalizar(frase).trim());

// ─── Pedaços da frase ───────────────────────────────────────────────────────

type Trecho = [de: number, ate: number];
/** Tira os trechos já lidos sem mudar o comprimento, para as posições continuarem valendo. */
const semTrechos = (t: string, trechos: readonly Trecho[]) => { let r = t; for (const [a, b] of trechos) r = r.slice(0, a) + " ".repeat(b - a) + r.slice(b); return r; };
const trechoDe = (m: RegExpExecArray): Trecho => [m.index, m.index + m[0].length];

const VALOR = "(\\d{1,3}(?:\\.\\d{3})+|\\d+)(,\\d{1,2})?";
const DINHEIRO = new RegExp(`r\\$\\s*${VALOR}(\\s*mil\\b)?|(?<![\\d/.,])${VALOR}\\s*(?:(mil)\\b(?:\\s+reais)?|(?:reais|real|contos?|pilas?)\\b)`);
/** O valor em reais como o campo o mostra: “1,5 mil” → "1500". */
function lerDinheiro(f: string): { valor: string; trecho: Trecho } | null {
  const m = DINHEIRO.exec(f);
  if (!m) return null;
  return { valor: paraCampo(Number(`${(m[1] ?? m[4]).replace(/\./g, "")}${(m[2] ?? m[5] ?? "").replace(",", ".")}`) * (m[3] || m[6] ? 1000 : 1)), trecho: trechoDe(m) };
}
const paraCampo = (n: number) => n.toFixed(2).replace(".", ",").replace(/,00$/, "");
/** Um número solto (“o gasto foi 200”), quando já se sabe que é dinheiro. */
const lerSolto = (f: string) => { const m = new RegExp(`(?<![\\d/.,])${VALOR}(?![\\d/.,])`).exec(f); return m ? { valor: paraCampo(Number(`${m[1].replace(/\./g, "")}${(m[2] ?? "").replace(",", ".")}`)), trecho: trechoDe(m) } : null; };

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
const utc = (dia: string) => new Date(`${dia}T12:00:00Z`);
const mais = (dia: string, n: number) => { const d = utc(dia); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const montar = (a: number, m: number, d: number) => { const x = new Date(Date.UTC(a, m - 1, d, 12)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null; };
/** O dia de um “10/12” sem ano (ou de um “dia 10” sem mês): o que já passou há pouco para o que se registra; o próximo para o que se planeja. */
function resolver(d: number, m: number | null, hoje: string, futuro: boolean, ano?: number): string | null {
  const [a0, m0] = [Number(hoje.slice(0, 4)), Number(hoje.slice(5, 7))];
  if (m && ano) return montar(ano, m, d);
  const todos = (m ? [a0 - 1, a0, a0 + 1].map(a => montar(a, m, d)) : [-1, 0, 1, 2].map(k => { const x = new Date(Date.UTC(a0, m0 - 1 + k, 1)); return montar(x.getUTCFullYear(), x.getUTCMonth() + 1, d); })).filter((x): x is string => x !== null);
  if (futuro) return todos.find(x => x >= hoje) ?? null;
  if (!m) return todos.filter(x => x <= hoje).at(-1) ?? todos[0] ?? null;
  const longe = (x: string) => Math.abs(utc(x).getTime() - utc(hoje).getTime());
  return todos.sort((x, y) => longe(x) - longe(y))[0] ?? null;
}
const MES = `(?:de\\s+)?(${MESES.join("|")})[a-z]*`;
const DATA = `(\\d{1,2})(?:º)?(?:/(\\d{1,2})(?:/(\\d{2,4}))?|\\s+${MES})?`;
type Periodo = { inicio: string; fim: string | null; trechos: Trecho[] };
/** O dia ou o período que a frase diz: “de 10 a 15/12”, “ontem”, “semana passada”, “sexta”, “dia 10”. */
export function lerPeriodo(f: string, hoje: string, futuro = false): Periodo | null {
  const ano = (t?: string) => (t ? Number(t.length === 2 ? `20${t}` : t) : undefined);
  const mes = (n?: string, nome?: string) => (n ? Number(n) : nome ? MESES.indexOf(nome) + 1 : null);
  const faixa = new RegExp(`(?:\\b(?:de|do|entre|desde)\\s+)?(?:o\\s+)?(?:dias?\\s+)?\\b${DATA}\\s*(?:a|ate|e|-|–)\\s*(?:o\\s+)?(?:dia\\s+)?${DATA}\\b`).exec(f);
  if (faixa && (faixa[2] || faixa[4] || faixa[6] || faixa[8])) {
    const m2 = mes(faixa[6], faixa[8]), m1 = mes(faixa[2], faixa[4]) ?? m2;
    const inicio = resolver(Number(faixa[1]), m1, hoje, futuro, ano(faixa[3]) ?? ano(faixa[7])), fim = resolver(Number(faixa[5]), m2 ?? m1, hoje, futuro, ano(faixa[7]));
    if (inicio && fim) return { inicio, fim: fim < inicio ? inicio : fim, trechos: [trechoDe(faixa)] };
  }
  const semana = /\b(?:n?a\s+)?semana\s+passada\b|\b(?:n?ess[ae]|n?est[ae])\s+semana\b/.exec(f);
  if (semana) { const segunda = mais(hoje, -((utc(hoje).getUTCDay() + 6) % 7)), inicio = /passada/.test(semana[0]) ? mais(segunda, -7) : segunda, fim = mais(inicio, 6); return { inicio, fim: fim > hoje && !futuro ? hoje : fim, trechos: [trechoDe(semana)] }; }
  const relativo = /\b(anteontem|ontem|hoje|amanha)\b/.exec(f);
  if (relativo) return { inicio: mais(hoje, { anteontem: -2, ontem: -1, hoje: 0, amanha: 1 }[relativo[1] as "hoje"]), fim: null, trechos: [trechoDe(relativo)] };
  const data = new RegExp(`(?:\\b(?:no|em|de|do|desde)\\s+)?(?:\\bdia\\s+)?\\b(\\d{1,2})(?:º)?(?:/(\\d{1,2})(?:/(\\d{2,4}))?|\\s+${MES})\\b`).exec(f) ?? /(?:\b(?:no|do|desde)\s+)?(?:o\s+)?\bdia\s+(\d{1,2})\b/.exec(f);
  if (data) { const inicio = resolver(Number(data[1]), mes(data[2], data[4]), hoje, futuro, ano(data[3])); return inicio ? { inicio, fim: null, trechos: [trechoDe(data)] } : null; }
  const doDia = new RegExp(`\\b(?:n?[ao]\\s+)?(?:ultim[ao]\\s+|proxim[ao]\\s+)?(${SEMANA.join("|")})(?:ingo|unda|ca|rta|nta|ta|ado)(?:-feira|\\s+feira)?(?:\\s+passad[ao])?\\b`).exec(f);
  if (doDia) { const alvo = SEMANA.indexOf(doDia[1]), agora = utc(hoje).getUTCDay(); return { inicio: futuro ? mais(hoje, (alvo - agora + 7) % 7) : mais(hoje, -((agora - alvo + 7) % 7)), fim: null, trechos: [trechoDe(doDia)] }; }
  return null;
}

/** Os canais, do mais específico ao mais geral. `fora`: some do nome da ação (“no Instagram” já está na frase); os outros descrevem a ação e ficam. */
const CANAIS: readonly { canal: string; re: RegExp; fora: boolean }[] = [
  { canal: "anuncio-pago", re: /\b(?:anuncios?|trafego\s+pago|impulsion\w*|patrocinad[ao]s?|(?:meta|google|facebook|instagram|tiktok|youtube)\s+ads|posts?\s+pagos?)\b/, fora: false },
  { canal: "parceiro", re: /\b(?:influenc\w*|influencers?|parceir\w*|permuta|publi)\b/, fora: false },
  { canal: "whatsapp", re: /\b(?:whats\s?app|whats|zap(?:zap)?|wpp)\b/, fora: true },
  { canal: "instagram", re: /\b(?:instagram|insta)\b/, fora: true },
  { canal: "facebook", re: /\bface(?:book)?\b/, fora: true },
  { canal: "tiktok", re: /\btik\s?tok\b/, fora: true },
  { canal: "youtube", re: /\byou\s?tube\b/, fora: true },
  { canal: "email", re: /\b(?:e-?mails?|newsletter)\b/, fora: true },
  { canal: "instagram", re: /\b(?:stories|story|reels?|feed|carrossel)\b/, fora: false },
  { canal: "outro", re: /\b(?:panflet\w*|cartaz\w*|cartazes|flyers?|folhetos?|outdoors?|faixas?|banners?|carro\s+de\s+som|busdoor|lambe-?lambes?|adesivos?)\b/, fora: false },
];
export const nomeDoCanalNaFrase = (canal: string) => ({ instagram: "no Instagram", whatsapp: "no WhatsApp", email: "por e-mail", "anuncio-pago": "em anúncio pago", parceiro: "com parceiro", facebook: "no Facebook", tiktok: "no TikTok", youtube: "no YouTube", imprensa: "na imprensa" })[canal] ?? "em outro lugar";
/** “Não foi no Instagram, foi no WhatsApp”: o canal negado não conta. */
function lerCanal(f: string): { canal: string; trecho: Trecho | null } | null {
  const g = f.replace(/\b(?:nao|nem)\s+(?:foi\s+|e\s+|era\s+)?(?:n[ao]|por|em|pel[ao]|com)?\s*[a-z-]+/g, x => " ".repeat(x.length));
  for (const c of CANAIS) {
    const m = new RegExp(`(?:\\b(?:n[ao]s?|pel[ao]s?|por|em|via|pr[ao]|para\\s+[ao]|ao?|d[ao])\\s+(?:meu\\s+|nosso\\s+)?)?${c.re.source}`).exec(g);
    if (m) return { canal: c.canal, trecho: c.fora ? trechoDe(m) : null };
  }
  return null;
}
const entreAspas = (frase: string) => /[“"]([^”"]{2,80})[”"]/.exec(frase)?.[1].trim() ?? null;
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** `inteiro`: o nome foi dito de propósito (“o nome é Uma noite”), então o começo fica. Pontas soltas depois de tirar o valor, o dia e o canal: vírgulas, artigos e preposições. */
function aparar(t: string, inteiro = false): string {
  let r = t.replace(/\s+/g, " ").replace(/\s+([,;.])/g, "$1").replace(/[,;.\s]+(?=[,;])/g, "").trim(), antes = "";
  while (r !== antes) { antes = r; r = r.replace(/^[\s,;:.–-]+|[\s,;:.–-]+$/g, "").replace(inteiro ? /^$/ : /^(?:com|em|n[ao]s?|numa?s?|nuns|de|d[ao]s?|uma?s?|uns|os?|as?|por|pel[ao]s?|para|pra|pro|e|que|foi|foram|é|à)\s+/i, "").replace(/\s+(?:com|em|n[ao]s?|de|d[ao]s?|os?|as?|por|pel[ao]s?|para|pra|pro|e|que|foi|foram|até|desde|entre)$/i, "").replace(/^(?:com|em|n[ao]s?|de|d[ao]s?|os?|as?|por|para|pra|pro|e|que|foi)$/i, ""); }
  return r;
}

// ─── A frase inteira ────────────────────────────────────────────────────────

const PEDE_REGISTRO = /^(?:(?:quero|preciso|pode|vou|vamos)\s+)?(?:registr(?:e|ar|a|o|ei|amos)|anot(?:e|ar|a|ei|amos)|lanc(?:e|ar|a|ei|amos)|(?:cri\w*|adicion\w*|inclu\w*|nova|mais uma)(?:\s+(?:uma|a|nova|outra))*\s+acao(?!\w))\b/;
const JA_FIZ = /^(?:(?:eu|a gente|nos|hoje|ontem|anteontem)\s+)*(?:divulg(?:uei|amos|ou)|gast(?:ei|amos|ou)|post(?:ei|amos|ou)|publi(?:quei|camos|cou)|impulsion(?:ei|amos|ou)|pag(?:uei|amos|ou)|invest(?:i|imos|iu)|fiz(?:emos)?|fez|mand(?:ei|amos|ou)|envi(?:ei|amos|ou)|contrat(?:ei|amos|ou)|distribu(?:i|imos|iu)|colo(?:quei|camos|cou)|col(?:ei|amos|ou)|entre(?:guei|gamos|gou))\b/;
const DA_IMPRENSA = /^(?:(?:hoje|ontem|anteontem)\s+)?(?:saiu|saimos|sai|fomos)\b|\b(?:criticas?|materias?|reportage(?:m|ns)|entrevistas?|imprensa)\b/;
const GASTEI = /\b(?:(?:com|um|o|e)\s+)*(?:gastos?|gastei|gastamos|gastou|gastando|paguei|pagamos|pagou|pagando|custou|custando|custos?|investi|investimos|investindo|investimento|valor)(?:\s+(?:de|foi|e|com|era|total))*\b/g;
const SEM_GASTO = /\b(?:sem\s+(?:gast\w+|custo|pagar)(?:\s+nada)?|de\s+graca|nao\s+gast\w+(?:\s+nada)?|nao\s+custou(?:\s+nada)?|gratis)\b/;
const NOME_DITO = /\b(?:(?:o\s+)?nome\s+(?:da\s+acao\s+)?(?:e|foi|vai\s+ser|fica|sera)|(?:com\s+o\s+)?nome:?|chamad[ao]s?|(?:se\s+)?chama(?:-se)?|chame\s+de)\s+(.+)$/;

/** O canal, o dia, o valor e o nome que a frase traz. */
function lerCampos(frase: string, hoje: string, { solto = false, comNome = true }: { solto?: boolean; comNome?: boolean } = {}): Partial<CamposDaAcao> {
  const original = fraseComoVeio(frase), f = limparFrase(frase), campos: Partial<CamposDaAcao> = {}, tirar: Trecho[] = [];
  const dinheiro = lerDinheiro(f), semDinheiro = semTrechos(f, dinheiro ? [dinheiro.trecho] : []);
  if (dinheiro) { campos.gasto = dinheiro.valor; tirar.push(dinheiro.trecho); }
  const graca = SEM_GASTO.exec(f);
  if (!dinheiro && graca) { campos.gasto = ""; tirar.push(trechoDe(graca)); }
  // “Anote 300 de panfleto”: o número logo depois do verbo é o gasto.
  const logo = !dinheiro && !graca && !solto ? new RegExp(`^((?:[a-z]+\\s+){1,2})${VALOR}\\s+(?=(?:de|em|com|n[ao]s?)\\s+(?!\\d))`).exec(f) : null;
  if (logo && (PEDE_REGISTRO.test(f) || JA_FIZ.test(f))) { campos.gasto = paraCampo(Number(`${logo[2].replace(/\./g, "")}${(logo[3] ?? "").replace(",", ".")}`)); tirar.push([logo[1].length, logo[0].length]); }
  const periodo = lerPeriodo(semTrechos(semDinheiro, tirar), hoje);
  if (periodo) {
    tirar.push(...periodo.trechos);
    const soFim = /\b(?:termin\w*|acab\w*|ate|foi\s+ate|fim)\b/.test(f.slice(0, periodo.trechos[0][0])) && !periodo.fim, soInicio = /\b(?:comec\w*|inici\w*|desde|a\s+partir)\b/.test(f.slice(0, periodo.trechos[0][1])) && !periodo.fim;
    if (soFim) campos.fim = periodo.inicio;
    else { campos.inicio = periodo.inicio; if (!soInicio || solto === false) campos.fim = periodo.fim ?? periodo.inicio; }
  }
  if (campos.gasto === undefined && (solto || /\b(?:gast\w*|custou|paguei|investi\w*|valor)\b/.test(f))) { const n = lerSolto(semTrechos(f, tirar)); if (n && (!solto || /\b(?:gast\w*|custou|custo|paguei|investi\w*|valor|para|foi|foram)\b/.test(f) || /^[\d.,]+$/.test(f))) { campos.gasto = n.valor; tirar.push(n.trecho); } }
  const semTudo = semTrechos(f, tirar), dito = comNome ? NOME_DITO.exec(semTudo) : null, aspas = comNome ? entreAspas(frase) : null;
  // O nome dito não diz o canal: “o nome é Reels do elenco” só muda o nome.
  const canal = lerCanal(dito ? semTudo.slice(0, dito.index) : aspas ? semTudo.replace(limparFrase(aspas), " ".repeat(limparFrase(aspas).length)) : semTudo);
  if (canal) { campos.canal = canal.canal; if (canal.trecho) tirar.push(canal.trecho); }
  if (!comNome) return campos;
  if (aspas) campos.nome = aspas;
  else if (dito) { const de = dito.index + dito[0].length - dito[1].length; campos.nome = maiuscula(aparar(semTrechos(original, tirar).slice(de), true)); }
  if (!campos.nome) delete campos.nome;
  if (campos.nome || solto) return campos;
  // O que sobra depois do verbo é o nome: “stories do lote 2”.
  const resto = semTrechos(f, tirar), verbo = PEDE_REGISTRO.exec(resto) ?? JA_FIZ.exec(resto);
  if (verbo) tirar.push(trechoDe(verbo));
  for (const m of resto.matchAll(GASTEI)) tirar.push([m.index, m.index + m[0].length]);
  for (const m of resto.matchAll(/\b(?:(?:uma?\s+|a\s+)?acao(?:\s+de\s+divulgacao)?|comec\w+|termin\w+|acab\w+|divulguei|ate|desde|por\s+dia)\b/g)) tirar.push([m.index, m.index + m[0].length]);
  const nome = aparar(semTrechos(original, tirar));
  if (nome.length >= 2) campos.nome = maiuscula(nome).slice(0, 80);
  return campos;
}

/** “Saiu na TV Tem ontem, sobre a estreia de Hamlet”: o veículo, o dia, o assunto e o evento. */
function lerImprensa(frase: string, { sessoes, hoje }: ContextoDoMarketing): Partial<CamposDaAcao> {
  const original = fraseComoVeio(frase), f = limparFrase(frase), periodo = lerPeriodo(f, hoje), g = semTrechos(f, periodo?.trechos ?? []);
  const evento = citadoNaFrase(f, sessoes.map(s => s.evento)), id = evento ? sessoes.find(s => s.evento === evento)?.evento_id : undefined;
  const v = /\b(?:saiu|saimos|sai|fomos|criticas?|materias?|reportage(?:m|ns)|entrevistas?|notas?)(?:\s+(?:uma?|a|o|nota|materia|critica|reportagem|entrevista|boa|nossa|bem))*\s+(?:n[ao]s?|em|d[ao]s?|para\s+[ao]|no\s+jornal|pel[ao])\s+(.+?)(?=\s*,|\s+(?:sobre|falando|elogiando|com|a\s+respeito|que|e)\b|\s{2,}|$)/.exec(g);
  const s = /\b(?:sobre|falando\s+(?:de|d[ao]|sobre)|a\s+respeito\s+d[aeo])\s+(.+?)(?=\s*,|\s{2,}|$)/.exec(g);
  const de = (m: RegExpExecArray | null) => (m ? aparar(original.slice(m.index + m[0].length - m[1].length, m.index + m[0].length)) : "");
  const veiculo = v ? de(v) : "", assunto = de(s);
  return { canal: CANAL_DA_IMPRENSA, ...(periodo ? { inicio: periodo.inicio, fim: periodo.inicio } : {}), ...(veiculo && limparFrase(veiculo) !== limparFrase(evento ?? "") ? { veiculo: veiculo.slice(0, 60) } : {}), ...(assunto && limparFrase(assunto) !== limparFrase(evento ?? "") ? { nome: maiuscula(assunto).slice(0, 60) } : {}), ...(id ? { eventoId: id } : {}) };
}

const PROVEDORES: readonly [ProvedorDaFrase, RegExp, string][] = [["ga4", /\b(?:google\s+)?analytics\b|\bga\s?4\b/, "Google Analytics"], ["google_ads", /\bgoogle(?:\s+ads)?\b|\badwords\b/, "Google Ads"], ["meta", /\bmeta(?:\s+ads)?\b|\b(?:conect|reconect|desconect|integr|vincul)\w*\s+(?:[oa]\s+)?(?:meu\s+)?(?:facebook|face|instagram|insta)\b|^par(?:e|ar)\s+de\s+ler\b.*\b(?:facebook|face|instagram|insta)\b|\b(?:facebook|instagram|face|insta)\s+ads\b|\banuncios\s+d[oe]\s+(?:facebook|instagram)\b/, "Meta Ads"]];
export const nomeDoProvedor = (p: ProvedorDaFrase) => PROVEDORES.find(x => x[0] === p)![2];

export function entenderNoMarketing(frase: string, ctx: ContextoDoMarketing): EntendidoNoMarketing | null {
  const f = limparFrase(frase), { acoes, sessoes, hoje, aberto } = ctx;
  if (!f) return null;
  const pergunta = /\?\s*$/.test(frase) || /^(?:quant[oa]s?|qual|quais|como|quando|onde|quem|por\s?que|o\s+que)\b/.test(f);
  const titulo = citadoNaFrase(f, sessoes.map(s => s.evento));
  if (aberto) {
    if (ehNao(f)) return { tipo: "fechar" };
    if (ehSim(f) || /^(?:pode\s+)?(?:registr\w*|salv\w*|grav\w*|adicion\w*|pronto)(?:\s+(?:a\s+acao|assim|agora|a\s+data|isso))?$/.test(f)) return aberto === "acao" ? { tipo: "fechar" } : { tipo: "sim" };
  } else if (ehSim(f)) return null;
  const aba = abaPedida(frase);
  if (aba) return { tipo: "aba", aba };

  // ─── Ação que já existe ───────────────────────────────────────────────────
  const nomes = acoes.flatMap(a => [a.nome, a.veiculo ?? ""]).filter(n => n.length >= 3), citada = citadoNaFrase(f, nomes), daCitada = citada ? acoes.filter(a => a.nome === citada || a.veiculo === citada) : [];
  const falaDeAcao = /\b(?:acao|acoes)\b/.test(f), soONome = citada !== null && f.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:o|a|os|as|um|uma)\\s+)?${escaparTexto(limparFrase(citada).replace(/^(?:o|a|os|as|um|uma)\s+/, ""))}`, "u"), " ").replace(/^\S+(?:,?\s+(?:apag\w*|exclu\w*|delet\w*))?/, "").replace(/\b(?:[ao]s?|acao|da|do|de)\b/g, "").trim() === "";
  const qual = (pedido: string, frasePara: (n: string) => string): EntendidoNoMarketing => ({ tipo: "duvida", pergunta: acoes.length ? pedido : "Ainda não há ação registrada.", opcoes: acoes.length ? acoes.slice(0, 4).map(a => ({ rotulo: a.nome, frase: frasePara(a.nome) })) : [{ rotulo: "Registrar uma ação", frase: "registre uma ação" }] });
  if (/^(?:sim,?\s+)?(?:apag\w*|exclu\w*|delet\w*|remov\w*|tir[ae]r?)\b/.test(f) && (falaDeAcao || (citada && soONome))) {
    if (daCitada.length === 1) return { tipo: "apagar_acao", id: daCitada[0].id, certo: /^sim\b/.test(f) };
    if (falaDeAcao && daCitada.length > 1) return { tipo: "duvida", pergunta: `Há ${daCitada.length} ações com esse nome. Abra na tabela a que quer apagar.`, opcoes: [{ rotulo: "Ver as ações", frase: "abra as ações" }] };
    if (falaDeAcao) return qual("Qual ação apagar?", n => `apague a ação ${n}`);
  }
  const mexe = /^(?:mud\w*|tro(?:c|qu)\w*|edit\w*|corrij\w*|corrig\w*|ajust\w*|alter\w*|atualiz\w*|abr\w*|mostr\w*|ver)\b/.test(f);
  if (mexe && (falaDeAcao || (citada && (soONome || /\b(?:gasto|valor|custo|canal|dia|data|inicio|fim|nome)\b/.test(f))))) {
    if (!daCitada.length) return falaDeAcao ? qual("Qual ação?", n => `abra a ação ${n}`) : null;
    const alvo = daCitada[0], limpo = limparFrase(citada!), i = f.indexOf(limpo) < 0 ? 0 : f.indexOf(limpo), original = fraseComoVeio(frase);
    const novo = /\bnome\b.*?\s+para\s+(.+)$/.exec(f.slice(0, i) + " ".repeat(limpo.length) + f.slice(i + limpo.length));
    if (novo) return { tipo: "mudar_acao", id: alvo.id, campos: { nome: maiuscula(aparar(original.slice(original.length - novo[1].length))) } };
    const campos = lerCampos(original.slice(0, i) + " ".repeat(limpo.length) + original.slice(i + limpo.length), hoje, { solto: true, comNome: false });
    if (/\b(?:fim|termin\w*)\b/.test(f) && campos.inicio) { campos.fim = campos.fim ?? campos.inicio; delete campos.inicio; }
    else if (/\b(?:inicio|comec\w*)\b/.test(f)) delete campos.fim;
    return Object.keys(campos).length ? { tipo: "mudar_acao", id: alvo.id, campos } : { tipo: "abrir_acao", id: alvo.id };
  }

  // ─── Conexões ─────────────────────────────────────────────────────────────
  const provedor = PROVEDORES.find(([, re]) => re.test(f));
  if (provedor && !pergunta) {
    const certo = /^sim\b/.test(f), p = provedor[0];
    if (/\bdesconect\w*|\bdeslig\w*|\bpar(?:e|ar)\s+de\s+ler\b|\b(?:tir\w*|remov\w*)\s+a\s+conexao\b/.test(f)) return { tipo: "conexao", provedor: p, fazer: "desconectar", certo };
    if (/\b(?:tro(?:c|qu)\w*|mud\w*|escolh\w*)\b.*\b(?:conta|site|propriedade)\b/.test(f)) return { tipo: "conexao", provedor: p, fazer: "conta", certo: false };
    if (/^(?:quero\s+|preciso\s+)?(?:conect\w*|reconect\w*|integr\w*|ligu\w*|ligar|vincul\w*)\b/.test(f)) return { tipo: "conexao", provedor: p, fazer: "conectar", certo: false };
    if (/^(?:leia|ler|le|atualiz\w*|sincroniz\w*)\b/.test(f)) return { tipo: "conexao", provedor: p, fazer: "ler", certo: false };
  }
  if (/^(?:quero\s+)?(?:conect\w*|integr\w*)\b/.test(f)) return provedor ? null : { tipo: "duvida", pergunta: "O que conectar? O Jards só lê, nunca mexe nos anúncios.", opcoes: PROVEDORES.map(([, , n]) => ({ rotulo: n, frase: `conecte o ${n}` })).reverse() };

  // ─── Link, planilha, datas, orçamento ─────────────────────────────────────
  if (pedeLink(frase)) {
    const abertas = sessoes.filter(s => s.a_venda && (!titulo || s.evento === titulo)), pedido = lerTracos(f, hoje);
    const sessao = titulo || Object.keys(pedido).length ? abertas.find(s => bateComTracos(pedido, lerTracos(s.quando))) ?? (titulo ? abertas[0] : undefined) : undefined;
    const c = lerCanal(f), nome = NOME_DITO.exec(f), aspas = entreAspas(frase), original = fraseComoVeio(frase);
    return { tipo: "link", ...(sessao ? { sessao: sessao.id } : {}), ...(c ? { canal: c.canal } : {}), ...(aspas ?? nome ? { acao: aspas ?? aparar(original.slice(original.length - nome![1].length)) } : {}) };
  }
  if (!pergunta && /\b(?:import\w*|sub(?:a|ir)|carreg\w*|traz\w*|trag\w*|envi(?:e|ar)|mand(?:e|ar))\b.*\b(?:planilha\w*|csv|excel|sympla|eventbrite|(?:vendas|gastos|eventos|dados|historico)\s+(?:antig[ao]s?|anterior(?:es)?|passad[ao]s?|d[eo]s?\s+(?:ano\s+passado|sympla)))\b/.test(f)) return { tipo: "importar", de: /\bgastos?\b/.test(f) ? "gasto" : "vendas" };
  const futuro = lerPeriodo(f, hoje, true);
  if (!pergunta && futuro && !lerDinheiro(f)) {
    const g = semTrechos(f, futuro.trechos), como = /^(?:marqu\w*|marcar|adicion\w*|anot\w*|inclu\w*|ponh\w*)\b.*?\bcomo\s+(.+)$/.exec(g), tem = /^(?:n[ao]\s+)?\s*(?:vai\s+ter|tem|sera|e|cai)\s+(.+)$/.exec(g.trim() ? g : ""), pico = /\b(?:data|datas|dia)\s+(?:de\s+pico|importante|forte)\b\s*(?:[:,]|com|de|d[ao])?\s*(.*)$/.exec(g);
    const m = como ?? tem ?? pico;
    if (m) { const nome = aparar(fraseComoVeio(frase).slice(m.index + m[0].length - m[1].length).split(/\s{2,}|,/)[0]); return { tipo: "data", dia: futuro.inicio, ...(nome.length >= 2 ? { nome: maiuscula(nome).slice(0, 60) } : {}) }; }
  }
  if (/\bdatas?\s+(?:de\s+pico|importantes?|minhas?|d[ao]\s+casa)\b/.test(f)) return { tipo: "data" };
  const valor = lerDinheiro(f) ?? (/\b(?:simul\w*|orcamento|gast\w*|planej\w*)\b/.test(f) || aberto === "simular" || aberto === "planejar" ? lerSolto(semTrechos(f, lerPeriodo(f, hoje, true)?.trechos ?? [])) : null);
  if (/\bplanej\w*|\b(?:plano|calendario)\s+(?:de|da)\s+(?:divulgacao|marketing|anuncios?)\b|\bmont\w*\s+(?:um\s+|o\s+)?(?:plano|calendario)\b/.test(f)) return { tipo: "planejar", ...(titulo ? { eventoId: sessoes.find(s => s.evento === titulo)?.evento_id } : {}), ...(valor ? { total: valor.valor } : {}), ...(futuro ? { inicio: futuro.inicio } : {}) };
  if (/\bsimul\w*|^(?:e\s+)?se\s+(?:eu\s+|a\s+gente\s+)?(?:gast\w*|invest\w*|coloc\w*|puse\w*)\b|\bdividir?\s+(?:melhor\s+)?(?:o|meu)\s+(?:orcamento|dinheiro|gasto)\b/.test(f) && !/\bpreco|ingresso\b/.test(f)) return { tipo: "simular", ...(valor ? { valor: valor.valor } : {}) };
  if (/\bcurva\b.*\b(?:casa|vendas?|loja)\b|^(?:(?:ver|veja|mostr\w*|abr\w*)\s+)?a\s+curva$/.test(f)) return { tipo: "curva" };
  const espero = /\b(?:espero|pretendo|quero|devo|acho\s+que\s+vou|expectativa(?:\s+e)?(?:\s+de)?)\s+(?:vender\s+)?(?:uns\s+|cerca\s+de\s+)?(\d{1,3}(?:\.\d{3})+|\d{1,6})\s*(?:ingressos?|entradas|lugares)?$/.exec(f);
  if (espero && !lerDinheiro(f)) return { tipo: "expectativa", n: Number(espero[1].replace(/\./g, "")) };

  // ─── Registrar e completar ────────────────────────────────────────────────
  if (!pergunta) {
    if (aberto === "planejar" || aberto === "simular") {
      if (aberto === "simular" && valor) return { tipo: "simular", valor: valor.valor };
      if (aberto === "planejar" && (valor || titulo || futuro)) return { tipo: "planejar", ...(titulo ? { eventoId: sessoes.find(s => s.evento === titulo)?.evento_id } : {}), ...(valor ? { total: valor.valor } : {}), ...(futuro ? { inicio: futuro.inicio } : {}) };
    }
    if (aberto === "link") { const c = lerCanal(f), nome = NOME_DITO.exec(f), s = titulo ? sessoes.find(x => x.a_venda && x.evento === titulo) : undefined, original = fraseComoVeio(frase); if (c || nome || s) return { tipo: "link", ...(s ? { sessao: s.id } : {}), ...(c ? { canal: c.canal } : {}), ...(nome ? { acao: aparar(original.slice(original.length - nome[1].length)) } : {}) }; }
    const registra = PEDE_REGISTRO.test(f), fiz = JA_FIZ.test(f), saiu = DA_IMPRENSA.test(f);
    if (aberto === "data") { const nome = NOME_DITO.exec(f), original = fraseComoVeio(frase); const solta = !futuro && !nome ? /^(?:e|foi|sera|vai\s+ser|o\s+nome\s+e)\s+(.+)$/.exec(f) : null, qual = nome ?? solta; if (futuro || qual) return { tipo: "data", ...(futuro ? { dia: futuro.inicio } : {}), ...(qual ? { nome: maiuscula(aparar(original.slice(original.length - qual[1].length).split(",")[0])) } : {}) }; }
    if (saiu && (registra || fiz || /^(?:(?:hoje|ontem|anteontem)\s+)?(?:saiu|saimos|sai|fomos)\s+(?:(?:uma?|nota|materia|critica|reportagem|entrevista)\s+)*(?:n[ao]s?|em)\b/.test(f) || aberto === "acao_nova")) return { tipo: aberto === "acao_nova" ? "completar" : "registrar", campos: lerImprensa(frase, ctx) };
    if ((aberto === "acao_nova" || aberto === "acao") && !registra) { const campos = lerCampos(frase, hoje, { solto: true }); if (Object.keys(campos).length) return { tipo: "completar", campos }; }
    // “Mandei um abraço”, “fiz a barba”: contar algo só vira ação com um valor, um dia ou um canal.
    if (registra || fiz) { const campos = lerCampos(frase, hoje); if (aberto === "acao_nova" && !campos.nome && Object.keys(campos).length) return { tipo: "completar", campos }; if (registra || campos.gasto !== undefined || campos.canal) return { tipo: "registrar", campos }; }
  }
  // Só o nome de uma ação: abre ela.
  if (citada && soONome && daCitada.length === 1 && (f.length <= limparFrase(citada).length + 3 || /^(?:[ao]\s+)?acao\b/.test(f))) return { tipo: "abrir_acao", id: daCitada[0].id };
  if (!titulo && !pergunta && f.length >= 4 && !aberto) { const uma = acharPorNome(acoes, f, a => [a.nome, a.veiculo ?? null]); if (uma.length === 1) return { tipo: "abrir_acao", id: uma[0].id }; }
  return null;
}

const PERGUNTA = /\?\s*$|^(?:qual|quais|quant[oa]s?|como|quando|onde|quem|por ?que|pq|o que)\b/;
const PEDE_DADO = /^(?:(?:me\s+)?(?:mostr|tra[zg]|v(?:er|eja)|quero\s+ver|ponh|poe|coloqu|compar)\w*\s+)?(?:[oa]s?\s+)?(?:total\s+(?:de\s+)?)?(?:ingressos|vendas?|vendidos?|receita|faturamento|compras|pedidos|gastos?|custos?|cana(?:l|is)|lotacao|ticket|precos?|visitas|origem|origens|resultados?|desempenho)\b|\bpor\s+(?:dia|semana|mes|hora|canal|evento|sessao|ingresso)\s*$/;
const CONTA_OU_MANDA = /\b[a-z]{2,}(?:ei|ou|iu|amos|emos|imos|aram|eram|iram)\b|^(?:registr|anot|lanc|apag|exclu|mud|troc|corri|conect|desconect|import|planej|simul|cri|faz|faca|marqu|divulg|agend|paus|post|publi|envi|mand|preciso)\w*/;
/** A frase conta um fato ou pede para fazer algo: vai para a IA, que a reescreve. Só o que pede um número da casa vira gráfico direto. */
export const pareceFato = (frase: string) => { const f = limparFrase(frase); return !PERGUNTA.test(frase.trim()) && !PERGUNTA.test(f) && (CONTA_OU_MANDA.test(f) || !PEDE_DADO.test(f)); };

/** O que mudou na ação, para dizer no chat: “gasto, canal e fim”. */
export function oQueMudou(antes: CamposDaAcao, depois: CamposDaAcao): string {
  const nomes: [keyof CamposDaAcao, string][] = [["nome", depois.canal === CANAL_DA_IMPRENSA ? "o assunto" : "o nome"], ["veiculo", "o veículo"], ["canal", "o canal"], ["inicio", depois.canal === CANAL_DA_IMPRENSA ? "o dia" : "o começo"], ["fim", depois.canal === CANAL_DA_IMPRENSA ? "" : "o fim"], ["gasto", "o gasto"], ["eventoId", "o evento"]];
  return juntarNomes(nomes.filter(([k, n]) => n && (antes[k] ?? "") !== (depois[k] ?? "")).map(([, n]) => n));
}

// Os cupons pelo chat (Luan, 23/12/2026: na Ticketeria, a IA preenche e a pessoa confere; sem janela). A frase vira um rascunho de cupom ("20% para
// estudante até sexta, 50 usos"), a correção do rascunho, a mudança de um cupom que existe ("AMIGOS20 vale até 30/12"), um recorte da lista ("só os
// vencidos") ou a abertura de um cupom. O que não foi entendido volta em `sobra`: nada é feito pela metade sem a pessoa saber. Só lógica, sem banco nem
// tela; quem grava é components/ticketeria/acoes-dos-cupons.ts. A IA (cupons-ia.ts) só entra no que este leitor não resolve, e passa por `daIA`.
// Testes: tests/ticketeria-chat-dos-cupons.test.ts.

import { emCentavos, formatarReais, lerValorEmReais } from "@/lib/producao/dinheiro";
import { acharEvento, normalizar, somarDias } from "@/lib/ticketeria/assistente";
import type { CampoDoCartao, PerguntaDoCartao } from "@/lib/ticketeria/cartao";
import { codigoDoCupomValido, normalizarCodigo, valorParaCampo, type SituacaoDoCupom } from "@/lib/ticketeria/cupom";
import type { TipoDoCupom } from "@/lib/ticketeria/estados";
import { comandoDoRascunho, lerDatas } from "@/lib/ticketeria/extrair-evento";

export type Desconto = { tipo: TipoDoCupom; valor: number };
/** `ate` é o dia (AAAA-MM-DD, em Brasília); `ingresso` null = todos os ingressos do evento. */
export type CupomDoChat = { id: string; codigo: string; evento: string; ingresso: string | null; tipo: TipoDoCupom; valor: number; limite: number | null; ate: string | null; ativo: boolean };
export type EventoDosCupons = { id: string; titulo: string };
/** `nome` já vem com o setor quando o evento tem dois ingressos de mesmo nome ("Inteira · Plateia"). */
export type IngressoDosCupons = { id: string; evento: string; nome: string };
/** `codigo` null = o sugerido (codigoSugerido), que acompanha o tema, o evento e o desconto. */
export type RascunhoDoCupom = { codigo: string | null; tema: string | null; desconto: Desconto | null; evento: string | null; ingresso: string | null; limite: number | null; ate: string | null };
export type MudancaNoCupom = { desconto?: Desconto; ingresso?: string | null; limite?: number | null; ate?: string | null; ativo?: boolean };
export type RecorteDosCupons = { situacao: SituacaoDoCupom | null; evento: string | null };
export type ContextoDosCupons = { cupons: readonly CupomDoChat[]; eventos: readonly EventoDosCupons[]; ingressos: readonly IngressoDosCupons[]; rascunho: RascunhoDoCupom | null; foco: string | null; hoje: string };

export type Pergunta = { pergunta: string; opcoes: { rotulo: string; frase: string }[] };
export type Entendido =
  | { tipo: "criar" } | { tipo: "descartar" }
  | { tipo: "rascunho"; rascunho: RascunhoDoCupom; sobra: string }
  | { tipo: "mudar"; cupom: string; muda: MudancaNoCupom; sobra: string }
  | { tipo: "abrir"; cupom: string }
  | { tipo: "recorte"; recorte: RecorteDosCupons }
  | ({ tipo: "duvida" } & Pergunta);

export const RASCUNHO_VAZIO: RascunhoDoCupom = { codigo: null, tema: null, desconto: null, evento: null, ingresso: null, limite: null, ate: null };
export const LIMITE_MAXIMO = 1_000_000;

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const palavra = (t: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escapar(t)}(?![\\p{L}\\p{N}])`, "u");
const DIA_DA_SEMANA = "(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira| feira)?";
const MES = "(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)";
const POR_EXTENSO: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, dez: 10, quinze: 15, vinte: 20, "vinte e cinco": 25, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100 };
const NUMERO = `(?:\\d{1,3}(?:\\.\\d{3})+|\\d+|${Object.keys(POR_EXTENSO).sort((a, b) => b.length - a.length).join("|")})`;
const numero = (t: string) => POR_EXTENSO[t] ?? Number(t.replace(/\./g, ""));

/** O desconto escrito num campo ou dito sozinho: "20%", "R$ 7,50"; número solto vale no tipo de agora. Null se não dá. */
export function lerDesconto(texto: string, tipoDeAgora: TipoDoCupom = "percentual"): Desconto | null {
  const f = normalizar(texto).trim();
  const emReais = /r\$|\breais\b|\breal\b/.test(f);
  const porcento = /%|por cento/.test(f);
  if (emReais || (!porcento && tipoDeAgora === "valor")) {
    const reais = lerValorEmReais(f.replace(/r\$|reais|real/g, "").trim());
    return reais !== null && reais > 0 && reais <= 100_000 ? { tipo: "valor", valor: emCentavos(reais) } : null;
  }
  const n = f.replace(/%|por cento/g, "").trim();
  return /^\d{1,3}$/.test(n) && Number(n) >= 1 && Number(n) <= 100 ? { tipo: "percentual", valor: Number(n) } : null;
}

const ultimoDiaDoMes = (hoje: string) => { const d = new Date(`${hoje.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 1, 0); return d.toISOString().slice(0, 10); };
const proximoDomingo = (hoje: string) => somarDias(hoje, (7 - new Date(`${hoje}T12:00:00Z`).getUTCDay()) % 7);

type Campos = { codigo?: string; tema?: string; desconto?: Desconto; evento?: string; ingresso?: string | null; limite?: number | null; ate?: string | null };
type Leitura = { campos: Campos; sobra: string; problema: Pergunta | null };

// O que pode sobrar da frase sem mudar o pedido.
const MIUDEZAS = new Set(("a o as os um uma uns umas de do da dos das e ou em no na nos nas com que para pra pro pros pras por ao aos se so apenas somente cada todo toda "
  + "cupom cupons codigo desconto descontos off promocao promocional crie cria criar faz faca fazer gere gera gerar novo nova quero queria preciso ponha poe por coloca coloque colocar bota "
  + "mude muda mudar troque troca trocar passe passa passar aumente aumenta diminua diminui baixe baixa deixe deixa altere altera alterar atualize atualiza edite edita editar ajuste ajusta "
  + "vale valer valendo valido valida validade vence prazo limite limitado maximo usos uso vezes ingresso ingressos preco valor evento esse este essa esta ele ela dele dela agora favor porfavor me ai la "
  + "ser seja fica fique ficar vai tem ter dar da dou de quem ganha ganhar pode podem usar usarem use tambem mais entao ok sim isso chamado chame nome meu minha meus minhas nosso nossa nossos nossas seu sua seus suas").split(" "));

// Palavras que, em maiúsculas por ênfase ("SEM limite"), não são um código.
const NAO_E_CODIGO = new Set(["sem", "dia", "hoje", "gratis", "desativar", "reativar", "desative", "reative", "urgente"]);

const FORA_DO_TEMA = /\d|\b(?:acima|minim\w*|mais de|menos de|a partir|por pessoa|cada|primeir\w*|sess(?:ao|oes)|compr\w*|leva\w*|pagu?e\w*|quem)\b/;

function lerCampos(original: string, ctx: ContextoDosCupons, { eventoFixo, existente }: { eventoFixo: string | null; /** A frase é sobre um cupom que já existe. */ existente: boolean }): Leitura {
  const f = normalizar(original);
  let resto = f;
  let problema: Pergunta | null = null;
  const campos: Campos = {};
  // Tira da frase o que já foi lido, mantendo as posições do texto original.
  const gastar = (trecho: string, inicio = resto.indexOf(trecho)) => { if (inicio >= 0) resto = resto.slice(0, inicio) + " ".repeat(trecho.length) + resto.slice(inicio + trecho.length); };
  const achar = (re: RegExp) => { const m = resto.match(re); if (m) gastar(m[0], m.index); return m; };

  // ─── O evento e o ingresso primeiro: o nome deles pode ter número, data ou maiúsculas ("1984", "MACBETH"). ───
  const citado = ctx.eventos.length ? acharCitado(resto, ctx.eventos) : null;
  if (citado) { campos.evento = citado.item.id; gastar(citado.trecho); }
  const evento = campos.evento ?? eventoFixo ?? (ctx.eventos.length === 1 ? ctx.eventos[0].id : null);
  if (achar(/\btodos\s+(?:os\s+)?ingressos\b|\bqualquer\s+ingresso\b/)) campos.ingresso = null;
  else {
    const doEvento = ctx.ingressos.filter(i => (evento ? i.evento === evento : true));
    const inteiros = [...doEvento].sort((a, b) => b.nome.length - a.nome.length).filter(i => palavra(normalizar(i.nome)).test(resto));
    // "Inteira" quando há "Inteira · Plateia" e "Inteira · Balcão": pergunta qual, a não ser que o setor também esteja na frase.
    const base = (i: IngressoDosCupons) => normalizar(i.nome.split(" · ")[0]);
    const pelaBase = inteiros.length ? inteiros.slice(0, 1) : doEvento.filter(i => palavra(base(i)).test(resto));
    const comSetor = pelaBase.filter(i => { const setor = i.nome.split(" · ")[1]; return setor && palavra(normalizar(setor)).test(resto); });
    const achados = comSetor.length ? comSetor : pelaBase;
    if (achados.length === 1 && evento) {
      campos.ingresso = achados[0].id;
      gastar(resto.match(palavra(inteiros.length ? normalizar(achados[0].nome) : base(achados[0])))![0]);
      const setor = achados[0].nome.split(" · ")[1];
      if (setor && !inteiros.length) achar(palavra(normalizar(setor)));
    } else if (achados.length > 1 && evento) {
      gastar(resto.match(palavra(base(achados[0])))![0]);
      problema = { pergunta: `Qual ${achados[0].nome.split(" · ")[0]}?`, opcoes: achados.slice(0, 5).map(i => ({ rotulo: i.nome, frase: `só para ${i.nome}` })) };
    }
  }

  // ─── O código dito ───
  const temMinuscula = /\p{Ll}/u.test(original);
  const depoisDe = resto.match(/\b(?:codigo|chamad[oa]|chame(?:-se)?|chama(?:-se)?|com o nome(?: de)?)\s+(?:de\s+|e\s+|:\s*)?["“]?([a-z0-9]{3,20})\b/);
  const comNumero = resto.match(/(?<![\p{L}\p{N}$])([a-z]{2,17}\d{1,4})(?![\p{L}\p{N}%])/u);
  const emMaiusculas = temMinuscula ? [...original.matchAll(/(?<![\p{L}\p{N}])[A-Z][A-Z0-9]{2,19}(?![\p{L}\p{N}])/gu)].find(m => resto.slice(m.index, m.index + m[0].length).trim() !== "" && !MIUDEZAS.has(m[0].toLowerCase()) && !NAO_E_CODIGO.has(m[0].toLowerCase())) : undefined;
  if (depoisDe && !MIUDEZAS.has(depoisDe[1])) { campos.codigo = depoisDe[1].toUpperCase(); gastar(depoisDe[0], depoisDe.index); }
  else if (comNumero) { campos.codigo = comNumero[1].toUpperCase(); gastar(comNumero[0], comNumero.index); }
  else if (emMaiusculas) { campos.codigo = emMaiusculas[0]; gastar(resto.slice(emMaiusculas.index, emMaiusculas.index + emMaiusculas[0].length), emMaiusculas.index); }

  // ─── O desconto ───
  const porcento = achar(new RegExp(`(?<![\\p{L}\\p{N}])(${NUMERO})\\s*(?:%|por\\s+cento)(?:\\s+(?:de\\s+(?:desconto|abatimento)|off))?`, "u"));
  const reais = porcento ? null : achar(/r\$\s*(\d[\d.]*(?:,\d{1,2})?)(?:\s+(?:de\s+desconto|off|a\s+menos))?/) ?? achar(/\b(\d[\d.]*(?:,\d{1,2})?)\s*(?:reais|real)\b(?:\s+(?:de\s+desconto|off|a\s+menos))?/);
  if (porcento) {
    const n = numero(porcento[1]);
    if (n >= 1 && n <= 100) campos.desconto = { tipo: "percentual", valor: n };
    else problema = { pergunta: "A porcentagem vai de 1 a 100. Qual o desconto?", opcoes: DESCONTOS };
  } else if (reais) {
    const v = lerValorEmReais(reais[1]);
    if (v !== null && v > 0 && v <= 100_000) campos.desconto = { tipo: "valor", valor: emCentavos(v) };
    else problema = { pergunta: "O valor vai de um centavo a R$ 100.000. Qual o desconto?", opcoes: DESCONTOS };
  } else if (achar(/\b(?:pela\s+)?metade(?:\s+do\s+preco)?\b/)) campos.desconto = { tipo: "percentual", valor: 50 };
  else if (achar(/\b(?:de\s+graca|gratis|gratuit[oa]s?)\b/)) campos.desconto = { tipo: "percentual", valor: 100 };

  // ─── O limite de usos ───
  if (achar(/\bsem\s+limite(?:\s+de\s+usos?)?\b|\bilimitad[oa]\b|\btir[ae]\s+o\s+limite\b/)) campos.limite = null;
  else if (achar(/\buso\s+unico\b|\b(?:uma|1)\s+(?:so\s+|unica\s+)?vez(?:\s+so)?\b/)) campos.limite = 1;
  else {
    const m = achar(new RegExp(`\\b(?:(?:ate|so|maximo\\s+de|limite\\s+(?:de|para|em)|limitad[oa]\\s+a)\\s+)?(${NUMERO})\\s*(?:usos?|vezes|utilizacoes|pessoas|resgates)\\b`))
      ?? achar(new RegExp(`\\b(?:n?[oa]s\\s+)?(${NUMERO})\\s+primeir[oa]s\\b(?:\\s+(?:pessoas|compras|pedidos))?`)) ?? achar(new RegExp(`\\bprimeir[oa]s\\s+(${NUMERO})\\b(?:\\s+(?:pessoas|compras|pedidos))?`))
      ?? achar(new RegExp(`\\blimite\\b(?:\\s+de\\s+usos?)?(?:\\s*(?:de|do|da|para|em|:)(?![a-z]))*\\s*(${NUMERO})\\b(?!\\s*(?:\\/|%))`));
    if (m) {
      const n = numero(m[1]);
      if (n >= 1 && n <= LIMITE_MAXIMO) campos.limite = n;
      else problema = { pergunta: "O limite vai de 1 a 1.000.000 de usos. Quantos?", opcoes: [{ rotulo: "50 usos", frase: "50 usos" }, { rotulo: "Sem limite", frase: "sem limite" }] };
    }
  }

  // ─── A validade ───
  const VALE = "(?:(?:que\\s+)?(?:vale|valid[oa]|validade|vence|vencendo|termina|acaba|expira|encerra)\\s+)?(?:ate|em|no|na|e)?";
  if (achar(/\bsem\s+(?:prazo|validade|data|vencimento)\b|\btir[ae]\s+(?:o\s+prazo|a\s+validade)\b|\bpara\s+sempre\b/)) campos.ate = null;
  else if (achar(/\b(?:vale\s+|valid[oa]\s+)?(?:ate\s+)?(?:o\s+)?(?:fim|final)\s+d(?:o|este|esse)\s+mes\b/)) campos.ate = ultimoDiaDoMes(ctx.hoje);
  else if (achar(/\b(?:vale\s+|valid[oa]\s+)?(?:ate\s+)?(?:o\s+)?(?:fim|final)\s+d(?:o|este|esse)\s+ano\b/)) campos.ate = `${ctx.hoje.slice(0, 4)}-12-31`;
  else if (achar(/\b(?:vale\s+|valid[oa]\s+)?ate\s+(?:o\s+)?(?:fim|final)\s+d[ea](?:sta|ssa)?\s+semana\b/)) campos.ate = proximoDomingo(ctx.hoje);
  else {
    const dura = achar(new RegExp(`\\b(?:(?:vale|valid[oa])\\s+)?(?:por|durante)\\s+(${NUMERO})\\s+(dias?|semanas?|mes|meses)\\b`));
    if (dura) campos.ate = somarDias(ctx.hoje, numero(dura[1]) * (dura[2].startsWith("dia") ? 1 : dura[2].startsWith("semana") ? 7 : 30));
    else {
      const m = achar(new RegExp(`\\b${VALE}\\s*(?:[oa]\\s+)?(?:dia\\s+)?(\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?|\\d{1,2}\\s+de\\s+${MES}(?:\\s+de\\s+\\d{4})?|depois\\s+de\\s+amanha|amanha|hoje|${DIA_DA_SEMANA})\\b`))
        ?? achar(/\b(?:ate|vence|valid[oa]\s+ate|validade)\s+(?:o\s+)?(?:dia\s+)?(\d{1,2})\b(?!\s*(?:%|\/|\d|usos|reais))/) ?? achar(/\bdia\s+(\d{1,2})\b/);
      if (m) {
        const dia = lerDatas(/^\d{1,2}$/.test(m[1]) ? `dia ${m[1]}` : m[1], ctx.hoje)[0];
        if (dia) campos.ate = dia;
        else problema = { pergunta: `“${m[1]}” já passou ou não existe. Vale até quando?`, opcoes: PRAZOS };
      }
    }
  }

  // ─── Para quem ("para estudante", "pros professores"): dá nome ao código. Condição ("acima de 3 ingressos") não é tema: sobra. ───
  const paraQuem = resto.match(/\b(?:para|pra|pro|pros|pras)\s+(?:(?:o|a|os|as|um|uma|quem\s+e)\s+)?([\p{L}][\p{L}\d\- ]*?)(?=\s{2,}|\s*[,.;:!?]|\s*$)/u);
  if (paraQuem && !existente && !FORA_DO_TEMA.test(paraQuem[1]) && paraQuem[1].trim().split(/\s+/).length <= 4) {
    const nome = paraQuem[1].trim().split(/\s+/).find(p => p.length >= 3 && !MIUDEZAS.has(p));
    if (nome) { campos.tema = nome; gastar(paraQuem[0], paraQuem.index); }
  }

  // "Cupom amigos, 10%": a palavra solta logo depois de "cupom" dá nome ao código.
  const colada = resto.match(/\bcupom\s+(?:d[aeo]s?\s+)?([\p{L}]{3,13})(?=\s|[,.;:]|$)/u);
  if (colada && !existente && !campos.codigo && !campos.tema && !MIUDEZAS.has(colada[1]) && [...resto.matchAll(/[\p{L}\p{N}]+/gu)].filter(m => !MIUDEZAS.has(m[0])).length === 1) { campos.tema = colada[1]; gastar(colada[1], colada.index! + colada[0].length - colada[1].length); }

  const sobra = [...resto.matchAll(/[\p{L}\p{N}%$][\p{L}\p{N}%$\-]*/gu)].filter(m => !MIUDEZAS.has(m[0]));
  if (!sobra.length) return { campos, problema, sobra: "" };
  // O que sobrou como a pessoa escreveu: o que já foi lido no meio vira reticências, e o substantivo que fecha a condição fica ("acima de 3 ingressos").
  const ultima = sobra[sobra.length - 1];
  const fim = ultima.index + ultima[0].length + (resto.slice(ultima.index + ultima[0].length).match(/^\s(?:ingressos?|usos?|vezes|cupons?)\b/)?.[0].length ?? 0);
  const comoEscrito = [...original.slice(sobra[0].index, fim)].map((letra, n) => (resto[sobra[0].index + n] === " " && letra !== " " ? "\0" : letra)).join("");
  return { campos, problema, sobra: comoEscrito.replace(/\s*\0[\0\s]*/g, " … ").replace(/\s+/g, " ").trim() };
}

/** O evento citado, com o trecho da frase que o cita. O nome inteiro, ou uma palavra dele que só ele tem ("cupom do Hamlet" para "Hamlet 2027"). */
export function acharCitado(f: string, eventos: readonly EventoDosCupons[]): { item: EventoDosCupons; trecho: string } | null {
  const item = acharEvento(f, eventos);
  if (item) {
    const t = normalizar(item.titulo).trim();
    const trecho = [t, t.replace(/^(?:o|a|os|as|um|uma)\s+/, "")].map(n => f.match(palavra(n))?.[0]).find(Boolean);
    return { item, trecho: trecho ?? f.trim() };
  }
  for (const m of f.matchAll(/\b(?:do|da|de|no|na|em|para o|para a)\s+([\p{L}\p{N}]{4,})/gu)) {
    if (MIUDEZAS.has(m[1])) continue;
    const donos = eventos.filter(e => palavra(m[1]).test(normalizar(e.titulo)));
    if (donos.length === 1) return { item: donos[0], trecho: m[1] };
  }
  return null;
}

const DESCONTOS = [["10%", "10%"], ["20%", "20%"], ["50%", "50%"], ["R$ 10", "R$ 10"]].map(([rotulo, frase]) => ({ rotulo, frase }));
const PRAZOS = [{ rotulo: "Por 7 dias", frase: "por 7 dias" }, { rotulo: "Até o fim do mês", frase: "até o fim do mês" }, { rotulo: "Sem prazo", frase: "sem prazo" }];
const NOME_DA_SITUACAO: [RegExp, SituacaoDoCupom][] = [[/\bdesativad[oa]s?\b|\bdesligad[oa]s?\b/, "desativado"], [/\bvencid[oa]s?\b/, "vencido"], [/\besgotad[oa]s?\b/, "esgotado"], [/\bativ[oa]s\b|\bvalendo\b/, "ativo"]];

const vazio = (c: object) => Object.keys(c).length === 0;

/** O que a frase pede na tela de Cupons; null quando este leitor não entende (aí vai à IA). */
export function entenderNosCupons(frase: string, ctx: ContextoDosCupons): Entendido | null {
  const original = frase.normalize("NFC").replace(/\s+/g, " ").trim();
  const f = normalizar(original).trim();
  if (!f) return null;
  const pedeNovo = /^(?:quero\s+|preciso\s+(?:de\s+)?)?(?:cri[ae]r?|ger[ae]r?|fa[cz]a?|fazer|nov[oa]|mais um|outro|cadastr\w*|um\s+cupom)\b/.test(f);

  // ─── Com um rascunho na tela, a frase é dele ───
  if (ctx.rascunho) {
    const comando = comandoDoRascunho(original);
    if (comando === "criar") return { tipo: "criar" };
    if (comando === "descartar") return { tipo: "descartar" };
    const l = lerCampos(original, ctx, { eventoFixo: ctx.rascunho.evento, existente: false });
    if (l.problema) return { tipo: "duvida", ...l.problema };
    if (vazio(l.campos)) return null;
    return { tipo: "rascunho", rascunho: emendar(ctx.rascunho, l.campos, ctx), sobra: l.sobra };
  }

  // ─── Um cupom que existe: o citado pelo código, ou o aberto ───
  const doCodigo = pedeNovo ? [] : ctx.cupons.filter(c => palavra(normalizar(c.codigo)).test(f)).sort((a, b) => b.codigo.length - a.codigo.length);
  const codigos = [...new Set(doCodigo.map(c => c.codigo))];
  if (codigos.length > 1) return { tipo: "duvida", pergunta: "Mudo um cupom por vez. Qual primeiro?", opcoes: codigos.slice(0, 5).map(codigo => ({ rotulo: codigo, frase: codigos.filter(o => o !== codigo).reduce((t, o) => t.replace(new RegExp(escapar(o), "i"), " "), original).replace(/\s+/g, " ").trim() })) };
  let citados = doCodigo.filter(c => c.codigo === doCodigo[0]?.codigo);
  if (citados.length > 1) {
    const evento = acharCitado(f.replace(normalizar(citados[0].codigo), " "), ctx.eventos);
    const doEvento = evento ? citados.filter(c => c.evento === evento.item.id) : citados.filter(c => c.id === ctx.foco);
    if (doEvento.length !== 1) return { tipo: "duvida", pergunta: `${citados[0].codigo} existe em mais de um evento. Qual?`, opcoes: citados.slice(0, 5).map(c => { const t = ctx.eventos.find(e => e.id === c.evento)?.titulo ?? "outro"; return { rotulo: t, frase: `${original} no evento ${t}` }; }) };
    citados = doEvento;
  }
  const alvo = citados[0] ?? (pedeNovo ? null : ctx.cupons.find(c => c.id === ctx.foco)) ?? null;
  if (alvo) {
    const semCodigo = citados[0] ? original.replace(new RegExp(escapar(alvo.codigo), "i"), " ") : original;
    const s = normalizar(semCodigo);
    if (/\b(?:apag\w*|exclu\w*|delet\w*|remov\w*)\b/.test(s)) return { tipo: "duvida", pergunta: `Cupom não se apaga: as compras feitas com ele guardam o código. Quer desativar o ${alvo.codigo}?`, opcoes: [{ rotulo: "Desativar", frase: `desative o ${alvo.codigo}` }] };
    const desliga = /\b(?:desativ\w*|desligu?\w*|paus\w*|suspend\w*|encerr\w*|cancel\w*)\b/, liga = /\b(?:reativ\w*|ativ[ae]r?|religu?\w*|volt[ae]r?(?:\s+a\s+valer)?)\b/;
    const ativo = desliga.test(s) ? false : liga.test(s) ? true : undefined;
    const l = lerCampos(semCodigo.replace(/\s+/g, " ").trim(), ctx, { eventoFixo: alvo.evento, existente: true });
    if (l.problema) return { tipo: "duvida", ...l.problema };
    // O código e o evento não mudam depois de criado: oferece um cupom novo igual, em vez de ignorar o pedido.
    const codigoNovo = l.campos.codigo ?? (/\bcodigo\b/.test(s) && codigoDoCupomValido(normalizarCodigo(l.sobra)) ? normalizarCodigo(l.sobra) : null);
    const outroEvento = l.campos.evento && l.campos.evento !== alvo.evento ? l.campos.evento : null;
    if (codigoNovo || outroEvento) {
      const codigo = codigoNovo ?? alvo.codigo;
      const titulo = ctx.eventos.find(e => e.id === (outroEvento ?? alvo.evento))?.titulo;
      const igual = [`novo cupom código ${codigo}`, titulo && `evento ${titulo}`, descontoCurto(l.campos.desconto ?? alvo), mudancaEmTexto({ limite: l.campos.limite ?? alvo.limite, ate: l.campos.ate ?? alvo.ate, ...(alvo.ingresso && !outroEvento ? { ingresso: alvo.ingresso } : {}) }, ctx.ingressos)].filter(Boolean).join(", ");
      return { tipo: "duvida", pergunta: `${codigoNovo ? "O código" : "O evento"} do ${alvo.codigo} não muda depois de criado. Quer um cupom novo igual?`, opcoes: [{ rotulo: codigoNovo ? `Criar ${codigo}` : `Criar no ${titulo}`, frase: igual }] };
    }
    const { desconto, ingresso, limite, ate } = l.campos;
    const muda: MudancaNoCupom = { ...(desconto ? { desconto } : {}), ...(ingresso !== undefined ? { ingresso } : {}), ...(limite !== undefined ? { limite } : {}), ...(ate !== undefined ? { ate } : {}), ...(ativo !== undefined ? { ativo } : {}) };
    const sobra = l.sobra.replace(new RegExp(`^(?:${[desliga, liga].map(r => r.source).join("|")})$`), "");
    if (!vazio(muda)) return { tipo: "mudar", cupom: alvo.id, muda, sobra: ativo !== undefined && normalizar(sobra).match(ativo ? liga : desliga) ? semVerbo(sobra, ativo ? liga : desliga) : sobra };
    // Só o código (ou "como está o AMIGOS20?"): abre o cupom.
    if (citados[0] && (!l.sobra || /^(?:mostr\w*|abr\w*|ver|veja|como|cade|edit\w*)\b/.test(normalizar(l.sobra)))) return { tipo: "abrir", cupom: alvo.id };
    if (citados[0]) return null;
  }

  // ─── Um recorte da lista ───
  if (!pedeNovo) {
    const situacao = NOME_DA_SITUACAO.find(([re]) => re.test(f))?.[1] ?? null;
    const evento = acharCitado(f, ctx.eventos)?.item.id ?? null;
    const pedeLista = /^(?:(?:me\s+)?(?:mostr\w*|list\w*|filtr\w*|ver|veja|quais)|so\s+(?:os|as)|(?:os\s+)?cupons)\b/.test(f);
    if (!/\d/.test(f) && /\btod[oa]s\b(?!\s+(?:os\s+)?ingressos)/.test(f) && (pedeLista || /^tod[oa]s\b/.test(f))) return { tipo: "recorte", recorte: { situacao: null, evento: null } };
    if (!/\d/.test(f.replace(evento ? normalizar(ctx.eventos.find(e => e.id === evento)!.titulo) : "\0", "")) && ((situacao && (pedeLista || f.split(" ").length <= 2)) || (pedeLista && evento))) return { tipo: "recorte", recorte: { situacao, evento } };
    if (pedeLista || /^tod[oa]s\b/.test(f)) return null;
  }

  // ─── Um cupom novo ───
  const l = lerCampos(original, ctx, { eventoFixo: null, existente: false });
  if (!pedeNovo && !l.campos.desconto && !(/\bcupom\b/.test(f) && !vazio(l.campos)) && !(l.problema && /\bcupom\b|%/.test(f))) return null;
  if (l.problema && !l.campos.desconto) return { tipo: "duvida", ...l.problema };
  return { tipo: "rascunho", rascunho: emendar(RASCUNHO_VAZIO, l.campos, ctx), sobra: l.sobra };
}

const semVerbo = (t: string, re: RegExp) => { const m = normalizar(t).match(re); return m ? `${t.slice(0, m.index)}${t.slice(m.index! + m[0].length)}`.replace(/\s+/g, " ").trim() : t; };

/** O rascunho com os campos novos. Trocar de evento solta o ingresso; com um evento só, é ele. */
export function emendar(r: RascunhoDoCupom, c: Campos, ctx: Pick<ContextoDosCupons, "eventos" | "ingressos">): RascunhoDoCupom {
  const evento = c.evento ?? r.evento ?? (ctx.eventos.length === 1 ? ctx.eventos[0].id : null);
  const ingresso = c.ingresso !== undefined ? c.ingresso : r.ingresso;
  return {
    codigo: c.codigo ?? r.codigo, tema: c.tema ?? r.tema, desconto: c.desconto ?? r.desconto, evento,
    ingresso: ingresso && ctx.ingressos.some(i => i.id === ingresso && i.evento === evento) ? ingresso : null,
    limite: c.limite !== undefined ? c.limite : r.limite, ate: c.ate !== undefined ? c.ate : r.ate,
  };
}

/** Os campos da IA completam só o que o leitor local não achou nesta frase. */
export function completar(base: RascunhoDoCupom, local: RascunhoDoCupom, daIA: RascunhoDoCupom, ctx: Pick<ContextoDosCupons, "eventos" | "ingressos">): RascunhoDoCupom {
  const junto = { ...local };
  for (const k of Object.keys(junto) as (keyof RascunhoDoCupom)[]) if (local[k] === base[k] && daIA[k] !== null) Object.assign(junto, { [k]: daIA[k] });
  return emendar(junto, {}, ctx);
}

/** O código que o Jards propõe: para quem é (ou o evento) mais o número do desconto, sem repetir um que o evento já tem. */
export function codigoSugerido(r: RascunhoDoCupom, ctx: Pick<ContextoDosCupons, "eventos" | "cupons">): string {
  const letras = (t: string) => normalizar(t).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const titulo = ctx.eventos.find(e => e.id === r.evento)?.titulo ?? "";
  const doTitulo = titulo.split(/\s+/).map(letras).find(p => p.length >= 3 && !MIUDEZAS.has(p.toLowerCase()));
  const base = ((r.tema && letras(r.tema)) || doTitulo || "CUPOM").slice(0, 13);
  const n = r.desconto ? (r.desconto.tipo === "percentual" ? String(r.desconto.valor) : String(Math.floor(r.desconto.valor / 100) || "")) : "";
  const usados = new Set(ctx.cupons.filter(c => c.evento === r.evento).map(c => c.codigo));
  const inicial = `${base}${n}`;
  if (!usados.has(inicial)) return inicial;
  for (const letra of "BCDEFGHIJKLMNOPQRSTUVWXYZ") if (!usados.has(inicial + letra)) return inicial + letra;
  return `${inicial}${usados.size}`.slice(0, 20);
}

export const codigoDoRascunho = (r: RascunhoDoCupom, ctx: Pick<ContextoDosCupons, "eventos" | "cupons">) => r.codigo ?? codigoSugerido(r, ctx);

/** O que impede de criar agora; null = pode criar. */
export function impedimento(r: RascunhoDoCupom, ctx: Pick<ContextoDosCupons, "eventos" | "cupons">): string | null {
  if (!r.desconto) return "Falta o desconto.";
  if (!r.evento) return "Falta o evento.";
  const codigo = codigoDoRascunho(r, ctx);
  if (!codigoDoCupomValido(codigo)) return "O código leva de 3 a 20 letras e números, sem espaços nem acentos.";
  if (ctx.cupons.some(c => c.evento === r.evento && c.codigo === codigo)) return `${codigo} já existe neste evento.`;
  return null;
}

const diaCurto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}`;
export const descontoCurto = (d: Desconto) => (d.tipo === "percentual" ? `${d.valor}%` : formatarReais(d.valor).replace(/\u00a0/g, " "));

/** A pergunta do próximo passo do rascunho: o que falta, ou o que convém pensar antes de criar. */
export function proximaPergunta(r: RascunhoDoCupom, ctx: Pick<ContextoDosCupons, "eventos" | "cupons">): PerguntaDoCartao | null {
  if (!r.desconto) return { pergunta: "Qual o desconto?", opcoes: DESCONTOS };
  if (!r.evento) return { pergunta: "Vale para qual evento?", opcoes: ctx.eventos.slice(0, 5).map(e => ({ rotulo: e.titulo, frase: e.titulo })) };
  const falta = impedimento(r, ctx);
  if (falta) return { pergunta: falta, opcoes: r.codigo ? [{ rotulo: `Usar ${codigoSugerido(r, ctx)}`, frase: `código ${codigoSugerido(r, ctx)}` }] : [] };
  const deGraca = r.desconto.tipo === "percentual" && r.desconto.valor === 100;
  if (r.limite === null && r.ate === null) return {
    pergunta: deGraca ? "100% deixa o ingresso de graça, sem prazo e sem limite. Quer pôr um?" : "Sem prazo e sem limite de usos. Quer pôr um?",
    opcoes: [{ rotulo: "50 usos", frase: "50 usos" }, { rotulo: "100 usos", frase: "100 usos" }, ...PRAZOS.slice(0, 2)],
  };
  return deGraca ? { pergunta: "100% deixa o ingresso de graça.", opcoes: [] } : null;
}

const semSetorRepetido = (ingressos: readonly IngressoDosCupons[], evento: string | null) => ingressos.filter(i => i.evento === evento).map(i => ({ value: i.id, label: i.nome }));

/** Os campos do cartão: os do rascunho, ou os de um cupom que existe (`existente`: o código é o título do cartão, e o evento não muda mais). */
export function camposDoCartao(r: RascunhoDoCupom, ctx: Pick<ContextoDosCupons, "eventos" | "ingressos" | "cupons">, existente = false): CampoDoCartao[] {
  const opcoes = semSetorRepetido(ctx.ingressos, r.evento);
  return [
    ...(existente ? [] : [{ chave: "codigo", rotulo: "Código", texto: codigoDoRascunho(r, ctx), vazio: "", sugerido: !r.codigo, editor: { tipo: "texto" as const, valor: codigoDoRascunho(r, ctx), exemplo: "AMIGOS20" } }]),
    { chave: "desconto", rotulo: "Desconto", texto: r.desconto ? `${descontoCurto(r.desconto)}${r.desconto.tipo === "valor" ? " por ingresso" : ""}` : null, vazio: "Quanto?", editor: { tipo: "texto", valor: r.desconto ? (r.desconto.tipo === "percentual" ? `${r.desconto.valor}%` : `R$ ${valorParaCampo("valor", r.desconto.valor)}`) : "", exemplo: "20% ou R$ 10" } },
    { chave: "evento", rotulo: "Evento", texto: ctx.eventos.find(e => e.id === r.evento)?.titulo ?? (existente ? "Evento" : null), vazio: "Qual?", ...(existente ? {} : { editor: { tipo: "opcoes" as const, valor: r.evento ?? "", opcoes: ctx.eventos.map(e => ({ value: e.id, label: e.titulo })) } }) },
    { chave: "ingresso", rotulo: "Vale para", texto: r.ingresso ? opcoes.find(o => o.value === r.ingresso)?.label ?? "Um ingresso" : "Todos os ingressos", vazio: "", ...(r.evento && opcoes.length ? { editor: { tipo: "opcoes" as const, valor: r.ingresso ?? "", opcoes: [{ value: "", label: "Todos os ingressos" }, ...opcoes] } } : {}) },
    { chave: "limite", rotulo: "Limite de usos", texto: r.limite === null ? "Sem limite" : `${r.limite.toLocaleString("pt-BR")} ${r.limite === 1 ? "uso" : "usos"}`, vazio: "", editor: { tipo: "numero", valor: r.limite === null ? "" : String(r.limite), exemplo: "Sem limite" } },
    { chave: "ate", rotulo: "Vale até", texto: r.ate ? diaCurto(r.ate) : "Sem prazo", vazio: "", editor: { tipo: "data", valor: r.ate ?? "" } },
  ];
}

/** O que a pessoa escreveu num campo do cartão, conferido: os campos novos ou o erro. */
export function lerCampoDoCartao(chave: string, texto: string, r: RascunhoDoCupom): { campos: Campos } | { erro: string } {
  const t = texto.trim();
  if (chave === "codigo") { const codigo = normalizarCodigo(t); return codigoDoCupomValido(codigo) ? { campos: { codigo } } : { erro: "De 3 a 20 letras e números, sem espaços nem acentos." }; }
  if (chave === "desconto") { const desconto = lerDesconto(t, r.desconto?.tipo); return desconto ? { campos: { desconto } } : { erro: "Escreva de 1% a 100%, ou um valor como R$ 10." }; }
  if (chave === "evento") return t ? { campos: { evento: t } } : { erro: "Escolha o evento." };
  if (chave === "ingresso") return { campos: { ingresso: t || null } };
  if (chave === "limite") {
    if (!t) return { campos: { limite: null } };
    const n = /^[\d.]+$/.test(t) ? Number(t.replace(/\./g, "")) : Number.NaN;
    return Number.isInteger(n) && n >= 1 && n <= LIMITE_MAXIMO ? { campos: { limite: n } } : { erro: "De 1 a 1.000.000, ou em branco para não ter limite." };
  }
  if (chave === "ate") return !t ? { campos: { ate: null } } : diaExiste(t) ? { campos: { ate: t } } : { erro: "Esse dia não existe." };
  return { erro: "Não deu para mudar esse campo." };
}

const diaExiste = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;

export const rascunhoDoCupom = (c: CupomDoChat): RascunhoDoCupom => ({ codigo: c.codigo, tema: null, desconto: { tipo: c.tipo, valor: c.valor }, evento: c.evento, ingresso: c.ingresso, limite: c.limite, ate: c.ate });

/** Só o que muda de fato no cupom (a frase pode repetir o que ele já tem). */
export function mudancaReal(c: CupomDoChat, m: MudancaNoCupom): MudancaNoCupom {
  return {
    ...(m.desconto && (m.desconto.tipo !== c.tipo || m.desconto.valor !== c.valor) ? { desconto: m.desconto } : {}), ...(m.ingresso !== undefined && m.ingresso !== c.ingresso ? { ingresso: m.ingresso } : {}),
    ...(m.limite !== undefined && m.limite !== c.limite ? { limite: m.limite } : {}), ...(m.ate !== undefined && m.ate !== c.ate ? { ate: m.ate } : {}), ...(m.ativo !== undefined && m.ativo !== c.ativo ? { ativo: m.ativo } : {}),
  };
}

/** A mudança como frase que o próprio chat entende: "20%, até 30/12/2026, 50 usos". */
export function mudancaEmTexto(m: MudancaNoCupom, ingressos: readonly IngressoDosCupons[]): string {
  return [
    m.ativo === undefined ? null : m.ativo ? "reativar" : "desativar", m.desconto ? descontoCurto(m.desconto) : null,
    m.ate === undefined ? null : m.ate ? `até ${diaCurto(m.ate)}` : "sem prazo", m.limite === undefined ? null : m.limite === null ? "sem limite" : m.limite === 1 ? "1 uso" : `${m.limite} usos`,
    m.ingresso === undefined ? null : m.ingresso ? `só para ${ingressos.find(i => i.id === m.ingresso)?.nome ?? "um ingresso"}` : "todos os ingressos",
  ].filter(Boolean).join(", ");
}

// ─── A resposta da IA ───────────────────────────────────────────────────────

export type RespostaDaIA = {
  acao: "criar" | "mudar" | "abrir" | "recorte" | "fora"; cupom: string | null; codigo: string | null; para_quem: string | null; percentual: number | null; reais: number | null;
  evento: string | null; ingresso: string | null; todos_os_ingressos: boolean; limite: number | null; sem_limite: boolean; ate: string | null; sem_prazo: boolean;
  situacao: SituacaoDoCupom | null; ligar: "ativar" | "desativar" | "nada"; nao_da: string | null;
};

/** O pedido lido pela IA, conferido contra o que existe na tela: id inventado, dia passado e número fora da faixa não passam. */
export function daIA(r: RespostaDaIA, ctx: ContextoDosCupons): Entendido | null {
  const evento = ctx.eventos.some(e => e.id === r.evento) ? r.evento! : undefined;
  const cupom = ctx.cupons.find(c => c.id === r.cupom) ?? ctx.cupons.find(c => c.id === ctx.foco) ?? null;
  const desconto: Desconto | undefined = r.percentual !== null && Number.isInteger(r.percentual) && r.percentual >= 1 && r.percentual <= 100 ? { tipo: "percentual", valor: r.percentual }
    : r.reais !== null && r.reais > 0 && r.reais <= 100_000 ? { tipo: "valor", valor: emCentavos(r.reais) } : undefined;
  const limite = r.sem_limite ? null : r.limite !== null && Number.isInteger(r.limite) && r.limite >= 1 && r.limite <= LIMITE_MAXIMO ? r.limite : undefined;
  const ate = r.sem_prazo ? null : r.ate && diaExiste(r.ate) && r.ate >= ctx.hoje ? r.ate : undefined;
  const ingresso = r.todos_os_ingressos ? null : ctx.ingressos.some(i => i.id === r.ingresso) ? r.ingresso : undefined;
  const sobra = r.nao_da?.trim().slice(0, 160) ?? "";
  const comuns = { ...(desconto ? { desconto } : {}), ...(limite !== undefined ? { limite } : {}), ...(ate !== undefined ? { ate } : {}), ...(ingresso !== undefined ? { ingresso } : {}) };
  if (r.acao === "recorte") return { tipo: "recorte", recorte: { situacao: r.situacao, evento: evento ?? null } };
  if (ctx.rascunho || r.acao === "criar") {
    if (r.acao === "fora") return null;
    const codigo = normalizarCodigo(r.codigo);
    const tema = r.para_quem?.trim().split(/\s+/).find(p => p.length >= 3);
    const campos: Campos = { ...comuns, ...(codigoDoCupomValido(codigo) ? { codigo } : {}), ...(tema ? { tema } : {}), ...(evento ? { evento } : {}) };
    if (vazio(campos) && ctx.rascunho) return null;
    return { tipo: "rascunho", rascunho: emendar(ctx.rascunho ?? RASCUNHO_VAZIO, campos, ctx), sobra };
  }
  if (!cupom) return null;
  if (r.acao === "abrir") return { tipo: "abrir", cupom: cupom.id };
  if (r.acao !== "mudar") return null;
  const muda: MudancaNoCupom = { ...comuns, ...(r.ligar === "nada" ? {} : { ativo: r.ligar === "ativar" }) };
  if (muda.ingresso && ctx.ingressos.find(i => i.id === muda.ingresso)?.evento !== cupom.evento) delete muda.ingresso;
  return vazio(muda) ? null : { tipo: "mudar", cupom: cupom.id, muda, sobra };
}

/** O rascunho que o navegador mandou com a frase, conferido campo a campo. */
export function lerRascunhoRecebido(bruto: unknown, ctx: Pick<ContextoDosCupons, "eventos" | "ingressos">): RascunhoDoCupom | null {
  if (!bruto || typeof bruto !== "object") return null;
  const r = bruto as Record<string, unknown>;
  const d = (r.desconto && typeof r.desconto === "object" ? r.desconto : {}) as Record<string, unknown>;
  const inteiro = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= max;
  const codigo = normalizarCodigo(r.codigo);
  return emendar(RASCUNHO_VAZIO, {
    ...(codigoDoCupomValido(codigo) ? { codigo } : {}), ...(typeof r.tema === "string" && r.tema ? { tema: r.tema.slice(0, 40) } : {}),
    ...((d.tipo === "percentual" && inteiro(d.valor, 100)) || (d.tipo === "valor" && inteiro(d.valor, 10_000_000)) ? { desconto: { tipo: d.tipo, valor: d.valor } as Desconto } : {}),
    ...(ctx.eventos.some(e => e.id === r.evento) ? { evento: r.evento as string } : {}), ...(typeof r.ingresso === "string" ? { ingresso: r.ingresso } : {}),
    ...(inteiro(r.limite, LIMITE_MAXIMO) ? { limite: r.limite } : {}), ...(typeof r.ate === "string" && diaExiste(r.ate) ? { ate: r.ate } : {}),
  }, ctx);
}

/** O que o leitor local e a IA entenderam da mesma frase, juntos: o local vale no que achou, a IA completa e diz o que o cupom não faz. */
export function juntar(local: Entendido | null, ia: Entendido, ctx: ContextoDosCupons): Entendido {
  if (!local) return ia;
  if (local.tipo === "rascunho" && ia.tipo === "rascunho") return { tipo: "rascunho", rascunho: completar(ctx.rascunho ?? RASCUNHO_VAZIO, local.rascunho, ia.rascunho, ctx), sobra: ia.sobra };
  if (local.tipo === "mudar" && ia.tipo === "mudar" && local.cupom === ia.cupom) return { tipo: "mudar", cupom: local.cupom, muda: { ...ia.muda, ...local.muda }, sobra: ia.sobra };
  return ctx.rascunho ? local : ia;
}

/** A situação de cada recorte, para a etiqueta do chat: "Ativos · Macbeth". */
export function recorteEmTexto(r: RecorteDosCupons, eventos: readonly EventoDosCupons[]): string | null {
  const nomes: Record<SituacaoDoCupom, string> = { ativo: "Ativos", esgotado: "Esgotados", vencido: "Vencidos", desativado: "Desativados" };
  return [r.situacao && nomes[r.situacao], eventos.find(e => e.id === r.evento)?.titulo].filter(Boolean).join(" · ") || null;
}

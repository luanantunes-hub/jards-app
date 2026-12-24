// O Público pelo chat (Luan, 23/12/2026: na Ticketeria, a IA preenche e a pessoa confere; sem janela). A frase vira um rascunho de envio ("avise quem foi a
// Hamlet por e-mail sobre Macbeth"), a correção dele ("troque para WhatsApp", "assunto: últimas vagas"), um recorte dos contatos ("só os importados",
// "procure a Ana"), ou abre o que antes era janela (planilha, domínio, limite). Nada sai nem se apaga daqui: enviar passa pelo plano com o número de pessoas,
// apagar passa pela pergunta. O que este leitor não entende volta em `sobra` e vai para a IA (publico-ia.ts), que passa por `daIADoPublico`. Só lógica.
// Testes: tests/ticketeria-chat-do-publico.test.ts.

import { normalizar } from "@/lib/ticketeria/assistente";
import { MAX_ASSUNTO, MAX_MENSAGEM, SEGMENTO_TODOS, type CanalDoEnvio } from "@/lib/ticketeria/envios";
import type { ContatoDoPublico, FiltroDoPublico } from "@/lib/ticketeria/publico";

/** `total` null = ainda não contado (um grupo montado pelo chat): a prévia do envio conta. */
export type SegmentoDoEnvio = { id: string; rotulo: string; total: number | null };
export type SessaoDoEnvio = { id: string; evento: string; quando: string };
export type OpcoesDoEnvio = { segmentos: readonly SegmentoDoEnvio[]; segmentosWhatsapp: readonly SegmentoDoEnvio[]; sessoes: readonly SessaoDoEnvio[] };
export type RascunhoDoEnvio = { canal: CanalDoEnvio; assunto: string; mensagem: string; sessao: string; segmento: SegmentoDoEnvio | null; comparacao: boolean; soUltimoAno: boolean };
export type ContextoDoPublico = OpcoesDoEnvio & { rascunho: RascunhoDoEnvio | null; /** O plano está na tela, esperando o sim. */ confirmando: boolean };
export type EventoDoPublico = { id: string; titulo: string };

export type OpcaoDoPublico = { rotulo: string; frase: string };
export type EntendidoNoPublico =
  | { tipo: "sim" } | { tipo: "nao" } | { tipo: "fechar" } | { tipo: "enviar" } | { tipo: "teste" }
  | { tipo: "importar" } | { tipo: "numeros" }
  | { tipo: "envio"; rascunho: RascunhoDoEnvio; /** O que ficou sem entender: quase sempre, o que a mensagem deve dizer. */ sobra: string; /** Pediu dia ou hora, que o envio ainda não tem. */ agendar: boolean; /** Pediu o texto pronto: quem escreve é a IA. */ escrever?: boolean }
  | { tipo: "recorte"; filtro: FiltroDoPublico; busca: string }
  | { tipo: "apagar"; busca: string }
  | { tipo: "limite"; n: number }
  | { tipo: "email"; o: "ver" | "dominio" | "verificar" | "teste" }
  | { tipo: "duvida"; pergunta: string; opcoes: OpcaoDoPublico[] };

export const MENSAGEM_INICIAL = "Oi, {nome}!\n\n";
export const MAX_LIMITE = 14;

/** As escolhas de "para quem" de um canal, com o grupo de agora mesmo que ele não esteja na lista (veio dos eventos em comum ou do chat). */
export function segmentosDoCanal(o: OpcoesDoEnvio, canal: CanalDoEnvio, atual: SegmentoDoEnvio | null): SegmentoDoEnvio[] {
  const lista = canal === "whatsapp" ? o.segmentosWhatsapp : o.segmentos;
  return atual && !lista.some(s => s.id === atual.id) ? [atual, ...lista] : [...lista];
}

export function rascunhoNovo(o: OpcoesDoEnvio, muda: Partial<RascunhoDoEnvio> = {}): RascunhoDoEnvio {
  const canal = muda.canal ?? "email";
  return { canal, assunto: "", mensagem: MENSAGEM_INICIAL, sessao: o.sessoes[0]?.id ?? "", segmento: segmentosDoCanal(o, canal, null)[0] ?? null, comparacao: true, soUltimoAno: false, ...muda };
}

/** Outro canal, o mesmo grupo: a contagem é a do canal novo. Grupo que não existe lá volta para todos; o que veio do chat fica, sem contagem. */
export function trocarCanal(r: RascunhoDoEnvio, canal: CanalDoEnvio, o: OpcoesDoEnvio): RascunhoDoEnvio {
  if (r.canal === canal) return r;
  const daqui = segmentosDoCanal(o, r.canal, null), la = segmentosDoCanal(o, canal, null), atual = r.segmento;
  const segmento = la.find(s => s.id === atual?.id) ?? (atual && !daqui.some(s => s.id === atual.id) ? { ...atual, total: null } : la[0] ?? null);
  return { ...r, canal, segmento };
}

/** O que falta para o envio poder sair, numa frase; null = nada. O “Oi, {nome}!” que já vem escrito não é mensagem. */
export function faltaNoEnvio(r: RascunhoDoEnvio): string | null {
  if (!r.segmento) return "Ninguém aceitou receber novidades por esse canal ainda";
  if (!r.sessao) return "Falta a sessão do link";
  const semTexto = r.mensagem.trim() === "" || r.mensagem.trim() === MENSAGEM_INICIAL.trim();
  if (!r.assunto.trim()) return r.canal === "whatsapp" ? "Falta o nome do envio" : semTexto ? "Falta escrever o assunto e a mensagem" : "Falta o assunto";
  return semTexto ? "Falta a mensagem" : null;
}

/** O grupo no meio da frase: "Compraram Hamlet e aceitaram" → "quem comprou Hamlet e aceitou novidades". */
export function quemRecebe(rotulo: string): string {
  const comprou = /^Compraram (.+) e aceitaram$/.exec(rotulo);
  if (comprou) return `quem comprou ${comprou[1]} e aceitou novidades`;
  const naoComprou = /^Foram a (.+) e não compraram (.+)$/.exec(rotulo);
  if (naoComprou) return `quem foi a ${naoComprou[1]} e não comprou ${naoComprou[2]}`;
  return rotulo.charAt(0).toLowerCase() + rotulo.slice(1);
}

const tituloDoSegmento = (s: SegmentoDoEnvio) => /^Compraram (.+) e aceitaram$/.exec(s.rotulo)?.[1] ?? null;
const ID_DO_EVENTO = /^evento:([0-9a-f-]{36})$/i;
/** Os eventos que têm gente para receber: o id vem do grupo. */
export function eventosDosSegmentos(o: OpcoesDoEnvio): EventoDoPublico[] {
  const m = new Map<string, EventoDoPublico>();
  for (const s of [...o.segmentos, ...o.segmentosWhatsapp]) { const id = ID_DO_EVENTO.exec(s.id)?.[1], titulo = tituloDoSegmento(s); if (id && titulo) m.set(id, { id, titulo }); }
  return [...m.values()];
}

/** O grupo de um evento (e, se pedido, sem quem já comprou outro); null quando ninguém dele aceitou novidades neste canal. */
export function segmentoDoEvento(o: OpcoesDoEnvio, canal: CanalDoEnvio, evento: string, sem: EventoDoPublico | null): SegmentoDoEnvio | null {
  const base = segmentosDoCanal(o, canal, null).find(s => s.id === `evento:${evento}`);
  if (!base || !sem) return base ?? null;
  return { id: `evento:${evento}:sem:${sem.id}`, rotulo: `Foram a ${tituloDoSegmento(base)} e não compraram ${sem.titulo}`, total: null };
}

const NINGUEM = (titulo: string): EntendidoNoPublico => ({ tipo: "duvida", pergunta: `Ninguém que comprou ${titulo} aceitou novidades por esse canal ainda.`, opcoes: [{ rotulo: "Mandar para todos que aceitaram", frase: "mande para todos que aceitaram" }] });

// ─── A frase ────────────────────────────────────────────────────────────────

const POR_EXTENSO: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
const N = `(\\d{1,3}|${Object.keys(POR_EXTENSO).join("|")})`;
const numero = (t: string) => POR_EXTENSO[t] ?? Number(t);

const VERBO_DE_ENVIO = /\b(?:mand(?:e|a|ar|em)|envi(?:e|a|ar|em)|avis(?:e|a|ar|em)|dispar(?:e|a|ar)|escrev(?:a|e|er)|prepar(?:e|a|ar)|convid(?:e|a|ar)|cham(?:e|a|ar)|divulg(?:ue|a|ar)|lembr(?:e|a|ar)|cont(?:e|ar)|diga|dizer|fal(?:e|ar))\b/;
const ESCREVER = /\b(?:(?:re)?escrev(?:a|e|er)|redij\w*|redig\w*)\b/;
const CRIAR = /\b(?:cri(?:e|a|ar)|fac?a|fazer|faz|novo|nova|quero|queria|preciso|comec(?:e|ar)|abr(?:a|e|ir))\b/;
const COISA_DE_ENVIO = /\b(?:e-?mails?|whats\s?app|zap|mensagem|mensagens|envio|aviso|convite|campanha|newsletter)\b/;
const QUEM = "(?:quem|que|compradores|compradoras|publico|plateia|clientes|pessoas|gente|pessoal|turma)";
const TODOS = /\b(?:tod[oa]s?(?:\s+(?:[oa]s?\s+)?(?:mundo|contatos|publico|base|lista|pessoas|quem|que))?|a\s+(?:minha\s+)?(?:base|lista)(?:\s+(?:toda|inteira))?|(?:quem|os\s+que|as\s+pessoas\s+que)\s+(?:ja\s+)?(?:aceit\w+|autoriz\w+))(?:\s+(?:que\s+)?(?:aceit\w+|autoriz\w+))?(?:\s+(?:receber\s+)?(?:as\s+)?novidades)?\b/;
const QUANDO_SAI = /\b(?:amanha|depois de amanha|(?:n[oa]|n?est[ea]|proxim[oa])\s+(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira)?|semana que vem|(?:as|a partir das)\s+\d{1,2}(?:h\d{0,2}|:\d{2}| horas)?|hoje (?:a noite|a tarde|mais tarde))\b/;
const MIUDAS = new Set(("a o as os um uma uns umas de do da dos das e em no na nos nas com para pra pro pras pros por ao aos me eu meu minha meus minhas que se so somente apenas ja ai la favor porfavor agora hoje "
  + "novo nova quero queria preciso crie criar faca fazer faz comece envio envios email emails e-mail e-mails mail whatsapp whats app zap mensagem mensagens aviso convite campanha newsletter contatos pessoas pessoal gente turma quem foi foram comprou compraram "
  + "ingresso ingressos ver sobre link vender venda divulgando sessao evento peca show ele ela eles elas isso esse essa este esta troque trocar mude mudar passe passar ponha coloque deixe use seja fica fique abra abrir ir va canal grupo").split(" "));

const limpar = (t: string) => normalizar(t.normalize("NFC")).replace(/[“”"']/g, " ").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const sobras = (t: string) => (t.match(/[\p{L}\p{N}-]+/gu) ?? []).filter(p => !MIUDAS.has(p));

type Citado = { titulo: string; id: string | null; em: number; fim: number };
/** Os títulos citados, na ordem da frase, sem um dentro do outro. O artigo do começo é opcional ("ao Auto da Compadecida"). */
function citados(f: string, titulos: readonly { titulo: string; id: string | null }[]): Citado[] {
  const achados: Citado[] = [];
  for (const { titulo, id } of [...titulos].sort((a, b) => b.titulo.length - a.titulo.length)) {
    const inteiro = limpar(titulo), nomes = [inteiro, inteiro.replace(/^(?:o|a|os|as|um|uma)\s+/, "")].filter(n => n.length >= 3);
    for (const nome of nomes) {
      const m = new RegExp(`(?<![\\p{L}\\p{N}])${escapar(nome)}(?![\\p{L}\\p{N}])`, "u").exec(f);
      if (!m || achados.some(a => m.index < a.fim && m.index + nome.length > a.em)) continue;
      achados.push({ titulo, id, em: m.index, fim: m.index + nome.length });
      break;
    }
  }
  return achados.sort((a, b) => a.em - b.em);
}

/** O que a frase diz do envio: canal, para quem, sessão. O que não é nada disso fica em `sobra`. */
function lerEnvio(f: string, ctx: ContextoDoPublico, base: RascunhoDoEnvio): EntendidoNoPublico {
  let r = base;
  const canal: CanalDoEnvio | null = /\b(?:whats\s?app|zap)\b/.test(f) ? "whatsapp" : /\be-?mails?\b/.test(f) ? "email" : null;
  if (canal) r = trocarCanal(r, canal, ctx);
  const eventos = eventosDosSegmentos(ctx);
  const titulos = [...eventos, ...[...new Set(ctx.sessoes.map(s => s.evento))].filter(t => !eventos.some(e => e.titulo === t)).map(titulo => ({ titulo, id: null }))];
  let resto = f, quem: Citado | null = null, sem: Citado | null = null, vender: Citado | null = null, em = 0;
  for (const c of citados(f, titulos)) {
    const antes = f.slice(em, c.em);
    if (new RegExp(`\\bnao\\s+(?:comprou|compraram|foi|foram|viu|viram|tem|garantiu)\\b[^,]{0,24}$`).test(antes)) sem = c;
    else if (new RegExp(`\\b${QUEM}\\b[^,]{0,40}$`).test(antes) && !/\b(?:sobre|que (?:abriu|abrimos|tem|vai ter)|vender|divulg\w+|sessao|link)\b[^,]{0,20}$/.test(antes)) quem = c;
    else vender = c;
    em = c.fim;
    resto = resto.slice(0, c.em) + " ".repeat(c.fim - c.em) + resto.slice(c.fim);
  }
  if (quem) {
    if (!quem.id) return NINGUEM(quem.titulo);
    // Outro evento sem id: ninguém que o comprou aceitou novidades, e não há quem tirar do grupo.
    const segmento = segmentoDoEvento(ctx, r.canal, quem.id, sem?.id ? { id: sem.id, titulo: sem.titulo } : null);
    if (!segmento) return NINGUEM(quem.titulo);
    r = { ...r, segmento };
    resto = resto.replace(new RegExp(`\\b(?:tod[oa]s?\\s+)?(?:[oa]s?\\s+)?${QUEM}(?:\\s+que)?\\s+(?:ja\\s+)?(?:foi|foram|comprou|compraram|viu|viram|assistiu|assistiram|esteve|estiveram)?\\b`), " ").replace(/\b(?:e|mas)\s+(?:ainda\s+)?nao\s+(?:comprou|compraram|foi|foram|viu|viram|tem|garantiu)\b/, " ");
  } else if (TODOS.test(resto)) {
    const todos = segmentosDoCanal(ctx, r.canal, null).find(s => s.id === SEGMENTO_TODOS);
    if (todos) r = { ...r, segmento: todos };
    resto = resto.replace(TODOS, " ");
  }
  if (vender ?? sem) {
    const alvo = (vender ?? sem)!, doEvento = ctx.sessoes.filter(s => s.evento === alvo.titulo);
    const dia = /\b(?:dia\s+)?(\d{1,2})\/(\d{1,2})\b/.exec(resto);
    const noDia = dia ? doEvento.find(s => s.quando.startsWith(`${dia[1].padStart(2, "0")}/${dia[2].padStart(2, "0")}`)) : undefined;
    if (dia && noDia) resto = resto.replace(dia[0], " ");
    if (doEvento.length) r = { ...r, sessao: (noDia ?? doEvento[0]).id };
    else if (vender) return { tipo: "duvida", pergunta: `${alvo.titulo} não tem sessão à venda para pôr no link.`, opcoes: ctx.sessoes.slice(0, 3).map(s => ({ rotulo: `Usar ${s.evento}, ${s.quando}`, frase: `${f.slice(0, alvo.em)}${s.evento} ${s.quando.slice(0, 5)}${f.slice(alvo.fim)}` })) };
  }
  if (/\bultimo ano\b/.test(resto)) { r = { ...r, soUltimoAno: true }; resto = resto.replace(/\b(?:que\s+)?(?:comprou|compraram)?\s*(?:n?o|d?o)?\s*ultimo ano\b/, " "); }
  const agendar = QUANDO_SAI.test(resto);
  resto = resto.replace(QUANDO_SAI, " ").replace(new RegExp(VERBO_DE_ENVIO.source, "g"), " ");
  return { tipo: "envio", rascunho: r, sobra: sobras(resto).join(" "), agendar, ...(ESCREVER.test(f) ? { escrever: true } : {}) };
}

const depoisDe = (frase: string, re: RegExp) => { const m = re.exec(normalizar(frase.normalize("NFC"))); return m ? frase.normalize("NFC").slice(m.index + m[0].length).trim().replace(/^["“]|["”]$/g, "") : ""; };

/** O que a frase pede no Público; null quando não é daqui (aí tenta montar a tela, e depois a IA). */
export function entenderNoPublico(frase: string, ctx: ContextoDoPublico): EntendidoNoPublico | null {
  const f = limpar(frase);
  if (!f) return null;
  const { rascunho } = ctx;
  if (ctx.confirmando) {
    if (/^(?:sim|confirm(?:o|a|ar|ado)|pode (?:enviar|mandar|ir)|isso|ok|envi(?:e|a|ar)|mand(?:e|a|ar))$/.test(f)) return { tipo: "sim" };
    if (/^(?:nao|volt(?:e|a|ar)|espera|calma|ainda nao|nao (?:envie|mande))$/.test(f)) return { tipo: "nao" };
  }
  if (rascunho) {
    if (/^(?:cancel\w*|descart\w*|desist\w*|fech\w*)(?:\s+(?:o|este|esse))?(?:\s+(?:envio|rascunho|e-?mail))?$/.test(f)) return { tipo: "fechar" };
    if (/^(?:pode\s+)?(?:envi(?:e|a|ar)|mand(?:e|a|ar)|dispar(?:e|a|ar))(?:\s+(?:agora|ja|isso|(?:o|esse|este)\s+(?:envio|e-?mail)|a\s+mensagem))*$/.test(f)) return { tipo: "enviar" };
    const texto = (depois: RegExp, max: number) => depoisDe(frase, depois).slice(0, max);
    if (/\bnome\b.*\bassunto\b/.test(f) && !/:/.test(f)) return { tipo: "envio", rascunho: { ...rascunho, assunto: /\{nome\}/i.test(rascunho.assunto) ? rascunho.assunto : `{nome}, ${rascunho.assunto}`.trim() }, sobra: "", agendar: false };
    const assunto = texto(/^\s*(?:o\s+)?assunto\s*(?:e|sera|fica)?\s*[:=]\s*|\b(?:mude|troque|ponha|coloque|deixe|escreva)\s+o\s+assunto\s+(?:para|como|:)\s*/, MAX_ASSUNTO);
    if (assunto) return { tipo: "envio", rascunho: { ...rascunho, assunto }, sobra: "", agendar: false };
    const mensagem = texto(/^\s*(?:a\s+)?(?:mensagem|texto)\s*[:=]\s*/, MAX_MENSAGEM);
    if (mensagem) return { tipo: "envio", rascunho: { ...rascunho, mensagem }, sobra: "", agendar: false };
    // Mexer no texto é com a IA: "deixe mais curto", "reescreva mais animado", "melhore o assunto".
    if (/^(?:(?:re)?escrev(?:a|e|er)|redij\w*|redig\w*|melhor(?:e|a|ar)|encurt\w+|resum\w+|corrij\w+|corrig\w+|traduz\w*|deix(?:e|a|ar)\s+(?:o\s+(?:texto|assunto)\s+|a\s+mensagem\s+)?(?:mais|menos))\b/.test(f)) return null;
    if (/\bgrupo de comparacao\b|\bcomparacao\b/.test(f)) return { tipo: "envio", rascunho: { ...rascunho, comparacao: !/\b(?:sem|tir\w+|deslig\w+|nao)\b/.test(f) }, sobra: "", agendar: false };
  }
  if (/\btestes?\b/.test(f) && (VERBO_DE_ENVIO.test(f) || /^(?:faca|fazer|quero|um|e-?mail de)?\s*(?:um\s+)?teste\b/.test(f)) && !/\bsobre\b/.test(f)) return rascunho ? { tipo: "teste" } : { tipo: "email", o: "teste" };

  // A planilha.
  if (/\b(?:import(?:e|a|ar)|sub(?:a|ir)|carreg(?:ue|a|ar)|traz(?:er)?|traga|adicion(?:e|ar)|acrescent(?:e|ar)|envi(?:e|ar)|mand(?:e|ar)|ponha|coloque)\b.*\b(?:planilha|excel|csv|contatos|lista de contatos|arquivo)\b/.test(f) && !COISA_DE_ENVIO.test(f.replace(/\blista de e-?mails?\b/, " ")) && !/\b(?:aqui|topo|fim|final|cima|baixo|para (?:os?|as?|todos))\b/.test(f)) return { tipo: "importar" };
  if (/^(?:(?:a|uma|minha)\s+)?(?:planilha|importar|importacao|csv|excel)$/.test(f)) return { tipo: "importar" };

  // Os dados de alguém: aqui só se acha a pessoa; quem apaga é o botão da pergunta.
  const apagar = /\b(?:apag\w+|exclu\w+|delet\w+|remov\w+|esquec\w+|elimin\w+)\b\s+(?:tod[oa]s?\s+)?(?:[oa]s?\s+)?(?:(?:dados|cadastro|registros?|informacoes|contato|e-?mail)\b\s*(?:pessoais\s+)?(?:d[aeo]s?\s+)?(?:[oa]\s+)?)?/.exec(f);
  if (apagar && (/\b(?:dados|cadastro|registros?|informacoes|contato)\b/.test(apagar[0]) || /\S+@\S+/.test(f))) {
    const original = frase.normalize("NFC").replace(/[“”"']/g, " ").replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
    const busca = original.slice(apagar.index + apagar[0].length).replace(/^(?:pessoa|contato|cliente|comprador[a]?)\s+/i, "").trim();
    if (/^(?:tela|lista|daqui|pagina)?$/i.test(busca) && !/\bdados\b/.test(apagar[0])) return null;
    return busca ? { tipo: "apagar", busca } : { tipo: "duvida", pergunta: "Os dados de quem? Escreva “apague os dados de” e o nome ou o e-mail.", opcoes: [] };
  }

  // O limite por pessoa.
  const limite = new RegExp(`\\b(?:limite|limit\\w+|maximo)\\b[^\\d]*?\\b${N}\\b|\\b${N}\\s+(?:e-?mails?|vez(?:es)?)\\s+(?:por|na|a cada)\\s+(?:semana|pessoa)`).exec(f);
  if (limite && /\b(?:limit\w*|maximo|semana)\b/.test(f)) {
    const n = numero(limite[1] ?? limite[2]);
    return n >= 1 && n <= MAX_LIMITE ? { tipo: "limite", n } : { tipo: "duvida", pergunta: `O limite por pessoa vai de 1 a ${MAX_LIMITE} e-mails por semana.`, opcoes: [1, 2, 3].map(x => ({ rotulo: `${x} por semana`, frase: `limite de ${x} por semana` })) };
  }

  // O e-mail da casa.
  if (/\bdominio\b|\bdns\b/.test(f) && !/\?$/.test(frase.trim())) return { tipo: "email", o: /\b(?:verifi\w+|confer\w+|confirm\w+|chec\w+|test\w+)\b/.test(f) ? "verificar" : "dominio" };
  if (/^(?:quero\s+)?(?:ativ\w+|assin\w+|lig(?:ue|a|ar)|contrat\w+|configur\w+|cancel\w+|gerenci\w+)\s+(?:[oa]\s+|meu\s+)?(?:assinatura\s+(?:d[eo]\s+)?|envio\s+(?:de|por)\s+)?e-?mail(?:s|\s+da\s+casa)?$/.test(f)) return { tipo: "email", o: "ver" };

  // Os contatos.
  const pessoa = /^(?:me\s+)?(?:procur\w+|busc\w+|busque|ache|acha|achar|encontr\w+|localiz\w+|cade)\s+(?:por\s+)?(?:[oa]s?\s+)?(?:(?:contato|pessoa|cliente|cadastro)\s+)?(?:d[aeo]\s+)?(?:[oa]\s+)?/.exec(f);
  if (pessoa && pessoa[0].length < f.length) return { tipo: "recorte", filtro: "todos", busca: frase.normalize("NFC").replace(/[“”"']/g, " ").replace(/\s+/g, " ").trim().slice(pessoa[0].length).replace(/[.!?]+$/, "") };
  if (/^\S+@\S+\.\S+$/.test(f)) return { tipo: "recorte", filtro: "todos", busca: f };
  if (!rascunho || /\b(?:mostr\w+|ver|veja|filtr\w+|contatos)\b/.test(f)) {
    const so = ` ${f} `.replace(/\b(?:me|so|somente|apenas|mostr\w+|ver|veja|filtr\w+|quero|list\w+|quem|que|os|as|o|a|contatos?|pessoas|por|da|na|do|de|pel[oa]|estao?|vieram|veio|ja|novidades|receber)\b/g, " ").replace(/\s+/g, " ").trim();
    const filtro = ([[/^(?:aceit\w+|autoriz\w+|recebem?)$/, "aceitaram"], [/^(?:compr(?:ou|aram|adores))$/, "compraram"], [/^(?:lista (?:de )?)?espera$/, "espera"], [/^(?:importad[oa]s?|planilha)$/, "importados"], [/^(?:tod[oa]s?|tudo|limp\w+ filtros?|sem filtros?)$/, "todos"]] as const).find(([re]) => re.test(so))?.[1];
    if (filtro) return { tipo: "recorte", filtro, busca: "" };
  }
  if (/^quant[oa]s?\b.*\b(?:contatos|aceit\w+|whats\s?app|sair\w+|publico)\b/.test(f) && !/\b(?:vend\w+|vir(?:a|iam)|compr\w+)\b/.test(f)) return { tipo: "numeros" };

  // Um envio novo, ou a correção do que está aberto.
  const temQuem = new RegExp(`\\b(?:para|pra|a)?\\s*(?:quem|${QUEM.slice(3, -1)})\\s+(?:que\\s+)?(?:ja\\s+)?(?:foi|foram|comprou|compraram|viu|assistiu|aceitou|aceitaram|d[aeo])\\b`).test(f) || TODOS.test(f);
  const pede = (COISA_DE_ENVIO.test(f) && (VERBO_DE_ENVIO.test(f) || CRIAR.test(f))) || (VERBO_DE_ENVIO.test(f) && temQuem);
  const corrige = rascunho && !/^(?:tir\w+|ponh\w+|coloqu\w+|lev\w+|sub\w+|desc\w+)\b.*\b(?:tela|topo|fim|bloco)\b/.test(f) && (/\b(?:whats\s?app|zap|e-?mail)\b/.test(f) || temQuem || /\bultimo ano\b/.test(f) || citados(f, ctx.sessoes.map(s => ({ titulo: s.evento, id: null }))).length > 0);
  if ((pede || corrige) && !/^(?:tir\w+|escond\w+)\b/.test(f)) return lerEnvio(f, ctx, rascunho ?? rascunhoNovo(ctx));
  return null;
}

/** Os contatos que a busca de "apague os dados de…" pode querer dizer: o e-mail exato, ou o nome. */
export function acharPessoas(contatos: readonly ContatoDoPublico[], busca: string): ContatoDoPublico[] {
  const b = limpar(busca);
  if (!b) return [];
  const exato = contatos.filter(c => c.email === b || limpar(c.nome) === b);
  return exato.length ? exato : contatos.filter(c => (b.includes("@") ? c.email.includes(b) : new RegExp(`(?<![\\p{L}\\p{N}])${escapar(b)}(?![\\p{L}\\p{N}])`, "u").test(limpar(c.nome))));
}

// ─── A resposta da IA ───────────────────────────────────────────────────────

export type LidoPelaIA = {
  acao: "envio" | "importar" | "contatos" | "apagar" | "limite" | "email" | "montar" | "fora"; canal: "email" | "whatsapp" | null; todos: boolean; evento: string | null; sem_evento: string | null; sessao: string | null;
  assunto: string; mensagem: string; filtro: FiltroDoPublico | null; busca: string; limite: number | null; nao_da: string;
};

/** Tirar gente do grupo só quando a frase nega alguma coisa: “avise quem foi a Hamlet sobre Macbeth” não tira quem já tem Macbeth. */
const NEGA = /\b(?:nao|nem|sem|nunca|menos|exceto|fora|tirando)\b/;
/** O que a IA leu, conferido com o que existe: grupo sem gente vira pergunta, id inventado cai fora, o texto que ela escreveu entra no rascunho. */
export function daIADoPublico(l: LidoPelaIA, eventos: readonly EventoDoPublico[], ctx: ContextoDoPublico, frase: string): EntendidoNoPublico | null {
  if (l.acao === "importar") return { tipo: "importar" };
  if (l.acao === "apagar") return l.busca.trim() ? { tipo: "apagar", busca: l.busca.trim() } : { tipo: "duvida", pergunta: "Os dados de quem? Escreva “apague os dados de” e o nome ou o e-mail.", opcoes: [] };
  if (l.acao === "limite") return l.limite !== null && Number.isInteger(l.limite) && l.limite >= 1 && l.limite <= MAX_LIMITE ? { tipo: "limite", n: l.limite } : null;
  if (l.acao === "email") return { tipo: "email", o: "ver" };
  if (l.acao === "contatos") return { tipo: "recorte", filtro: l.filtro ?? "todos", busca: l.busca.trim().slice(0, 120) };
  if (l.acao !== "envio") return null;
  let r = ctx.rascunho ?? rascunhoNovo(ctx);
  if (l.canal) r = trocarCanal(r, l.canal, ctx);
  const evento = eventos.find(e => e.id === l.evento), sem = NEGA.test(limpar(frase)) ? eventos.find(e => e.id === l.sem_evento) ?? null : null;
  if (evento) {
    const segmento = segmentoDoEvento(ctx, r.canal, evento.id, sem?.id === evento.id ? null : sem);
    if (!segmento) return NINGUEM(evento.titulo);
    r = { ...r, segmento };
  } else if (l.todos) r = { ...r, segmento: segmentosDoCanal(ctx, r.canal, null).find(s => s.id === SEGMENTO_TODOS) ?? r.segmento };
  if (ctx.sessoes.some(s => s.id === l.sessao)) r = { ...r, sessao: l.sessao! };
  if (l.assunto.trim()) r = { ...r, assunto: l.assunto.replace(/\s+/g, " ").trim().slice(0, MAX_ASSUNTO) };
  if (l.mensagem.trim()) r = { ...r, mensagem: l.mensagem.replace(/\r\n/g, "\n").trim().slice(0, MAX_MENSAGEM) };
  return { tipo: "envio", rascunho: r, sobra: l.nao_da.trim().slice(0, 160), agendar: false };
}

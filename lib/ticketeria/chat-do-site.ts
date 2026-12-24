// O chat do site da loja: lê a frase sem IA, na tela do site (tema, menu, rodapé, cor, título, domínio, pôr no ar) e dentro do editor (blocos e páginas). O que muda algo
// que já existe vale na hora, com Desfazer; o que nasce abre preenchido para a pessoa conferir; publicar, tirar do ar e apagar só perguntam. Só lógica.
// Testes: tests/ticketeria-chat-do-site.test.ts.

import { acharPorNome, citadoNaFrase, ehNao, ehSim, fraseComoVeio, limparFrase, type ComumDoChat, type OpcaoDoChat } from "@/lib/ticketeria/chat-de-tela";
import type { LayoutDoMenu, LayoutDoRodape } from "@/lib/ticketeria/aparencia";
import type { TemaDoSite } from "@/lib/ticketeria/estados";
import type { IdDoModelo } from "@/lib/ticketeria/modelos-de-site";
import { LAYOUT_PADRAO_DA_AGENDA, LAYOUT_PADRAO_DO_DESTAQUE, ROTULO_DO_TIPO_DE_BLOCO, lerDominio, lerVideo, type Bloco, type LayoutDaAgenda, type LayoutDoDestaque, type TipoDeBloco } from "@/lib/ticketeria/site";
import { MODELOS as CONTEUDOS_PRONTOS, type Conteudo } from "@/lib/ticketeria/conteudos";
import type { JeitoDosConteudos } from "@/lib/ticketeria/site";
import { aplicarForma, frasesDaForma, lerPedidoDeForma, type PedidoDeForma } from "@/lib/ticketeria/chat-da-forma";
import { semMarcas } from "@/lib/ticketeria/texto-rico";
import type { JeitoDoTexto } from "@/lib/ticketeria/texto-do-site";

/** Um conteúdo da casa (notícias, elenco) que um bloco pode mostrar. */
export type ConteudoDaCasa = Pick<Conteudo, "id" | "nome" | "singular" | "jeito" | "ordenar">;
export type ContextoDoSite = {
  /** Os conteúdos já cadastrados. */ conteudos?: readonly ConteudoDaCasa[];
  /** Ainda não há site: o chat ajuda a criar. */ semSite?: boolean; noEditor: boolean; paginas: readonly { titulo: string; slug: string }[]; /** O endereço da página aberta. */ atual: string; blocos: readonly Bloco[];
  /** O bloco aberto na lista. */ aberto: number | null; esperando: boolean; eventos: readonly { id: string; titulo: string }[]; espacos: readonly { id: string; nome: string }[];
};
/** O que muda o site inteiro: vale na tela do site e no editor. */
export type DoSite = { tipo: "tema"; tema: TemaDoSite } | { tipo: "menu"; layout: LayoutDoMenu } | { tipo: "rodape"; layout: LayoutDoRodape } | { tipo: "abrir_aparencia"; qual: "tema" | "menu" | "rodape" }
  | { tipo: "titulo_do_site"; texto: string } | { tipo: "cor"; cor: string } | { tipo: "no_ar"; publicado: boolean } | { tipo: "apagar_site" } | { tipo: "abrir_editor" } | { tipo: "dominio"; dominio: string | null };
export type DoEditor = { tipo: "bloco_novo"; tipoDeBloco: TipoDeBloco; inicial: Bloco | null; posicao: number | null } | { tipo: "escolher_bloco" } | { tipo: "abrir_bloco"; indice: number } | { tipo: "trocar"; indice: number; bloco: Bloco }
  | { tipo: "forma"; blocos: Bloco[]; texto: string } | { tipo: "trocar_palavra"; de: string; para: string } | { tipo: "mover"; de: number; para: number } | { tipo: "tirar" | "duplicar"; indice: number } | { tipo: "melhorar"; indice: number; jeito: JeitoDoTexto }
  | { tipo: "pagina_nova"; titulo: string } | { tipo: "ir_pagina" | "duplicar_pagina" | "apagar_pagina" | "publicar_pagina"; slug: string } | { tipo: "versoes" } | { tipo: "seo" } | { tipo: "previa"; modo: "celular" | "computador" };
export type EntendidoNoSite = ComumDoChat | DoSite | DoEditor | { tipo: "no_editor" } | { tipo: "criar_site"; modelo: IdDoModelo | null; nome: string | null };

const TEMAS_DITOS: [TemaDoSite, RegExp][] = [["noite", /\bnoite\b|\bescur\w*\b|\bdark\b|\bfundo\s+preto\b/], ["editorial", /\beditorial\b|\bserifa\b/], ["moderno", /\bmodern\w*\b/], ["calor", /\bcalor\b|\bquente\b/], ["classico", /\bclassic\w*\b|\bneutro\b|\bfundo\s+branco\b/]];
const MENUS: [LayoutDoMenu, RegExp][] = [["duas_camadas", /\bduas\s+camadas\b|\bfaixa\b/], ["minimo", /\bminim\w*\b|\benxut\w*\b/], ["centralizado", /\bcentr\w*\b|\bno\s+meio\b/], ["classico", /\bclassic\w*\b|\bcom\s+compra\b/]];
const RODAPES: [LayoutDoRodape, RegExp][] = [["newsletter", /\bnewsletter\b/], ["colunas", /\bcolunas?\b/], ["simples", /\bsimples\b/]];
const CORES: [string, RegExp][] = [["#7B1E3A", /\bvinho\b|\bbordo\b/], ["#C62828", /\bvermelh\w*\b/], ["#1E3A6E", /\bazul[\s-]+(?:marinho|escuro)\b/], ["#1E5BB8", /\bazul\b/], ["#2E7D32", /\bverde\b/], ["#E8590C", /\blaranja\b/], ["#F2B705", /\bamarel\w*\b/], ["#B8862B", /\bdourad\w*\b/], ["#6A3FA0", /\brox\w*\b|\blilas\b|\bvioleta\b/], ["#D6336C", /\brosa\b|\bpink\b/], ["#6B4423", /\bmarrom\b/], ["#1B1B1F", /\bpret\w*\b/], ["#5F6368", /\bcinza\b/]];
const AGENDAS: [LayoutDaAgenda, RegExp][] = [["carrossel", /\bcarrossel\b/], ["grade", /\bgrade\b/], ["lista", /\blista\b/], ["calendario", /\bcalendario\b/], ["filtros", /\bfiltros?\b/]];
const DESTAQUES: [LayoutDoDestaque, RegExp][] = [["tela_cheia", /\btela\s+cheia\b/], ["dividido", /\bdividid\w*\b/], ["carrossel", /\bcarrossel\b/], ["proximo", /\bproximo\s+evento\b/], ["cartao", /\bcartao\b/]];
const MODELOS: [IdDoModelo, RegExp][] = [["festival", /\bfestiva\w*\b|\bmostra\b|\bfeira\b/], ["companhia", /\bcompanhia\b|\bcia\b|\bgrupo\b|\bcoletivo\b|\bbanda\b|\bartista\b|\borquestra\b/], ["casa", /\bcasa\b|\bteatro\b|\bespaco\b|\bclube\b|\bbar\b|\bcinema\b|\bcentro\s+cultural\b/], ["em_branco", /\bem\s+branco\b|\bvazio\b|\bdo\s+zero\b/]];
const TIPOS: [TipoDeBloco, RegExp][] = [
  ["faq", /\bperguntas?\b|\bfaq\b|\bduvidas\s+frequentes\b/], ["galeria", /\bgaleria\b|\bfotos\b|\bimagens\b/], ["capa", /\bdestaque\b|\bcapa\b|\bbanner\b|\bhero\b/], ["contagem", /\bcontagem\b|\bcronometro\b/], ["programacao", /\bprogramacao\b/],
  ["agenda", /\bagenda\b|\beventos\b|\bem\s+cartaz\b/], ["ingressos", /\bingressos\b|\bsessoes\b/], ["patrocinadores", /\bpatrocinador\w*\b|\bpatrocinio\b|\bapoiador\w*\b|\blogos\b/], ["colunas", /\bcolunas\b/], ["video", /\bvideo\b/], ["mapa", /\bmapa\b/],
  ["botao", /\bbotao\b/], ["contato", /\bcontatos?\b/], ["titulo", /\btitulo\b/], ["texto", /\btexto\b|\bparagrafo\b/], ["imagem", /\bimagem\b|\bfoto\b|\bfigura\b/],
];
/** Como se pede cada bloco no chat. */
const NO_CHAT: Record<TipoDeBloco, string> = { capa: "um destaque", titulo: "um título", texto: "um texto", colunas: "duas colunas", imagem: "uma imagem", galeria: "uma galeria", video: "um vídeo", mapa: "um mapa", botao: "um botão", contagem: "uma contagem", faq: "perguntas", patrocinadores: "os patrocinadores", programacao: "a programação", ingressos: "os ingressos", agenda: "a agenda", contato: "o contato", conteudos: "os conteúdos" };
const primeiro = <T,>(lista: [T, RegExp][], f: string): T | null => lista.find(([, r]) => r.test(f))?.[0] ?? null;
type TipoDito = { tipo: TipoDeBloco; em: number; fim: number; conteudo?: ConteudoDaCasa };
const semRegex = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** O tipo de bloco que aparece antes na frase: “um botão para os ingressos” é um botão. Um conteúdo da casa vale pelo nome dele: “as últimas notícias”, “o elenco”. */
function tipoDito(f: string, conteudos: readonly ConteudoDaCasa[] = []): TipoDito | null {
  let achado: TipoDito | null = null;
  for (const c of conteudos) {
    const m = new RegExp(`\\b(?:${[c.nome, c.singular].map(limparFrase).filter(Boolean).map(semRegex).join("|")})\\b`).exec(f);
    if (m && (!achado || m.index < achado.em)) achado = { tipo: "conteudos", em: m.index, fim: m.index + m[0].length, conteudo: c };
  }
  if (!achado && conteudos.length) { const m = /\bconteudos?\b/.exec(f); if (m) achado = { tipo: "conteudos", em: m.index, fim: m.index + m[0].length }; }
  for (const [tipo, r] of TIPOS) { const m = r.exec(f); if (m && (!achado || m.index < achado.em)) achado = { tipo, em: m.index, fim: m.index + m[0].length }; }
  return achado;
}

/** O bloco de um conteúdo, já no jeito dele: das notícias, as 3 mais novas; do elenco, todos. */
export const blocoDoConteudo = (c: ConteudoDaCasa): Extract<Bloco, { tipo: "conteudos" }> => ({ tipo: "conteudos", titulo: c.nome, conteudo_id: c.id, layout: c.jeito, limite: c.ordenar === "recentes" ? 3 : 0 });
const JEITOS: [JeitoDosConteudos, RegExp][] = [["retratos", /\bretratos?\b/], ["cartoes", /\bcart(?:ao|oes)\b|\bcards?\b/], ["lista", /\b(?:em|de|numa|como)\s+lista\b/]];
const NUMEROS = ["", "", "duas|dois", "tres", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze"];
/** Quantos itens a frase pede: “as 3 últimas”, “seis notícias”, “todas”. null: não disse. */
function quantosDitos(f: string): number | null {
  if (/\btod[oa]s?\b/.test(f)) return 0;
  const d = /\b(\d{1,2})\b/.exec(f);
  if (d) return Math.min(24, Math.max(1, Number(d[1])));
  const n = NUMEROS.findIndex(p => p !== "" && new RegExp(`\\b(?:${p})\\b`).test(f));
  return n > 0 ? n : /\b(?:a|o|mais)\s+(?:ultim[oa]|recente)\b/.test(f) ? 1 : null;
}
/** O que a frase muda na lista: quantos e de que jeito. */
function ajusteDaLista(f: string): Partial<{ limite: number; layout: JeitoDosConteudos }> {
  const limite = quantosDitos(f.replace(/\bbloco\s+\d+\b/g, " ")), layout = primeiro(JEITOS, f);
  return { ...(limite === null ? {} : { limite }), ...(layout ? { layout } : {}) };
}
const MOSTRA = /\bmostr\w*|\btra(?:ga|z|zer)\b|\bexib\w*|\blist(?:e|ar)\b/;

const TIRA = /\b(?:tir(?:e|a|ar)|remov\w*|apag\w*|exclu\w*|delet\w*|elimin\w*)\b/, ACRESCENTA = /\b(?:acrescent\w*|adicion\w*|inclu\w*|insir\w*|inser\w*|cri(?:e|a|ar)|nov[oa]|quero|preciso|faz(?:er)?|faca)\b/, POE = /\b(?:coloqu\w*|coloc\w*|ponh\w*|por|poe|bot(?:e|a|ar))\b/;
const LEVA = /\b(?:mov(?:a|e|er)|lev(?:e|a|ar)|pass(?:e|a|ar)|jog(?:ue|a|ar))\b/, SOBE = /\bsub(?:a|ir)\b|\bsobe\b/, DESCE = /\bdes(?:ca|ce|cer)\b/, MUDA = /\b(?:mud\w*|troqu\w*|troc\w*|alter\w*|edit\w*|abr(?:a|e|ir)|arrum\w*|ajust\w*|mex\w*|deix\w*|atualiz\w*|escrev\w*)\b/;
const MELHORA = /\breescrev\w*|\bresum\w*|\bencurt\w*|\bmelhor(?:e|a|ar)\b|\bcorrij\w*|\bcorrig\w*|\brevis(?:e|a|ar)\b|\bmais\s+(?:curt[oa]|enxut[oa]|caloros[oa]|convidativ[oa]|alegre|leve|clar[oa]|simples|diret[oa])\b/;
const jeitoDito = (f: string): JeitoDoTexto => (/\bresum|\bencurt|\bcurt[oa]|\benxut/.test(f) ? "curto" : /\bcorri|\brevis|\berros?\b|\bortograf/.test(f) ? "corrigir" : /\bcaloros|\bconvidativ|\balegre|\bleve/.test(f) ? "caloroso" : "claro");
const PUBLICA = /\bpubli(?:que|ca|car)\b|\bno\s+ar\b/, FORA_DO_AR = /\b(?:do|fora\s+do)\s+ar\b|\bdespubli\w*/;

/** O texto que a pessoa ditou: entre aspas, depois de dois-pontos ou de “dizendo”. O resto é o pedido. */
function separarTexto(frase: string): { pedido: string; ditado: string | null } {
  const n = frase.normalize("NFC").trim(), m = /(?:\s(?:dizendo|escrito|que\s+dig?[az](?:\s+que)?|com\s+(?:o\s+texto|a\s+frase|o\s+t[ií]tulo|o\s+nome))\s*:?\s+|:\s+)([\s\S]+)$/i.exec(n) ?? /\s["“]([^"”]+)["”]\s*[.!]?$/.exec(n);
  return m && m.index > 0 ? { pedido: n.slice(0, m.index), ditado: m[1].trim().replace(/^["“']([\s\S]*)["”']$/, "$1").trim() || null } : { pedido: n, ditado: null };
}

/** O nome de um bloco na conversa: o tipo e o começo do que ele diz. */
export function nomeDoBloco(b: Bloco): string {
  const dito = b.tipo === "texto" ? semMarcas(b.texto).replace(/\s+/g, " ") : "texto" in b ? b.texto : "rotulo" in b ? b.rotulo : "titulo" in b ? b.titulo : b.tipo === "imagem" ? b.alt : b.tipo === "contato" ? b.endereco || b.email || b.telefone : "";
  const curto = dito.length > 40 ? `${dito.slice(0, 38).trimEnd()}…` : dito;
  return curto ? `${ROTULO_DO_TIPO_DE_BLOCO[b.tipo]}: ${curto}` : ROTULO_DO_TIPO_DE_BLOCO[b.tipo];
}
/** O mesmo bloco com outro texto principal; null quando ele não tem um. */
export function comOTexto(b: Bloco, t: string): Bloco | null {
  if (b.tipo === "titulo" || b.tipo === "texto") return { ...b, texto: t };
  if (b.tipo === "botao") return { ...b, rotulo: t };
  return "titulo" in b ? { ...b, titulo: t } : null;
}
const CAMPOS_DE_TEXTO = new Set(["texto", "titulo", "subtitulo", "frase", "rotulo", "botao_rotulo", "botao2_rotulo", "chamada", "info", "pergunta", "resposta", "alt", "depois", "endereco", "telefone", "email"]);
/** Os textos do bloco que aceitam forma: o texto, as colunas e as respostas. */
function nosTextos(b: Bloco, fazer: (t: string) => string): Bloco {
  const coluna = <C extends { tipo: string }>(c: C): C => ("texto" in c && typeof c.texto === "string" ? { ...c, texto: fazer(c.texto) } : c);
  if (b.tipo === "texto") return { ...b, texto: fazer(b.texto) };
  if (b.tipo === "colunas") return { ...b, esquerda: coluna(b.esquerda), direita: coluna(b.direita) };
  return b.tipo === "faq" ? { ...b, itens: b.itens.map(i => ({ ...i, resposta: fazer(i.resposta) })) } : b;
}
/** “Deixe em negrito entrada gratuita”: em todos os textos da página que dizem isso, ou só no bloco dito. */
function formaNosBlocos(p: PedidoDeForma, ctx: ContextoDoSite): EntendidoNoSite {
  const duvida = (pergunta: string, opcoes: OpcaoDoChat[] = []): EntendidoNoSite => ({ tipo: "duvida", pergunta, opcoes });
  const comTexto = ctx.blocos.map((b, i) => (["texto", "colunas", "faq"].includes(b.tipo) ? i : -1)).filter(i => i >= 0), abrir = (l: readonly number[]) => l.slice(0, 5).map(i => ({ rotulo: nomeDoBloco(ctx.blocos[i]), frase: `abra o bloco ${i + 1}` }));
  if (!comTexto.length) return duvida("Esta página ainda não tem um texto para formatar.", [{ rotulo: "Acrescentar um texto", frase: "acrescente um texto" }]);
  const ditos = p.onde ? acharBlocos(p.onde, ctx).filter(i => comTexto.includes(i)) : [], noAberto = p.alvo === null && ctx.aberto !== null && comTexto.includes(ctx.aberto) && !/\d|(?:primeir|segund|terceir|quart|ultim)[oa]/.test(p.onde ?? "");
  const onde = noAberto ? [ctx.aberto!] : ditos.length ? ditos : comTexto;
  if (p.alvo === null && (p.formas[0].marca === "subtitulo" || (p.formas[0].marca === "link" && p.formas[0].destino !== null) || p.semDestino)) return duvida("Em que palavras? Abra o texto para marcar, ou escreva as palavras no pedido.", abrir(onde));
  if (p.alvo === null && onde.length > 1 && "liga" in p.formas[0] && p.formas[0].liga) return duvida("Qual texto?", onde.slice(0, 6).map(i => ({ rotulo: nomeDoBloco(ctx.blocos[i]), frase: `deixe o bloco ${i + 1} em ${p.formas.map(f => f.marca).join(" e ")}` })));
  let vezes = 0;
  const blocos = ctx.blocos.map((b, i) => (onde.includes(i) ? nosTextos(b, t => { const r = aplicarForma(t, p); vezes += r.vezes; return r.texto; }) : b));
  if (!vezes) return duvida(p.alvo ? `“${p.alvo}” não aparece nos textos desta página.` : "Não há nada para mudar nos textos desta página.", abrir(onde));
  if (p.semDestino) return duvida(`Para onde “${p.alvo}” leva? Escreva, por exemplo: ponha um link em ${p.alvo} para teatro.com.br`, ctx.paginas.slice(0, 5).map(x => ({ rotulo: x.titulo, frase: `ponha um link em ${p.alvo} para a página ${x.titulo}` })));
  return JSON.stringify(blocos) === JSON.stringify(ctx.blocos) ? duvida("Já está assim.") : { tipo: "forma", blocos, texto: `${frasesDaForma(p)}${vezes > 1 && p.alvo ? ` (${vezes} lugares)` : ""}` };
}
/** Troca uma palavra ou frase em todos os textos da página; os endereços de links e imagens ficam como estão. */
export function trocarNosBlocos(blocos: readonly Bloco[], de: string, para: string): { blocos: Bloco[]; vezes: number } {
  let vezes = 0;
  // O endereço de um link dentro do texto passa sem mudar.
  const r = new RegExp(`\\]\\([^()\\s]+\\)|(?<![\\p{L}\\p{N}])${de.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "giu");
  const ir = (v: unknown, campo = ""): unknown => Array.isArray(v) ? v.map(x => ir(x)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ir(x, k)])) : typeof v === "string" && CAMPOS_DE_TEXTO.has(campo) ? v.replace(r, m => { if (m.startsWith("](")) return m; vezes++; return para; }) : v;
  return { blocos: ir(blocos) as Bloco[], vezes };
}

function rascunho(tipo: TipoDeBloco, dito: string, url: string | null, layout: string, ctx: ContextoDoSite): Bloco | null {
  switch (tipo) {
    case "titulo": case "texto": return dito ? { tipo, texto: dito } : null;
    case "botao": return dito || url ? { tipo, rotulo: dito, url: url ?? "https://" } : null;
    case "video": { const v = url ? lerVideo(url) : null; return v ? { tipo, titulo: dito, ...v } : null; }
    case "imagem": return url || dito ? { tipo, url: url ?? "https://", alt: dito } : null;
    case "mapa": return dito ? { tipo, titulo: "", endereco: dito } : null;
    case "contato": return dito ? { tipo, email: /\S+@\S+\.\S+/.exec(dito)?.[0] ?? "", telefone: /\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}/.exec(dito)?.[0] ?? "", endereco: /@|\d{4}[-\s]?\d{4}/.test(dito) ? "" : dito } : null;
    case "faq": return dito ? { tipo, titulo: "", itens: [{ pergunta: dito, resposta: "" }] } : null;
    case "agenda": return { tipo, titulo: dito, layout: primeiro(AGENDAS, layout) ?? LAYOUT_PADRAO_DA_AGENDA };
    case "capa": return { tipo, layout: primeiro(DESTAQUES, layout) ?? LAYOUT_PADRAO_DO_DESTAQUE, titulo: dito, subtitulo: "", imagem: "", botao_rotulo: "", botao_url: "", botao2_rotulo: "", botao2_url: "", chamada: "", info: "", slides: [] };
    case "ingressos": { const e = citadoNaFrase(limparFrase(`${layout} ${dito}`), ctx.eventos.map(x => x.titulo)); return e ? { tipo, titulo: "Ingressos", evento_id: ctx.eventos.find(x => x.titulo === e)!.id } : null; }
    case "programacao": { const e = citadoNaFrase(limparFrase(`${layout} ${dito}`), ctx.espacos.map(x => x.nome)); return e ? { tipo, titulo: "Programação", espaco_id: ctx.espacos.find(x => x.nome === e)!.id } : null; }
    default: return null;
  }
}

const ORDEM: [number, RegExp][] = [[0, /\bprimeir[oa]\b/], [1, /\bsegund[oa]\b/], [2, /\bterceir[oa]\b/], [3, /\bquart[oa]\b/], [4, /\bquint[oa]\b/], [-1, /\bultim[oa]\b/]];
/** Os blocos de que a frase pode falar: “o mapa”, “o segundo texto”, “o texto da história”, “o bloco 3”, “este bloco”. */
function acharBlocos(f: string, ctx: ContextoDoSite): number[] {
  const n = /\bbloco\s+(\d{1,2})\b/.exec(f);
  if (n) return ctx.blocos[Number(n[1]) - 1] ? [Number(n[1]) - 1] : [];
  const todos = ctx.blocos.map((_, i) => i), ordem = primeiro(ORDEM, f);
  const dele = (x: TipoDito | null) => (x ? todos.filter(i => { const b = ctx.blocos[i]; return b.tipo === x.tipo && (b.tipo !== "conteudos" || !x.conteudo || b.conteudo_id === x.conteudo.id); }) : []);
  // “Os patrocinadores” pode ser o conteúdo da casa ou o bloco de logos: vale o que está na página.
  const comConteudo = tipoDito(f, ctx.conteudos), t = comConteudo?.tipo === "conteudos" && !dele(comConteudo).length ? tipoDito(f) ?? comConteudo : comConteudo;
  const doTipo = dele(t);
  if (t && !doTipo.length) return [];
  if (ctx.aberto !== null && (!t || doTipo.includes(ctx.aberto)) && /\b(?:este|esse|isto|isso|aqui|dele|nele)\b/.test(f)) return [ctx.aberto];
  if (ordem !== null && (t || /\bblocos?\b/.test(f))) { const l = t ? doTipo : todos, i = l.at(ordem); return i === undefined ? [] : [i]; }
  if (doTipo.length === 1) return doTipo;
  const resto = (t ? f.slice(t.fim) : f).replace(/\b(?:tir|apag|remov|exclu|delet|mov|lev|sub|sob|des|abr|mud|edit|dupli[cq]|copi|troc|troqu|reescrev|melhor|resum|corrij|encurt)\w*\b|\b(?:o|a|os|as|d[aeo]s?|que|fala|sobre|bloco|mais|para|cima|baixo|curt[oa]|clar[oa]|caloros[oa]|simples|pagina)\b/g, " ").trim();
  if (resto) { const c = acharPorNome(t ? doTipo : todos, resto, i => [Object.values(ctx.blocos[i]).filter(v => typeof v === "string").join(" ")]); if (c.length) return c; }
  return doTipo;
}

export function entenderNoSite(frase: string, ctx: ContextoDoSite): EntendidoNoSite | null {
  const inteira = limparFrase(frase);
  if (!inteira) return null;
  if (ctx.esperando && ehSim(inteira)) return { tipo: "sim" };
  if ((ctx.esperando || ctx.aberto !== null) && ehNao(inteira)) return { tipo: "fechar" };
  // Pergunta é conversa; “pode subir o mapa?” é pedido.
  if (/\?\s*$/.test(frase) && !/^(?:voce\s+)?(?:pode|poderia|consegue|da\s+(?:para|pra))\b/.test(inteira)) return null;
  const duvida = (pergunta: string, opcoes: OpcaoDoChat[] = []): EntendidoNoSite => ({ tipo: "duvida", pergunta, opcoes });
  const { pedido, ditado } = separarTexto(frase), url = /https:\/\/[^\s"'<>]+/i.exec(frase)?.[0].replace(/[),.;!]+$/, "") ?? null;
  const semUrl = pedido.replace(/https?:\/\/\S*/gi, " "), f = limparFrase(semUrl), veio = fraseComoVeio(semUrl);
  if (/\bnao\b/.test(f)) return null;
  // O verbo fica antes do conteúdo: em “mude o título para Quem faz”, o “faz” é o título.
  const verbo = f.split(/\s+(?:para|pra|por|chamad[oa])\s+/)[0];
  /** O que vem depois de uma palavra do pedido, com as maiúsculas de quem escreveu. */
  const depoisDe = (r: RegExp) => { const m = r.exec(f); return m ? veio.slice(m.index + m[0].length).trim() : ""; };
  const novoTexto = () => ditado ?? depoisDe(/\b(?:para|pra|por)\s+(?=\S)/);

  if (ctx.semSite) {
    if (!/\bsite\b|\bmodelo\b|\bloja\b|\bcomec\w*|\bcri\w*|\bmont\w*/.test(f) && !primeiro(MODELOS, f)) return null;
    const nome = ditado ?? (depoisDe(/\b(?:chamad[oa]|com\s+o\s+nome|nome(?:\s+e|:)?)\s+(?=\S)/) || null), semNome = nome ? f.replace(limparFrase(nome), " ") : f;
    return { tipo: "criar_site", modelo: primeiro(MODELOS, semNome) ?? primeiro(MODELOS, f), nome };
  }

  // A forma de um trecho: negrito, itálico, link, subtítulo.
  const forma = lerPedidoDeForma(frase, ctx.paginas);
  if (forma) return ctx.noEditor ? formaNosBlocos(forma, ctx) : { tipo: "no_editor" };

  // O site inteiro.
  if (/\b(?:apag\w*|exclu\w*|delet\w*)\s+(?:(?:o|este|esse|meu|nosso)\s+)?site\b/.test(f)) return { tipo: "apagar_site" };
  if (/\bdominio\b/.test(f)) { const d = pedido.split(/\s+/).map(p => p.replace(/^https?:\/\/|[,;.!?/]+$/gi, "")).find(p => /\.[a-z]{2,}$/i.test(p) && lerDominio(p).ok); return { tipo: "dominio", dominio: d ?? null }; }
  if (/\b(?:tema|visual|estilo)\b/.test(f) || /\bsite\b.*\bescur\w*\b|\bescur\w*\b.*\bsite\b/.test(f)) { const tema = primeiro(TEMAS_DITOS, f); return tema ? { tipo: "tema", tema } : { tipo: "abrir_aparencia", qual: "tema" }; }
  if (/\brodape\b/.test(f) && !tipoDito(f.replace(/\bcolunas?\b/g, " "))) { const layout = primeiro(RODAPES, f); return layout && !/\blinks?\b/.test(f) ? { tipo: "rodape", layout } : { tipo: "abrir_aparencia", qual: "rodape" }; }
  if (/\b(?:titulo|nome)\s+(?:do\s+site|no\s+cabecalho|do\s+cabecalho|no\s+menu|do\s+menu|la\s+em\s+cima)\b/.test(f) || (!ctx.noEditor && /\btitulo\b/.test(f) && MUDA.test(f) && !ACRESCENTA.test(verbo))) {
    const t = novoTexto();
    return t ? { tipo: "titulo_do_site", texto: t.slice(0, 120) } : duvida("Qual título? Escreva, por exemplo: mude o título do site para Teatro Central.");
  }
  if (/\b(?:menu|cabecalho)\b/.test(f) && !/\bcor\b/.test(f)) { const layout = primeiro(MENUS, inteira); return layout ? { tipo: "menu", layout } : { tipo: "abrir_aparencia", qual: "menu" }; }
  const hex = /#([0-9a-f]{6})\b/i.exec(frase)?.[0].toLowerCase() ?? null;
  // “Vinho”, sozinho, é a resposta de “Que cor?”.
  if (/\bcor(?:es)?\b/.test(f) || (hex && f.split(" ").length < 6) || CORES.some(([, r]) => r.test(f) && f.replace(r, "").trim() === "")) {
    const cor = hex ?? primeiro(CORES, f);
    return cor ? { tipo: "cor", cor } : duvida("Que cor? Escolha uma ou escreva o código, como #7B1E3A.", [["Vinho", "vinho"], ["Azul", "azul"], ["Verde", "verde"], ["Preto", "preta"]].map(([rotulo, c]) => ({ rotulo, frase: `mude a cor para ${c}` })));
  }
  const falaDaPagina = /\bpagina\b/.test(f), citada = citadoNaFrase(f, ctx.paginas.map(p => p.titulo)), slugCitado = ctx.paginas.find(p => p.titulo === citada)?.slug;
  if (FORA_DO_AR.test(f)) return falaDaPagina ? duvida("Uma página sozinha não sai do ar: apague a página, ou tire o site inteiro.", [{ rotulo: "Tirar o site do ar", frase: "tire o site do ar" }]) : { tipo: "no_ar", publicado: false };
  if (PUBLICA.test(f) && !ACRESCENTA.test(verbo)) {
    if (/\bsite\b/.test(f) || (!ctx.noEditor && !falaDaPagina)) return { tipo: "no_ar", publicado: true };
    return ctx.noEditor ? { tipo: "publicar_pagina", slug: slugCitado ?? ctx.atual } : { tipo: "no_editor" };
  }

  const alvo = tipoDito(f, ctx.conteudos), pronto = CONTEUDOS_PRONTOS.find(m => m.chamam.test(f)) ?? null;
  if (!ctx.noEditor) {
    // “Ponha as 3 últimas notícias na página”: quem sabe o que já está cadastrado é o editor.
    if (!alvo && pronto && (ACRESCENTA.test(verbo) || POE.test(f) || MOSTRA.test(f) || TIRA.test(f))) return { tipo: "no_editor" };
    if (/\beditor\b|\b(?:edit\w*|mont\w*|mex\w*|abr\w*|ver|veja)\s+(?:n?as\s+)?paginas\b/.test(f)) return { tipo: "abrir_editor" };
    const doEditor = ((alvo || /\bblocos?\b|\bpaginas?\b/.test(f)) && (TIRA.test(f) || ACRESCENTA.test(verbo) || POE.test(f) || LEVA.test(f) || SOBE.test(f) || DESCE.test(f) || MUDA.test(f) || MELHORA.test(f) || /\bdupli[cq]\w*|\bcopi\w*/.test(f))) || /\btro(?:que|ca|car)\s+\S.*\s+por\s+\S/.test(f) || /\bversoes?\b|^(?:va|vai|ir)\b.*\bpagina\b/.test(f);
    return doEditor ? { tipo: "no_editor" } : null;
  }

  // As páginas.
  if (/\bversoes\b|\bversao\s+(?:anterior|antiga|de\s+(?:antes|ontem))\b/.test(f)) return { tipo: "versoes" };
  if (/\bseo\b|\bbuscador\w*\b|\bredes\s+sociais\b|\bcompartilhament\w*\b|\bno\s+google\b/.test(f) && !ACRESCENTA.test(verbo)) return { tipo: "seo" };
  if (/\b(?:celular|computador)\b/.test(f) && /\bprevia\b|\bmostr\w*|\bver\b|\bveja\b|\bcomo\s+fica\b|^(?:no\s+)?(?:celular|computador)$/.test(f)) return { tipo: "previa", modo: /\bcelular\b/.test(f) ? "celular" : "computador" };
  if (falaDaPagina && !(alvo && alvo.em < f.search(/\bpagina\b/))) {
    if (/\bdupli[cq]\w*|\bcopi\w*/.test(f)) return { tipo: "duplicar_pagina", slug: slugCitado ?? ctx.atual };
    if (TIRA.test(f)) return (slugCitado ?? ctx.atual) === "inicio" ? duvida("A página de início não sai: é a porta do site. Dá para tirar os blocos dela.") : { tipo: "apagar_pagina", slug: slugCitado ?? ctx.atual };
    if (ACRESCENTA.test(verbo) || POE.test(f)) {
      const titulo = ditado ?? depoisDe(/\bpagina\s+(?:(?:chamada|com\s+o\s+(?:nome|titulo)(?:\s+de)?|sobre|de|do|da|para|nova)\s+)?/), limpo = titulo.charAt(0).toUpperCase() + titulo.slice(1);
      const jaTem = ctx.paginas.find(p => limparFrase(p.titulo) === limparFrase(limpo));
      return jaTem ? { tipo: "ir_pagina", slug: jaTem.slug } : { tipo: "pagina_nova", titulo: limpo.slice(0, 120) };
    }
    if (slugCitado) return { tipo: "ir_pagina", slug: slugCitado };
  }
  if (slugCitado && /^(?:va|vai|ir|volt\w*)\b/.test(f)) return { tipo: "ir_pagina", slug: slugCitado };

  // “Troque Teatro Central por Teatro Novo”: a palavra, em todos os textos da página.
  const troca = /\b(?:troqu?e|troca|trocar|substitu\w*)\s+(?:(?:a\s+palavra|o\s+nome|onde\s+(?:esta|diz))\s+)?(.+?)\s+por\s+(.+)$/.exec(f);
  if (troca && !ditado) {
    const em = f.indexOf(troca[1], troca.index), de = veio.slice(em, em + troca[1].length), para = veio.slice(veio.length - troca[2].length);
    if (trocarNosBlocos(ctx.blocos, de, para).vezes) return { tipo: "trocar_palavra", de, para };
    if (!alvo) return duvida(`“${de}” não aparece nos textos desta página.`);
  }

  // Onde: “no começo”, “antes do mapa”, “embaixo do texto”.
  const ref = /\b(?:(antes|acima|em\s+cima)|(?:logo\s+)?(?:depois|abaixo|embaixo|debaixo|apos))\s+(?:d[aeo]s?\s+)?(?!tudo\b)(\S.*)$/.exec(f);
  const noComeco = /\b(?:n?o|pr[ao]|ao)\s+(?:comeco|inicio|alto|topo)\b|\bem\s+primeiro\b|\b(?:acima|em\s+cima|antes)\s+de\s+tudo\b/, noFim = /\b(?:n?o|pr[ao]|ao)\s+(?:fim|final|pe)\b|\bpor\s+ultimo\b|\b(?:embaixo|abaixo|depois)\s+de\s+tudo\b/;
  const main = f.slice(0, ref?.index ?? Infinity).replace(noComeco, " ").replace(noFim, " ").trim(), oQue = tipoDito(main, ctx.conteudos);
  const achados = acharBlocos(main, ctx), refs = ref ? acharBlocos(ref[2], ctx) : [];
  const lugar: { ok: true; onde: "comeco" | "fim" | { indice: number; antes: boolean } | null } | { ok: false } = ref ? (refs.length ? { ok: true, onde: { indice: ref[1] ? refs[0] : refs[refs.length - 1], antes: Boolean(ref[1]) } } : { ok: false }) : { ok: true, onde: noComeco.test(f) ? "comeco" : noFim.test(f) ? "fim" : null };
  /** Faz com o bloco de que a frase fala; mais de um: pergunta qual. */
  const nomeDito = oQue?.conteudo?.nome ?? (oQue ? ROTULO_DO_TIPO_DE_BLOCO[oQue.tipo].toLowerCase() : "");
  const comOBloco = (fazer: (i: number) => EntendidoNoSite, dizer: (n: number) => string): EntendidoNoSite => {
    if (achados.length === 1) return fazer(achados[0]);
    if (!achados.length) return duvida(oQue ? `Esta página não tem ${nomeDito}.` : "Qual bloco?", oQue ? [{ rotulo: `Acrescentar ${nomeDito}`, frase: `acrescente ${oQue.conteudo?.nome ?? NO_CHAT[oQue.tipo]}` }] : ctx.blocos.slice(0, 6).map((b, i) => ({ rotulo: nomeDoBloco(b), frase: dizer(i + 1) })));
    return duvida("Qual deles?", achados.slice(0, 6).map(i => ({ rotulo: nomeDoBloco(ctx.blocos[i]), frase: dizer(i + 1) })));
  };
  const temAlvo = oQue !== null || /\bbloco\b/.test(main) || achados.length > 0;

  if (MELHORA.test(f) && !ACRESCENTA.test(verbo)) {
    const jeito = jeitoDito(f), textos = ctx.blocos.map((b, i) => (b.tipo === "texto" ? i : -1)).filter(i => i >= 0), pedidos = achados.filter(i => textos.includes(i)), lista = pedidos.length ? pedidos : ctx.aberto !== null && textos.includes(ctx.aberto) ? [ctx.aberto] : textos;
    const COMO: Record<JeitoDoTexto, string> = { curto: "encurte", caloroso: "deixe mais caloroso", claro: "deixe mais claro", corrigir: "corrija" };
    if (lista.length === 1) return { tipo: "melhorar", indice: lista[0], jeito };
    if (lista.length) return duvida("Qual texto?", lista.slice(0, 6).map(i => ({ rotulo: nomeDoBloco(ctx.blocos[i]), frase: `${COMO[jeito]} o bloco ${i + 1}` })));
    return duvida("Esta página ainda não tem um bloco de texto.", [{ rotulo: "Acrescentar um texto", frase: "acrescente um texto" }]);
  }
  if (TIRA.test(main) && temAlvo) return comOBloco(indice => ({ tipo: "tirar", indice }), n => `tire o bloco ${n}`);
  if (/\bdupli[cq]\w*|\bcopi(?:e|a|ar)\b|\brepit\w*/.test(main) && temAlvo) return comOBloco(indice => ({ tipo: "duplicar", indice }), n => `duplique o bloco ${n}`);
  if (SOBE.test(main) && !lugarDito(lugar)) return comOBloco(i => (i === 0 ? duvida("Esse já é o primeiro bloco.") : { tipo: "mover", de: i, para: i - 1 }), n => `suba o bloco ${n}`);
  if (DESCE.test(main) && !lugarDito(lugar)) return comOBloco(i => (i === ctx.blocos.length - 1 ? duvida("Esse já é o último bloco.") : { tipo: "mover", de: i, para: i + 1 }), n => `desça o bloco ${n}`);

  const indefinido = /\b(?:um|uma|uns|umas|outr[oa]|mais\s+um|mais\s+uma|nov[oa])\b/.test(main), leva = LEVA.test(main) || SOBE.test(main) || DESCE.test(main) || (PO_OU_MUDA(main) && lugarDito(lugar) && !indefinido && achados.length > 0);
  if (leva && temAlvo) {
    if (!lugar.ok) return duvida("Não achei o bloco de referência nesta página.");
    const onde = lugar.onde, resto = f.slice(main.length).trim() || (onde === "comeco" ? "para o começo" : "para o fim");
    if (!onde) return comOBloco(i => duvida(`Levar “${nomeDoBloco(ctx.blocos[i])}” para onde?`, [{ rotulo: "Para o começo", frase: `leve o bloco ${i + 1} para o começo` }, { rotulo: "Para o fim", frase: `leve o bloco ${i + 1} para o fim` }]), n => `leve o bloco ${n}`);
    return comOBloco(de => {
      const para = onde === "comeco" ? 0 : onde === "fim" ? ctx.blocos.length - 1 : onde.antes ? (de < onde.indice ? onde.indice - 1 : onde.indice) : de < onde.indice ? onde.indice : onde.indice + 1;
      return para === de ? duvida("Esse bloco já está aí.") : { tipo: "mover", de, para };
    }, n => `leve o bloco ${n} ${resto}`);
  }

  const mostra = MOSTRA.test(main), deConteudo = oQue?.tipo === "conteudos", ajuste = deConteudo ? ajusteDaLista(main) : {};
  // “Mostre 6 notícias”, “deixe o elenco em lista”: a lista que já está na página muda.
  if (deConteudo && achados.length === 1 && Object.keys(ajuste).length && (mostra || MUDA.test(main)) && !ACRESCENTA.test(verbo)) {
    const b = ctx.blocos[achados[0]];
    if (b.tipo === "conteudos") return { tipo: "trocar", indice: achados[0], bloco: { ...b, ...ajuste } };
  }
  // Notícias, elenco: ainda não há esse cadastro na casa.
  if (!oQue && pronto && pronto.chamam.test(main) && (ACRESCENTA.test(verbo) || POE.test(main) || mostra)) return duvida(`Ainda não há um cadastro de ${pronto.ficha.nome.toLowerCase()}. Em Conteúdos você escreve uma vez, e o site mostra onde for preciso.`, [{ rotulo: "Abrir Conteúdos", frase: "abra conteúdos" }]);
  if ((ACRESCENTA.test(verbo) && ACRESCENTA.test(main)) || (POE.test(main) && oQue) || (mostra && deConteudo)) {
    if (!oQue) return /\bblocos?\b/.test(main) ? { tipo: "escolher_bloco" } : null;
    if (!lugar.ok) return duvida("Não achei o bloco de referência nesta página.");
    if ((oQue.tipo === "ingressos" || oQue.tipo === "agenda") && !ctx.eventos.length) return duvida("Os ingressos vêm dos eventos da loja, e ainda não há nenhum. Crie um evento em Programação.");
    if (oQue.tipo === "programacao" && !ctx.espacos.length) return duvida("A programação vem dos espaços da Produção, e ainda não há nenhum. A agenda mostra os eventos da loja.", ctx.eventos.length ? [{ rotulo: "Acrescentar a agenda", frase: "acrescente a agenda" }] : []);
    const ondeEntra = lugar.onde === "comeco" ? 0 : !lugar.onde || lugar.onde === "fim" ? null : lugar.onde.antes ? lugar.onde.indice : lugar.onde.indice + 1;
    if (deConteudo) {
      const c = oQue.conteudo ?? (ctx.conteudos?.length === 1 ? ctx.conteudos[0] : null);
      if (!c) return duvida("Qual conteúdo?", (ctx.conteudos ?? []).slice(0, 6).map(x => ({ rotulo: x.nome, frase: `acrescente ${x.nome}` })));
      return { tipo: "bloco_novo", tipoDeBloco: "conteudos", inicial: { ...blocoDoConteudo(c), ...ajuste, ...(ditado ? { titulo: ditado } : {}) }, posicao: ondeEntra };
    }
    const cauda = veio.slice(oQue.fim, main.length || undefined).replace(/^\s*(?:d[aeo]s?|com\s+o\s+endere[cç]o(?:\s+d[aeo])?|para|em|na|no|chamad[oa]|com|sobre)\s+/i, "").replace(/\s+(?:para|que\s+leva\s+(?:para|a)|em|n[ao])\s*$/i, "").trim();
    const comCauda = ["titulo", "botao", "mapa", "imagem", "contato"].includes(oQue.tipo), dito = ditado ?? (comCauda ? cauda : "");
    return { tipo: "bloco_novo", tipoDeBloco: oQue.tipo, inicial: rascunho(oQue.tipo, dito, url, veio, ctx), posicao: ondeEntra };
  }
  if (MUDA.test(main) && temAlvo) {
    // “Mude o título da galeria para X” fala da galeria.
    const dono = oQue?.tipo === "titulo" ? /\btitulo\s+d[aeo]s?\s+(.+)$/.exec(main.split(/\s+(?:para|pra|por)\s+/)[0]) : null, doDono = dono && tipoDito(dono[1], ctx.conteudos) ? acharBlocos(dono[1], ctx) : null;
    if (doDono) achados.splice(0, achados.length, ...doDono);
    const novo = novoTexto();
    return comOBloco(indice => {
      const b = ctx.blocos[indice], pedida = limparFrase(novo || main);
      const agenda = b.tipo === "agenda" && !ditado ? primeiro(AGENDAS, pedida) : null, destaque = b.tipo === "capa" && !ditado ? primeiro(DESTAQUES, pedida) : null;
      if (b.tipo === "agenda" && agenda) return { tipo: "trocar", indice, bloco: { ...b, layout: agenda } };
      if (b.tipo === "capa" && destaque && destaque !== "carrossel") return { tipo: "trocar", indice, bloco: { ...b, layout: destaque } };
      const trocado = novo ? comOTexto(b, novo) : null;
      return trocado ? { tipo: "trocar", indice, bloco: trocado } : { tipo: "abrir_bloco", indice };
    }, n => (novo ? `mude o bloco ${n} para: ${novo}` : `abra o bloco ${n}`));
  }
  return null;
}
const PO_OU_MUDA = (f: string) => POE.test(f) || MUDA.test(f);
const lugarDito = (l: { ok: boolean; onde?: unknown }) => !l.ok || Boolean(l.onde);

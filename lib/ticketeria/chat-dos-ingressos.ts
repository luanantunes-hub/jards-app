// A aba Ingressos pelo chat ("tudo vira chat", dono, 18/12/2026: sem janelas na Ticketeria). A frase vira uma ação sobre os ingressos
// (criar, renomear, meia, limite por pedido, aparecer ao público, setor, apagar) ou sobre os lotes (criar, preço, quantidade, período
// de venda, preço por sessão, renomear, apagar). Só lógica; quem grava é components/ticketeria/acoes-do-catalogo.ts.
// Testes: tests/ticketeria-chat-dos-ingressos.test.ts.

import { normalizar } from "@/lib/ticketeria/assistente";
import { lerDatas, lerHoraDoEvento, lerLugares, lerPreco } from "@/lib/ticketeria/extrair-evento";
import { NOME_PADRAO, loteDaVez, podeTerMeia, semPreco } from "@/lib/ticketeria/catalogo";
import type { CategoriaDoIngresso } from "@/lib/ticketeria/estados";

export type IngressoDoChat = { id: string; setor_id: string; nome: string; categoria: CategoriaDoIngresso; meia_de: string | null; arquivado: boolean };
export type LoteDoChat = { id: string; ingresso_id: string; nome: string; ordem: number; vendas_inicio: string | null; vendas_fim: string | null };
export type SetorDoChat = { id: string; nome: string; arquivado: boolean };
export type FocoDoCatalogo = { tipo: "ingresso" | "lote"; id: string };
/** Um momento dito na frase: dia e, se houver, hora (no fuso do espaço). */
export type Momento = { dia: string; hora: string | null };

export type AcaoDoCatalogo =
  | { tipo: "novo-ingresso"; setor: string; categoria: CategoriaDoIngresso; nome: string; preco: number | null; quantidade: number | null; meia: boolean; limite: number | null }
  | { tipo: "mudar-ingresso"; ingresso: string; nome?: string; limite?: number; publico?: boolean; setor?: string; meia?: boolean }
  | { tipo: "apagar-ingresso"; ingresso: string }
  | { tipo: "novo-lote"; ingresso: string; nome: string | null; preco: number | null; quantidade: number | null; inicio: Momento | null; fim: Momento | null }
  | { tipo: "mudar-lote"; lote: string; nome?: string; preco?: number; quantidade?: number; inicio?: Momento | null; fim?: Momento | null }
  | { tipo: "apagar-lote"; lote: string }
  | { tipo: "preco-da-sessao"; lote: string; dia: string; preco: number | null };

export type ContextoDoCatalogo = {
  ingressos: readonly IngressoDoChat[]; lotes: readonly LoteDoChat[];
  /** Os setores dos espaços onde o evento tem sessão (os de outros espaços só se citados pelo nome). */ setores: readonly SetorDoChat[];
  foco: FocoDoCatalogo | null; hoje: string;
};

/** Frases que são da aba Ingressos mesmo sem nada em foco. */
export const DE_INGRESSO = /\b(?:ingressos?|lotes?|inteira|meias?|meia-entrada|cortesias?|gratuito|social|por pedido|por sessao|ao publico|do publico)\b/;

const CATEGORIA: [RegExp, CategoriaDoIngresso][] = [
  [/\bcortesias?\b/, "cortesia"], [/\bgratuit[oa]s?\b|\bgratis\b|\bentrada (?:franca|livre)\b/, "gratuito"], [/\bsocial\b/, "social"],
  [/^(?:\S+\s+){0,3}meia(?:-entrada)?\b(?!.*\binteira\b)/, "meia"], [/\binteira\b/, "inteira"],
];

function quantidadeDe(f: string): number | null {
  const m = f.match(/\b(\d{1,3}(?:\.\d{3})+|\d{1,6})\s*(?:por sessao|cada sessao|unidades)\b/);
  if (m) { const n = Number(m[1].replace(/\./g, "")); return n >= 1 && n <= 200_000 ? n : null; }
  return lerLugares(f);
}

function momentoDe(trecho: string | undefined, hoje: string): Momento | null {
  if (!trecho) return null;
  const dia = lerDatas(trecho, hoje)[0];
  return dia ? { dia, hora: lerHoraDoEvento(trecho) } : null;
}

const NOME_DITO = /^(?:renomei[ae](?:\s+(?:o|este|esse)\s+(?:ingresso|lote))?(?:\s+para)?|o nome (?:[ée]|passa a ser|vai ser)|(?:se\s+)?chama(?:-se)?|mud[ae] o nome para)\s+(.+)$/i;

/** O que a frase pede na aba Ingressos; `{ aviso }` quando entendeu o assunto mas falta algo; null quando não é com os ingressos. */
export function entenderNoCatalogo(frase: string, ctx: ContextoDoCatalogo): AcaoDoCatalogo | { aviso: string } | null {
  const original = frase.normalize("NFC").replace(/\s+/g, " ").trim();
  const f = normalizar(original).trim();
  if (!f) return null;
  const ingressos = ctx.ingressos.filter(i => !i.meia_de);
  const ativos = ingressos.filter(i => !i.arquivado);
  const loteEmFoco = ctx.foco?.tipo === "lote" ? ctx.lotes.find(l => l.id === ctx.foco!.id) ?? null : null;
  const ingressoEmFoco = ctx.foco?.tipo === "ingresso" ? ingressos.find(i => i.id === ctx.foco!.id) ?? null : loteEmFoco ? ingressos.find(i => i.id === loteEmFoco.ingresso_id) ?? null : null;
  if (!ctx.foco && !DE_INGRESSO.test(f)) return null;

  // O ingresso citado pelo nome ("a cortesia", "o Inteira VIP") ou pelo setor ("a da Plateia").
  const porNome = [...ativos].sort((a, b) => b.nome.length - a.nome.length).find(i => new RegExp(`\\b${normalizar(i.nome).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(f));
  const setorDito = [...ctx.setores].sort((a, b) => b.nome.length - a.nome.length).find(s => new RegExp(`\\b${normalizar(s.nome).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(f)) ?? null;
  const doSetor = setorDito ? ativos.filter(i => i.setor_id === setorDito.id) : [];
  const ingresso = ingressoEmFoco ?? porNome ?? (doSetor.length === 1 ? doSetor[0] : null) ?? (ativos.length === 1 ? ativos[0] : null);
  const lotesDo = (id: string) => ctx.lotes.filter(l => l.ingresso_id === id).sort((a, b) => a.ordem - b.ordem);
  // O lote citado ("o 2º lote", "lote 2", "o lote promocional").
  const nLote = f.match(/\b(\d+)\s*(?:o|º)?\s*lote\b|\blote\s*(\d+)\b/);
  const loteCitado = ingresso && nLote ? lotesDo(ingresso.id).find(l => normalizar(l.nome).match(/\d+/)?.[0] === (nLote[1] ?? nLote[2])) ?? null : null;
  const lote = loteEmFoco ?? loteCitado;
  const preco = lerPreco(f);
  const quantidade = quantidadeDe(f);
  const nome = original.match(NOME_DITO)?.[1]?.trim().replace(/^["“'‘]+|["”'’.!]+$/g, "") ?? null;

  // ─── Apagar ───────────────────────────────────────────────────────────────
  if (/^(?:apag\w*|exclu\w*|remov\w*|tir[ae]r?\s+(?:o|este|esse)\s+(?:lote|ingresso))\b/.test(f)) {
    if (lote && (loteEmFoco || /\blote\b/.test(f))) return { tipo: "apagar-lote", lote: lote.id };
    if (ingresso && (ctx.foco?.tipo === "ingresso" || /\bingresso\b/.test(f) || porNome)) return { tipo: "apagar-ingresso", ingresso: ingresso.id };
    return { aviso: "Diga qual: clique em Editar no ingresso ou no lote." };
  }

  // ─── Novo ingresso ────────────────────────────────────────────────────────
  const pedeIngresso = /\b(?:novo|nova|crie|cria|adicione|acrescente|ponha|mais um|outro)\b.*\bingresso\b|^ingresso\b/.test(f)
    // Começar pela categoria também cria: cortesia, gratuito, social e meia valem sozinhos; inteira, com o preço ou o setor.
    || (!ctx.foco && !nLote && !/\bpor pedido\b/.test(f) && (/^(?:\S+\s+)?(?:meia(?:-entrada)?|cortesias?|gratuito|social)\b/.test(f)
      || (/^(?:\S+\s+)?inteira\b/.test(f) && (preco !== null || Boolean(setorDito)))));
  if (pedeIngresso && ctx.foco?.tipo !== "lote") {
    const categoria = CATEGORIA.find(([re]) => re.test(f))?.[1] ?? "inteira";
    const ativosDoSetor = ctx.setores.filter(s => !s.arquivado);
    const setor = setorDito ?? (ativosDoSetor.length === 1 ? ativosDoSetor[0] : null);
    if (!setor) return { aviso: ativosDoSetor.length ? `Diga o setor: "na ${ativosDoSetor[0].nome}".` : "O espaço das sessões não tem setor. Crie em Espaços." };
    if (preco === null && !semPreco(categoria)) return { aviso: "Diga o preço: \"R$ 50\"." };
    const chamado = original.match(/\b(?:chamado|com o nome(?: de)?|nome)\s+["“]?([^,"”]+)/i)?.[1]?.trim();
    const limite = f.match(/\b(\d{1,2})\s*(?:ingressos\s*)?por pedido\b/);
    return {
      tipo: "novo-ingresso", setor: setor.id, categoria, nome: chamado || NOME_PADRAO[categoria] || "Ingresso",
      preco: semPreco(categoria) ? 0 : preco, quantidade, meia: podeTerMeia(categoria) && /\b(?:com|e|mais)\s+meia\b/.test(f) && !/\bsem meia\b/.test(f), limite: limite ? Number(limite[1]) : null,
    };
  }

  // ─── O ingresso ───────────────────────────────────────────────────────────
  if (!lote || ctx.foco?.tipo !== "lote") {
    const alvo = ingresso;
    const meia = /\bsem meia\b|\b(?:tir[ae]|remov\w*|desligu?e)\s+a meia\b/.test(f) ? false : /\b(?:com|ofere[cç]a|ponha|ligu?e|tenha)\s+(?:a\s+)?meia\b/.test(f) ? true : undefined;
    const limite = f.match(/\b(\d{1,2})\s*(?:ingressos?\s*)?por (?:pedido|compra|pessoa|cpf)\b/);
    const publico = /\b(?:escond\w*|ocult\w*|tir[ae] do publico|nao aparec\w*|so para a producao)\b/.test(f) ? false : /\b(?:aparec\w*|mostr\w*|mostr[ae] ao publico|volt\w* ao publico)\b/.test(f) ? true : undefined;
    const outroSetor = /\b(?:mud[ae]|pass[ae]|mov[ae]|troc[ae])\b.*\bsetor\b|\bpara (?:a|o) setor\b/.test(f) && setorDito ? setorDito.id : undefined;
    const renomear = ctx.foco?.tipo === "ingresso" ? nome : null;
    if (meia !== undefined || limite || publico !== undefined || outroSetor || renomear) {
      if (!alvo) return { aviso: "Diga qual ingresso: clique em Editar nele." };
      if (meia !== undefined && !podeTerMeia(alvo.categoria)) return { aviso: "Só inteira tem meia-entrada." };
      return {
        tipo: "mudar-ingresso", ingresso: alvo.id,
        ...(renomear ? { nome: renomear.slice(0, 120) } : {}), ...(limite ? { limite: Number(limite[1]) } : {}), ...(publico !== undefined ? { publico } : {}),
        ...(outroSetor ? { setor: outroSetor } : {}), ...(meia !== undefined ? { meia } : {}),
      };
    }
  }

  // ─── Lotes ────────────────────────────────────────────────────────────────
  const inicio = momentoDe(f.match(/\b(?:a partir d[eoa]s?|abr[ea]\w*|comec\w*|desde|vend[ae] desde)\b[^,;]*/)?.[0], ctx.hoje);
  const fim = momentoDe(f.match(/\b(?:ate|termin\w*|fech\w*|encerr\w*)\b[^,;]*/)?.[0], ctx.hoje);
  const semPeriodo = /\bsem (?:periodo|data|prazo)\b/.test(f);

  const pedeLote = /\b(?:novo|mais um|outro|proximo|crie|cria|adicione|ponha)\s+(?:o\s+)?(?:\d+\s*(?:o|º)?\s*)?lote\b/.test(f) || (!loteEmFoco && /^(?:\d+\s*(?:o|º)?\s*)?lote\b/.test(f) && !loteCitado);
  if (pedeLote) {
    if (!ingresso) return { aviso: "Diga de qual ingresso: clique em + Lote nele." };
    const anteriores = lotesDo(ingresso.id);
    if (preco === null && !semPreco(ingresso.categoria) && anteriores.length === 0) return { aviso: "Diga o preço: \"R$ 60\"." };
    const chamado = original.match(/\b(?:chamado|com o nome(?: de)?)\s+["“]?([^,"”]+)/i)?.[1]?.trim() ?? null;
    return { tipo: "novo-lote", ingresso: ingresso.id, nome: chamado, preco, quantidade, inicio, fim };
  }

  // O lote em foco; sem foco, um preço ou uma quantidade valem para o lote da vez do ingresso citado.
  const alvo = lote ?? (ingresso && (preco !== null || quantidade !== null) ? loteDaVez(lotesDo(ingresso.id)) ?? lotesDo(ingresso.id)[0] ?? null : null);
  if (alvo) {
    // "R$ 70 na de sábado": o preço só naquela sessão; "tire o preço de sábado": a sessão volta ao preço do lote.
    const naSessao = f.match(/\b(?:na|no|para a|para o|da|do|de)\s+(?:sessao\s+)?(?:de\s+)?((?:dia\s+)?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira)?)\b/);
    const diaDaSessao = naSessao ? lerDatas(naSessao[1], ctx.hoje)[0] ?? null : null;
    if (diaDaSessao && /\b(?:tir[ae]|sem|volt\w*)\b.*\bpreco\b|\bpreco do lote\b/.test(f)) return { tipo: "preco-da-sessao", lote: alvo.id, dia: diaDaSessao, preco: null };
    if (diaDaSessao && preco !== null && !fim && !inicio) return { tipo: "preco-da-sessao", lote: alvo.id, dia: diaDaSessao, preco };
    const renomear = loteEmFoco ? nome : null;
    const mudou = {
      ...(renomear ? { nome: renomear.slice(0, 60) } : {}), ...(preco !== null ? { preco } : {}), ...(quantidade !== null ? { quantidade } : {}),
      ...(semPeriodo ? { inicio: null, fim: null } : {}), ...(inicio ? { inicio } : {}), ...(fim ? { fim } : {}),
    };
    if (Object.keys(mudou).length) return { tipo: "mudar-lote", lote: alvo.id, ...mudou };
  }
  return ctx.foco ? { aviso: ctx.foco.tipo === "lote" ? "Não entendi. Ex.: R$ 60, 150 por sessão, até 20/12" : "Não entendi. Ex.: com meia, até 4 por pedido, Lote 2 R$ 60" } : null;
}

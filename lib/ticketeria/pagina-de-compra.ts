// A página de compra em blocos (18/12/2026): o que o comprador vê em /comprar/{sessao} além do cabeçalho do evento, na ordem que a
// pessoa quer. A IA monta e ajusta pelo chat da página do evento ("põe um aviso de que não entra comida"), a pessoa confere na hora.
// Fica em `ticketeria_eventos.pagina_compra` (jsonb, nula = a página de sempre: só os ingressos). Só lógica, sem banco e sem imports
// de servidor: roda na página do comprador, na rota que grava e nos testes (tests/ticketeria-pagina-de-compra.test.ts).
//
// O bloco "ingressos" marca ONDE a lista de ingressos entra; existe sempre, uma vez só (sem ele, a compra não teria o que vender).

import { lerUrlHttps, lerVideo } from "@/lib/ticketeria/site";

export const TIPOS_DA_COMPRA = ["ingressos", "aviso", "texto", "imagem", "video", "mapa", "faq"] as const;
export type TipoDaCompra = (typeof TIPOS_DA_COMPRA)[number];

export type PerguntaDaCompra = { pergunta: string; resposta: string };

export type BlocoDaCompra =
  | { tipo: "ingressos" }
  /** Uma frase em destaque logo acima ou abaixo dos ingressos (classificação, o que não entra, horário de chegada). */
  | { tipo: "aviso"; texto: string }
  | { tipo: "texto"; titulo: string; texto: string }
  | { tipo: "imagem"; url: string; alt: string }
  | { tipo: "video"; provedor: "youtube" | "vimeo"; id: string }
  | { tipo: "mapa"; endereco: string }
  | { tipo: "faq"; titulo: string; itens: PerguntaDaCompra[] };

export const MAX_BLOCOS_DA_COMPRA = 20;
const MAX_TEXTO = 1200;
const MAX_CURTO = 160;
const MAX_PERGUNTAS = 12;

export const ROTULO_DA_COMPRA: Record<TipoDaCompra, string> = {
  ingressos: "Ingressos", aviso: "Aviso", texto: "Texto", imagem: "Foto", video: "Vídeo", mapa: "Mapa", faq: "Perguntas frequentes",
};

export const PAGINA_PADRAO: readonly BlocoDaCompra[] = [{ tipo: "ingressos" }];

const texto = (valor: unknown, max: number) => (typeof valor === "string" ? valor.trim().slice(0, max) : "");

/** Um bloco lido de JSON (do banco ou da IA); null se não serve. */
export function lerBlocoDaCompra(entrada: unknown): BlocoDaCompra | null {
  if (!entrada || typeof entrada !== "object") return null;
  const e = entrada as Record<string, unknown>;
  switch (e.tipo) {
    case "ingressos":
      return { tipo: "ingressos" };
    case "aviso": {
      const t = texto(e.texto, MAX_CURTO * 2);
      return t ? { tipo: "aviso", texto: t } : null;
    }
    case "texto": {
      const t = texto(e.texto, MAX_TEXTO);
      return t ? { tipo: "texto", titulo: texto(e.titulo, MAX_CURTO), texto: t } : null;
    }
    case "imagem": {
      const url = lerUrlHttps(e.url);
      return url.ok ? { tipo: "imagem", url: url.url, alt: texto(e.alt, MAX_CURTO) } : null;
    }
    case "video": {
      const v = lerVideo(typeof e.url === "string" ? e.url : typeof e.provedor === "string" && typeof e.id === "string" ? `${e.provedor}:${e.id}` : "");
      return v ? { tipo: "video", ...v } : null;
    }
    case "mapa": {
      const endereco = texto(e.endereco, MAX_CURTO * 2);
      return endereco ? { tipo: "mapa", endereco } : null;
    }
    case "faq": {
      const itens = (Array.isArray(e.itens) ? e.itens : [])
        .map(i => (i && typeof i === "object" ? { pergunta: texto((i as Record<string, unknown>).pergunta, MAX_CURTO), resposta: texto((i as Record<string, unknown>).resposta, MAX_TEXTO) } : null))
        .filter((i): i is PerguntaDaCompra => Boolean(i && i.pergunta && i.resposta))
        .slice(0, MAX_PERGUNTAS);
      return itens.length ? { tipo: "faq", titulo: texto(e.titulo, MAX_CURTO), itens } : null;
    }
    default:
      return null;
  }
}

/**
 * Os blocos da página: só os que servem, até o limite, com UM bloco de ingressos (o primeiro que aparecer; sem nenhum, vai no fim).
 * Nulo, vazio ou ilegível = a página de sempre.
 */
export function lerPaginaDeCompra(json: unknown): BlocoDaCompra[] {
  if (!Array.isArray(json)) return [...PAGINA_PADRAO];
  const blocos: BlocoDaCompra[] = [];
  let temIngressos = false;
  for (const bruto of json) {
    const b = lerBlocoDaCompra(bruto);
    if (!b) continue;
    if (b.tipo === "ingressos") { if (temIngressos) continue; temIngressos = true; }
    blocos.push(b);
  }
  if (!temIngressos) blocos.push({ tipo: "ingressos" });
  // Passou do limite: corta os extras, mas nunca o bloco de ingressos.
  while (blocos.length > MAX_BLOCOS_DA_COMPRA) {
    const extra = blocos.findLastIndex(b => b.tipo !== "ingressos");
    blocos.splice(extra, 1);
  }
  return blocos;
}

/** A página é a de sempre (nada além dos ingressos)? */
export const ehPaginaPadrao = (blocos: readonly BlocoDaCompra[]) => blocos.length === 1 && blocos[0].tipo === "ingressos";

/** Os blocos antes e depois da lista de ingressos (a página do comprador desenha um, a lista, o outro). */
export function partesDaPagina(blocos: readonly BlocoDaCompra[]): { antes: BlocoDaCompra[]; depois: BlocoDaCompra[] } {
  const i = blocos.findIndex(b => b.tipo === "ingressos");
  if (i < 0) return { antes: [...blocos], depois: [] };
  return { antes: blocos.slice(0, i), depois: blocos.slice(i + 1) };
}

/** A página numa linha, para o chat: "Aviso, Ingressos, Mapa e Perguntas frequentes". */
export function resumoDaPagina(blocos: readonly BlocoDaCompra[]): string {
  const nomes = blocos.map(b => ROTULO_DA_COMPRA[b.tipo]);
  return nomes.length <= 1 ? nomes.join("") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/** A frase fala da página de compra? (o chat do evento manda para a IA da página em vez de procurar sessão ou ingresso) */
export const DA_PAGINA_DE_COMPRA = /\b(?:pagina\s+de\s+(?:compra|venda)|checkout|(?:monta|arruma|melhora|organiza)\w*\s+a\s+pagina|(?:poe|coloca|bota|adiciona|inclui|tira|remove)\w*\s+(?:um\s+|o\s+|a\s+|uma\s+)?(?:aviso|mapa|video|foto|imagem|faq|perguntas?\s+frequentes?)|\bfaq\b|perguntas\s+frequentes)/;

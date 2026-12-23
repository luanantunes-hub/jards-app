// O teto de IA do mês (Luan, 23/12/2026): a casa não gasta com IA mais do que paga. No plano de R$ 92,80 o teto é R$ 92,80 no mês; quem chega nele vê que os tokens
// acabaram e pode passar para o plano de R$ 160. Só contas, sem banco nem tela: quem guarda e bloqueia é lib/ticketeria/gasto-da-ia.ts.
// O teto é da CASA (a organização que assina), somando toda a equipe: a Ticketeria não cobra por pessoa. O mês é o do calendário, em Brasília.

import { PRECO_TICKETERIA_MAIS_MENSAL, PRECO_TICKETERIA_MENSAL } from "@/supabase/functions/_shared/cobranca-modulo";

export type PlanoDaTicketeria = "base" | "mais";
/** Quanto a casa paga por mês e quanto pode gastar com IA no mês, em reais. Para mudar o teto sem mudar o preço, é aqui. */
export const PLANOS: Record<PlanoDaTicketeria, { preco: number; teto: number }> = {
  base: { preco: PRECO_TICKETERIA_MENSAL, teto: PRECO_TICKETERIA_MENSAL },
  mais: { preco: PRECO_TICKETERIA_MAIS_MENSAL, teto: PRECO_TICKETERIA_MAIS_MENSAL },
};

/** Reais por dólar na conta do gasto: a cotação de 23/12/2026 (R$ 5,66) com folga para o IOF e a variação. */
export const REAIS_POR_DOLAR = 6.3;
/** Dólares por milhão de tokens. Modelo que não está aqui conta pelo mais caro, para nunca faltar na soma. */
const PRECOS: Record<string, { entrada: number; saida: number }> = {
  "claude-haiku-5-5": { entrada: 0.1, saida: 0.5 },
  "claude-sonnet-5": { entrada: 2, saida: 10 },
  "claude-sonnet-5-5": { entrada: 2, saida: 10 },
  "claude-sonnet-5-6": { entrada: 2, saida: 10 },
};
const PRECO_DESCONHECIDO = { entrada: 10, saida: 50 };
const PRECO_DA_BUSCA = 0.01;

/** O que se separa antes de cada chamada (em dólares), para duas ao mesmo tempo não passarem do teto juntas. Acima do maior custo medido. */
export const RESERVA_EM_DOLARES = { leitura: 0.06, conversa: 0.3 } as const;
export type TipoDeUso = keyof typeof RESERVA_EM_DOLARES;

export type UsoDaIA = {
  input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
};

/** O custo de uma chamada em reais, pelo que a Anthropic devolveu. Guardar no cache custa 25% a mais que ler; reler custa 10% (contado como entrada cheia no Haiku, por folga). */
export function custoEmReais(modelo: string, uso: UsoDaIA, dolar = REAIS_POR_DOLAR): number {
  const p = PRECOS[modelo.replace(/-\d{8}$/, "")] ?? PRECO_DESCONHECIDO;
  const releitura = modelo.startsWith("claude-sonnet") ? 0.1 : 1;
  const dolares = (uso.input_tokens * p.entrada + (uso.cache_creation_input_tokens ?? 0) * p.entrada * 1.25 + (uso.cache_read_input_tokens ?? 0) * p.entrada * releitura + uso.output_tokens * p.saida) / 1_000_000
    + (uso.server_tool_use?.web_search_requests ?? 0) * PRECO_DA_BUSCA;
  return dolares * dolar;
}

const emBrasilia = (agora: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(agora);
/** O primeiro dia do mês da conta: "2026-12-01". */
export const mesDoTeto = (agora: Date = new Date()) => `${emBrasilia(agora).slice(0, 7)}-01`;

/** "dezembro" e o dia em que a IA volta: "1º de janeiro". */
export function datasDoTeto(agora: Date = new Date()): { mes: string; volta: string } {
  const [ano, mes] = mesDoTeto(agora).split("-").map(Number);
  const nome = (m: number) => new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(ano, m, 15)));
  return { mes: nome(mes - 1), volta: `1º de ${nome(mes)}` };
}

/** Quanto do teto já foi, de 0 a 100: 100 só quando acabou mesmo. */
export function porcentagemUsada(gasto: number, teto: number): number {
  if (teto <= 0) return 100;
  return gasto >= teto ? 100 : Math.max(0, Math.min(99, Math.round((gasto / teto) * 100)));
}

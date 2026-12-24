// O teto de IA do mês (Luan, 23/12/2026): a casa não gasta com IA mais do que paga. No plano de R$ 92,80 o teto é R$ 92,80 no mês; quem chega nele vê que os tokens
// acabaram e pode passar para o plano de R$ 160. Só contas, sem banco nem tela: quem guarda e bloqueia é lib/ticketeria/gasto-da-ia.ts.
// Dentro do mês há mais dois limites (Luan, 23/12/2026): por janela de 6 horas, que começa na primeira pergunta, e por semana, que começa na segunda-feira.
// O teto é da CASA (a organização que assina), somando toda a equipe: a Ticketeria não cobra por pessoa. O mês é o do calendário, em Brasília.

import { PRECO_TICKETERIA_MAIS_MENSAL, PRECO_TICKETERIA_MENSAL } from "@/supabase/functions/_shared/cobranca-modulo";

export type PlanoDaTicketeria = "base" | "mais";
/** Quanto a casa paga por mês e quanto pode gastar com IA no mês, em reais. Para mudar o teto sem mudar o preço, é aqui. */
export const PLANOS: Record<PlanoDaTicketeria, { preco: number; teto: number }> = {
  base: { preco: PRECO_TICKETERIA_MENSAL, teto: PRECO_TICKETERIA_MENSAL },
  mais: { preco: PRECO_TICKETERIA_MAIS_MENSAL, teto: PRECO_TICKETERIA_MAIS_MENSAL },
};

/** Os três limites, do mais curto ao mais longo. A IA é apoio, não produto à venda (Luan, 23/12/2026): a janela (25% do mês) e a semana
    (50%) são folgadas, só evitam que um dia fora do comum gaste o mês, e quem chega nelas espera a hora. Plano maior só se oferece quando o MÊS acaba. */
export type QualLimite = "janela" | "semana" | "mes";
export const JANELA_HORAS = 6;
const PARTE: Record<QualLimite, number> = { janela: 0.25, semana: 0.5, mes: 1 };
export const limiteEmReais = (plano: PlanoDaTicketeria, qual: QualLimite) => Math.round(PLANOS[plano].teto * PARTE[qual] * 100) / 100;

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
export const RESERVA_EM_DOLARES = { leitura: 0.06, cartaz: 0.15, conversa: 0.3 } as const;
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

/** A segunda-feira da semana da conta: "2026-12-21". */
export function semanaDoTeto(agora: Date = new Date()): string {
  const dia = new Date(`${emBrasilia(agora)}T00:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() - ((dia.getUTCDay() + 6) % 7));
  return dia.toISOString().slice(0, 10);
}

const nomeDoMes = (dia: string) => new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(`${dia}T00:00:00Z`));
const diaPorExtenso = (dia: string) => `${dia.endsWith("-01") ? "1º" : Number(dia.slice(8))} de ${nomeDoMes(dia)}`;

/** "às 18h40", "à 1h", "amanhã às 5h": o minuto arredonda para cima, para a hora dita já valer. */
function horaDaVolta(volta: Date, agora: Date): string {
  const certa = new Date(Math.ceil(volta.getTime() / 60_000) * 60_000);
  const [h, m] = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(certa).split(":").map(Number);
  return `${emBrasilia(certa) === emBrasilia(agora) ? "" : "amanhã "}${h < 2 ? "à" : "às"} ${h}h${m ? String(m).padStart(2, "0") : ""}`;
}

/** O que o banco guarda da casa, em reais. A janela vencida ou a semana passada contam como zero. */
export type GastosDaCasa = { mes: number; semana: { inicio: string | null; gasto: number }; janela: { inicio: string | null; gasto: number } };
/** Um limite para a tela. `volta` completa a frase "Eles voltam …"; vazio na janela que ainda não começou. */
export type Limite = { qual: QualLimite; nome: string; usado: number; volta: string };

/** Os três limites da casa e qual deles segura a IA agora: entre os que acabaram, o que demora mais a voltar. */
export function situacaoDosLimites(gastos: GastosDaCasa, plano: PlanoDaTicketeria, agora: Date = new Date()): { limites: Limite[]; acabou: QualLimite | null } {
  const semana = semanaDoTeto(agora), mes = mesDoTeto(agora);
  const proximaSemana = new Date(Date.parse(`${semana}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
  const proximoMes = mesDoTeto(new Date(Date.parse(`${mes}T12:00:00Z`) + 32 * 86_400_000));
  const fimDaJanela = gastos.janela.inicio ? new Date(Date.parse(gastos.janela.inicio) + JANELA_HORAS * 3_600_000) : null;
  const naJanela = fimDaJanela && fimDaJanela > agora ? fimDaJanela : null;
  const gasto = { janela: naJanela ? gastos.janela.gasto : 0, semana: gastos.semana.inicio === semana ? gastos.semana.gasto : 0, mes: gastos.mes };
  const teto = (q: QualLimite) => limiteEmReais(plano, q);
  // No mês, o que sobra precisa caber numa resposta (o banco recusa antes de passar do teto).
  const acabou = {
    janela: gasto.janela >= teto("janela"), semana: gasto.semana >= teto("semana"),
    mes: gasto.mes + RESERVA_EM_DOLARES.conversa * REAIS_POR_DOLAR > teto("mes"),
  };
  const usado = (q: QualLimite) => (acabou[q] ? 100 : porcentagemUsada(gasto[q], teto(q)));
  const limites: Limite[] = [
    { qual: "janela", nome: `Janela de ${JANELA_HORAS} horas`, usado: usado("janela"), volta: naJanela ? horaDaVolta(naJanela, agora) : "" },
    { qual: "semana", nome: "Esta semana", usado: usado("semana"), volta: `na segunda, ${diaPorExtenso(proximaSemana)}` },
    { qual: "mes", nome: nomeDoMes(mes).replace(/^./, l => l.toUpperCase()), usado: usado("mes"), volta: `em ${diaPorExtenso(proximoMes)}` },
  ];
  const segura = acabou.mes && (!acabou.semana || proximoMes >= proximaSemana) ? "mes" : acabou.semana ? "semana" : acabou.janela ? "janela" : null;
  return { limites, acabou: segura };
}

/** Quanto do teto já foi, de 0 a 100: 100 só quando acabou mesmo. */
export function porcentagemUsada(gasto: number, teto: number): number {
  if (teto <= 0) return 100;
  return gasto >= teto ? 100 : Math.max(0, Math.min(99, Math.round((gasto / teto) * 100)));
}

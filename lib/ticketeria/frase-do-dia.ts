// A frase do dia no Início da Ticketeria (Luan, 18/12/2026): uma carta das Estratégias Oblíquas (Brian Eno e Peter Schmidt) por dia,
// a mesma o dia todo para todo mundo, sem as cartas negativas. Testes: tests/ticketeria-frase-do-dia.test.ts.

import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { normalizar } from "@/lib/ticketeria/assistente";

/** As cartas que desanimam, mandam destruir ou ceder ao pior: ficam fora do Início (continuam na tela de entrada). */
export const CARTAS_NEGATIVAS: readonly string[] = [
  "Alguém iria querer isso?",
  "Ceda ao seu pior impulso",
  "Desapegue-se do desejo",
  "Destrua — nada, a coisa mais importante",
  "Ecos fantasmas",
  "Em direção ao insignificante",
  "Enfatize as falhas",
  "Examine de perto os detalhes mais constrangedores e amplifique-os",
  "Faça algo entediante",
  "Não faça nada pelo maior tempo possível",
  "Peça às pessoas que contrariem seu próprio bom senso",
  "Pontes — construa, queime",
  "Que erros você cometeu da última vez?",
  "Recorra a pessoas sem qualificação",
  "Resista abertamente à mudança",
  "Saia. Feche a porta.",
  "Tape a boca",
  "Use uma cor inaceitável",
];
const NEGATIVAS = new Set(CARTAS_NEGATIVAS.map(c => normalizar(c).trim()));

/** A carta do dia: tira as negativas, ordena (a ordem não depende do banco) e escolhe pelo número do dia em Brasília. */
export function fraseDoDia(cartas: readonly string[], hoje: string = hojeEmBrasilia()): string {
  const boas = [...new Set(cartas.map(c => c.trim()).filter(c => c && !NEGATIVAS.has(normalizar(c).trim())))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  if (!boas.length) return "";
  const dia = Math.floor(Date.parse(`${hoje}T12:00:00Z`) / 86_400_000);
  // Um passo primo que não divide o total embaralha a sequência (dias seguidos não caem em cartas vizinhas na ordem alfabética) e
  // passa por todas as cartas antes de repetir.
  const passo = [37, 41, 43, 47, 53].find(p => boas.length % p !== 0) ?? 1;
  return boas[(dia * passo) % boas.length];
}

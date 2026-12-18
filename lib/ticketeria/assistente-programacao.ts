// O chat da Programação (pedido do dono, 18/12/2026): a página gira em torno dele e toda resposta é uma tela. A frase faz uma de duas
// coisas: IR a uma tela (Eventos, Espaços, Vendas por dia, ou um evento/espaço em foco) ou CRIAR/MUDAR algo (e aí mostra a tela onde
// a mudança aparece). Este arquivo decide, sem custo, quem entende a frase: a tela pedida, os eventos (lib/ticketeria/assistente.ts)
// ou os espaços (lib/ticketeria/assistente-espacos.ts). Sem atalho, a rota pergunta à IA. Testes: tests/ticketeria-assistente.test.ts.

import { acharIntencao, normalizar, type EventoDoAssistente, type Intencao } from "@/lib/ticketeria/assistente";
import { acharIntencaoDeEspaco, type EspacoDoAssistente, type IntencaoDeEspaco } from "@/lib/ticketeria/assistente-espacos";

export const TELAS = ["eventos", "espacos", "vendas"] as const;
export type Tela = (typeof TELAS)[number];
export const ROTULO_DA_TELA: Record<Tela, string> = { eventos: "Eventos", espacos: "Espaços", vendas: "Vendas por dia" };
export const lerTela = (bruto: string | null | undefined): Tela => (TELAS as readonly string[]).includes(bruto ?? "") ? (bruto as Tela) : "eventos";

export type Pedido = { alvo: "tela"; tela: Tela } | { alvo: "eventos"; intencao: Intencao } | { alvo: "espacos"; intencao: IntencaoDeEspaco };

const NOMES_DAS_TELAS: [RegExp, Tela][] = [
  [/^(eventos?|programacao|espetaculos?|shows?|pecas?|agenda)$/, "eventos"],
  [/^(espacos?|locais|salas|teatros|casas)$/, "espacos"],
  [/^(vendas( por dia)?|como (cada dia )?vende.*|grafico( de vendas)?|previsao( de vendas)?|dias? que mais vende.*)$/, "vendas"],
];

/** A tela que a frase pede, quando a frase é só o nome dela ("espaços", "ver os eventos", "vendas por dia"). */
export function acharTela(frase: string): Tela | null {
  const f = normalizar(frase).replace(/[?!.]+$/, "").trim()
    .replace(/^(me )?(ver|veja|mostra|mostrar|mostre|abre|abrir|abra|ir para|ir pra|vai para|vai pra|quero ver|lista|listar)\s+/, "")
    .replace(/^(todos os|todas as|os|as|o|a|meus|minhas)\s+/, "");
  return NOMES_DAS_TELAS.find(([nome]) => nome.test(f))?.[1] ?? null;
}

// Palavras que levam a frase primeiro aos espaços; sem elas, os eventos vêm antes ("sessão de Hamlet no Teatro X" é de evento).
const DE_ESPACO = /\b(espacos?|locais|local|setor(es)?|salas?|lugares|arquivad\w*)\b|^(criar?|crie|cadastrar?|cadastre|adicionar?|adicione|novo|nova)\s+(o |um |uma )?(novo |nova )?(teatro|casa)\b/;

/** Quem entende a frase: a tela, os eventos ou os espaços. Null quando ninguém entende (aí vai à IA). */
export function acharPedido(frase: string, eventos: readonly EventoDoAssistente[], espacos: readonly EspacoDoAssistente[], hoje: string): Pedido | null {
  const tela = acharTela(frase);
  if (tela) return { alvo: "tela", tela };
  const deEvento = () => { const i = acharIntencao(frase, eventos, hoje); return i ? ({ alvo: "eventos", intencao: i } as const) : null; };
  const deEspaco = () => { const i = acharIntencaoDeEspaco(frase, espacos); return i ? ({ alvo: "espacos", intencao: i } as const) : null; };
  return DE_ESPACO.test(normalizar(frase)) ? deEspaco() ?? deEvento() : deEvento() ?? deEspaco();
}

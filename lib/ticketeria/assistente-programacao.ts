// O chat da Programação (pedido do dono, 18/12/2026): a página gira em torno dele e toda resposta é uma tela. A frase faz uma de duas
// coisas: IR a uma tela (Eventos, Espaços, ou um evento/espaço em foco; as vendas por dia levam ao Início) ou CRIAR/MUDAR algo (e aí mostra a tela onde
// a mudança aparece). Este arquivo decide, sem custo, quem entende a frase: a tela pedida, os eventos (lib/ticketeria/assistente.ts)
// ou os espaços (lib/ticketeria/assistente-espacos.ts). Sem atalho, a rota pergunta à IA. Testes: tests/ticketeria-assistente.test.ts.

import { acharEvento, acharIntencao, normalizar, type EventoDoAssistente, type Intencao } from "@/lib/ticketeria/assistente";
import { acharIntencaoDeEspaco, lerColunasDoEspaco, type EspacoDoAssistente, type IntencaoDeEspaco } from "@/lib/ticketeria/assistente-espacos";

export const TELAS = ["eventos", "espacos"] as const;
export type Tela = (typeof TELAS)[number];
export const ROTULO_DA_TELA: Record<Tela, string> = { eventos: "Eventos", espacos: "Espaços" };
export const lerTela = (bruto: string | null | undefined): Tela => (TELAS as readonly string[]).includes(bruto ?? "") ? (bruto as Tela) : "eventos";
/** Aonde o chat pode levar: as telas da Programação ou as vendas por dia, que moram no Início (a visualização "Quando compram"). */
export const DESTINOS = [...TELAS, "vendas"] as const;
export type Destino = (typeof DESTINOS)[number];

export type Pedido = { alvo: "tela"; tela: Destino } | { alvo: "eventos"; intencao: Intencao } | { alvo: "espacos"; intencao: IntencaoDeEspaco };

const NOMES_DAS_TELAS: [RegExp, Destino][] = [
  [/^(eventos?|programacao|espetaculos?|shows?|pecas?|agenda)$/, "eventos"],
  [/^(espacos?|locais|salas|teatros|casas)$/, "espacos"],
  [/^(vendas( por dia)?|como (cada dia )?vende.*|grafico( de vendas)?|previsao( de vendas)?|dias? que mais vende.*)$/, "vendas"],
];

/** A tela que a frase pede, quando a frase é só o nome dela ("espaços", "ver os eventos", "vendas por dia"). */
export function acharTela(frase: string): Destino | null {
  const f = normalizar(frase).replace(/[?!.]+$/, "").trim()
    .replace(/^(me )?(ver|veja|mostra|mostrar|mostre|abre|abrir|abra|ir para|ir pra|vai para|vai pra|quero ver|lista|listar)\s+/, "")
    .replace(/^(todos os|todas as|os|as|o|a|meus|minhas)\s+/, "");
  return NOMES_DAS_TELAS.find(([nome]) => nome.test(f))?.[1] ?? null;
}

// Palavras que levam a frase primeiro aos espaços; sem elas, os eventos vêm antes ("sessão de Hamlet no Teatro X" é de evento).
const DE_ESPACO = /\b(espacos?|locais|local|setor(es)?|salas?|lugares|arquivad\w*)\b|^(criar?|crie|cadastrar?|cadastre|adicionar?|adicione|novo|nova)\s+(o |um |uma )?(novo |nova )?(teatro|casa)\b/;

/** Quem entende a frase: a tela, os eventos ou os espaços. Null quando ninguém entende (aí vai à IA). */
export function acharPedido(frase: string, eventos: readonly EventoDoAssistente[], espacos: readonly EspacoDoAssistente[], hoje: string, aberta: Tela = "eventos", /** O espaço em que o chat está (lápis da lista). */ focoDoEspaco: string | null = null): Pedido | null {
  const tela = acharTela(frase);
  if (tela) return { alvo: "tela", tela };
  // Colunas são da tela aberta ("mostra quantas sessões" nos Espaços conta as sessões de cada espaço).
  const f = normalizar(frase).trim();
  const colunasDoEspaco = () => { const c = lerColunasDoEspaco(f, Boolean(acharEvento(f, espacos))); return c ? ({ alvo: "espacos", intencao: { acao: "colunas", colunas: c } } as const) : null; };
  if (aberta === "espacos") { const c = colunasDoEspaco(); if (c) return c; }
  const deEvento = () => { const i = acharIntencao(frase, eventos, hoje); return i ? ({ alvo: "eventos", intencao: i } as const) : null; };
  const deEspaco = () => { const i = acharIntencaoDeEspaco(frase, espacos, focoDoEspaco); return i ? ({ alvo: "espacos", intencao: i } as const) : null; };
  // Na tela de Espaços (ou com um espaço em foco), o pedido é primeiro dos espaços ("arquive", "fica em Curitiba").
  return (DE_ESPACO.test(f) || aberta === "espacos" || focoDoEspaco ? deEspaco() ?? deEvento() : deEvento() ?? deEspaco()) ?? colunasDoEspaco();
}

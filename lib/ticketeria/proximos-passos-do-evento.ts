// Os próximos passos da página do evento (padrão "Follow-up" do shapeof.ai, pedido do dono em 18/12/2026): depois de criar o evento
// ou de qualquer mudança feita pelo chat, até 3 sugestões ancoradas no que falta AGORA a este evento, com o motivo à frente ("Ainda
// sem ingresso.") e sempre uma saída para outro assunto ("Criar outro evento"). Sem rede nem banco: só lê o estado.
//
// Cada sugestão é de um de três jeitos: `frase` vai direto ao chat, como se a pessoa tivesse escrito (só para o que tem "Desfazer"
// e não inventa dado, como publicar); `dica` só põe um exemplo no campo e o foco nele (quando falta algo que só a pessoa sabe:
// dia, hora, preço); `href` leva a outra tela.

import type { SituacaoDoEvento } from "@/lib/ticketeria/estados";

export type ProximoPasso = { rotulo: string; frase?: string; dica?: string; href?: string };
export type ProximosPassos = { motivo: string; opcoes: ProximoPasso[] };

const OUTRO_EVENTO: ProximoPasso = { rotulo: "Criar outro evento", href: "/ingressos/eventos?novo=1" };

export function proximosPassosDoEvento(e: {
  situacao: SituacaoDoEvento; sessoesAtivas: number; ingressos: number; setores: readonly string[];
}): ProximosPassos | null {
  if (e.situacao === "cancelado") return null;
  const umSetor = e.setores.length === 1 ? "" : e.setores[0] ? ` na ${e.setores[0]}` : "";
  if (e.sessoesAtivas === 0) return { motivo: "Ainda sem sessão.", opcoes: [{ rotulo: "Pôr uma sessão", dica: "Sessão sábado às 20h" }, OUTRO_EVENTO] };
  if (e.ingressos === 0) return { motivo: "Ainda sem ingresso.", opcoes: [{ rotulo: "Criar o ingresso", dica: `Ingresso inteira${umSetor}, R$ 50, com meia` }, { rotulo: "Pôr outra sessão", dica: "Sessão domingo às 18h" }, OUTRO_EVENTO] };
  if (e.situacao === "rascunho") return { motivo: "Tudo pronto para vender.", opcoes: [{ rotulo: "Abrir as vendas", frase: "publique" }, { rotulo: "Pôr outra sessão", dica: "Sessão domingo às 18h" }, OUTRO_EVENTO] };
  return { motivo: "À venda.", opcoes: [{ rotulo: "Ver as vendas", href: "/ingressos?v=vendas" }, { rotulo: "Pôr outra sessão", dica: "Sessão domingo às 18h" }, OUTRO_EVENTO] };
}

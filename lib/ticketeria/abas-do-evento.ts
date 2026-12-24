// As subabas da página do evento (Ticketeria > Programação > um evento): Sessões, Ingressos, Página de compra, Divulgar, Porta e Precificação. Só lógica, sem banco e sem imports de servidor: roda na tela e nos testes
// (tests/ticketeria-abas-do-evento.test.ts). A aba aberta vive no endereço (#ingressos), como nas abas da temporada, para recarregar ou mandar o link e cair no mesmo lugar.

export type AbaDoEvento = "sessoes" | "ingressos" | "compra" | "divulgar" | "porta" | "precificacao";

const TODAS: readonly { id: AbaDoEvento; rotulo: string }[] = [
  { id: "sessoes", rotulo: "Sessões" },
  { id: "ingressos", rotulo: "Ingressos" },
  { id: "compra", rotulo: "Página de compra" },
  { id: "divulgar", rotulo: "Divulgar" },
  { id: "porta", rotulo: "Porta" },
  { id: "precificacao", rotulo: "Precificação" },
];

/** As abas que a pessoa vê: a Precificação (leitura de vendas e preço dinâmico) e o Divulgar (que usa a IA da casa) são só de quem edita a Ticketeria. */
export function abasDoEvento(podeEditar: boolean): readonly { id: AbaDoEvento; rotulo: string }[] {
  return podeEditar ? TODAS : TODAS.filter(aba => aba.id !== "precificacao" && aba.id !== "divulgar");
}

/** A aba pedida no endereço (`#ingressos`); o que não existe, ou que a pessoa não pode ver, cai em Sessões. */
export function abaDoEndereco(hash: string, podeEditar: boolean): AbaDoEvento {
  const pedida = hash.replace(/^#/, "");
  return abasDoEvento(podeEditar).find(aba => aba.id === pedida)?.id ?? "sessoes";
}

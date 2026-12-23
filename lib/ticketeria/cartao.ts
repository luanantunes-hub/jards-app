// O cartão de conferência da Ticketeria (Luan, 23/12/2026: "interface 100% de IA, adeus modais"): o que o chat entendeu, campo por campo, antes de gravar.
// Cada tela descreve os seus campos aqui e o mesmo cartão (components/ticketeria/CartaoDeConferencia.tsx) se desenha sozinho, no lugar das janelas de
// formulário. A primeira tela é Cupons. Só tipos: sem banco e sem tela.

export type OpcaoDoCampo = { value: string; label: string };

export type CampoDoCartao = {
  chave: string;
  rotulo: string;
  /** O valor como a pessoa o lê; null = ainda falta (aparece `vazio`). */
  texto: string | null;
  vazio: string;
  /** Foi o Jards que sugeriu, a pessoa não disse. */
  sugerido?: boolean;
  /** Sem editor, o campo só se lê (o código de um cupom que já existe). */
  editor?: { tipo: "texto" | "numero" | "data"; valor: string; exemplo?: string } | { tipo: "opcoes"; valor: string; opcoes: readonly OpcaoDoCampo[] };
};

/** A pergunta do próximo passo, com respostas prontas. Cada resposta é uma frase que o próprio chat entende. */
export type PerguntaDoCartao = { pergunta: string; opcoes: readonly { rotulo: string; frase: string }[] };

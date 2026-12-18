import { normalizar } from "@/lib/ticketeria/assistente";

/**
 * A frase pede um evento novo? ("cria…", "novo evento…", "quero vender Hamlet…", "abre a venda de…"). Usado pelos chats que não são
 * da Programação (o Início): a frase que pede um evento abre o rascunho dele em vez de virar painel. "Vender no balcão" não é evento.
 */
export const pedeEventoNovo = (frase: string) =>
  /^(?:(?:eu\s+)?quero\s+|vamos\s+|preciso\s+)?(?:cri[ae]r?|cadastr[ae]r?|nov[oa]\s+(?:evento|show|espetaculo|peca|sessao)|vend[ae]r?\s+(?!(?:no|na|pelo|pela|em|por|ingressos?\s+(?:no|na|pelo|pela|em))\b)|abr[ae]r?\s+(?:a\s+)?venda)\b/.test(normalizar(frase).trim());

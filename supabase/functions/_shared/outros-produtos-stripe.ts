// A mesma conta Stripe do Jards também cobra a REDE DE JORNAIS (outro produto do Luan, decisão de 02/12/2026):
// assinaturas de leitores e pagamentos de anunciantes. Esses objetos levam `metadata.edicao` (ex.: "madrinha")
// e são tratados pelo app da própria rede, no webhook dela. O Jards só confirma o recebimento (200) e não grava
// nada: sem isso, a fatura paga de um jornal virava "Assinatura sem preço de plano conhecido" (500), a Stripe
// reenviaria por dias e poderia desligar o webhook do Jards.
// Sem dependências: usado pela edge function stripe-webhook e pela rota app/api/stripe/webhook.

export type ObjetoComMetadata = { metadata?: Record<string, string> | null } | null | undefined;

export const ehDaRedeDeJornais = (objeto: ObjetoComMetadata): boolean =>
  typeof objeto?.metadata?.edicao === "string" && objeto.metadata.edicao.trim() !== "";

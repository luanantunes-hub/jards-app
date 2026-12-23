// Preços que saíram de venda mas seguem nas assinaturas de quem assinou antes: a Stripe
// não troca o preço de quem já assina. Os webhooks continuam reconhecendo cada um (senão a
// renovação de quem paga o preço antigo falha e o mês não credita os créditos), e Meu plano
// mostra a quem paga o valor que ele de fato paga.
// Os preços à venda continuam nas variáveis STRIPE_PRICE_BASICO e STRIPE_PRICE_PROFISSIONAL.

export type PrecoAnterior = { plano: "basico" | "profissional"; valor: number };

export const PRECOS_ANTERIORES: Record<string, PrecoAnterior> = {
  // Starter a R$ 62,90 por mês, à venda até dezembro de 2026 (depois, R$ 72,90).
  price_1RjVQUDvVxLOUZ9gZIsJxk5i: { plano: "basico", valor: 62.9 },
};

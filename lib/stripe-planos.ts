// Planos da Captação no Stripe: qual preço é de qual plano e quando quem paga pode subir do
// Starter para o Pro sozinho, em Meu plano (15/12/2026). O portal do Stripe não troca de plano.

import { PRECOS_ANTERIORES } from "@/supabase/functions/_shared/precos-anteriores";

export type PlanoPago = "basico" | "profissional";

/** Os preços à venda (variáveis) e os que seguem nas assinaturas de quem assinou antes. */
export function precosDosPlanos(env: Record<string, string | undefined> = process.env): Record<string, PlanoPago> {
  const mapa: Record<string, PlanoPago> = {};
  for (const [priceId, { plano }] of Object.entries(PRECOS_ANTERIORES)) mapa[priceId] = plano;
  if (env.STRIPE_PRICE_BASICO) mapa[env.STRIPE_PRICE_BASICO] = "basico";
  if (env.STRIPE_PRICE_PROFISSIONAL) mapa[env.STRIPE_PRICE_PROFISSIONAL] = "profissional";
  return mapa;
}

type ItemDaAssinatura = { id: string; price: { id: string } | string };

/** O item do plano na assinatura (ela pode ter também o item dos usuários extras). */
export function itemDoPlano(itens: readonly ItemDaAssinatura[], precos: Record<string, PlanoPago>) {
  for (const item of itens) {
    const priceId = typeof item.price === "string" ? item.price : item.price.id;
    const plano = precos[priceId];
    if (plano) return { itemId: item.id, priceId, plano };
  }
  return null;
}

/** Por que a assinatura não pode subir para o Pro agora, ou null se pode. */
export function motivoParaNaoSubir(status: string, plano: PlanoPago | null): string | null {
  if (plano === "profissional") return "Você já está no Pro.";
  if (plano !== "basico") return "Esta assinatura não é de um plano da Captação.";
  if (status === "past_due" || status === "unpaid") return "Há um pagamento pendente. Regularize em Gerenciar assinatura antes de trocar de plano.";
  if (status !== "active") return "A troca de plano vale só para assinaturas ativas. Fale com a gente.";
  return null;
}

/** Centavos do Stripe em reais. */
export const centavosEmReais = (centavos: number | null | undefined) => Math.round(centavos ?? 0) / 100;

import "server-only";
import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { novoStripe, PRECOS_MODULO } from "@/lib/stripe";
import { MODULO_TICKETERIA } from "@/supabase/functions/_shared/cobranca-modulo";
import type { PlanoDaTicketeria } from "@/lib/ticketeria/teto-da-ia";

// Qual dos dois planos da Ticketeria a casa paga (R$ 92,80 ou R$ 160). O plano é o preço da assinatura no Stripe, lido de lá: não há cópia no banco para ficar velha.

export type AssinaturaDaCasa = { assinatura: Stripe.Subscription; itemId: string; plano: PlanoDaTicketeria; quemPaga: string | null };

const precoDe = (item: Stripe.SubscriptionItem) => (typeof item.price === "string" ? item.price : item.price.id);

/** A assinatura da casa no Stripe; null sem assinatura (cortesia, por exemplo). Lança se o Stripe ou o banco não responder. */
export async function assinaturaDaCasa(organizacao: string): Promise<AssinaturaDaCasa | null> {
  const { data, error } = await createAdminClient().from("organization_modulos").select("stripe_subscription_id, billing_user_id, status").eq("organization_id", organizacao).eq("modulo", MODULO_TICKETERIA).maybeSingle();
  if (error) throw error;
  if (!data?.stripe_subscription_id || !["ativo", "teste", "atraso"].includes(data.status)) return null;
  const stripe = novoStripe();
  if (!stripe) return null;
  const assinatura = await stripe.subscriptions.retrieve(data.stripe_subscription_id);
  const mais = PRECOS_MODULO.ticketeriaMais ? assinatura.items.data.find(i => precoDe(i) === PRECOS_MODULO.ticketeriaMais) : undefined;
  const item = mais ?? assinatura.items.data[0];
  return item ? { assinatura, itemId: item.id, plano: mais ? "mais" : "base", quemPaga: data.billing_user_id ?? null } : null;
}

// Só o "mais" fica lembrado, e por pouco tempo: quem acabou de subir passa na hora, em qualquer servidor.
const lembrados = new Map<string, number>();
const LEMBRA_POR = 5 * 60_000;

/** O plano que vale para o teto da IA. O de R$ 160 só vale pago: em atraso, ou se o Stripe não responder, vale o comum. */
export async function planoDaCasa(organizacao: string): Promise<PlanoDaTicketeria> {
  if ((lembrados.get(organizacao) ?? 0) > Date.now()) return "mais";
  try {
    const casa = await assinaturaDaCasa(organizacao);
    if (casa?.plano !== "mais" || casa.assinatura.status !== "active") return "base";
    lembrados.set(organizacao, Date.now() + LEMBRA_POR);
    return "mais";
  } catch (erro) {
    console.error("[ticketeria] plano da casa:", erro instanceof Error ? erro.message : erro);
    return "base";
  }
}

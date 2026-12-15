// A mensalidade da Ticketeria (decisão de 14/12/2026): R$ 92,80 por mês, sem taxa por ingresso e sem cobrança por pessoa,
// com 30 dias de teste no próprio Stripe (o cartão entra no começo; a primeira cobrança vem no 31º dia). O contrato mora em
// organization_modulos (modulo 'ticketeria'), o mesmo da prestação: o webhook do Stripe o grava (fn_processar_cobranca_modulo).
// A cortesia dada pelo suporte segue valendo e convive com a assinatura.

import { CARENCIA_ATRASO_DIAS, contratoEmVigor, type AssinaturaDoModulo } from "@/lib/modulos-contrato";
import { TESTE_TICKETERIA_DIAS } from "@/supabase/functions/_shared/cobranca-modulo";

export type DescricaoDaTicketeria = {
  /** A etiqueta: poucas palavras. */
  titulo: string;
  /** O que vale agora e até quando. */
  detalhe: string;
  tom: "ok" | "atencao" | "neutro";
  /** Existe assinatura no Stripe (o portal gerencia a cobrança). */
  paga: boolean;
  /** A tela oferece assinar. */
  podeAssinar: boolean;
  /** Ao assinar, os 30 dias de teste valem (só para quem nunca assinou a Ticketeria). */
  comTeste: boolean;
};

const DIA_MS = 24 * 60 * 60 * 1000;
const dataCurta = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });

/** O teste é um só por organização: quem já teve assinatura da Ticketeria no Stripe assina sem teste. */
export const temDireitoAoTeste = (contrato: Pick<AssinaturaDoModulo, "stripe_subscription_id"> | null) => !contrato?.stripe_subscription_id;

export function descricaoDaTicketeria(contrato: AssinaturaDoModulo | null, agora: Date = new Date()): DescricaoDaTicketeria {
  const comTeste = temDireitoAoTeste(contrato);
  const oferta = comTeste ? `${TESTE_TICKETERIA_DIAS} dias de teste gratuito; a primeira cobrança vem depois.` : "A cobrança começa na assinatura.";
  if (!contrato) return { titulo: "Sem assinatura", detalhe: oferta, tom: "neutro", paga: false, podeAssinar: true, comTeste };
  const paga = !!contrato.stripe_subscription_id && ["ativo", "teste", "atraso"].includes(contrato.status);
  const emVigor = contratoEmVigor(contrato, agora);
  switch (contrato.status) {
    case "teste":
      return { titulo: "Em teste", detalhe: contrato.periodo_fim ? `Teste gratuito até ${dataCurta(contrato.periodo_fim)}. A primeira cobrança é nesse dia.` : "Teste gratuito.", tom: "ok", paga, podeAssinar: !paga, comTeste: false };
    case "ativo":
      return { titulo: "Ativa", detalhe: contrato.periodo_fim ? `Renova em ${dataCurta(contrato.periodo_fim)}.` : "Assinatura em dia.", tom: "ok", paga, podeAssinar: !paga, comTeste: false };
    case "atraso": {
      if (!contrato.past_due_since) return { titulo: "Pagamento em atraso", detalhe: "Regularize o pagamento em Gerenciar assinatura.", tom: "atencao", paga, podeAssinar: false, comTeste: false };
      const limite = new Date(Date.parse(contrato.past_due_since) + CARENCIA_ATRASO_DIAS * DIA_MS).toISOString();
      return emVigor
        ? { titulo: "Pagamento em atraso", detalhe: `Regularize até ${dataCurta(limite)} para continuar vendendo.`, tom: "atencao", paga, podeAssinar: false, comTeste: false }
        : { titulo: "Somente leitura", detalhe: `O pagamento está em atraso desde ${dataCurta(contrato.past_due_since)}. Regularize para voltar a vender.`, tom: "atencao", paga, podeAssinar: false, comTeste: false };
    }
    case "cortesia":
      return emVigor
        ? { titulo: "Cortesia", detalhe: contrato.cortesia_ate ? `Liberada até ${dataCurta(contrato.cortesia_ate)}. ${oferta}` : `Liberada pelo suporte. ${oferta}`, tom: "ok", paga: false, podeAssinar: true, comTeste }
        : { titulo: "Somente leitura", detalhe: `A cortesia terminou${contrato.cortesia_ate ? ` em ${dataCurta(contrato.cortesia_ate)}` : ""}. ${oferta}`, tom: "atencao", paga: false, podeAssinar: true, comTeste };
    case "cancelado":
      return { titulo: "Somente leitura", detalhe: `Sem assinatura${contrato.encerrado_em ? ` desde ${dataCurta(contrato.encerrado_em)}` : ""}. Eventos, pedidos e o público continuam guardados; assine para voltar a vender.`, tom: "atencao", paga: false, podeAssinar: true, comTeste };
  }
}

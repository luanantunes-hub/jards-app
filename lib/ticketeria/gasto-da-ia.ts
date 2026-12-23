import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { planoDaCasa } from "@/lib/ticketeria/plano-da-casa";
import { PLANOS, REAIS_POR_DOLAR, RESERVA_EM_DOLARES, custoEmReais, mesDoTeto, type TipoDeUso, type UsoDaIA } from "@/lib/ticketeria/teto-da-ia";

// TODA chamada de IA da Ticketeria passa por aqui antes de sair. Primeiro separa no banco um valor maior que o custo provável (numa instrução só, que recusa se passar
// do teto); depois troca pelo custo de verdade. Se a conta não puder ser lida, a IA não roda: melhor uma resposta a menos do que um mês estourado.

export type Gasto = {
  /** Soma o que uma chamada custou. */
  somar: (modelo: string, uso: UsoDaIA) => void;
  /** A chamada quebrou. Recusada pela Anthropic (com código de erro) não é cobrada; cortada no meio é, e sem medida: fica o valor separado. */
  falhou: (erro: unknown) => void;
  /** Troca o valor separado pelo gasto de verdade. Chamar sempre, em `finally`. */
  fechar: () => Promise<void>;
};
const SEM_CONTA: Gasto = { somar: () => undefined, falhou: () => undefined, fechar: async () => undefined };

export async function abrirGasto(organizacao: string, tipo: TipoDeUso): Promise<Gasto | "teto" | "falha"> {
  const banco = clienteDaTicketeria(createAdminClient());
  const mes = mesDoTeto();
  const reserva = RESERVA_EM_DOLARES[tipo] * REAIS_POR_DOLAR;
  const reservar = (limite: number) => banco.rpc("fn_ticketeria_ia_reservar", { p_organization_id: organizacao, p_mes: mes, p_valor: reserva, p_limite: limite });
  let r = await reservar(PLANOS.base.teto);
  // Só pergunta o plano ao Stripe quando o teto do plano comum acabou.
  if (!r.error && r.data === false && await planoDaCasa(organizacao) === "mais") r = await reservar(PLANOS.mais.teto);
  if (r.error) {
    // No computador de quem desenvolve, antes de a migration entrar no banco, a IA segue sem a conta. Em produção, não.
    if (r.error.code === "PGRST202" && process.env.NODE_ENV === "development") { console.warn("[ticketeria] gasto da IA sem a tabela: rodando sem o teto"); return SEM_CONTA; }
    console.error("[ticketeria] gasto da IA:", r.error.message);
    return "falha";
  }
  if (r.data !== true) return "teto";

  let medido = 0, semMedida = false, fechado = false;
  return {
    somar: (modelo, uso) => { medido += custoEmReais(modelo, uso); },
    falhou: erro => { if (!(erro instanceof Anthropic.APIError && erro.status)) semMedida = true; },
    fechar: async () => {
      if (fechado) return;
      fechado = true;
      const gasto = medido + (semMedida ? reserva : 0);
      const { error } = await banco.rpc("fn_ticketeria_ia_acertar", { p_organization_id: organizacao, p_mes: mes, p_diferenca: gasto - reserva });
      if (error) console.error("[ticketeria] acerto do gasto da IA (fica o valor separado):", error.message);
    },
  };
}

/** Quanto a casa já gastou com IA neste mês, em reais. */
export async function gastoDoMes(organizacao: string): Promise<number> {
  const { data, error } = await clienteDaTicketeria(createAdminClient()).from("ticketeria_ia_gastos").select("gasto_reais").eq("organization_id", organizacao).eq("mes", mesDoTeto()).maybeSingle();
  if (error) throw error;
  return Number(data?.gasto_reais ?? 0);
}

import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { planoDaCasa } from "@/lib/ticketeria/plano-da-casa";
import { JANELA_HORAS, REAIS_POR_DOLAR, RESERVA_EM_DOLARES, custoEmReais, limiteEmReais, mesDoTeto, semanaDoTeto, type GastosDaCasa, type PlanoDaTicketeria, type TipoDeUso, type UsoDaIA } from "@/lib/ticketeria/teto-da-ia";

// TODA chamada de IA da Ticketeria passa por aqui antes de sair. Primeiro separa no banco um valor maior que o custo provável (que recusa se a janela de 6 horas, a semana
// ou o mês acabou); depois troca pelo custo de verdade. Se a conta não puder ser lida, a IA não roda: melhor uma resposta a menos do que um mês estourado.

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
  const mes = mesDoTeto(), semana = semanaDoTeto();
  const reserva = RESERVA_EM_DOLARES[tipo] * REAIS_POR_DOLAR;
  const reservar = (plano: PlanoDaTicketeria) => banco.rpc("fn_ticketeria_ia_abrir", {
    p_organization_id: organizacao, p_mes: mes, p_semana: semana, p_horas: JANELA_HORAS, p_valor: reserva,
    p_limite_janela: limiteEmReais(plano, "janela"), p_limite_semana: limiteEmReais(plano, "semana"), p_limite_mes: limiteEmReais(plano, "mes"),
  });
  let r = await reservar("base");
  // Só pergunta o plano ao Stripe quando um limite do plano comum acabou.
  if (!r.error && r.data?.acabou && await planoDaCasa(organizacao) === "mais") r = await reservar("mais");
  if (r.error) {
    // No computador de quem desenvolve, antes de a migration entrar no banco, a IA segue sem a conta. Em produção, não.
    if (r.error.code === "PGRST202" && process.env.NODE_ENV === "development") { console.warn("[ticketeria] gasto da IA sem a tabela: rodando sem o teto"); return SEM_CONTA; }
    console.error("[ticketeria] gasto da IA:", r.error.message);
    return "falha";
  }
  const janela = r.data?.janela;
  if (r.data?.acabou || !janela) return "teto";

  let medido = 0, semMedida = false, fechado = false;
  return {
    somar: (modelo, uso) => { medido += custoEmReais(modelo, uso); },
    falhou: erro => { if (!(erro instanceof Anthropic.APIError && erro.status)) semMedida = true; },
    fechar: async () => {
      if (fechado) return;
      fechado = true;
      const gasto = medido + (semMedida ? reserva : 0);
      const { error } = await banco.rpc("fn_ticketeria_ia_fechar", { p_organization_id: organizacao, p_mes: mes, p_semana: semana, p_janela: janela, p_diferenca: gasto - reserva });
      if (error) console.error("[ticketeria] acerto do gasto da IA (fica o valor separado):", error.message);
    },
  };
}

/** Quanto a casa já gastou com IA no mês, na semana e na janela de 6 horas, em reais. */
export async function gastosDaCasa(organizacao: string): Promise<GastosDaCasa> {
  const banco = clienteDaTicketeria(createAdminClient());
  const [mes, curtos] = await Promise.all([
    banco.from("ticketeria_ia_gastos").select("gasto_reais").eq("organization_id", organizacao).eq("mes", mesDoTeto()).maybeSingle(),
    banco.from("ticketeria_ia_janelas").select("janela_inicio, janela_gasto, semana, semana_gasto").eq("organization_id", organizacao).maybeSingle(),
  ]);
  if (mes.error) throw mes.error;
  if (curtos.error) throw curtos.error;
  return {
    mes: Number(mes.data?.gasto_reais ?? 0),
    semana: { inicio: curtos.data?.semana ?? null, gasto: Number(curtos.data?.semana_gasto ?? 0) },
    janela: { inicio: curtos.data?.janela_inicio ?? null, gasto: Number(curtos.data?.janela_gasto ?? 0) },
  };
}

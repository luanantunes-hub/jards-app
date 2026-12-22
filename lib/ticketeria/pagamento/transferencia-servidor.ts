import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendTransactionalEmail } from "@/lib/email/transactional";
import { appUrl } from "@/lib/email/config";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { transferirIngresso, type IngressoRecebido, type RespostaDaTransferencia } from "@/lib/ticketeria/transferencia";

/** Passar o ingresso, com o banco de verdade e o e-mail transacional do Jards. */
export async function transferirIngressoDoPedido(pedido: string, corpo: unknown): Promise<RespostaDaTransferencia> {
  const t = clienteDaTicketeria(createAdminClient());
  return transferirIngresso(pedido, corpo, {
    async pedido(id) {
      const { data } = await t.from("ticketeria_pedidos").select("comprador_email, codigo").eq("id", id).maybeSingle();
      return data ?? null;
    },
    async transferir(id, c) {
      const { data, error } = await t.rpc("fn_ticketeria_transferir_ingresso", { p_pedido: id, p_codigo: c.codigo, p_nome: c.nome, p_email: c.email });
      if (error) throw new Error(error.message);
      return data as { acesso: string; titular_nome: string; comprador_nome: string; ingresso: string };
    },
    async ingressoDoTitular(acesso) {
      const { data, error } = await t.rpc("fn_ticketeria_ingresso_do_titular", { p_acesso: acesso });
      if (error) throw new Error(error.message);
      return (data as IngressoRecebido | null) ?? null;
    },
    enviarEmail: async (para, m, chave) => (await sendTransactionalEmail({ to: para, subject: m.assunto, text: m.texto, html: m.html, idempotencyKey: chave })).ok,
    enderecoDoIngresso: acesso => `${appUrl()}/ingresso/${acesso}`,
  }, erro => console.error("[ticketeria] passar o ingresso:", erro instanceof Error ? erro.message : erro));
}

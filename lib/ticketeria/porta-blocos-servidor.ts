import "server-only";
import type { ClienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { lerPortaBlocos, type BlocoDaPorta } from "@/lib/ticketeria/porta-blocos";

/** Os blocos da porta do evento de uma sessão (lib/ticketeria/porta-blocos.ts); com `lojaId`, só se a sessão for dessa loja. Falhou = a porta de sempre. */
export async function blocosDaSessao(admin: ClienteDaTicketeria, sessaoId: string, lojaId?: string): Promise<BlocoDaPorta[]> {
  const { data: sessao } = await admin.from("ticketeria_sessoes").select("evento_id").eq("id", sessaoId).maybeSingle();
  if (!sessao) return lerPortaBlocos(null);
  const { data: evento } = await admin.from("ticketeria_eventos").select("loja_id, porta_blocos").eq("id", sessao.evento_id).maybeSingle();
  if (!evento || (lojaId && evento.loja_id !== lojaId)) return lerPortaBlocos(null);
  return lerPortaBlocos(evento.porta_blocos);
}

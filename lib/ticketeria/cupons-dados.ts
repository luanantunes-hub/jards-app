// O que a tela de Cupons e a rota da IA dela leem do banco: os cupons, os eventos que não foram cancelados e os ingressos. Serve no navegador e no servidor
// (recebe o cliente de quem pede, com as regras de acesso da própria pessoa).

import type { ClienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { validadeParaCampo } from "@/lib/ticketeria/cupom";
import type { CupomDoChat, EventoDosCupons, IngressoDosCupons } from "@/lib/ticketeria/chat-dos-cupons";

/** Dois ingressos de mesmo nome no evento ganham o setor no nome: "Inteira · Plateia". */
export function nomesDosIngressos(ingressos: readonly { id: string; evento_id: string; nome: string; setor: string | null }[]): IngressoDosCupons[] {
  return ingressos.map(i => {
    const repetido = ingressos.some(o => o.id !== i.id && o.evento_id === i.evento_id && o.nome === i.nome);
    return { id: i.id, evento: i.evento_id, nome: repetido && i.setor ? `${i.nome} · ${i.setor}` : i.nome };
  });
}

export type DadosDosCupons = { cupons: CupomDoChat[]; eventos: EventoDosCupons[]; ingressos: IngressoDosCupons[] };

export async function lerDadosDosCupons(t: ClienteDaTicketeria, organizationId: string): Promise<DadosDosCupons | null> {
  const [cu, ev, ig, se] = await Promise.all([
    t.from("ticketeria_cupons").select("id, evento_id, ingresso_id, codigo, tipo, valor, limite_usos, valido_ate, ativo").eq("organization_id", organizationId).order("created_at", { ascending: false }),
    t.from("ticketeria_eventos").select("id, titulo").eq("organization_id", organizationId).neq("situacao", "cancelado").order("titulo"),
    t.from("ticketeria_ingressos").select("id, evento_id, setor_id, nome").eq("organization_id", organizationId).eq("arquivado", false).order("ordem"),
    t.from("ticketeria_setores").select("id, nome").eq("organization_id", organizationId),
  ]);
  if (cu.error || ev.error || ig.error || se.error) return null;
  return {
    cupons: (cu.data ?? []).map(c => ({ id: c.id, codigo: c.codigo, evento: c.evento_id, ingresso: c.ingresso_id, tipo: c.tipo as CupomDoChat["tipo"], valor: c.valor, limite: c.limite_usos, ate: validadeParaCampo(c.valido_ate) || null, ativo: c.ativo })),
    eventos: ev.data ?? [],
    ingressos: nomesDosIngressos((ig.data ?? []).map(i => ({ id: i.id, evento_id: i.evento_id, nome: i.nome, setor: se.data?.find(s => s.id === i.setor_id)?.nome ?? null }))),
  };
}

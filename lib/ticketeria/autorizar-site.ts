import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { isRateLimited } from "@/lib/mcp/rateLimit";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ehUuid = (valor: string) => UUID.test(valor);

/**
 * Quem pede, com o site que enxerga e o direito de editar a Ticketeria da organização do site (as regras do banco valem na
 * leitura do site). `soAdministrador` exige também ser admin da organização: é o caso do que gera cobrança. Devolve o site, o
 * usuário e os clientes de serviço, ou a resposta de erro.
 */
export async function autorizarSite(rota: { params: Promise<{ id: string }> }, opcoes: { chave: string; max: number; soAdministrador?: boolean }) {
  const { id } = await rota.params;
  if (!UUID.test(id)) return { erro: resposta({ error: "site_invalido" }, 400) };
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { erro: resposta({ error: "nao_autenticado" }, 401) };
  if (isRateLimited(`${opcoes.chave}:${user.id}`, opcoes.max)) return { erro: resposta({ error: "muitas_tentativas" }, 429) };
  const ticketeria = clienteDaTicketeria(supabase);
  const { data: site } = await ticketeria.from("ticketeria_sites").select("id, organization_id").eq("id", id).maybeSingle();
  if (!site) return { erro: resposta({ error: "site_nao_encontrado" }, 404) };
  const { data: pode } = await ticketeria.rpc("auth_ticketeria_pode", { p_org: site.organization_id, p_acao: "editar" });
  if (pode !== true) return { erro: resposta({ error: "sem_permissao" }, 403) };
  const servico = createAdminClient();
  if (opcoes.soAdministrador) {
    const { data: membro } = await servico.from("organization_members").select("papel").eq("organization_id", site.organization_id).eq("user_id", user.id).maybeSingle();
    if (membro?.papel !== "admin") return { erro: resposta({ error: "so_administrador", mensagem: "Só quem administra a organização compra o domínio, porque gera cobrança no cartão." }, 403) };
  }
  return { site, user, servico, admin: clienteDaTicketeria(servico) };
}

export async function corpoDe(req: Request): Promise<Record<string, unknown>> {
  const corpo: unknown = await req.json().catch(() => null);
  return corpo && typeof corpo === "object" && !Array.isArray(corpo) ? (corpo as Record<string, unknown>) : {};
}

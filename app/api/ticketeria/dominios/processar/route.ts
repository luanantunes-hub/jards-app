// GET /api/ticketeria/dominios/processar: a rodada dos domínios comprados pelo Jards (cron da Vercel, a cada 10 minutos).
//   - leva adiante as compras paradas: pagamento pela Stripe concluído, pedido na Vercel, domínio ainda não no ar;
//   - renova as que vencem em até 30 dias (cobra o produtor antes; uma tentativa por dia) e marca as que venceram.
// Só com `Authorization: Bearer ${CRON_SECRET}`; sem a compra de domínio ligada no servidor, não faz nada.

import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { novoStripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { DIAS_ANTES_DE_COBRAR_A_RENOVACAO } from "@/lib/ticketeria/dominio-compra";
import { avancarCompra, renovarSePreciso } from "@/lib/ticketeria/dominio-compra-servidor";
import { resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { compraConfigurada } from "@/lib/ticketeria/vercel-registrar";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const MAXIMO_POR_RODADA = 25;

function autorizado(req: NextRequest): boolean {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) return false;
  const esperado = Buffer.from(`Bearer ${segredo}`);
  const lido = Buffer.from(req.headers.get("authorization") ?? "");
  return lido.length === esperado.length && timingSafeEqual(lido, esperado);
}

export async function GET(req: NextRequest) {
  if (!process.env.CRON_SECRET) return resposta({ error: "cron_indisponivel" }, 503);
  if (!autorizado(req)) return resposta({ error: "nao_autorizado" }, 401);
  const stripe = novoStripe();
  const config = compraConfigurada();
  if (!stripe || !config) return resposta({ ok: true, motivo: "compra_de_dominio_desligada" });
  const f = { stripe, vercel: config.vercel, contato: config.contato };
  const admin = createAdminClient();
  const t = clienteDaTicketeria(admin);
  const agora = new Date();
  const resumo = { avancadas: 0, renovadas: 0, recusadas: 0, expiradas: 0, erros: 0 };

  // 1. Compras em andamento (a Stripe já pode ter recebido; o pedido da Vercel já pode ter concluído) e as compradas que ainda não estão no ar.
  const [{ data: andamento }, { data: foraDoAr }] = await Promise.all([
    t.from("ticketeria_dominio_compras").select("id").in("situacao", ["cobrando", "registrando"]).lt("updated_at", new Date(agora.getTime() - 60_000).toISOString()).order("updated_at").limit(MAXIMO_POR_RODADA),
    t.from("ticketeria_site_dominios").select("compra_id").not("compra_id", "is", null).neq("situacao", "ativo").limit(MAXIMO_POR_RODADA),
  ]);
  const ids = [...new Set([...(andamento ?? []).map(c => c.id), ...(foraDoAr ?? []).map(d => d.compra_id as string)])];
  for (const id of ids) {
    try { await avancarCompra(admin, f, id); resumo.avancadas++; } catch (erro) { resumo.erros++; console.error("[dominio] rodada avançar", id, erro instanceof Error ? erro.message : erro); }
  }

  // 2. Renovações: ativas que vencem em até 30 dias (inclui as já vencidas, para marcar como expiradas).
  const limite = new Date(agora.getTime() + DIAS_ANTES_DE_COBRAR_A_RENOVACAO * 86_400_000).toISOString();
  const { data: vencendo } = await t.from("ticketeria_dominio_compras").select("*").eq("situacao", "ativo").lte("expira_em", limite).order("expira_em").limit(MAXIMO_POR_RODADA);
  for (const compra of vencendo ?? []) {
    try {
      const r = await renovarSePreciso(admin, f, compra, agora);
      if (r === "renovado") resumo.renovadas++;
      else if (r === "recusado") resumo.recusadas++;
      else if (r === "expirado") resumo.expiradas++;
    } catch (erro) {
      resumo.erros++;
      console.error("[dominio] rodada renovar", compra.id, erro instanceof Error ? erro.message : erro);
    }
  }
  return resposta({ ok: true, ...resumo });
}

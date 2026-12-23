// GET /api/ticketeria/lojas/{id}/vendas/compras?pagina=0&filtro=todas|pagas|aguardando: uma página da lista de compras (50 por vez, da mais recente), com o filtro aplicado
// no banco. Com ?id=<pedido> devolve só essa compra (a busca do topo leva a ela, esteja em que página estiver). Quem pede precisa EDITAR a Ticketeria da organização
// (a mesma regra da lista de vendas: dado pessoal e dinheiro). Só leitura.
//
// POST { pagina, recorte }: o mesmo, para o que o chat recorta (evento, sessão, dias, quem comprou), com a soma do recorte inteiro. É POST porque o nome e o e-mail
// de quem comprou não devem ir no endereço (ele fica nos registros do servidor). Também só leitura.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { lerRecorteRecebido } from "@/lib/ticketeria/chat-dos-pedidos";
import { createAdminClient } from "@/lib/supabase/admin";
import { comprasDaLoja, comprasDoRecorte, type FiltroDeCompras } from "@/lib/ticketeria/vendas-servidor";

export const dynamic = "force-dynamic";

const FILTROS: readonly FiltroDeCompras[] = ["todas", "pagas", "aguardando", "canceladas"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "vendas-compras", max: 90 });
  if (a.erro) return a.erro;
  const busca = req.nextUrl.searchParams;
  const filtro = (busca.get("filtro") ?? "todas") as FiltroDeCompras;
  const pagina = Number(busca.get("pagina") ?? "0");
  const id = busca.get("id") ?? undefined;
  if (!FILTROS.includes(filtro) || !Number.isInteger(pagina) || pagina < 0 || pagina > 10000 || (id !== undefined && !UUID.test(id))) return resposta({ error: "pedido_invalido" }, 400);
  try {
    return resposta(await comprasDaLoja(createAdminClient(), a.loja.id, { pagina, filtro, id }));
  } catch (erro) {
    console.error("[ticketeria] compras da loja:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha_ao_ler" }, 500);
  }
}

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "vendas-recorte", max: 60 });
  if (a.erro) return a.erro;
  let corpo: { pagina?: unknown; recorte?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const pagina = Number(corpo.pagina ?? 0);
  const recorte = lerRecorteRecebido(corpo.recorte);
  if (!recorte || !Number.isInteger(pagina) || pagina < 0 || pagina > 10000) return resposta({ error: "pedido_invalido" }, 400);
  try {
    return resposta(await comprasDoRecorte(createAdminClient(), a.loja.id, recorte, pagina));
  } catch (erro) {
    console.error("[ticketeria] recorte das compras:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha_ao_ler" }, 500);
  }
}

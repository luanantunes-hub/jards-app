// /api/ticketeria/lojas/{id}/montagens: como cada pessoa montou cada tela da Ticketeria (tabela `ticketeria_montagens`; as regras são de lib/ticketeria/montagem.ts).
// GET ?tela=pedidos: { montagem } (a de sempre, se a pessoa nunca mexeu). PUT { tela, montagem }: guarda; a de sempre apaga a linha.
// Quem pede precisa EDITAR a Ticketeria e só vê e grava a própria montagem. Enquanto a tabela não existe no banco, responde { indisponivel: true } e a tela
// guarda neste navegador.

import { type NextRequest } from "next/server";
import type { Json } from "@/lib/supabase/types";
import { TELAS, ehPadrao, lerMontagem } from "@/lib/ticketeria/montagem";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";

export const dynamic = "force-dynamic";

const semTabela = (e: { code?: string }) => e.code === "42P01" || e.code === "PGRST205";
const acharTela = (id: unknown) => (typeof id === "string" && Object.prototype.hasOwnProperty.call(TELAS, id) ? TELAS[id] : null);

export async function GET(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "montagens", max: 120 });
  if (a.erro) return a.erro;
  const tela = acharTela(req.nextUrl.searchParams.get("tela"));
  if (!tela) return resposta({ error: "tela_invalida" }, 400);
  const [{ data, error }, { data: eventos }] = await Promise.all([
    a.admin.from("ticketeria_montagens").select("montagem").eq("loja_id", a.loja.id).eq("user_id", a.user.id).eq("tela", tela.id).maybeSingle(),
    a.admin.from("ticketeria_eventos").select("id").eq("loja_id", a.loja.id),
  ]);
  if (error && semTabela(error)) return resposta({ indisponivel: true });
  if (error) { console.error("[ticketeria] montagem:", error.message); return resposta({ error: "falha_ao_ler" }, 500); }
  return resposta({ montagem: lerMontagem(tela, data?.montagem, (eventos ?? []).map(e => e.id)) });
}

export async function PUT(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "montagens", max: 120 });
  if (a.erro) return a.erro;
  let corpo: { tela?: unknown; montagem?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const tela = acharTela(corpo.tela);
  if (!tela || !Array.isArray(corpo.montagem)) return resposta({ error: "montagem_invalida" }, 400);
  const { data: eventos } = await a.admin.from("ticketeria_eventos").select("id").eq("loja_id", a.loja.id);
  const montagem = lerMontagem(tela, corpo.montagem, (eventos ?? []).map(e => e.id));
  const { error } = ehPadrao(tela, montagem)
    ? await a.admin.from("ticketeria_montagens").delete().eq("loja_id", a.loja.id).eq("user_id", a.user.id).eq("tela", tela.id)
    : await a.admin.from("ticketeria_montagens").upsert({ loja_id: a.loja.id, user_id: a.user.id, tela: tela.id, organization_id: a.loja.organization_id, montagem: montagem as unknown as Json, updated_at: new Date().toISOString() });
  if (error && semTabela(error)) return resposta({ indisponivel: true });
  if (error) { console.error("[ticketeria] montagem:", error.message); return resposta({ error: "falha_ao_gravar" }, 500); }
  return resposta({ montagem });
}

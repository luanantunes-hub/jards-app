// /api/ticketeria/lojas/{id}/visualizacoes: as visualizações do Início da Ticketeria de quem está logado, nesta loja
// (tabela `ticketeria_visualizacoes`; a lista aparece no menu lateral, components/ticketeria/VisualizacoesDoMenu.tsx).
// GET: as criadas perguntando (mais novas primeiro) e as prontas que a pessoa arquivou.
// POST { receita }: guarda uma visualização criada; se a mesma receita já existe, devolve a que existe (e a tira do arquivo).
// PATCH { id | pronta, arquivada }: arquiva ou desarquiva. Arquivar não apaga nada.
// PATCH { id, receita }: troca a receita de uma criada (blocos arrastados, tirados ou ajustados pelo chat).
// Quem pede precisa EDITAR a Ticketeria da organização, como nos painéis.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { painelPronto, validarReceita, type Receita } from "@/lib/ticketeria/paineis";
import type { Json } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";
const MAX_POR_PESSOA = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Linha = { id: string; titulo: string | null; receita: Json | null; arquivada: boolean; pronta: string | null };
const criada = (l: Linha) => ({ id: l.id, titulo: l.titulo ?? "Painel", receita: l.receita as unknown as Receita, arquivada: l.arquivada });

export async function GET(_req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "visualizacoes", max: 120 });
  if (a.erro) return a.erro;
  const { data, error } = await a.admin.from("ticketeria_visualizacoes").select("id, titulo, receita, arquivada, pronta")
    .eq("loja_id", a.loja.id).eq("user_id", a.user.id).order("created_at", { ascending: false }).limit(MAX_POR_PESSOA + 20);
  if (error) { console.error("[ticketeria] visualizações:", error.message); return resposta({ error: "falha_ao_ler" }, 500); }
  const linhas = (data ?? []) as Linha[];
  return resposta({
    criadas: linhas.filter(l => l.receita !== null).map(criada),
    prontas_arquivadas: linhas.filter(l => l.pronta !== null && l.arquivada).map(l => l.pronta as string),
  });
}

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "visualizacoes", max: 120 });
  if (a.erro) return a.erro;
  let corpo: { receita?: unknown };
  try { corpo = (await req.json()) as { receita?: unknown }; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const { data: eventos } = await a.admin.from("ticketeria_eventos").select("id").eq("loja_id", a.loja.id);
  const receita = validarReceita(corpo.receita, (eventos ?? []).map(e => e.id));
  if (!receita) return resposta({ error: "receita_invalida" }, 400);

  const { data: existentes, error } = await a.admin.from("ticketeria_visualizacoes").select("id, titulo, receita, arquivada, pronta")
    .eq("loja_id", a.loja.id).eq("user_id", a.user.id).not("receita", "is", null);
  if (error) { console.error("[ticketeria] visualizações:", error.message); return resposta({ error: "falha_ao_gravar" }, 500); }
  const igual = ((existentes ?? []) as Linha[]).find(l => JSON.stringify(validarReceita(l.receita, (eventos ?? []).map(e => e.id))) === JSON.stringify(receita));
  if (igual) {
    if (igual.arquivada) await a.admin.from("ticketeria_visualizacoes").update({ arquivada: false, updated_at: new Date().toISOString() }).eq("id", igual.id);
    return resposta({ visualizacao: criada({ ...igual, arquivada: false }) });
  }
  if ((existentes ?? []).length >= MAX_POR_PESSOA) return resposta({ error: "limite" }, 409);

  const { data: nova, error: erroNovo } = await a.admin.from("ticketeria_visualizacoes")
    .insert({ organization_id: a.loja.organization_id, loja_id: a.loja.id, user_id: a.user.id, titulo: receita.titulo, receita: receita as unknown as Json })
    .select("id, titulo, receita, arquivada, pronta").single();
  if (erroNovo || !nova) { console.error("[ticketeria] visualizações:", erroNovo?.message); return resposta({ error: "falha_ao_gravar" }, 500); }
  return resposta({ visualizacao: criada(nova as Linha) }, 201);
}

export async function PATCH(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "visualizacoes", max: 120 });
  if (a.erro) return a.erro;
  let corpo: { id?: unknown; pronta?: unknown; arquivada?: unknown; receita?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const agora = new Date().toISOString();
  if (corpo.receita !== undefined) {
    if (typeof corpo.id !== "string" || !UUID.test(corpo.id)) return resposta({ error: "visualizacao_invalida" }, 400);
    const { data: eventos } = await a.admin.from("ticketeria_eventos").select("id").eq("loja_id", a.loja.id);
    const receita = validarReceita(corpo.receita, (eventos ?? []).map(e => e.id));
    if (!receita) return resposta({ error: "receita_invalida" }, 400);
    const { data, error } = await a.admin.from("ticketeria_visualizacoes").update({ receita: receita as unknown as Json, titulo: receita.titulo, updated_at: agora })
      .eq("id", corpo.id).eq("loja_id", a.loja.id).eq("user_id", a.user.id).not("receita", "is", null).select("id, titulo, receita, arquivada, pronta");
    if (error) { console.error("[ticketeria] visualizações:", error.message); return resposta({ error: "falha_ao_gravar" }, 500); }
    const linha = (data ?? [])[0] as Linha | undefined;
    return linha ? resposta({ visualizacao: criada(linha) }) : resposta({ error: "nao_encontrada" }, 404);
  }
  if (typeof corpo.arquivada !== "boolean") return resposta({ error: "arquivada_invalida" }, 400);

  if (typeof corpo.id === "string" && UUID.test(corpo.id)) {
    const { data, error } = await a.admin.from("ticketeria_visualizacoes").update({ arquivada: corpo.arquivada, updated_at: agora })
      .eq("id", corpo.id).eq("loja_id", a.loja.id).eq("user_id", a.user.id).select("id");
    if (error) return resposta({ error: "falha_ao_gravar" }, 500);
    return (data ?? []).length ? resposta({ ok: true }) : resposta({ error: "nao_encontrada" }, 404);
  }
  if (typeof corpo.pronta === "string" && painelPronto(corpo.pronta) && !painelPronto(corpo.pronta)?.precisaEvento) {
    // A pronta só ganha linha quando é arquivada pela primeira vez (o índice único é parcial, então nada de upsert).
    const { data: existe } = await a.admin.from("ticketeria_visualizacoes").select("id").eq("loja_id", a.loja.id).eq("user_id", a.user.id).eq("pronta", corpo.pronta).maybeSingle();
    const { error } = existe
      ? await a.admin.from("ticketeria_visualizacoes").update({ arquivada: corpo.arquivada, updated_at: agora }).eq("id", existe.id)
      : await a.admin.from("ticketeria_visualizacoes").insert({ organization_id: a.loja.organization_id, loja_id: a.loja.id, user_id: a.user.id, pronta: corpo.pronta, arquivada: corpo.arquivada });
    if (error) { console.error("[ticketeria] visualizações:", error.message); return resposta({ error: "falha_ao_gravar" }, 500); }
    return resposta({ ok: true });
  }
  return resposta({ error: "visualizacao_invalida" }, 400);
}

// /api/ticketeria/lojas/{id}/porta-blocos: a porta em blocos de um evento da loja (ticketeria_eventos.porta_blocos; as regras em
// lib/ticketeria/porta-blocos.ts). Quem pede precisa EDITAR a Ticketeria da organização.
// GET ?evento=: os blocos de agora.
// POST { evento_id, frase }: a IA ajusta a porta pelo pedido e grava; devolve os blocos novos, os de antes (para o Desfazer) e a frase do que mudou.
// PUT { evento_id, blocos }: grava os blocos como vieram (o Desfazer do chat); passam pela mesma leitura.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { ehPortaPadrao, lerPortaBlocos, type BlocoDaPorta } from "@/lib/ticketeria/porta-blocos";
import { ajustarPortaComClaude } from "@/lib/ticketeria/porta-blocos-ia";
import { ROTULO_DA_CLASSIFICACAO } from "@/lib/ticketeria/eventos";
import type { Json } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MENSAGEM = { desligada: "A IA está desligada agora", ocupada: "A IA está ocupada, tente de novo em instantes", falha: "Não consegui ajustar a porta agora" } as const;

type Autorizado = Exclude<Awaited<ReturnType<typeof autorizarLoja>>, { erro: Response }>;

async function eventoDaLoja(a: Autorizado, id: unknown) {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const { data } = await a.admin.from("ticketeria_eventos").select("id, loja_id, titulo, classificacao, porta_blocos").eq("id", id).maybeSingle();
  return data && data.loja_id === a.loja.id ? data : null;
}

async function gravar(a: Autorizado, eventoId: string, blocos: BlocoDaPorta[]) {
  const { error } = await a.admin.from("ticketeria_eventos").update({ porta_blocos: ehPortaPadrao(blocos) ? null : (blocos as unknown as Json) }).eq("id", eventoId);
  if (error) console.error("[ticketeria] porta em blocos:", error.message);
  return !error;
}

export async function GET(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "porta-blocos", max: 120 });
  if (a.erro) return a.erro;
  const evento = await eventoDaLoja(a, req.nextUrl.searchParams.get("evento"));
  if (!evento) return resposta({ error: "evento_nao_encontrado" }, 404);
  return resposta({ blocos: lerPortaBlocos(evento.porta_blocos) });
}

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "porta-blocos-ia", max: 30 });
  if (a.erro) return a.erro;
  let corpo: { evento_id?: unknown; frase?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const frase = typeof corpo.frase === "string" ? corpo.frase.trim().slice(0, 600) : "";
  if (!frase) return resposta({ error: "frase_vazia" }, 400);
  const evento = await eventoDaLoja(a, corpo.evento_id);
  if (!evento) return resposta({ error: "evento_nao_encontrado" }, 404);
  const { data: ingressos } = await a.admin.from("ticketeria_ingressos").select("nome").eq("evento_id", evento.id).eq("arquivado", false).limit(40);
  const antes = lerPortaBlocos(evento.porta_blocos);
  const r = await ajustarPortaComClaude(a.loja.organization_id, frase, antes, {
    titulo: evento.titulo, classificacao: evento.classificacao ? ROTULO_DA_CLASSIFICACAO[evento.classificacao] ?? null : null,
    ingressos: [...new Set((ingressos ?? []).map(i => i.nome))],
  });
  if (r.tipo === "erro") return resposta(r.motivo === "teto" ? { teto: true } : { aviso: MENSAGEM[r.motivo] });
  if (r.tipo === "fora") return resposta({ fora: true, aviso: "Isso não é da porta. Ex.: lembra a equipe de pedir o documento da meia" });
  if (!(await gravar(a, evento.id, r.blocos))) return resposta({ error: "falha_ao_gravar" }, 500);
  return resposta({ blocos: r.blocos, antes, resposta: r.resposta });
}

export async function PUT(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "porta-blocos", max: 120 });
  if (a.erro) return a.erro;
  let corpo: { evento_id?: unknown; blocos?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const evento = await eventoDaLoja(a, corpo.evento_id);
  if (!evento) return resposta({ error: "evento_nao_encontrado" }, 404);
  const blocos = lerPortaBlocos(corpo.blocos);
  if (!(await gravar(a, evento.id, blocos))) return resposta({ error: "falha_ao_gravar" }, 500);
  return resposta({ blocos });
}

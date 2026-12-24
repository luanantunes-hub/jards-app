// /api/ticketeria/lojas/{id}/pagina-de-compra: a página de compra em blocos de um evento da loja (ticketeria_eventos.pagina_compra;
// as regras em lib/ticketeria/pagina-de-compra.ts). Quem pede precisa EDITAR a Ticketeria da organização.
// GET ?evento=: os blocos de agora.
// POST { evento_id, frase }: a IA ajusta a página pelo pedido e grava; devolve os blocos novos, os de antes (para o Desfazer) e a frase do que mudou.
// PUT { evento_id, blocos }: grava os blocos como vieram (o Desfazer do chat); passam pela mesma leitura.

import { semMarcas } from "@/lib/ticketeria/texto-rico";
import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { ehPaginaPadrao, lerPaginaDeCompra, type BlocoDaCompra } from "@/lib/ticketeria/pagina-de-compra";
import { ajustarPaginaComClaude } from "@/lib/ticketeria/pagina-de-compra-ia";
import { ROTULO_DA_CLASSIFICACAO } from "@/lib/ticketeria/eventos";
import type { Json } from "@/lib/supabase/types";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MENSAGEM = { desligada: "A IA está desligada agora", ocupada: "A IA está ocupada, tente de novo em instantes", falha: "Não consegui ajustar a página agora" } as const;

type Autorizado = Exclude<Awaited<ReturnType<typeof autorizarLoja>>, { erro: Response }>;

async function eventoDaLoja(a: Autorizado, id: unknown) {
  if (typeof id !== "string" || !UUID.test(id)) return null;
  const { data } = await a.admin.from("ticketeria_eventos").select("id, loja_id, titulo, descricao, classificacao, imagem_url, pagina_compra").eq("id", id).maybeSingle();
  return data && data.loja_id === a.loja.id ? data : null;
}

async function gravar(a: Autorizado, eventoId: string, blocos: BlocoDaCompra[]) {
  const { error } = await a.admin.from("ticketeria_eventos").update({ pagina_compra: ehPaginaPadrao(blocos) ? null : (blocos as unknown as Json) }).eq("id", eventoId);
  if (error) console.error("[ticketeria] página de compra:", error.message);
  return !error;
}

export async function GET(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "pagina-de-compra", max: 120 });
  if (a.erro) return a.erro;
  const evento = await eventoDaLoja(a, req.nextUrl.searchParams.get("evento"));
  if (!evento) return resposta({ error: "evento_nao_encontrado" }, 404);
  return resposta({ blocos: lerPaginaDeCompra(evento.pagina_compra) });
}

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "pagina-de-compra-ia", max: 30 });
  if (a.erro) return a.erro;
  let corpo: { evento_id?: unknown; frase?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const frase = typeof corpo.frase === "string" ? corpo.frase.trim().slice(0, 600) : "";
  if (!frase) return resposta({ error: "frase_vazia" }, 400);
  const evento = await eventoDaLoja(a, corpo.evento_id);
  if (!evento) return resposta({ error: "evento_nao_encontrado" }, 404);

  const { data: sessoes } = await a.admin.from("ticketeria_sessoes").select("local_id").eq("evento_id", evento.id).is("cancelada_em", null).limit(50);
  const idsDosLocais = [...new Set((sessoes ?? []).map(s => s.local_id))];
  const { data: locais } = idsDosLocais.length ? await a.admin.from("ticketeria_locais").select("nome, endereco, cidade, uf").in("id", idsDosLocais) : { data: [] };
  const enderecos = (locais ?? []).map(l => [l.nome, l.endereco, [l.cidade, l.uf].filter(Boolean).join("/")].filter(Boolean).join(", ")).filter(e => e.length > 0);

  const antes = lerPaginaDeCompra(evento.pagina_compra);
  const r = await ajustarPaginaComClaude(a.loja.organization_id, frase, antes, {
    titulo: evento.titulo, descricao: evento.descricao && semMarcas(evento.descricao), imagem: evento.imagem_url,
    classificacao: evento.classificacao ? ROTULO_DA_CLASSIFICACAO[evento.classificacao] ?? null : null, enderecos,
  });
  if (r.tipo === "erro") return resposta(r.motivo === "teto" ? { teto: true } : { aviso: MENSAGEM[r.motivo] });
  if (r.tipo === "fora") return resposta({ fora: true, aviso: "Isso não é da página de compra. Ex.: põe um aviso de que não entra comida" });
  if (!(await gravar(a, evento.id, r.blocos))) return resposta({ error: "falha_ao_gravar" }, 500);
  return resposta({ blocos: r.blocos, antes, resposta: r.resposta });
}

export async function PUT(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "pagina-de-compra", max: 120 });
  if (a.erro) return a.erro;
  let corpo: { evento_id?: unknown; blocos?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  const evento = await eventoDaLoja(a, corpo.evento_id);
  if (!evento) return resposta({ error: "evento_nao_encontrado" }, 404);
  const blocos = lerPaginaDeCompra(corpo.blocos);
  if (!(await gravar(a, evento.id, blocos))) return resposta({ error: "falha_ao_gravar" }, 500);
  return resposta({ blocos });
}

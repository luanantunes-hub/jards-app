// Grava de uma vez os ingressos que vieram prontos de lib/ticketeria/costume-da-casa.ts, com os lotes, a meia e o Desfazer. É tudo ou nada.

import { mudarSessoes, type ResultadoDoToque } from "@/components/ticketeria/acoes-do-toque";
import { createClient } from "@/lib/supabase/client";
import { mensagemDoErroDoCatalogo } from "@/lib/ticketeria/catalogo";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import type { IngressoPronto } from "@/lib/ticketeria/costume-da-casa";

type Alvo = { organizationId: string; eventoId: string; /** Quantos ingressos o evento já tem: os novos vêm depois. */ ordem?: number };
type PrecoProprio = { sessao_id: string; lote_id: string; preco_centavos: number };

/** `proprios`: os preços de cada sessão nos lotes antigos, que passam para os novos. */
export async function porIngressos(prontos: readonly IngressoPronto[], { organizationId, eventoId, ordem = 0 }: Alvo, proprios: readonly PrecoProprio[] = []): Promise<{ desfazer: () => Promise<string | null> } | { aviso: string }> {
  const t = clienteDaTicketeria(createClient()), comId = prontos.map((p, i) => ({ ...p, id: crypto.randomUUID(), ordem: ordem + i * 2, lotes: p.lotes.map(l => ({ ...l, id: crypto.randomUUID() })) }));
  const ids = comId.map(p => p.id), base = { organization_id: organizationId };
  const desfazer = async () => { const { error } = await t.from("ticketeria_ingressos").delete().in("id", ids); return error ? mensagemDoErroDoCatalogo(error) : null; };
  const passos = [
    async () => (await t.from("ticketeria_ingressos").insert(comId.map(p => ({ ...base, id: p.id, evento_id: eventoId, setor_id: p.setor_id, nome: p.nome, categoria: p.categoria, limite_por_pedido: p.limite_por_pedido, publico: p.publico, ordem: p.ordem })))).error,
    async () => (await t.from("ticketeria_lotes").insert(comId.flatMap(p => p.lotes.map((l, k) => ({ ...base, id: l.id, ingresso_id: p.id, nome: l.nome, ordem: k, preco_centavos: l.preco_centavos, quantidade: l.quantidade, vendas_inicio: l.vendas_inicio, vendas_fim: l.vendas_fim }))))).error,
    // A meia vem por último: o banco espelha nela os lotes da inteira.
    async () => { const meias = comId.filter(p => p.meia); return meias.length ? (await t.from("ticketeria_ingressos").insert(meias.map(p => ({ ...base, evento_id: eventoId, setor_id: p.setor_id, nome: p.meia!, categoria: "meia" as const, limite_por_pedido: p.limite_por_pedido, publico: p.publico, ordem: p.ordem + 1, meia_de: p.id })))).error : null; },
    async () => { const novos = proprios.flatMap(x => comId.flatMap(p => p.lotes.filter(l => l.de === x.lote_id).map(l => ({ ...base, sessao_id: x.sessao_id, lote_id: l.id, preco_centavos: x.preco_centavos })))); return novos.length ? (await t.from("ticketeria_precos_da_sessao").insert(novos)).error : null; },
  ];
  for (const passo of passos) {
    const error = await passo().catch(() => ({ message: "" }));
    if (error) { await desfazer().catch(() => null); return { aviso: mensagemDoErroDoCatalogo(error) }; }
  }
  return { desfazer };
}

/** Muda as sessões levando os ingressos junto. Se uma das partes falha, nada muda. */
export async function mudarComIngressos(mudancas: Parameters<typeof mudarSessoes>[0], texto: string, prontos: readonly IngressoPronto[], alvo: Alvo, precos: readonly PrecoProprio[]): Promise<ResultadoDoToque> {
  if (!prontos.length) return mudarSessoes(mudancas, texto);
  const vao = new Set(mudancas.map(m => m.id)), postos = await porIngressos(prontos, alvo, precos.filter(p => vao.has(p.sessao_id)));
  if ("aviso" in postos) return postos;
  const r = await mudarSessoes(mudancas, texto);
  if ("aviso" in r) { await postos.desfazer(); return r; }
  return { texto, desfazer: async () => (await r.desfazer?.()) ?? postos.desfazer() };
}

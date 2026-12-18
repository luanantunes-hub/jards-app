import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import type { DadosDosPaineis, ItemDoPainel, PedidoDoPainel, SessaoDoPainel } from "@/lib/ticketeria/paineis-calculo";

// O que os painéis do Início leem de uma loja, com a chave de serviço (quem chama já foi conferido como quem edita a Ticketeria).
// Todas as compras, em páginas de 1.000 (o banco corta qualquer leitura em 1.000 linhas, sem avisar), e os itens em lotes de 100 ids.

type Admin = SupabaseClient<Database>;
const COLUNAS = "id, codigo, comprador_nome, comprador_email, sessao_id, situacao, total_centavos, pago_em, created_at, meio, origem_canal, cupom_codigo";

export async function dadosDosPaineis(admin: Admin, lojaId: string, agora: number = Date.now()): Promise<DadosDosPaineis & { eventos: { id: string; titulo: string }[] }> {
  const t = clienteDaTicketeria(admin);
  const pedidos: PedidoDoPainel[] = [];
  const lerPedidos = async () => {
    for (let de = 0; ; de += 1000) {
      const { data, error } = await t.from("ticketeria_pedidos").select(COLUNAS).eq("loja_id", lojaId).order("created_at", { ascending: false }).order("id", { ascending: false }).range(de, de + 999);
      if (error) throw new Error(error.message);
      const lote = (data ?? []) as unknown as PedidoDoPainel[];
      pedidos.push(...lote);
      if (lote.length < 1000) return;
    }
  };
  const [, { data: eventos }, { data: locais }] = await Promise.all([
    lerPedidos(),
    t.from("ticketeria_eventos").select("id, titulo").eq("loja_id", lojaId),
    t.from("ticketeria_locais").select("id").eq("loja_id", lojaId),
  ]);
  const idsDosEventos = (eventos ?? []).map(e => e.id);
  const idsDosLocais = (locais ?? []).map(l => l.id);
  const [{ data: sessoes }, { data: setores }, { data: ingressos }] = await Promise.all([
    idsDosEventos.length ? t.from("ticketeria_sessoes").select("id, evento_id, sala_id, inicio, cancelada_em").in("evento_id", idsDosEventos) : Promise.resolve({ data: [] as SessaoDoPainel[] }),
    idsDosLocais.length ? t.from("ticketeria_setores").select("sala_id, lugares").in("local_id", idsDosLocais).eq("arquivado", false) : Promise.resolve({ data: [] as { sala_id: string; lugares: number }[] }),
    idsDosEventos.length ? t.from("ticketeria_ingressos").select("id, categoria").in("evento_id", idsDosEventos) : Promise.resolve({ data: [] as { id: string; categoria: string }[] }),
  ]);
  const categoria = new Map((ingressos ?? []).map(i => [i.id, i.categoria]));
  const itens: ItemDoPainel[] = [];
  const ids = pedidos.map(p => p.id);
  const lotes: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) lotes.push(ids.slice(i, i + 100));
  await Promise.all(lotes.map(async lote => {
    const { data } = await t.from("ticketeria_pedido_itens").select("pedido_id, quantidade, preco_centavos, ingresso_id").in("pedido_id", lote);
    for (const it of data ?? []) itens.push({ pedido_id: it.pedido_id, quantidade: it.quantidade, preco_centavos: it.preco_centavos, categoria: categoria.get(it.ingresso_id) ?? "outra" });
  }));
  const lugaresDaSala: Record<string, number> = {};
  for (const s of setores ?? []) lugaresDaSala[s.sala_id] = (lugaresDaSala[s.sala_id] ?? 0) + s.lugares;
  const lista = (eventos ?? []).map(e => ({ id: e.id, titulo: e.titulo }));
  return {
    pedidos, itens, sessoes: (sessoes ?? []) as SessaoDoPainel[], lugaresDaSala, agora,
    tituloDoEvento: Object.fromEntries(lista.map(e => [e.id, e.titulo])), eventos: lista,
  };
}

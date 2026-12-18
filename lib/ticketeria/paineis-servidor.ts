import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { diaNoFuso, rotuloDoCanal } from "@/lib/ticketeria/divulgacao";
import { canalDoGasto, gastoDasAcoes } from "@/lib/ticketeria/modelo";
import type { DadosDosPaineis, FatoDeMarketing, ItemDoPainel, MarketingDosPaineis, PedidoDoPainel, SessaoDoPainel } from "@/lib/ticketeria/paineis-calculo";

// O que os painéis do Início leem de uma loja, com a chave de serviço (quem chama já foi conferido como quem edita a Ticketeria).
// Todas as compras, em páginas de 1.000 (o banco corta qualquer leitura em 1.000 linhas, sem avisar), e os itens em lotes de 100 ids.

type Admin = SupabaseClient<Database>;
const COLUNAS = "id, codigo, comprador_nome, comprador_email, sessao_id, situacao, total_centavos, pago_em, created_at, meio, origem_canal, origem_acao, cupom_codigo";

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
  const [, { data: eventos }, { data: locais }, marketing] = await Promise.all([
    lerPedidos(),
    t.from("ticketeria_eventos").select("id, titulo").eq("loja_id", lojaId),
    t.from("ticketeria_locais").select("id").eq("loja_id", lojaId),
    marketingDaLoja(admin, lojaId),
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
  // Quem passou pela porta: os ingressos emitidos com hora de uso (e não cancelados), contados por item da compra.
  const entradas: Record<string, number> = {};
  const ids = pedidos.map(p => p.id);
  const lotes: string[][] = [];
  for (let i = 0; i < ids.length; i += 100) lotes.push(ids.slice(i, i + 100));
  await Promise.all(lotes.map(async lote => {
    const [{ data }, { data: usados }] = await Promise.all([
      t.from("ticketeria_pedido_itens").select("id, pedido_id, quantidade, preco_centavos, ingresso_id").in("pedido_id", lote),
      t.from("ticketeria_ingressos_emitidos").select("item_id").in("pedido_id", lote).not("usado_em", "is", null).is("cancelado_em", null),
    ]);
    for (const it of data ?? []) itens.push({ id: it.id, pedido_id: it.pedido_id, quantidade: it.quantidade, preco_centavos: it.preco_centavos, categoria: categoria.get(it.ingresso_id) ?? "outra" });
    for (const u of usados ?? []) entradas[u.item_id] = (entradas[u.item_id] ?? 0) + 1;
  }));
  const lugaresDaSala: Record<string, number> = {};
  for (const s of setores ?? []) lugaresDaSala[s.sala_id] = (lugaresDaSala[s.sala_id] ?? 0) + s.lugares;
  const lista = (eventos ?? []).map(e => ({ id: e.id, titulo: e.titulo }));
  return {
    pedidos, itens, sessoes: (sessoes ?? []) as SessaoDoPainel[], lugaresDaSala, agora, entradas,
    marketing: comEventoDosEnvios(marketing, (sessoes ?? []) as SessaoDoPainel[]),
    tituloDoEvento: Object.fromEntries(lista.map(e => [e.id, e.titulo])), eventos: lista,
  };
}

/** As fontes de anúncio ligadas na loja (Meta, Google Ads): a conexão ativa é a que já lê os números. */
export async function conexoesDeMidia(admin: Admin, lojaId: string): Promise<Record<"meta" | "google_ads" | "ga4", boolean>> {
  const { data } = await clienteDaTicketeria(admin).from("ticketeria_conexoes_midia").select("provedor, situacao").eq("loja_id", lojaId);
  const ativa = (p: string) => (data ?? []).some(c => c.provedor === p && c.situacao === "ativa");
  return { meta: ativa("meta"), google_ads: ativa("google_ads"), ga4: ativa("ga4") };
}

/** Todas as linhas de uma consulta, em páginas de 1.000 (a consulta sem .range() corta em silêncio). */
async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const linhas: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw new Error(error.message);
    linhas.push(...(data ?? []));
    if ((data ?? []).length < 1000) return linhas;
  }
}

const vazio = (): Omit<FatoDeMarketing, "dia" | "canal" | "evento" | "campanha"> => ({ gasto: 0, impressoes: 0, alcance: 0, cliques: 0, visitas: 0, enviados: 0, aberturas: 0, cliquesEmail: 0 });
const NOME_DA_REDE: Record<string, string> = { meta: "Meta Ads", google_ads: "Google Ads" };
type MarketingLido = MarketingDosPaineis & { sessaoDoEnvio: Map<number, string> };

/**
 * O marketing da loja para os painéis: o gasto, as impressões, o alcance e os cliques do Meta e do Google Ads (por dia e por campanha);
 * as ações cadastradas à mão (o gasto espalhado pelos dias da ação; a de "anúncio pago" sai quando a conexão já traz esse gasto, como no modelo);
 * as visitas do site (Google Analytics) por canal; e os e-mails de divulgação (enviados, abertos, cliques), com o assunto como campanha.
 */
async function marketingDaLoja(admin: Admin, lojaId: string): Promise<MarketingLido> {
  const t = clienteDaTicketeria(admin);
  const [{ data: conexoes }, midia, porCampanhaLida, { data: campanhas }, { data: acoes }, visitas, { data: envios }] = await Promise.all([
    t.from("ticketeria_conexoes_midia").select("id, provedor, situacao").eq("loja_id", lojaId),
    todas(async (de, ate) => t.from("ticketeria_midia_diaria").select("conexao_id, dia, gasto_centavos, impressoes, alcance, cliques").eq("loja_id", lojaId).order("dia", { ascending: true }).order("id", { ascending: true }).range(de, ate)),
    todas(async (de, ate) => t.from("ticketeria_campanhas_diaria").select("campanha_id, dia, gasto_centavos").eq("loja_id", lojaId).order("dia", { ascending: true }).order("id", { ascending: true }).range(de, ate)),
    t.from("ticketeria_campanhas").select("id, conexao_id, nome, evento_id").eq("loja_id", lojaId).limit(1000),
    t.from("ticketeria_acoes_divulgacao").select("nome, canal, inicio, fim, gasto_centavos, evento_id").eq("loja_id", lojaId).limit(1000),
    todas(async (de, ate) => t.from("ticketeria_visitas_diarias").select("dia, canal, sessoes").eq("loja_id", lojaId).order("dia", { ascending: true }).order("id", { ascending: true }).range(de, ate)),
    t.from("ticketeria_envios").select("assunto, sessao_id, enviados, abertos, cliques, created_at, enviado_em").eq("loja_id", lojaId).neq("situacao", "falhou").limit(1000),
  ]);
  const provedor = new Map((conexoes ?? []).map(c => [c.id, c.provedor]));
  const ativa = (p: string) => (conexoes ?? []).some(c => c.provedor === p && c.situacao === "ativa");
  const rede = (conexao: string) => NOME_DA_REDE[provedor.get(conexao) ?? ""] ?? "Anúncios";

  const fatos: FatoDeMarketing[] = [];
  const doAnuncio: FatoDeMarketing[] = midia.map(m => ({ ...vazio(), dia: m.dia, canal: rede(m.conexao_id), evento: null, campanha: null, gasto: Number(m.gasto_centavos), impressoes: Number(m.impressoes), alcance: Number(m.alcance), cliques: Number(m.cliques) }));
  fatos.push(...doAnuncio);
  const haGastoDeAnuncio = doAnuncio.some(f => f.gasto > 0);

  const campanha = new Map((campanhas ?? []).map(c => [c.id, c]));
  const porCampanha: FatoDeMarketing[] = porCampanhaLida.flatMap(l => {
    const c = campanha.get(l.campanha_id);
    return c ? [{ ...vazio(), dia: l.dia, canal: rede(c.conexao_id), evento: c.evento_id, campanha: c.nome, gasto: Number(l.gasto_centavos) }] : [];
  });
  // Sem as campanhas lidas (conexão antiga), o gasto por rede entra como "Sem campanha": o total por campanha continua batendo com o total.
  if (!porCampanha.length) porCampanha.push(...doAnuncio.filter(f => f.gasto > 0).map(f => ({ ...vazio(), dia: f.dia, canal: f.canal, evento: null, campanha: null, gasto: f.gasto })));

  for (const a of acoes ?? []) {
    if (haGastoDeAnuncio && canalDoGasto(a.canal) === "anuncio-pago") continue;
    for (const l of gastoDasAcoes([{ nome: a.nome, canal: a.canal, inicio: a.inicio, fim: a.fim, gasto_centavos: a.gasto_centavos }])) {
      const f = { ...vazio(), dia: l.dia, canal: rotuloDoCanal(a.canal), evento: a.evento_id, campanha: a.nome, gasto: l.centavos };
      fatos.push(f);
      porCampanha.push(f);
    }
  }
  for (const v of visitas) fatos.push({ ...vazio(), dia: v.dia, canal: rotuloDoCanal(v.canal), evento: null, campanha: null, visitas: Number(v.sessoes) });
  const sessaoDoEnvio = new Map<number, string>();
  for (const e of envios ?? []) {
    if (e.sessao_id) sessaoDoEnvio.set(fatos.length, e.sessao_id);
    fatos.push({ ...vazio(), dia: diaNoFuso(e.enviado_em ?? e.created_at), canal: "E-mail", evento: null, campanha: e.assunto, enviados: e.enviados, aberturas: e.abertos, cliquesEmail: e.cliques });
  }
  return { fatos, porCampanha, sessaoDoEnvio, fontes: { meta: ativa("meta"), google_ads: ativa("google_ads"), ga4: ativa("ga4"), acoes: (acoes ?? []).some(a => a.gasto_centavos > 0) } };
}

/** O e-mail mandado para o público de uma sessão conta para o evento dela. */
function comEventoDosEnvios(m: MarketingLido, sessoes: SessaoDoPainel[]): MarketingDosPaineis {
  const evento = new Map(sessoes.map(s => [s.id, s.evento_id]));
  const fatos = m.fatos.map((f, i) => { const s = m.sessaoDoEnvio.get(i); return s ? { ...f, evento: evento.get(s) ?? null } : f; });
  return { fatos, porCampanha: m.porCampanha, fontes: m.fontes };
}

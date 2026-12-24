import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { DIAS_DE_SOSSEGO, montarDecisoes, parDaEspera, type CasaParaDecidir, type Decisao, type EventoParaDecidir } from "@/lib/ticketeria/decisoes";
import { diaNoFuso } from "@/lib/ticketeria/divulgacao";
import { vendasPorSessao } from "@/lib/ticketeria/esgotamento-servidor";
import { esperaDaLoja } from "@/lib/ticketeria/espera-servidor";
import { situacaoDaSessao } from "@/lib/ticketeria/eventos";
import { todas } from "@/lib/ticketeria/modelo-servidor";
import { quadrosDaLoja } from "@/lib/ticketeria/precificacao-servidor";
import { PARTE_QUE_ESGOTA } from "@/lib/ticketeria/esgotamento";
import { previsaoDaLoja } from "@/lib/ticketeria/previsao-sessao-servidor";

type Admin = SupabaseClient<Database>;
/** Quantos eventos esgotados olhar de uma vez: cada um pede a previsão da casa inteira. */
const MAX_ESGOTADOS = 3;

/** Lê a casa e monta as decisões. Só leitura, com a chave de serviço: quem chama já conferiu que a pessoa edita a Ticketeria da loja. */
export async function decisoesDaLoja(admin: Admin, lojaId: string, agora: number = Date.now()): Promise<Decisao[]> {
  const t = clienteDaTicketeria(admin), certo = <T>(r: { data: T | null; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data as T; };
  const eventos = certo(await t.from("ticketeria_eventos").select("id, titulo, situacao, created_at").eq("loja_id", lojaId).in("situacao", ["rascunho", "publicado"]));
  if (!eventos.length) return [];
  const sessoes = await todas(async (de, ate) => t.from("ticketeria_sessoes").select("id, evento_id, local_id, sala_id, inicio, fim, abertura_portas, cancelada_em, created_at").in("evento_id", eventos.map(e => e.id)).is("cancelada_em", null).gt("inicio", new Date(agora).toISOString()).order("id").range(de, ate));
  if (!sessoes.length) return [];
  const comSessao = eventos.filter(e => sessoes.some(s => s.evento_id === e.id)), ids = comSessao.map(e => e.id), locaisIds = [...new Set(sessoes.map(s => s.local_id))];
  const [locais, setores, ingressos, dinamicos, conta, espera] = await Promise.all([
    t.from("ticketeria_locais").select("id, fuso").in("id", locaisIds).then(certo),
    t.from("ticketeria_setores").select("id, local_id, sala_id, nome, lugares").in("local_id", locaisIds).eq("arquivado", false).then(certo),
    todas(async (de, ate) => t.from("ticketeria_ingressos").select("id, evento_id, setor_id, categoria, arquivado, meia_de").in("evento_id", ids).order("id").range(de, ate)),
    t.from("ticketeria_preco_dinamico").select("evento_id").in("evento_id", ids).eq("ativo", true).then(certo),
    t.from("ticketeria_contas_asaas").select("situacao").eq("loja_id", lojaId).maybeSingle(),
    esperaDaLoja(admin, lojaId),
  ]);
  const lotes = (await Promise.all(emBlocos(ingressos.map(i => i.id)).map(async b => certo(await t.from("ticketeria_lotes").select("id, ingresso_id, ordem, preco_centavos, vendas_inicio, vendas_fim").in("ingresso_id", b))))).flat();
  const precos = (await Promise.all(emBlocos(sessoes.map(s => s.id)).map(async b => certo(await t.from("ticketeria_precos_da_sessao").select("sessao_id, lote_id, preco_centavos, updated_at").in("sessao_id", b))))).flat();
  const publicados = comSessao.filter(e => e.situacao === "publicado").map(e => e.id), sozinhos = new Set(dinamicos.map(d => d.evento_id));
  const idsPublicados = new Set(publicados);
  const [quadros, vendas] = await Promise.all([
    quadrosDaLoja(admin, lojaId, publicados.filter(id => !sozinhos.has(id)), agora),
    vendasPorSessao(admin, sessoes.filter(s => idsPublicados.has(s.evento_id)).map(s => s.id)),
  ]);
  const fuso = new Map(locais.map(l => [l.id, l.fuso])), limite = new Date(agora - DIAS_DE_SOSSEGO * 86_400_000).toISOString();
  const lugares = new Map<string, number>();
  for (const s of setores) if (s.sala_id) lugares.set(s.sala_id, (lugares.get(s.sala_id) ?? 0) + s.lugares);

  const montados: EventoParaDecidir[] = comSessao.map(e => {
    const dele = sessoes.filter(s => s.evento_id === e.id).sort((a, b) => a.inicio.localeCompare(b.inicio)), idsDele = new Set(dele.map(s => s.id));
    const locaisDele = new Set(dele.map(s => s.local_id)), ingressosDele = ingressos.filter(i => i.evento_id === e.id), idsDosIngressos = new Set(ingressosDele.map(i => i.id));
    const lotesDele = lotes.filter(l => idsDosIngressos.has(l.ingresso_id)), quadro = quadros.get(e.id) ?? null, precosDele = precos.filter(p => idsDele.has(p.sessao_id));
    return {
      id: e.id, titulo: e.titulo, situacao: e.situacao === "rascunho" ? "rascunho" : "publicado", criadoEm: e.created_at, quadro, procura: null,
      sessoes: dele.map(s => {
        const cabem = lugares.get(s.sala_id) ?? 0, vendidos = (vendas.get(s.id) ?? []).reduce((n, v) => n + v.quantidade, 0);
        return { id: s.id, local_id: s.local_id, sala_id: s.sala_id, inicio: s.inicio, fim: s.fim, abertura_portas: s.abertura_portas, fuso: fuso.get(s.local_id) ?? "America/Sao_Paulo", situacao: situacaoDaSessao(s, agora), vendidos, lugares: cabem, esgotou: cabem > 0 && vendidos >= PARTE_QUE_ESGOTA * cabem, direcao: null, motivo: null };
      }),
      catalogo: {
        setores: setores.filter(s => locaisDele.has(s.local_id)).map(s => ({ id: s.id, local_id: s.local_id, sala_id: s.sala_id, nome: s.nome })),
        ingressos: ingressosDele.map(i => ({ id: i.id, setor_id: i.setor_id, categoria: i.categoria, arquivado: i.arquivado, meia_de: i.meia_de })), lotes: lotesDele,
        precos: precosDele.map(p => ({ sessao_id: p.sessao_id, lote_id: p.lote_id, preco_centavos: p.preco_centavos })),
      },
      precoRecente: new Set(precosDele.filter(p => p.updated_at > limite).map(p => p.sessao_id)), ultimaSessaoCriadaEm: dele.map(s => s.created_at).sort().at(-1) ?? null,
    };
  });
  // A previsão de uma sessão a mais, só dos eventos com sessão esgotada por vir.
  await Promise.all(montados.filter(e => e.situacao === "publicado" && e.sessoes.some(s => s.esgotou)).slice(0, MAX_ESGOTADOS).map(async e => {
    const p = (await previsaoDaLoja(admin, lojaId, e.id, diaNoFuso(new Date(agora)))).evento;
    if (p?.procura) e.procura = { procura: p.procura, opcoes: p.opcoes };
  }));
  const comEspera = espera.sessoes.map(s => s.id), hoje = diaNoFuso(new Date(agora));
  const avisados = comEspera.length ? certo(await t.from("ticketeria_espera").select("sessao_id, ingresso_id, avisado_em").in("sessao_id", comEspera).gt("avisado_em", new Date(agora - 2 * 86_400_000).toISOString())) : [];
  const casa: CasaParaDecidir = {
    eventos: montados, espera, contaAprovada: conta.data?.situacao === "aprovada", inicioDaSessao: new Map(sessoes.map(s => [s.id, s.inicio])),
    avisouHoje: new Set(avisados.filter(a => a.avisado_em && diaNoFuso(a.avisado_em) === hoje).map(a => parDaEspera(a.sessao_id, a.ingresso_id))),
  };
  return montarDecisoes(casa, agora);
}

/** Listas grandes de ids vão em blocos: o endereço do pedido tem limite, e o Supabase corta em 1.000 linhas sem avisar. */
function emBlocos(ids: readonly string[], tamanho = 150): string[][] {
  return Array.from({ length: Math.ceil(ids.length / tamanho) }, (_, i) => ids.slice(i * tamanho, (i + 1) * tamanho));
}

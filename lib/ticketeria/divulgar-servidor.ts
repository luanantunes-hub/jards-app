import "server-only";
import type { Json } from "@/lib/supabase/types";
import { LINHA_DO_JEITO, lerPecas, linhaDasPecas, marcaDoCadastro, type FatosDoEvento, type Peca } from "@/lib/ticketeria/divulgar";
import { enderecoDoEvento } from "@/lib/ticketeria/evento-site";
import { ROTULO_DA_CLASSIFICACAO, partesNoFuso } from "@/lib/ticketeria/eventos";
import { MAX_SESSOES_NA_LISTA, estadoNaApi } from "@/lib/ticketeria/integracao";
import { JEITO_PADRAO, jeitoParaIA, lerJeito, type Jeito } from "@/lib/ticketeria/jeito-da-casa";
import type { autorizarLoja } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { semMarcas } from "@/lib/ticketeria/texto-rico";
import { vitrineDaSessao } from "@/lib/ticketeria/vitrine-servidor";
import { createAdminClient } from "@/lib/supabase/admin";

// O que “Divulgar” lê e guarda. As peças e o jeito são da CASA, não de cada pessoa: moram em ticketeria_montagens, cuja linha é de quem gravou, e vale a mais nova da loja.

type Autorizada = Extract<Awaited<ReturnType<typeof autorizarLoja>>, { loja: unknown }>;

/** O evento como o público o vê agora: as próximas sessões, o menor preço à venda e os endereços. Null se ele não é desta loja. */
export async function fatosDoEvento(a: Autorizada, eventoId: string, origem: string, agora = Date.now()): Promise<FatosDoEvento | null> {
  const [{ data: e }, { data: loja }] = await Promise.all([
    a.admin.from("ticketeria_eventos").select("id, slug, titulo, artista, descricao, classificacao, situacao").eq("id", eventoId).eq("loja_id", a.loja.id).maybeSingle(),
    a.admin.from("ticketeria_lojas").select("nome").eq("id", a.loja.id).maybeSingle(),
  ]);
  if (!e) return null;
  const { data: sessoes } = await a.admin.from("ticketeria_sessoes").select("id, local_id, inicio").eq("evento_id", e.id).is("cancelada_em", null).gt("inicio", new Date(agora).toISOString()).order("inicio").limit(200);
  const lista = sessoes ?? [], ids = [...new Set(lista.map(s => s.local_id))];
  const { data: locais } = ids.length ? await a.admin.from("ticketeria_locais").select("id, nome, endereco, cidade, uf, fuso").in("id", ids) : { data: [] };
  const vitrines = e.situacao === "publicado" ? await Promise.all(lista.slice(0, MAX_SESSOES_NA_LISTA).map(s => vitrineDaSessao(createAdminClient(), s.id, agora))) : [];
  const estados = vitrines.map(v => (v ? estadoNaApi(v) : null));
  const precos = vitrines.flatMap(v => v?.ingressos.flatMap(i => i.faixas.filter(x => x.livres > 0).slice(0, 1).map(x => x.preco_centavos)) ?? []);
  let site: string | null = null;
  if (e.situacao === "publicado") {
    const { data: s } = await a.admin.from("ticketeria_sites").select("id, situacao").eq("loja_id", a.loja.id).maybeSingle();
    const { data: d } = s?.situacao === "publicado" ? await a.admin.from("ticketeria_site_dominios").select("dominio").eq("site_id", s.id).eq("situacao", "ativo").order("created_at").limit(1) : { data: null };
    if (d?.[0]) site = enderecoDoEvento(d[0].dominio, e.slug);
  }
  return {
    casa: loja?.nome ?? "", titulo: e.titulo, artista: e.artista, descricao: semMarcas(e.descricao ?? "").trim(), classificacao: e.classificacao ? ROTULO_DA_CLASSIFICACAO[e.classificacao] ?? null : null,
    sessoes: lista.map((s, i) => {
      const l = locais?.find(x => x.id === s.local_id), p = partesNoFuso(s.inicio, l?.fuso ?? "America/Sao_Paulo");
      return { id: s.id, dia: p.dia, hora: p.hora, local: l?.nome ?? "", endereco: l?.endereco ?? null, cidade: [l?.cidade, l?.uf].filter(Boolean).join("/") || null, aVenda: estados[i] === "aberta" };
    }),
    preco: precos.length ? { menor: Math.min(...precos), unico: new Set(precos).size === 1 } : null,
    site, origem, ano: Number(partesNoFuso(new Date(agora).toISOString(), "America/Sao_Paulo").dia.slice(0, 4)),
  };
}

const maisNova = async (a: Autorizada, tela: string): Promise<unknown[]> => {
  const { data } = await a.admin.from("ticketeria_montagens").select("montagem").eq("loja_id", a.loja.id).eq("tela", tela).order("updated_at", { ascending: false }).limit(1);
  return Array.isArray(data?.[0]?.montagem) ? (data[0].montagem as unknown[]) : [];
};
const gravar = async (a: Autorizada, tela: string, valor: readonly unknown[]): Promise<boolean> => {
  const { error } = await a.admin.from("ticketeria_montagens").upsert({ loja_id: a.loja.id, user_id: a.user.id, tela, organization_id: a.loja.organization_id, montagem: valor as unknown as Json, updated_at: new Date().toISOString() });
  if (error) console.error("[ticketeria] divulgar:", error.message);
  return !error;
};

/** As peças guardadas, e se o nome ou a descrição do evento mudaram depois delas. */
export async function lerPecasDoEvento(a: Autorizada, eventoId: string, f: FatosDoEvento): Promise<{ pecas: Peca[]; mudou: boolean }> {
  const linha = await maisNova(a, linhaDasPecas(eventoId)), pecas = lerPecas(linha), marca = (linha.find(x => x && typeof x === "object" && "marca" in x) as { marca?: unknown } | undefined)?.marca;
  return { pecas, mudou: pecas.length > 0 && typeof marca === "string" && marca !== marcaDoCadastro(f) };
}
/** `marca` nova só quando os textos foram escritos agora: mexer numa peça não esconde que as outras envelheceram. */
export async function gravarPecas(a: Autorizada, eventoId: string, pecas: readonly Peca[], f: FatosDoEvento, novaMarca: boolean): Promise<boolean> {
  const antes = novaMarca ? null : ((await maisNova(a, linhaDasPecas(eventoId))).find(x => x && typeof x === "object" && "marca" in x) as { marca: string } | undefined);
  return gravar(a, linhaDasPecas(eventoId), [antes ?? { marca: marcaDoCadastro(f) }, ...lerPecas(pecas)]);
}

export async function lerJeitoDaCasa(a: Autorizada): Promise<Jeito> {
  const [j] = await maisNova(a, LINHA_DO_JEITO);
  return j ? lerJeito(j) : JEITO_PADRAO;
}
export const gravarJeitoDaCasa = (a: Autorizada, j: Jeito) => gravar(a, LINHA_DO_JEITO, [lerJeito(j)]);
/** O jeito em instrução, para quem escreve para o público. Se não deu para ler, a escrita segue sem ele. */
export const jeitoNaIA = async (a: Autorizada, comExemplos = true): Promise<string> => { try { return jeitoParaIA(await lerJeitoDaCasa(a), comExemplos); } catch { return ""; } };

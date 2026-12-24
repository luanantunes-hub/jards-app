import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clienteDaProducao } from "@/lib/producao/cliente";
import { diasDaProgramacaoDoEspaco } from "@/lib/producao/programacao-publica";
import type { DiaPublico } from "@/lib/producao/programacao";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { blocosDoJson, corDoTema, espacosDosBlocos, eventosDosBlocos, hostDoPedido, ordemDasPaginas, type Bloco } from "@/lib/ticketeria/site";
import { appUrl } from "@/lib/email/config";
import { agoraDoServidor } from "@/lib/ticketeria/contagem";
import { agendaDosEventos, type ItemDaAgenda } from "@/lib/ticketeria/evento-site";
import { lerAparencia, type AparenciaDoSite } from "@/lib/ticketeria/aparencia";
import { eventosDaLoja } from "@/lib/ticketeria/integracao-servidor";
import type { EventoNaApi } from "@/lib/ticketeria/integracao";
import { diaEHoraDoEvento } from "@/lib/ticketeria/pagamento/ingressos";
import { ROTULO_DA_CLASSIFICACAO } from "@/lib/ticketeria/eventos";
import { conteudoPeloEndereco, conteudosDoEvento, conteudosParaOsBlocos, enderecosDosConteudos, menuComConteudos } from "@/lib/ticketeria/conteudos-servidor";
import type { ConteudoPublico, ItemPublico } from "@/lib/ticketeria/conteudos";
import type { Database } from "@/lib/supabase/types";

// O site público da loja (Ticketeria, T1; desenho da PD12.1): o que a página de um domínio da pessoa mostra. Sem login: o servidor
// lê com a chave de serviço e só devolve o que está PUBLICADO (nunca o rascunho), de um site publicado, num domínio ativo
// (conferido o DNS e a posse). O que não existe ou não está no ar responde igual: "não encontrado".

type Admin = SupabaseClient<Database>;

/** A programação de cada espaço citado num bloco, pelo id do espaço. */
export type ProgramacoesDoSite = Record<string, DiaPublico[]>;

/** Uma sessão à venda mostrada num bloco de ingressos: quando, onde e o endereço da página de compra (no endereço do Jards, não no do site da pessoa). */
export type SessaoParaComprar = { id: string; quando: string; local: string; url: string };
export type IngressosDoSite = Record<string, SessaoParaComprar[]>;

export type SitePublico = {
  titulo: string; cor: string; tema: string; organizacao: string;
  menu: { slug: string; titulo: string }[];
  pagina: { slug: string; titulo: string; blocos: Bloco[]; descricao: string | null; imagem: string | null };
  /** A hora do servidor (ms) ao montar a página, para a contagem regressiva. */
  agora: number;
  /** Os eventos da Agenda, quando a página tem um bloco de agenda. */
  agenda?: ItemDaAgenda[];
  /** O menu e o rodapé escolhidos para o site, e a página do primeiro evento publicado (para onde o botão de ingressos leva quando não tem endereço). */
  aparencia: AparenciaDoSite;
  caminhoDoPrimeiroEvento: string | null;
  /** As sessões confirmadas dos espaços que os blocos de programação citam (só os da organização do site). */
  programacoes: ProgramacoesDoSite;
  /** As sessões que ainda vão acontecer de cada evento citado num bloco de ingressos, pelo id do evento. */
  ingressos: IngressosDoSite;
  /** Os conteúdos da casa citados num bloco (notícias, elenco), só com o que está no ar. */
  conteudos: Record<string, ConteudoPublico>;
};

/**
 * As programações que os blocos da página mostram. Só entra espaço da Produção da MESMA organização do site: um bloco que cite o
 * espaço de outra organização (o JSON não tem chave no banco) fica vazio.
 */
export async function programacoesDosBlocos(admin: Admin, organizationId: string, blocos: readonly Bloco[]): Promise<ProgramacoesDoSite> {
  const ids = espacosDosBlocos(blocos);
  if (ids.length === 0) return {};
  const { data: espacos } = await clienteDaProducao(admin).from("producao_espacos").select("id").in("id", ids).eq("organization_id", organizationId);
  const daOrganizacao = (espacos ?? []).map(espaco => espaco.id);
  const listas = await Promise.all(daOrganizacao.map(async id => [id, (await diasDaProgramacaoDoEspaco(admin, id)).dias] as const));
  return Object.fromEntries(listas);
}

/**
 * As sessões que os blocos de ingressos mostram. Só entra evento PUBLICADO da MESMA organização do site (o JSON do bloco não tem chave no banco); as sessões são as que ainda vão
 * acontecer e não foram canceladas, as próximas primeiro, até 12 por evento. Cada uma leva ao endereço da página de compra.
 */
export async function ingressosDosBlocos(admin: Admin, organizationId: string, blocos: readonly Bloco[], origem: string = appUrl()): Promise<IngressosDoSite> {
  return sessoesDosEventos(admin, organizationId, eventosDosBlocos(blocos), origem);
}
async function sessoesDosEventos(admin: Admin, organizationId: string, ids: readonly string[], origem: string): Promise<IngressosDoSite> {
  if (ids.length === 0) return {};
  const t = clienteDaTicketeria(admin);
  const { data: eventos } = await t.from("ticketeria_eventos").select("id").in("id", [...ids]).eq("organization_id", organizationId).eq("situacao", "publicado");
  const publicados = (eventos ?? []).map(e => e.id);
  if (publicados.length === 0) return {};
  const { data: sessoes } = await t.from("ticketeria_sessoes").select("id, evento_id, local_id, inicio").in("evento_id", publicados).is("cancelada_em", null).gt("inicio", new Date().toISOString()).order("inicio");
  const idsDosLocais = [...new Set((sessoes ?? []).map(s => s.local_id))];
  const { data: locais } = idsDosLocais.length > 0 ? await t.from("ticketeria_locais").select("id, nome, cidade, uf, fuso").in("id", idsDosLocais) : { data: [] };
  const local = new Map((locais ?? []).map(l => [l.id, l]));
  const saida: IngressosDoSite = {};
  for (const s of sessoes ?? []) {
    const l = local.get(s.local_id);
    const lista = (saida[s.evento_id] ??= []);
    if (lista.length >= 12) continue;
    const quando = diaEHoraDoEvento(s.inicio, l?.fuso ?? "America/Sao_Paulo");
    lista.push({ id: s.id, quando: quando.charAt(0).toUpperCase() + quando.slice(1), local: [l?.nome, [l?.cidade, l?.uf].filter(Boolean).join("/")].filter(Boolean).join(", "), url: `${origem.replace(/\/$/, "")}/comprar/${s.id}` });
  }
  return saida;
}

/** Os eventos de um item (Ana Lima, a notícia da estreia) que ainda têm sessão, com a próxima: só os publicados da loja do site. */
export type EventoEmCartaz = { slug: string; titulo: string; quando: string; local: string; /** Quantas sessões além da próxima. */ mais: number };
export async function eventosEmCartaz(admin: Admin, organizationId: string, lojaId: string, ids: readonly string[]): Promise<EventoEmCartaz[]> {
  if (ids.length === 0) return [];
  const [{ data: eventos }, sessoes] = await Promise.all([
    clienteDaTicketeria(admin).from("ticketeria_eventos").select("id, slug, titulo").in("id", [...ids]).eq("loja_id", lojaId).eq("situacao", "publicado"),
    sessoesDosEventos(admin, organizationId, ids, appUrl()),
  ]);
  return ids.flatMap(id => { const e = eventos?.find(x => x.id === id), [proxima, ...outras] = sessoes[id] ?? []; return e && proxima ? [{ slug: e.slug, titulo: e.titulo, quando: proxima.quando, local: proxima.local, mais: outras.length }] : []; });
}

/** A página do primeiro evento publicado da loja ("/e/<slug>"), para o botão de ingressos do menu quando o produtor não escolheu um endereço; nulo se não há evento ou se o botão não precisa dele. */
export async function caminhoDoPrimeiroEvento(admin: Admin, lojaId: string, aparencia: AparenciaDoSite): Promise<string | null> {
  if (aparencia.cabecalho.botao_rotulo === "" || aparencia.cabecalho.botao_url !== "") return null;
  const { data } = await clienteDaTicketeria(admin).from("ticketeria_eventos").select("slug").eq("loja_id", lojaId).eq("situacao", "publicado").order("created_at").limit(1).maybeSingle();
  return data ? `/e/${data.slug}` : null;
}

/** O site publicado num domínio ativo, ou null. */
export async function siteNoAr(admin: Admin, host: string) {
  const dominio = hostDoPedido(host);
  if (dominio === "") return null;
  const ticketeria = clienteDaTicketeria(admin);
  const { data: registro, error } = await ticketeria.from("ticketeria_site_dominios").select("site_id, situacao").eq("dominio", dominio).maybeSingle();
  if (error) throw new Error("não foi possível conferir o domínio");
  if (!registro || registro.situacao !== "ativo") return null;
  const { data: site } = await ticketeria.from("ticketeria_sites").select("id, organization_id, loja_id, nome, titulo, cor, tema, aparencia, situacao").eq("id", registro.site_id).maybeSingle();
  if (!site || site.situacao !== "publicado") return null;
  return site;
}

/** A página `slug` do site que está no ar no domínio `host`, ou null. */
export async function paginaPublicaDoDominio(admin: Admin, host: string, slug: string): Promise<SitePublico | null> {
  const site = await siteNoAr(admin, host);
  if (!site) return null;
  const { data: paginas } = await clienteDaTicketeria(admin).from("ticketeria_site_paginas").select("slug, titulo, ordem, blocos_publicados, descricao, imagem_url, publicada_em").eq("site_id", site.id).not("blocos_publicados", "is", null);
  const publicadas = ordemDasPaginas(paginas ?? []);
  const atual = publicadas.find(pagina => pagina.slug === slug);
  if (!atual) return null;
  const blocos = blocosDoJson(atual.blocos_publicados);
  const aparencia = lerAparencia(site.aparencia);
  const [organizacao, programacoes, ingressos, agenda, primeiroEvento, conteudos, menu] = await Promise.all([
    admin.from("organizations").select("nome").eq("id", site.organization_id).maybeSingle(),
    programacoesDosBlocos(admin, site.organization_id, blocos),
    ingressosDosBlocos(admin, site.organization_id, blocos),
    agendaDosBlocos(admin, site.loja_id, blocos),
    caminhoDoPrimeiroEvento(admin, site.loja_id, aparencia),
    conteudosParaOsBlocos(admin, site.loja_id, blocos),
    menuComConteudos(admin, site.loja_id, publicadas.map(pagina => ({ slug: pagina.slug, titulo: pagina.titulo }))),
  ]);
  return {
    titulo: site.titulo ?? site.nome,
    cor: corDoTema(site.cor),
    tema: site.tema,
    organizacao: (organizacao.data as { nome?: string | null } | null)?.nome ?? "",
    menu,
    pagina: { slug: atual.slug, titulo: atual.titulo, blocos, descricao: atual.descricao, imagem: atual.imagem_url },
    agora: agoraDoServidor(),
    programacoes,
    ingressos,
    conteudos,
    aparencia,
    caminhoDoPrimeiroEvento: primeiroEvento,
    ...(agenda ? { agenda } : {}),
  };
}

/** As páginas publicadas do site que está no ar no domínio (para o sitemap), ou null se o domínio não tem site no ar. */
export async function paginasPublicadasDoDominio(admin: Admin, host: string): Promise<{ slug: string; publicada_em: string | null }[] | null> {
  const site = await siteNoAr(admin, host);
  if (!site) return null;
  const { data: paginas } = await clienteDaTicketeria(admin).from("ticketeria_site_paginas").select("slug, titulo, ordem, publicada_em").eq("site_id", site.id).not("blocos_publicados", "is", null);
  return ordemDasPaginas(paginas ?? []).map(pagina => ({ slug: pagina.slug, publicada_em: pagina.publicada_em }));
}

/** A Agenda dos blocos: os eventos publicados da loja com sessão por vir (nulo se nenhum bloco da página é de agenda, para não gastar a consulta). */
export async function agendaDosBlocos(admin: Admin, lojaId: string, blocos: readonly Bloco[], origem: string = appUrl()): Promise<ItemDaAgenda[] | null> {
  if (!blocos.some(b => b.tipo === "agenda" || (b.tipo === "capa" && b.layout === "proximo"))) return null;
  return agendaDosEventos((await eventosDaLoja(admin, lojaId, origem)).eventos);
}

export type EventoPublicoDoDominio = {
  titulo: string; cor: string; tema: string; organizacao: string; agora: number;
  aparencia: AparenciaDoSite; caminhoDoPrimeiroEvento: string | null;
  menu: { slug: string; titulo: string }[];
  evento: EventoNaApi;
  /** O elenco, as notícias e o que mais a casa ligou a este evento, só o que está no ar. */
  conteudos: ConteudoPublico[];
};

/** A página do evento `slug` do site que está no ar no domínio `host`, ou null (site fora do ar, evento que não existe ou não está publicado: tudo responde igual). */
export async function eventoPublicoDoDominio(admin: Admin, host: string, slug: string): Promise<EventoPublicoDoDominio | null> {
  const site = await siteNoAr(admin, host);
  if (!site) return null;
  const t = clienteDaTicketeria(admin);
  const { data: evento } = await t.from("ticketeria_eventos").select("id, situacao").eq("loja_id", site.loja_id).eq("slug", slug).maybeSingle();
  if (!evento || evento.situacao !== "publicado") return null;
  const [{ data: paginas }, lista, organizacao, conteudos] = await Promise.all([
    t.from("ticketeria_site_paginas").select("slug, titulo, ordem, publicada_em").eq("site_id", site.id).not("blocos_publicados", "is", null),
    eventosDaLoja(admin, site.loja_id, appUrl()),
    admin.from("organizations").select("nome").eq("id", site.organization_id).maybeSingle(),
    conteudosDoEvento(admin, site.loja_id, evento.id),
  ]);
  const achado = lista.eventos.find(e => e.id === evento.id);
  // Evento publicado sem sessão por vir: a página ainda abre (com o título e a frase de espera), com as sessões vazias.
  const doEvento: EventoNaApi = achado ?? await eventoSemSessoes(admin, evento.id);
  return {
    titulo: site.titulo ?? site.nome, cor: corDoTema(site.cor), tema: site.tema, organizacao: (organizacao.data as { nome?: string | null } | null)?.nome ?? "", agora: agoraDoServidor(),
    aparencia: lerAparencia(site.aparencia), caminhoDoPrimeiroEvento: await caminhoDoPrimeiroEvento(admin, site.loja_id, lerAparencia(site.aparencia)),
    menu: await menuComConteudos(admin, site.loja_id, ordemDasPaginas(paginas ?? []).map(pagina => ({ slug: pagina.slug, titulo: pagina.titulo }))), evento: doEvento, conteudos,
  };
}

export type ConteudoPublicoDoDominio = Pick<EventoPublicoDoDominio, "titulo" | "cor" | "tema" | "aparencia" | "caminhoDoPrimeiroEvento" | "menu"> & { conteudo: ConteudoPublico; /** null: a página é a lista. */ item: ItemPublico | null; /** Onde ver o que a página do item conta. */ emCartaz: EventoEmCartaz[] };

/** A página que se monta sozinha: a lista de um conteúdo da casa, ou um item dela. null se não existe ou não está no ar. */
export async function conteudoPublicoDoDominio(admin: Admin, host: string, slug: string, slugDoItem: string | null): Promise<ConteudoPublicoDoDominio | null> {
  const site = await siteNoAr(admin, host);
  if (!site) return null;
  const conteudo = await conteudoPeloEndereco(admin, site.loja_id, slug), item = conteudo?.itens.find(i => i.slug === slugDoItem) ?? null;
  if (!conteudo || (slugDoItem !== null && !item)) return null;
  const aparencia = lerAparencia(site.aparencia);
  const { data: paginas } = await clienteDaTicketeria(admin).from("ticketeria_site_paginas").select("slug, titulo, ordem, publicada_em").eq("site_id", site.id).not("blocos_publicados", "is", null);
  const [menu, primeiroEvento, emCartaz] = await Promise.all([
    menuComConteudos(admin, site.loja_id, ordemDasPaginas(paginas ?? []).map(pagina => ({ slug: pagina.slug, titulo: pagina.titulo }))),
    caminhoDoPrimeiroEvento(admin, site.loja_id, aparencia),
    eventosEmCartaz(admin, site.organization_id, site.loja_id, item?.eventos ?? []),
  ]);
  return { titulo: site.titulo ?? site.nome, cor: corDoTema(site.cor), tema: site.tema, aparencia, caminhoDoPrimeiroEvento: primeiroEvento, menu, conteudo, item, emCartaz };
}

/** Os endereços dos conteúdos no ar do site do domínio (para o sitemap). */
export async function conteudosPublicadosDoDominio(admin: Admin, host: string): Promise<{ caminho: string; atualizado_em: string | null }[]> {
  const site = await siteNoAr(admin, host);
  return site ? enderecosDosConteudos(admin, site.loja_id) : [];
}

async function eventoSemSessoes(admin: Admin, id: string): Promise<EventoNaApi> {
  const { data: e } = await clienteDaTicketeria(admin).from("ticketeria_eventos").select("id, slug, titulo, descricao, imagem_url, classificacao").eq("id", id).maybeSingle();
  if (!e) throw new Error("evento_inexistente");
  return { id: e.id, slug: e.slug, titulo: e.titulo, descricao: e.descricao, classificacao: e.classificacao ? ROTULO_DA_CLASSIFICACAO[e.classificacao] ?? null : null, imagem: e.imagem_url, sessoes: [] };
}

/** Os eventos publicados do site no ar no domínio (para o sitemap), ou null se o domínio não tem site no ar. */
export async function eventosPublicadosDoDominio(admin: Admin, host: string): Promise<{ slug: string; atualizado_em: string }[] | null> {
  const site = await siteNoAr(admin, host);
  if (!site) return null;
  const { data } = await clienteDaTicketeria(admin).from("ticketeria_eventos").select("slug, updated_at").eq("loja_id", site.loja_id).eq("situacao", "publicado").order("created_at");
  return (data ?? []).map(e => ({ slug: e.slug, atualizado_em: e.updated_at }));
}

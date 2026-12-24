import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { conteudosDosBlocos, type Bloco } from "@/lib/ticketeria/site";
import { MAX_ITENS, paraOSite, type ConteudoPublico, type LinhaDoConteudo } from "@/lib/ticketeria/conteudos";
import type { Database } from "@/lib/supabase/types";

// Os conteúdos da casa para o site: só da loja do site e só o que está no ar (a coluna no_ar guarda a versão publicada; o rascunho nem é lido). Na prévia (`rascunho`), como está
// escrito agora. Se a leitura falhar, o site segue sem eles: uma notícia que não veio não derruba a página.

type Cliente = SupabaseClient<Database>;
const DE_CONTEUDO = "id, nome, singular, slug, campos, jeito, ordenar, no_menu, ordem";

async function comItens(cliente: Cliente, linhas: readonly LinhaDoConteudo[], rascunho: boolean): Promise<ConteudoPublico[]> {
  return Promise.all(linhas.map(async linha => {
    const t = clienteDaTicketeria(cliente).from("ticketeria_conteudo_itens");
    if (rascunho) {
      const { data } = await t.select("id, slug, titulo, valores, eventos, ordem, no_ar_em, created_at").eq("conteudo_id", linha.id).limit(MAX_ITENS);
      return paraOSite(linha, (data ?? []).map(l => ({ ...l, no_ar: null })), true);
    }
    const { data } = await t.select("id, slug, ordem, no_ar, no_ar_em, created_at").eq("conteudo_id", linha.id).not("no_ar", "is", null).limit(MAX_ITENS);
    return paraOSite(linha, (data ?? []).map(l => ({ ...l, titulo: "", valores: {}, eventos: null })));
  }));
}

/** O que os blocos da página mostram, pelo id do conteúdo. O JSON do bloco não tem chave no banco: só entra o que é da mesma loja. */
export async function conteudosParaOsBlocos(cliente: Cliente, lojaId: string, blocos: readonly Bloco[], rascunho = false): Promise<Record<string, ConteudoPublico>> {
  const ids = conteudosDosBlocos(blocos);
  if (!ids.length) return {};
  const { data } = await clienteDaTicketeria(cliente).from("ticketeria_conteudos").select(DE_CONTEUDO).eq("loja_id", lojaId).in("id", ids);
  return Object.fromEntries((await comItens(cliente, data ?? [], rascunho)).map(c => [c.id, c]));
}

/** O conteúdo que mora em /slug; null se não existe ou se não tem nada no ar. */
export async function conteudoPeloEndereco(cliente: Cliente, lojaId: string, slug: string, rascunho = false): Promise<ConteudoPublico | null> {
  const { data } = await clienteDaTicketeria(cliente).from("ticketeria_conteudos").select(DE_CONTEUDO).eq("loja_id", lojaId).eq("slug", slug).maybeSingle();
  const [conteudo] = data ? await comItens(cliente, [data], rascunho) : [];
  return conteudo && (rascunho || conteudo.itens.length) ? conteudo : null;
}

/** O que a página de um evento mostra sozinha: os itens no ar ligados a ele, por cadastro. As pessoas vêm antes das notícias. */
export async function conteudosDoEvento(cliente: Cliente, lojaId: string, eventoId: string): Promise<ConteudoPublico[]> {
  const t = clienteDaTicketeria(cliente);
  const { data: conteudos } = await t.from("ticketeria_conteudos").select(DE_CONTEUDO).eq("loja_id", lojaId).order("ordem").order("created_at");
  if (!conteudos?.length) return [];
  const { data } = await t.from("ticketeria_conteudo_itens").select("id, conteudo_id, slug, ordem, no_ar, no_ar_em, created_at").in("conteudo_id", conteudos.map(c => c.id)).contains("no_ar", { eventos: [eventoId] }).limit(MAX_ITENS);
  const cheios = conteudos.map(c => paraOSite(c, (data ?? []).filter(i => i.conteudo_id === c.id).map(l => ({ ...l, titulo: "", valores: {}, eventos: null })))).filter(c => c.itens.length);
  return [...cheios.filter(c => c.jeito === "retratos"), ...cheios.filter(c => c.jeito !== "retratos")];
}

/** Os conteúdos com algo no ar: o endereço de cada um e dos itens dele. */
async function noAr(cliente: Cliente, lojaId: string, soDoMenu: boolean) {
  const busca = clienteDaTicketeria(cliente).from("ticketeria_conteudos").select("id, nome, slug").eq("loja_id", lojaId).order("ordem").order("created_at");
  const { data } = await (soDoMenu ? busca.eq("no_menu", true) : busca);
  return data ?? [];
}

/** O menu do site com os conteúdos que a casa pôs nele, depois das páginas. Uma página com o mesmo endereço vale no lugar da lista automática, e sem nada no ar o conteúdo não aparece. */
export async function menuComConteudos(cliente: Cliente, lojaId: string, paginas: { slug: string; titulo: string }[], rascunho = false): Promise<{ slug: string; titulo: string }[]> {
  const candidatos = (await noAr(cliente, lojaId, true)).filter(c => !paginas.some(p => p.slug === c.slug));
  const com = await Promise.all(candidatos.map(async c => {
    if (rascunho) return true;
    const { data } = await clienteDaTicketeria(cliente).from("ticketeria_conteudo_itens").select("id").eq("conteudo_id", c.id).not("no_ar", "is", null).limit(1);
    return Boolean(data?.length);
  }));
  return [...paginas, ...candidatos.filter((_, i) => com[i]).map(c => ({ slug: c.slug, titulo: c.nome }))];
}

/** Os endereços dos conteúdos no ar, para o sitemap: a lista e cada item, com o dia em que foi ao ar. */
export async function enderecosDosConteudos(cliente: Cliente, lojaId: string): Promise<{ caminho: string; atualizado_em: string | null }[]> {
  const listas = await Promise.all((await noAr(cliente, lojaId, false)).map(async c => {
    const { data } = await clienteDaTicketeria(cliente).from("ticketeria_conteudo_itens").select("slug, no_ar_em").eq("conteudo_id", c.id).not("no_ar", "is", null).order("no_ar_em", { ascending: false }).limit(MAX_ITENS);
    return data?.length ? [{ caminho: c.slug, atualizado_em: data[0].no_ar_em }, ...data.map(i => ({ caminho: `${c.slug}/${i.slug}`, atualizado_em: i.no_ar_em }))] : [];
  }));
  return listas.flat();
}

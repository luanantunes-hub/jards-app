"use client";

import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { lerConteudo, lerItem, MAX_ITENS, slugDoConteudo, slugDoItem, type Campo, type Conteudo, type Ficha, type Item, type ItemLido, type Valores } from "@/lib/ticketeria/conteudos";
import type { Json } from "@/lib/supabase/types";

// Conteúdos no navegador: lê e grava com as regras de acesso de quem está logado (só quem edita a Ticketeria escreve). As duas leituras da IA passam pela rota do servidor.

type Falha = { erro: string };
export const DE_CONTEUDO = "id, nome, singular, slug, campos, jeito, ordenar, no_menu, ordem";
export const DE_ITEM = "id, slug, titulo, valores, eventos, ordem, no_ar, no_ar_em, created_at";
type ErroDoBanco = { code?: string; message?: string };
/** As tabelas ainda não existem neste banco. */
export const semTabela = (e: ErroDoBanco | null) => e?.code === "42P01" || e?.code === "PGRST205";
const dizer = (e: ErroDoBanco | null, oQue: string) => (e?.code === "42501" ? "Só quem edita a Ticketeria pode mudar os conteúdos." : e?.code === "23505" ? "Já existe um com esse endereço. Tente outro nome." : `Não foi possível ${oQue}. Tente de novo.`);
const json = (v: unknown) => v as Json;

export type AcoesDosConteudos = ReturnType<typeof acoesDosConteudos>;
export function acoesDosConteudos({ lojaId, organizationId, paginas }: { lojaId: string; organizationId: string; /** Os endereços das páginas do site. */ paginas: readonly string[] }) {
  const t = () => clienteDaTicketeria(createClient());
  async function perguntar(corpo: object): Promise<Record<string, unknown>> {
    try {
      const r = await fetch(`/api/ticketeria/lojas/${lojaId}/conteudos/ler`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
      return r.ok ? ((await r.json()) as Record<string, unknown>) : { aviso: "Não deu agora. Tente de novo." };
    } catch { return { aviso: "Sem conexão. Tente de novo." }; }
  }
  return {
    async criar(ficha: Ficha, existentes: readonly Conteudo[]): Promise<Conteudo | Falha> {
      const { data, error } = await t().from("ticketeria_conteudos").insert({
        organization_id: organizationId, loja_id: lojaId, nome: ficha.nome, singular: ficha.singular, campos: json(ficha.campos), jeito: ficha.jeito, ordenar: ficha.ordenar, no_menu: ficha.no_menu,
        slug: slugDoConteudo(ficha.nome, [...paginas, ...existentes.map(c => c.slug)]), ordem: Math.max(0, ...existentes.map(c => c.ordem + 1)),
      }).select(DE_CONTEUDO).single();
      return data ? lerConteudo(data) : { erro: dizer(error, "criar o cadastro") };
    },
    async mudar(id: string, m: Partial<Pick<Conteudo, "nome" | "singular" | "campos" | "jeito" | "ordenar" | "no_menu">>): Promise<string | null> {
      const { data, error } = await t().from("ticketeria_conteudos").update({ ...m, ...(m.campos ? { campos: json(m.campos) } : {}) } as never).eq("id", id).select("id");
      return error || !data?.length ? dizer(error ?? { code: "42501" }, "salvar") : null;
    },
    async apagar(id: string): Promise<string | null> {
      const { data, error } = await t().from("ticketeria_conteudos").delete().eq("id", id).select("id");
      return error || !data?.length ? dizer(error ?? { code: "42501" }, "apagar") : null;
    },
    async itens(conteudo: Conteudo): Promise<Item[] | null> {
      const { data, error } = await t().from("ticketeria_conteudo_itens").select(DE_ITEM).eq("conteudo_id", conteudo.id).order("ordem").limit(MAX_ITENS);
      return error ? null : (data ?? []).map(l => lerItem(l, conteudo.campos));
    },
    async criarItens(conteudo: Conteudo, novos: readonly ItemLido[], existentes: readonly Item[]): Promise<Item[] | Falha> {
      if (existentes.length + novos.length > MAX_ITENS) return { erro: `Cada cadastro guarda até ${MAX_ITENS} itens.` };
      const usados = new Set(existentes.map(i => i.slug)), primeira = Math.max(0, ...existentes.map(i => i.ordem + 1));
      const linhas = novos.map((n, i) => { const slug = slugDoItem(n.titulo, usados); usados.add(slug); return { organization_id: organizationId, conteudo_id: conteudo.id, slug, titulo: n.titulo, valores: json(n.valores), ordem: primeira + i }; });
      const { data, error } = await t().from("ticketeria_conteudo_itens").insert(linhas).select(DE_ITEM);
      return data ? data.map(l => lerItem(l, conteudo.campos)).sort((a, b) => a.ordem - b.ordem) : { erro: dizer(error, novos.length > 1 ? "criar a lista" : "criar") };
    },
    async mudarItem(id: string, m: { titulo?: string; valores?: Valores; ordem?: number }): Promise<string | null> {
      const { data, error } = await t().from("ticketeria_conteudo_itens").update({ ...m, ...(m.valores ? { valores: json(m.valores) } : {}) } as never).eq("id", id).select("id");
      return error || !data?.length ? dizer(error ?? { code: "42501" }, "salvar") : null;
    },
    async apagarItens(ids: readonly string[]): Promise<string | null> {
      const { data, error } = await t().from("ticketeria_conteudo_itens").delete().in("id", [...ids]).select("id");
      return error || !data?.length ? dizer(error ?? { code: "42501" }, "apagar") : null;
    },
    async publicar(ids: readonly string[], noAr: boolean): Promise<string | null> {
      const { data, error } = await t().rpc("fn_ticketeria_conteudo_publicar", { p_itens: [...ids], p_no_ar: noAr });
      return error || !data ? dizer(error ?? { code: "42501" }, noAr ? "pôr no ar" : "tirar do ar") : null;
    },
    /** A frase que os modelos prontos não alcançam. */
    lerFicha: (frase: string) => perguntar({ frase }) as Promise<{ ficha?: Ficha; nada?: true; teto?: true; desligada?: true; aviso?: string }>,
    /** Os itens de um texto corrido. */
    lerTexto: (texto: string, c: { singular: string; campos: readonly Campo[] }) => perguntar({ texto, singular: c.singular, campos: c.campos }) as Promise<{ itens?: ItemLido[]; teto?: true; desligada?: true; aviso?: string }>,
  };
}

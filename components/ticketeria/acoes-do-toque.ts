// Grava o que se tocou nas sessões (lib/ticketeria/toque-nas-sessoes.ts), com o "Desfazer". Várias sessões mudam juntas: se uma falha, as que já tinham mudado voltam,
// para a tela nunca ficar com metade do pedido.

import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { mensagemDoErroDoCatalogo } from "@/lib/ticketeria/catalogo";
import { mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";
import type { MudancaDePreco, SessaoNova, SessaoTocavel } from "@/lib/ticketeria/toque-nas-sessoes";
import type { Marca } from "@/components/ticketeria/acoes-do-evento";

export type ResultadoDoToque = Marca | { aviso: string };
type Falha = { code?: string; message?: string } | null;
const t = () => clienteDaTicketeria(createClient());
const SEM_LINHA = { message: "" };

/** Faz todos os passos ao mesmo tempo; se algum falha, volta os que deram certo e devolve a falha. */
async function todosOuNenhum(passos: readonly { fazer: () => Promise<Falha>; voltar: () => Promise<Falha> }[]): Promise<Falha> {
  const r = await Promise.all(passos.map(p => p.fazer().catch((): Falha => SEM_LINHA)));
  const falha = r.find(e => e) ?? null;
  if (falha) await Promise.all(passos.filter((_, i) => !r[i]).map(p => p.voltar().catch(() => null)));
  return falha;
}
async function comVolta(passos: readonly { fazer: () => Promise<Falha>; voltar: () => Promise<Falha> }[], texto: string, mensagem: (e: { code?: string; message?: string }) => string): Promise<ResultadoDoToque> {
  const falha = await todosOuNenhum(passos);
  if (falha) return { aviso: mensagem(falha) };
  return { texto, desfazer: async () => { const e = await todosOuNenhum(passos.map(p => ({ fazer: p.voltar, voltar: p.fazer }))); return e ? mensagem(e) : null; } };
}

export async function gravarPrecos(organizationId: string, mudancas: readonly MudancaDePreco[], texto: string): Promise<ResultadoDoToque> {
  const gravar = (m: MudancaDePreco, preco: number | null) => async (): Promise<Falha> => (preco === null
    ? (await t().from("ticketeria_precos_da_sessao").delete().eq("sessao_id", m.sessao).eq("lote_id", m.lote)).error
    : (await t().from("ticketeria_precos_da_sessao").upsert({ organization_id: organizationId, sessao_id: m.sessao, lote_id: m.lote, preco_centavos: preco }, { onConflict: "sessao_id,lote_id" })).error);
  return comVolta(mudancas.map(m => ({ fazer: gravar(m, m.para), voltar: gravar(m, m.antes) })), texto, mensagemDoErroDoCatalogo);
}

type Campos = { local_id?: string; sala_id?: string; inicio?: string; fim?: string | null; abertura_portas?: string | null; cancelada_em?: string | null };
/** Muda cada sessão para os campos novos dela. Sem linha gravada (sem permissão), conta como falha. */
export async function mudarSessoes(mudancas: readonly { id: string; antes: Campos; depois: Campos }[], texto: string): Promise<ResultadoDoToque> {
  const gravar = (id: string, campos: Campos) => async (): Promise<Falha> => { const r = await t().from("ticketeria_sessoes").update(campos).eq("id", id).select("id"); return r.error ?? (r.data?.length ? null : { code: "42501" }); };
  return comVolta(mudancas.map(m => ({ fazer: gravar(m.id, m.depois), voltar: gravar(m.id, m.antes) })), texto, mensagemDoErroDoEvento);
}

export async function criarSessoes(organizationId: string, eventoId: string, novas: readonly SessaoNova[], texto: string): Promise<ResultadoDoToque> {
  const { data, error } = await t().from("ticketeria_sessoes").insert(novas.map(n => ({ organization_id: organizationId, evento_id: eventoId, local_id: n.local_id, ...(n.sala_id ? { sala_id: n.sala_id } : {}), inicio: n.inicio, fim: n.fim, abertura_portas: n.abertura_portas }))).select("id");
  if (error || !data?.length) return { aviso: mensagemDoErroDoEvento(error ?? { code: "42501" }) };
  const ids = data.map(d => d.id);
  return {
    texto,
    desfazer: async () => {
      // Publicado, o banco não apaga sessão: ela se cancela.
      if (!(await t().from("ticketeria_sessoes").delete().in("id", ids)).error) return null;
      const r = await t().from("ticketeria_sessoes").update({ cancelada_em: new Date().toISOString() }).in("id", ids);
      return r.error ? mensagemDoErroDoEvento(r.error) : null;
    },
  };
}

/** Só em rascunho. O Desfazer marca as mesmas sessões de novo, com os preços próprios que elas tinham. */
export async function apagarSessoes(organizationId: string, eventoId: string, sessoes: readonly SessaoTocavel[], precos: readonly { sessao_id: string; lote_id: string; preco_centavos: number }[], texto: string): Promise<ResultadoDoToque> {
  const { error } = await t().from("ticketeria_sessoes").delete().in("id", sessoes.map(s => s.id));
  if (error) return { aviso: mensagemDoErroDoEvento(error) };
  const dela = precos.filter(p => sessoes.some(s => s.id === p.sessao_id));
  return {
    texto,
    desfazer: async () => {
      const r = await t().from("ticketeria_sessoes").insert(sessoes.map(s => ({ id: s.id, organization_id: organizationId, evento_id: eventoId, local_id: s.local_id, ...(s.sala_id ? { sala_id: s.sala_id } : {}), inicio: s.inicio, fim: s.fim, abertura_portas: s.abertura_portas })));
      if (r.error) return mensagemDoErroDoEvento(r.error);
      if (!dela.length) return null;
      const p = await t().from("ticketeria_precos_da_sessao").insert(dela.map(x => ({ organization_id: organizationId, sessao_id: x.sessao_id, lote_id: x.lote_id, preco_centavos: x.preco_centavos })));
      return p.error ? mensagemDoErroDoCatalogo(p.error) : null;
    },
  };
}

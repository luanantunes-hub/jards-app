import "server-only";
import type { Json } from "@/lib/supabase/types";
import type { autorizarLoja } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { LINHAS, lerMemoria, lerTelas, type ParteDoEspaco } from "@/lib/ticketeria/meu-espaco";
import { TELAS, telaPorId, telaPropria, type Tela } from "@/lib/ticketeria/montagem";

type Autorizada = Extract<Awaited<ReturnType<typeof autorizarLoja>>, { loja: unknown }>;
/** O banco ainda não tem a tabela das montagens. */
export const semTabela = (e: { code?: string }) => e.code === "42P01" || e.code === "PGRST205";

/** As linhas da pessoa nesta loja. */
export const linhasDe = (a: Autorizada) => a.admin.from("ticketeria_montagens").select("tela, montagem, updated_at").eq("loja_id", a.loja.id).eq("user_id", a.user.id);
export const gravarLinha = (a: Autorizada, tela: string, valor: readonly unknown[], agora = new Date()) => (valor.length
  ? a.admin.from("ticketeria_montagens").upsert({ loja_id: a.loja.id, user_id: a.user.id, tela, organization_id: a.loja.organization_id, montagem: valor as unknown as Json, updated_at: agora.toISOString() })
  : a.admin.from("ticketeria_montagens").delete().eq("loja_id", a.loja.id).eq("user_id", a.user.id).eq("tela", tela));
export async function eventosDaLoja(a: Autorizada): Promise<string[]> {
  const { data } = await a.admin.from("ticketeria_eventos").select("id").eq("loja_id", a.loja.id);
  return (data ?? []).map(e => e.id);
}
export async function lerLinha(a: Autorizada, qual: ParteDoEspaco): Promise<unknown> {
  const { data } = await linhasDe(a).eq("tela", LINHAS[qual]).maybeSingle();
  return data?.montagem;
}
/** O que a pessoa pediu para a IA lembrar, em texto. */
export const lembrancasDe = async (a: Autorizada): Promise<string[]> => lerMemoria(await lerLinha(a, "memoria")).map(l => l.texto);

/** A tela pelo id. A criada pela pessoa só existe se está na lista dela: assim ninguém enche o banco de telas soltas. */
export async function acharTela(a: Autorizada, id: unknown, eventos: readonly string[]): Promise<Tela | null> {
  const t = telaPorId(id);
  if (!t || t.id === "minha") return null;
  if (Object.hasOwn(TELAS, t.id)) return t;
  const minha = lerTelas(await lerLinha(a, "telas"), eventos).find(x => x.id === t.id);
  return minha ? telaPropria(minha) : null;
}

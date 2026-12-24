// O que acontece quando a pessoa diz sim a uma decisão (lib/ticketeria/decisoes.ts). Antes de gravar, confere se a situação ainda é a que o cartão mostrou: entre
// abrir a tela e responder, alguém da equipe pode ter mexido. Volta o que foi feito, com o Desfazer, ou o motivo de não ter feito.

import { criarSessoes, gravarPrecos, type ResultadoDoToque } from "@/components/ticketeria/acoes-do-toque";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { precoMudou, type Decisao, type OpcaoDeSessao } from "@/lib/ticketeria/decisoes";
import { mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";
import type { MudancaDePreco } from "@/lib/ticketeria/toque-nas-sessoes";

/** `mudou`: a situação não é mais a do cartão, e a lista precisa ser lida de novo. */
export type ResultadoDaDecisao = Exclude<ResultadoDoToque, { aviso: string }> | { aviso: string; mudou?: true };
type De<T extends Decisao["tipo"]> = Extract<Decisao, { tipo: T }>;
const t = () => clienteDaTicketeria(createClient());
const SEM_LER = { aviso: "Não foi possível conferir agora. Tente de novo em instantes." };
const novidade = (aviso: string): ResultadoDaDecisao => ({ aviso, mudou: true });
const passou = (inicio: string) => Date.parse(inicio) <= Date.now();

export async function mudarPreco(organizationId: string, d: De<"preco">, mudancas: readonly MudancaDePreco[], efeito: string): Promise<ResultadoDaDecisao> {
  const sessoes = [...new Set(mudancas.map(m => m.sessao))];
  const [p, l, s] = await Promise.all([
    t().from("ticketeria_precos_da_sessao").select("sessao_id, lote_id, preco_centavos").in("sessao_id", sessoes),
    t().from("ticketeria_lotes").select("id, preco_centavos").in("id", [...new Set(mudancas.map(m => m.lote))]),
    t().from("ticketeria_sessoes").select("id, inicio, cancelada_em").in("id", sessoes),
  ]);
  if (p.error || l.error || s.error) return SEM_LER;
  if (precoMudou(mudancas, p.data ?? [], l.data ?? [])) return novidade("O preço mudou enquanto você decidia. Nada foi alterado.");
  if (sessoes.some(id => { const x = s.data?.find(y => y.id === id); return !x || x.cancelada_em || passou(x.inicio); })) return novidade("Uma das sessões mudou enquanto você decidia. Nada foi alterado.");
  return gravarPrecos(organizationId, mudancas, `${d.evento.titulo}: ${efeito}`);
}

export async function abrirSessao(organizationId: string, d: De<"sessao">, o: OpcaoDeSessao): Promise<ResultadoDaDecisao> {
  if (passou(o.nova.inicio)) return novidade("Essa data já passou.");
  let livre = t().from("ticketeria_sessoes").select("id, sala_id").eq("local_id", o.nova.local_id).eq("inicio", o.nova.inicio).is("cancelada_em", null);
  if (o.nova.sala_id) livre = livre.eq("sala_id", o.nova.sala_id);
  const { data, error } = await livre;
  if (error) return SEM_LER;
  if (data?.length) return novidade("Já há uma sessão nesse lugar, dia e hora.");
  return criarSessoes(organizationId, d.evento.id, [o.nova], `${d.evento.titulo}: sessão nova, ${o.rotulo}`);
}

export async function abrirVendas(d: De<"abrir">): Promise<ResultadoDaDecisao> {
  const por = (de: "rascunho" | "publicado", para: "rascunho" | "publicado") => t().from("ticketeria_eventos").update({ situacao: para }).eq("id", d.evento.id).eq("situacao", de).select("id");
  const { data, error } = await por("rascunho", "publicado");
  if (error) return { aviso: mensagemDoErroDoEvento(error) };
  if (!data?.length) return novidade("O evento mudou enquanto você decidia. Nada foi alterado.");
  return { texto: `${d.evento.titulo} está à venda`, desfazer: async () => { const r = await por("publicado", "rascunho"); return r.error ? mensagemDoErroDoEvento(r.error) : r.data?.length ? null : "O evento já mudou de situação."; } };
}

/** O e-mail que já saiu não volta: sem Desfazer. */
export async function avisarFila(lojaId: string, d: De<"espera">): Promise<ResultadoDaDecisao> {
  try {
    const r = await fetch(`/api/ticketeria/lojas/${lojaId}/espera/avisar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessao_id: d.sessao, ingresso_id: d.ingresso, quantas: d.quantas }) });
    const j = (await r.json().catch(() => ({}))) as { avisadas?: number; falharam?: number; mensagem?: string };
    if (!r.ok) return { aviso: j.mensagem ?? "Não foi possível avisar agora. Tente de novo em instantes.", ...(r.status === 409 ? { mudou: true as const } : {}) };
    const n = j.avisadas ?? 0, f = j.falharam ?? 0;
    if (n === 0) return f > 0 ? { aviso: "O e-mail não saiu para ninguém. Quem esperava continua na vez." } : novidade("Não há mais ninguém esperando.");
    return { texto: `${d.evento.titulo}: ${n === 1 ? "1 pessoa avisada" : `${n} pessoas avisadas`}${f > 0 ? `; para ${f} o e-mail não saiu, e ${f === 1 ? "ela continua" : "elas continuam"} na vez` : ""}` };
  } catch { return { aviso: "A conexão caiu. Antes de tentar de novo, veja na Lista de espera quem já foi avisado." }; }
}

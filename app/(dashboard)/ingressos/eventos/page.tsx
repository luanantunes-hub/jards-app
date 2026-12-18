"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Plus, Ticket } from "lucide-react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import type { SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { ROTULO_DA_SITUACAO_DO_EVENTO, proximaSessao, quandoDaSessao } from "@/lib/ticketeria/eventos";
import { ComoCadaDiaVende, usePrevisaoDaSessao } from "@/components/ticketeria/PrevisaoDeSessaoView";
import { AcoesNaBarra } from "@/components/ticketeria/AcoesDaBarra";
import { AssistentePequeno, pedirAoAssistente, type Foco, type Mudanca, type RespostaDoAssistente } from "@/components/ticketeria/AssistenteDaProgramacao";
import { ListContent, ListEmptyState, ListTableSurface, PrimaryListAction } from "@/components/list/ListPagePrimitives";

type Evento = { id: string; titulo: string; situacao: SituacaoDoEvento };
type Sessao = { id: string; evento_id: string; local_id: string; inicio: string; fim: string | null; cancelada_em: string | null };
type Local = { id: string; nome: string; fuso: string };

const ROTULO_DO_FILTRO: Record<SituacaoDoEvento, string> = { rascunho: "Rascunhos", publicado: "Publicados", cancelado: "Cancelados" };

/** A marca da linha que o assistente mudou: o que mudou, em poucas palavras. */
function textoDaMarca(m: Mudanca): string {
  if (m.tipo === "criar") return "Novo";
  if (m.tipo === "renomear") return `Antes: ${m.antes}`;
  return `Sessão nova: ${m.quando}`;
}

const COR_DA_SITUACAO: Record<SituacaoDoEvento, string> = { rascunho: "#6B6767", publicado: "#2E8932", cancelado: "#B23B3B" };

/** Os eventos da loja (T2): título, situação, a próxima sessão e quantas sessões há. "Novo evento" abre o assistente em tela cheia (/ingressos/eventos/novo). */
export default function IngressosPage() {
  const organizationId = useOrganizationId();
  const papel = useOrganizationRole();
  const router = useRouter();
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [locais, setLocais] = useState<Local[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [lojaId, setLojaId] = useState<string | null>(null);
  // O assistente responde na própria lista: filtra pela situação, foca um evento (com os números dele) ou muda um dado e marca a
  // linha que mudou, com "Desfazer". Depois de mudar, a lista é lida de novo (versao).
  const [filtro, setFiltro] = useState<SituacaoDoEvento | null>(null);
  const [foco, setFoco] = useState<Foco | null>(null);
  const [marca, setMarca] = useState<Mudanca | null>(null);
  const [desfazendo, setDesfazendo] = useState(false);
  const [versao, setVersao] = useState(0);
  const responder = (r: RespostaDoAssistente) => {
    setFiltro(r.filtro ?? null);
    setFoco(r.foco ?? null);
    setMarca(r.mudanca ?? null);
    const m = r.mudanca;
    if (!m) return;
    // A lista muda na hora; a leitura de novo (versao) confirma com o banco.
    if (m.tipo === "criar") setEventos(lista => [{ id: m.evento, titulo: m.titulo, situacao: "rascunho" }, ...(lista ?? [])]);
    if (m.tipo === "renomear") setEventos(lista => (lista ?? []).map(e => (e.id === m.evento ? { ...e, titulo: m.depois } : e)));
    setVersao(v => v + 1);
  };
  const desfazer = async () => {
    if (!marca || !lojaId) return;
    const m = marca;
    setDesfazendo(true);
    const r = await pedirAoAssistente(lojaId, { desfazer: m });
    setDesfazendo(false);
    if (!r.desfeito) { if (r.aviso) setErro(r.aviso); return; }
    setMarca(null);
    if (m.tipo === "criar") setEventos(lista => (lista ?? []).filter(e => e.id !== m.evento));
    if (m.tipo === "renomear") setEventos(lista => (lista ?? []).map(e => (e.id === m.evento ? { ...e, titulo: m.antes } : e)));
    setVersao(v => v + 1);
  };
  const podeEditar = podeEditarATicketeria(papel);
  // Como cada dia vende na casa: só quem edita a Ticketeria lê.
  const previsao = usePrevisaoDaSessao(podeEditar ? lojaId : null, null);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const ticketeria = clienteDaTicketeria(createClient());
      const [ev, se, lo, loja] = await Promise.all([
        ticketeria.from("ticketeria_eventos").select("id, titulo, situacao").eq("organization_id", organizationId).order("created_at", { ascending: false }),
        ticketeria.from("ticketeria_sessoes").select("id, evento_id, local_id, inicio, fim, cancelada_em").eq("organization_id", organizationId).order("inicio"),
        ticketeria.from("ticketeria_locais").select("id, nome, fuso").eq("organization_id", organizationId),
        ticketeria.from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle(),
      ]);
      if (!ativo) return;
      setEventos((ev.data ?? []) as Evento[]);
      setSessoes((se.data ?? []) as Sessao[]);
      setLocais((lo.data ?? []) as Local[]);
      setLojaId(loja.data?.id ?? null);
      setErro(ev.error || se.error || lo.error ? "Não foi possível carregar os eventos. Recarregue a página." : null);
    })();
    return () => { ativo = false; };
  }, [organizationId, versao]);

  const linhas = useMemo(() => (eventos ?? []).filter(evento => (!filtro || evento.situacao === filtro) && (!foco || evento.id === foco.evento)).map(evento => {
    const delas = sessoes.filter(sessao => sessao.evento_id === evento.id);
    const proxima = proximaSessao(delas);
    const local = proxima ? locais.find(item => item.id === proxima.local_id) : undefined;
    return { evento, total: delas.filter(sessao => !sessao.cancelada_em).length, proxima: proxima && local ? `${quandoDaSessao(proxima.inicio, local.fuso)} · ${local.nome}` : null };
  }), [eventos, sessoes, locais, filtro, foco]);
  const etiqueta = filtro ? ROTULO_DO_FILTRO[filtro] : foco ? eventos?.find(e => e.id === foco.evento)?.titulo ?? null : null;

  const novo = podeEditar ? <PrimaryListAction onClick={() => router.push("/ingressos/eventos/novo")}><Plus size={13} aria-hidden="true" /> Novo evento</PrimaryListAction> : undefined;

  return (
    <>
      <h1 className="sr-only">Programação</h1>
      {eventos && eventos.length > 0 && <AcoesNaBarra>
        <div className="flex w-full items-center gap-3 sm:w-auto">
          {podeEditar && lojaId && <AssistentePequeno pedir={pergunta => pedirAoAssistente(lojaId, { pergunta })} dica="Ex.: sessão de Hamlet domingo 20h" etiqueta={etiqueta} aoLimpar={() => { setFiltro(null); setFoco(null); }} aoResponder={responder} />}
          <div className="flex-none">{novo}</div>
        </div>
      </AcoesNaBarra>}
      <ListContent>
        {erro && <p role="alert" className="mb-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p>}
        {previsao && <ComoCadaDiaVende dias={previsao.dias} frase={previsao.frase} />}
        <ListTableSurface>
          {eventos === null ? (
            <div className="h-32 bg-black/[.02] motion-safe:animate-pulse" />
          ) : eventos.length === 0 ? (
            <ListEmptyState icon={Ticket} title="Nenhum evento ainda" action={novo} />
          ) : (
            <ul className="divide-y divide-black/[.06]">
              {linhas.map(({ evento, total, proxima }) => {
                const marcada = marca?.evento === evento.id;
                const focado = foco?.evento === evento.id ? foco : null;
                return (
                <li key={evento.id} className={`flex items-center transition-colors duration-200 ${marcada ? "bg-[#7259B5]/[.07]" : ""}`}>
                  <Link href={`/ingressos/eventos/${evento.id}`} className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition hover:bg-black/[.02] focus-visible:outline-2 focus-visible:outline-[#7259B5]">
                    <span className="min-w-0 flex-1 basis-60">
                      <span className="block truncate text-[0.8125rem] font-normal text-[#282525]">{evento.titulo}</span>
                      <span className="flex items-center gap-1.5 truncate text-[0.6875rem] text-black/45">
                        <CalendarDays size={12} aria-hidden="true" className="shrink-0 text-black/40" />
                        {proxima ?? (total === 0 ? "Sem sessões" : "Nenhuma sessão por vir")}
                      </span>
                      {focado && (
                        <span className="painel-entra mt-0.5 block truncate text-[0.6875rem] tabular-nums text-[#282525]">
                          {focado.porVir === 0 ? "Sem sessão por vir" : `${focado.porVir} ${focado.porVir === 1 ? "sessão por vir" : "sessões por vir"} · ${focado.lugares > 0 ? `${focado.vendidos.toLocaleString("pt-BR")} de ${focado.lugares.toLocaleString("pt-BR")} lugares vendidos` : `${focado.vendidos.toLocaleString("pt-BR")} vendidos`}`}
                        </span>
                      )}
                      {marcada && marca && <span className="painel-entra mt-0.5 block truncate text-[0.6875rem] text-[#5B4596]">{textoDaMarca(marca)}</span>}
                    </span>
                    <span className="text-[0.6875rem] tabular-nums text-black/45">{total} {total === 1 ? "sessão" : "sessões"}</span>
                    <span className="rounded-xl border bg-white px-2 py-1 text-[0.625rem] font-normal" style={{ borderColor: COR_DA_SITUACAO[evento.situacao] + "47", color: COR_DA_SITUACAO[evento.situacao] }}>{ROTULO_DA_SITUACAO_DO_EVENTO[evento.situacao]}</span>
                  </Link>
                  {marcada && (
                    <button type="button" onClick={() => void desfazer()} disabled={desfazendo} className="painel-entra mr-3 h-7 flex-none rounded-full px-2.5 text-[0.75rem] text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-50">Desfazer</button>
                  )}
                </li>
                );
              })}
            </ul>
          )}
        </ListTableSurface>
      </ListContent>
    </>
  );
}

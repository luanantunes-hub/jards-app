"use client";

import Link from "next/link";
import { useEffect, useImperativeHandle, useMemo, useState, useSyncExternalStore, type ReactNode, type Ref } from "react";
import { ArrowDownUp, CalendarDays, Plus, Ticket, X } from "lucide-react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import type { SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { COLUNAS, COLUNAS_PADRAO, ORDENS, QUANDOS, aplicarColunas, recorteVazio, type Coluna, type Ordem, type Quando, type Recorte } from "@/lib/ticketeria/assistente";
import { ROTULO_DA_SITUACAO_DO_EVENTO, partesNoFuso, proximaSessao } from "@/lib/ticketeria/eventos";
import { pedirAProgramacao, type AlcaDaTela, type Foco, type Mudanca, type RespostaDosEventos } from "@/components/ticketeria/AssistenteDaProgramacao";
import { ListEmptyState } from "@/components/list/ListPagePrimitives";

type Evento = { id: string; titulo: string; situacao: SituacaoDoEvento };
type Sessao = { id: string; evento_id: string; local_id: string; sala_id: string | null; inicio: string; fim: string | null; cancelada_em: string | null };
type Vendas = { vendidos: number; lugares: number };
type Local = { id: string; nome: string; cidade: string | null; fuso: string };

const ROTULO_DO_FILTRO: Record<SituacaoDoEvento, string> = { rascunho: "Rascunhos", publicado: "Publicados", cancelado: "Cancelados" };
const SITUACOES: readonly SituacaoDoEvento[] = ["rascunho", "publicado", "cancelado"];
const ROTULO_DO_QUANDO: Record<Quando, string> = { hoje: "Com sessão hoje", semana: "Com sessão esta semana", mes: "Com sessão este mês", sem_sessao: "Sem sessão por vir" };
const ROTULO_DA_ORDEM: Record<Ordem, string> = { vendas: "Do mais vendido", data: "Da sessão mais próxima", nome: "De A a Z" };
const SEM_RECORTE: Recorte = { situacao: null, quando: null, ordem: null };

/** As colunas: o título, a largura (rem, no computador) e se o número fica à direita. A escolha (pelo chat) fica guardada neste aparelho. */
const DA_COLUNA: Record<Coluna, { titulo: string; largura: number; direita?: boolean }> = {
  quando: { titulo: "Próxima sessão", largura: 13 },
  onde: { titulo: "Onde", largura: 12 },
  sessoes: { titulo: "Sessões", largura: 6, direita: true },
  vendidos: { titulo: "Vendidos", largura: 8, direita: true },
  situacao: { titulo: "Situação", largura: 6 },
};
const CHAVE_DAS_COLUNAS = "jards:programacao-colunas";
const AVISO_DAS_COLUNAS = "jards:programacao-colunas-mudou";
/** A escolha guardada, lida como texto (estável entre leituras); no servidor e sem escolha, null (= o padrão). */
const colunasGuardadas = {
  ler: () => { try { return window.localStorage.getItem(CHAVE_DAS_COLUNAS); } catch { return null; } },
  ouvir: (avisar: () => void) => { window.addEventListener(AVISO_DAS_COLUNAS, avisar); window.addEventListener("storage", avisar); return () => { window.removeEventListener(AVISO_DAS_COLUNAS, avisar); window.removeEventListener("storage", avisar); }; },
  gravar: (colunas: readonly Coluna[]) => { try { window.localStorage.setItem(CHAVE_DAS_COLUNAS, JSON.stringify(colunas)); } catch { /* vale só nesta tela */ } window.dispatchEvent(new Event(AVISO_DAS_COLUNAS)); },
};
function lerColunas(texto: string | null): Coluna[] {
  try {
    const v = JSON.parse(texto ?? "null") as unknown;
    if (Array.isArray(v)) return v.filter((c): c is Coluna => COLUNAS.includes(c as Coluna));
  } catch { /* escolha inválida: vale o padrão */ }
  return [...COLUNAS_PADRAO];
}
/** A próxima opção da lista, dando a volta: tocar numa peça troca o valor dela. */
const seguinte = <T,>(lista: readonly T[], atual: T) => lista[(lista.indexOf(atual) + 1) % lista.length];

/** Até quando vale o "quando" (no relógio de quem olha): fim de hoje, do domingo ou do mês. */
function limiteDoQuando(quando: Exclude<Quando, "sem_sessao">): number {
  const d = new Date();
  if (quando === "semana") d.setDate(d.getDate() + ((7 - d.getDay()) % 7));
  if (quando === "mes") d.setMonth(d.getMonth() + 1, 0);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

const DIA_CURTO = new Map<string, Intl.DateTimeFormat>();
/** O dia da sessão como se fala numa lista: "dom. 20 dez" (com o ano só quando não é este ano), no fuso do local. */
function diaCurto(iso: string, fuso: string): string {
  let formato = DIA_CURTO.get(fuso);
  if (!formato) { formato = new Intl.DateTimeFormat("pt-BR", { timeZone: fuso, weekday: "short", day: "numeric", month: "short", year: "numeric" }); DIA_CURTO.set(fuso, formato); }
  const p = Object.fromEntries(formato.formatToParts(new Date(iso)).map(x => [x.type, x.value.replace(".", "")]));
  return `${p.weekday}. ${p.day} ${p.month}${p.year !== String(new Date().getFullYear()) ? ` ${p.year}` : ""}`;
}

/** Uma peça do recorte: tocar troca o valor; o "x" tira. */
function Peca({ rotulo, icone, aoTrocar, aoTirar }: { rotulo: string; icone?: ReactNode; aoTrocar: () => void; aoTirar: () => void }) {
  return (
    <span className="painel-entra inline-flex h-7 items-center rounded-full border border-black/12 bg-white text-[0.8125rem] text-[#282525]">
      <button type="button" onClick={aoTrocar} title="Trocar" className="flex h-full items-center gap-1.5 rounded-l-full pl-3 pr-1 transition-colors hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]">
        {icone}{rotulo}
      </button>
      <button type="button" onClick={aoTirar} aria-label={`Tirar ${rotulo}`} className="grid h-full w-7 place-items-center rounded-r-full text-black/40 transition-colors hover:bg-black/[.04] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]">
        <X size={12} aria-hidden="true" />
      </button>
    </span>
  );
}
const COR_DA_SITUACAO: Record<SituacaoDoEvento, string> = { rascunho: "#6B6767", publicado: "#2E8932", cancelado: "#B23B3B" };

/** Leva a linha que o chat mudou para a vista (a lista pode ser longa e a tela pode ter acabado de trocar). */
const rolarAteAMarca = () => setTimeout(() => document.querySelector("[data-marcado]")?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 200);

/** A marca da linha que o chat mudou: o que mudou, em poucas palavras. */
function textoDaMarca(m: Mudanca): string {
  if (m.tipo === "criar") return "Novo";
  if (m.tipo === "renomear") return `Antes: ${m.antes}`;
  return `Sessão nova: ${m.quando}`;
}

/**
 * A tela Eventos da Programação: título, situação, a próxima sessão e quantas sessões há. O chat (na página) responde aqui: molda a
 * lista (o recorte: situação, quando e ordem, mostrado em peças em cima dela que a pessoa tira ou troca), foca um evento (com os
 * números dele) ou muda um dado e marca a linha que mudou, com "Desfazer". O que responde ao pedido vem para frente: pedindo vendas,
 * cada linha mostra quanto vendeu; pedindo datas, a data da próxima sessão fica em destaque. Depois de mudar, a lista é lida de novo.
 */
export function EventosDaProgramacao({ ref, lojaId, novo, aoCriar }: { ref?: Ref<AlcaDaTela<RespostaDosEventos>>; lojaId: string | null; novo: ReactNode; aoCriar: () => void }) {
  const organizationId = useOrganizationId();
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [locais, setLocais] = useState<Local[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Recorte>(SEM_RECORTE);
  const [vendas, setVendas] = useState<Map<string, Vendas> | null>(null);
  // As colunas que a pessoa pediu ao chat, guardadas neste aparelho (no servidor, o padrão).
  const colunasTexto = useSyncExternalStore(colunasGuardadas.ouvir, colunasGuardadas.ler, () => null);
  const colunas = useMemo(() => lerColunas(colunasTexto), [colunasTexto]);
  // "Por vir" é contado a partir de quando a tela abriu (a lista é lida de novo a cada mudança).
  const [agora] = useState(() => Date.now());
  const [foco, setFoco] = useState<Foco | null>(null);
  const [marca, setMarca] = useState<Mudanca | null>(null);
  const [desfazendo, setDesfazendo] = useState(false);
  const [versao, setVersao] = useState(0);

  useImperativeHandle(ref, () => ({
    responder(r) {
      // Pôr ou tirar coluna não mexe no recorte: a lista continua a mesma, com outras colunas.
      if (r.colunas) {
        colunasGuardadas.gravar(aplicarColunas(lerColunas(colunasGuardadas.ler()), r.colunas));
        return null;
      }
      setFiltro(r.filtro ?? SEM_RECORTE);
      setFoco(r.foco ?? null);
      setMarca(r.mudanca ?? null);
      const m = r.mudanca;
      if (m) {
        // A lista muda na hora; a leitura de novo (versao) confirma com o banco.
        if (m.tipo === "criar") setEventos(lista => [{ id: m.evento, titulo: m.titulo, situacao: "rascunho" }, ...(lista ?? [])]);
        if (m.tipo === "renomear") setEventos(lista => (lista ?? []).map(e => (e.id === m.evento ? { ...e, titulo: m.depois } : e)));
        setVersao(v => v + 1);
        rolarAteAMarca();
      }
      // O recorte aparece nas peças em cima da lista; no campo do chat fica só o evento em foco.
      return r.foco ? eventos?.find(e => e.id === r.foco!.evento)?.titulo ?? null : null;
    },
    limpar() { setFiltro(SEM_RECORTE); setFoco(null); },
    novo: aoCriar,
  }), [eventos, aoCriar]);

  const desfazer = async () => {
    if (!marca || !lojaId) return;
    const m = marca;
    setDesfazendo(true);
    const r = await pedirAProgramacao(lojaId, { desfazer: m, alvo: "eventos" });
    setDesfazendo(false);
    if (!r.desfeito) { if (r.aviso) setErro(r.aviso); return; }
    setMarca(null);
    if (m.tipo === "criar") setEventos(lista => (lista ?? []).filter(e => e.id !== m.evento));
    if (m.tipo === "renomear") setEventos(lista => (lista ?? []).map(e => (e.id === m.evento ? { ...e, titulo: m.antes } : e)));
    setVersao(v => v + 1);
  };

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const ticketeria = clienteDaTicketeria(createClient());
      const [ev, se, lo] = await Promise.all([
        ticketeria.from("ticketeria_eventos").select("id, titulo, situacao").eq("organization_id", organizationId).order("created_at", { ascending: false }),
        ticketeria.from("ticketeria_sessoes").select("id, evento_id, local_id, sala_id, inicio, fim, cancelada_em").eq("organization_id", organizationId).order("inicio"),
        ticketeria.from("ticketeria_locais").select("id, nome, cidade, fuso").eq("organization_id", organizationId),
      ]);
      if (!ativo) return;
      setEventos((ev.data ?? []) as Evento[]);
      setSessoes((se.data ?? []) as Sessao[]);
      setLocais((lo.data ?? []) as Local[]);
      setErro(ev.error || se.error || lo.error ? "Não foi possível carregar os eventos. Recarregue a página." : null);
    })();
    return () => { ativo = false; };
  }, [organizationId, versao]);

  // Quanto cada evento vendeu nas sessões por vir (e quantos lugares elas têm): só é lido quando o pedido fala de vendas.
  const pedeVendas = filtro.ordem === "vendas";
  // Pedindo vendas, a coluna Vendidos vem para frente mesmo que a pessoa não a tenha posto.
  const visiveis: Coluna[] = pedeVendas && !colunas.includes("vendidos") ? [...colunas, "vendidos"] : colunas;
  const mostraVendas = visiveis.includes("vendidos");
  useEffect(() => {
    if (!mostraVendas || !organizationId) return;
    let ativo = true;
    void (async () => {
      const ticketeria = clienteDaTicketeria(createClient());
      const agora = Date.now();
      const porVir = sessoes.filter(s => !s.cancelada_em && Date.parse(s.fim ?? s.inicio) >= agora);
      const eventoDaSessao = new Map(porVir.map(s => [s.id, s.evento_id]));
      const porEvento = new Map<string, Vendas>();
      const somar = (evento: string, v: Partial<Vendas>) => { const atual = porEvento.get(evento) ?? { vendidos: 0, lugares: 0 }; porEvento.set(evento, { vendidos: atual.vendidos + (v.vendidos ?? 0), lugares: atual.lugares + (v.lugares ?? 0) }); };
      const ids = porVir.map(s => s.id);
      const eventoDoPedido = new Map<string, string>();
      for (let i = 0; i < ids.length; i += 100) {
        const { data } = await ticketeria.from("ticketeria_pedidos").select("id, sessao_id").in("sessao_id", ids.slice(i, i + 100)).eq("situacao", "pago");
        for (const p of (data ?? []) as { id: string; sessao_id: string }[]) { const ev = eventoDaSessao.get(p.sessao_id); if (ev) eventoDoPedido.set(p.id, ev); }
      }
      const pedidos = [...eventoDoPedido.keys()];
      for (let i = 0; i < pedidos.length; i += 100) {
        const { data } = await ticketeria.from("ticketeria_pedido_itens").select("pedido_id, quantidade").in("pedido_id", pedidos.slice(i, i + 100));
        for (const it of (data ?? []) as { pedido_id: string; quantidade: number }[]) somar(eventoDoPedido.get(it.pedido_id)!, { vendidos: it.quantidade });
      }
      const salas = [...new Set(porVir.map(s => s.sala_id).filter((x): x is string => Boolean(x)))];
      if (salas.length) {
        const { data } = await ticketeria.from("ticketeria_setores").select("sala_id, lugares").in("sala_id", salas).eq("arquivado", false);
        const porSala = new Map<string, number>();
        for (const st of (data ?? []) as { sala_id: string; lugares: number }[]) porSala.set(st.sala_id, (porSala.get(st.sala_id) ?? 0) + st.lugares);
        for (const s of porVir) if (s.sala_id) somar(s.evento_id, { lugares: porSala.get(s.sala_id) ?? 0 });
      }
      if (ativo) setVendas(porEvento);
    })();
    return () => { ativo = false; };
  }, [mostraVendas, organizationId, sessoes]);

  const linhas = useMemo(() => {
    const lista = (eventos ?? []).filter(evento => (!filtro.situacao || evento.situacao === filtro.situacao) && (!foco || evento.id === foco.evento)).map(evento => {
      const delas = sessoes.filter(sessao => sessao.evento_id === evento.id);
      const proxima = proximaSessao(delas);
      const local = proxima ? locais.find(item => item.id === proxima.local_id) : undefined;
      const porVir = delas.filter(s => !s.cancelada_em && Date.parse(s.fim ?? s.inicio) >= agora);
      return {
        evento, porVir, inicioDaProxima: proxima ? Date.parse(proxima.inicio) : null, venda: vendas?.get(evento.id) ?? { vendidos: 0, lugares: 0 },

        proxima: proxima && local ? { dia: diaCurto(proxima.inicio, local.fuso), hora: partesNoFuso(proxima.inicio, local.fuso).hora, local: local.nome, cidade: local.cidade && local.cidade !== local.nome ? local.cidade : null } : null,
      };
    }).filter(({ porVir }) => {
      if (!filtro.quando) return true;
      if (filtro.quando === "sem_sessao") return porVir.length === 0;
      const limite = limiteDoQuando(filtro.quando);
      return porVir.some(s => Date.parse(s.inicio) <= limite);
    });
    if (filtro.ordem === "nome") lista.sort((a, b) => a.evento.titulo.localeCompare(b.evento.titulo, "pt-BR"));
    // Sem ordem pedida, a lista vem como uma agenda: da sessão mais próxima para a mais longe, e os sem data no fim.
    if (filtro.ordem === "data" || !filtro.ordem) lista.sort((a, b) => (a.inicioDaProxima ?? Infinity) - (b.inicioDaProxima ?? Infinity));
    if (filtro.ordem === "vendas") lista.sort((a, b) => b.venda.vendidos - a.venda.vendidos);
    return lista;
  }, [eventos, sessoes, locais, filtro, foco, vendas, agora]);

  const temRecorte = !recorteVazio(filtro);
  const trocar = (parte: Partial<Recorte>) => setFiltro(atual => ({ ...atual, ...parte }));
  const destacaData = filtro.quando !== null && filtro.quando !== "sem_sessao" || filtro.ordem === "data";
  // Mais um pedaço: leva ao chat (o recorte nasce de uma frase).
  const pedirMais = () => document.getElementById("assistente-programacao")?.focus();

  return (
    <>
      {erro && <p role="alert" className="mb-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p>}
      {/* As peças do pedido: a lista é uma resposta do chat, e cada parte do pedido fica à vista para tirar ou trocar. */}
      {/* Sem pedido, nada em cima: a lista começa direto nas colunas (Luan, 18/12/2026). */}
      {eventos !== null && eventos.length > 0 && temRecorte && (
        <div className="mb-4 flex max-w-[54.5rem] flex-wrap items-center gap-1.5" aria-label="Recorte da lista">
          {filtro.situacao && <Peca rotulo={ROTULO_DO_FILTRO[filtro.situacao]} aoTrocar={() => trocar({ situacao: seguinte(SITUACOES, filtro.situacao!) })} aoTirar={() => trocar({ situacao: null })} />}
          {filtro.quando && <Peca rotulo={ROTULO_DO_QUANDO[filtro.quando]} icone={<CalendarDays size={13} aria-hidden="true" className="text-black/45" />} aoTrocar={() => trocar({ quando: seguinte(QUANDOS, filtro.quando!) })} aoTirar={() => trocar({ quando: null })} />}
          {filtro.ordem && <Peca rotulo={ROTULO_DA_ORDEM[filtro.ordem]} icone={<ArrowDownUp size={13} aria-hidden="true" className="text-black/45" />} aoTrocar={() => trocar({ ordem: seguinte(ORDENS, filtro.ordem!) })} aoTirar={() => trocar({ ordem: null })} />}
          <button type="button" onClick={pedirMais} aria-label="Pedir outro recorte no chat" title="Pedir outro recorte no chat"
            className="grid size-7 place-items-center rounded-full border border-dashed border-black/20 text-black/45 transition-colors hover:border-black/35 hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]">
            <Plus size={13} aria-hidden="true" />
          </button>
          <span className="ml-auto flex items-center text-[0.75rem] text-black/45">
            {<button type="button" onClick={() => setFiltro(SEM_RECORTE)} className="rounded-full px-1 text-black/55 underline-offset-2 hover:text-[#282525] hover:underline focus-visible:outline-2 focus-visible:outline-[#7259B5]">Lista completa</button>}
          </span>
        </div>
      )}
      {/* Estilo solto (Luan, 18/12/2026): sem caixa nem divisórias; título maior e o resto numa linha só. O cinza só ao passar o mouse. */}
      <div className="-mx-3" style={{ maxWidth: `${26 + visiveis.reduce((t, c) => t + DA_COLUNA[c].largura + 1, 0)}rem` }}>
        {/* Os títulos das colunas, discretos, para o olho saber o que está lendo (só no computador). */}
        {eventos !== null && linhas.length > 0 && (
          <div aria-hidden="true" className="hidden items-center gap-4 px-3 pb-1 text-[0.6875rem] text-black/35 sm:flex">
            <span className="flex-1">Evento</span>
            {visiveis.map(c => <span key={c} className={`painel-entra flex-none ${DA_COLUNA[c].direita ? "text-right" : ""}`} style={{ width: `${DA_COLUNA[c].largura}rem` }}>{DA_COLUNA[c].titulo}</span>)}
          </div>
        )}
        {eventos === null ? (
          <div className="mx-3 h-32 rounded-xl bg-black/[.02] motion-safe:animate-pulse" />
        ) : eventos.length === 0 ? (
          <ListEmptyState icon={Ticket} title="Nenhum evento ainda" action={novo} />
        ) : linhas.length === 0 ? (
          <ListEmptyState icon={Ticket} title="Nenhum evento aqui" />
        ) : (
          <ul key={`${filtro.situacao}-${filtro.quando}-${filtro.ordem}`} className="painel-entra space-y-0.5">
            {linhas.map(({ evento, proxima, venda, porVir }) => {
              const marcada = marca?.evento === evento.id;
              const focado = foco?.evento === evento.id ? foco : null;
              const mais = visiveis.includes("sessoes") ? 0 : porVir.length - 1;
              const situacaoAVista = evento.situacao !== "publicado" && !visiveis.includes("situacao");
              const nSessoes = `${porVir.length} ${porVir.length === 1 ? "sessão" : "sessões"}`;
              const textoVendido = vendas === null ? "…" : venda.vendidos === 0 && venda.lugares === 0 ? "" : venda.lugares > 0 ? `${venda.vendidos.toLocaleString("pt-BR")} de ${venda.lugares.toLocaleString("pt-BR")}` : `${venda.vendidos.toLocaleString("pt-BR")} vendidos`;
              const situacao = <span style={{ color: COR_DA_SITUACAO[evento.situacao] }}>{ROTULO_DA_SITUACAO_DO_EVENTO[evento.situacao]}</span>;
              // Cada coluna, no computador (célula alinhada) e no celular (um pedaço da linha de baixo).
              const celula = (c: Coluna): ReactNode => {
                if (c === "quando") return proxima ? <>{proxima.dia} <span className="text-black/40">· {proxima.hora}</span>{mais > 0 && <span className="text-black/40"> · +{mais} {mais === 1 ? "data" : "datas"}</span>}</> : <span className="text-black/30">Sem data</span>;
                if (c === "onde") return proxima ? <>{proxima.local}{proxima.cidade && <span className="text-black/40"> · {proxima.cidade}</span>}</> : null;
                if (c === "sessoes") return porVir.length ? nSessoes : <span className="text-black/30">Nenhuma</span>;
                if (c === "situacao") return situacao;
                return (
                  <>
                    <span className="block text-[#282525]">{textoVendido || <span className="text-black/30">Nenhum</span>}</span>
                    {venda.lugares > 0 && <span className="mt-1 block h-1 overflow-hidden rounded-full bg-black/[.07]"><span className="block h-full rounded-full bg-[#282525]" style={{ width: `${Math.min(100, Math.round((venda.vendidos / venda.lugares) * 100))}%` }} /></span>}
                  </>
                );
              };
              const noCelular = (c: Coluna): ReactNode => {
                if (c === "quando") return proxima ? <span className={destacaData ? "text-[#282525]" : undefined}>{proxima.dia} · {proxima.hora}</span> : "Sem data";
                if (c === "onde") return proxima?.local ?? null;
                if (c === "sessoes") return nSessoes;
                if (c === "situacao") return situacao;
                return textoVendido ? <span className="text-[#282525]">{venda.lugares > 0 ? `${textoVendido} vendidos` : textoVendido}</span> : null;
              };
              const pedacos = visiveis.map(c => [c, noCelular(c)] as const).filter(([, v]) => v !== null);
              return (
                <li key={evento.id} data-marcado={marcada || undefined} className={`flex items-center rounded-lg transition-colors duration-200 ${marcada ? "bg-[#7259B5]/[.07]" : ""}`}>
                  {/* Como uma lista de compras (Luan, 18/12/2026): o nome manda; ao lado, em colunas alinhadas, o que a pessoa pediu ao
                      chat (data, onde, sessões, vendidos, situação). No celular, as colunas descem para uma linha só. */}
                  <Link href={`/ingressos/eventos/${evento.id}`} className="flex min-w-0 flex-1 items-center gap-4 rounded-lg px-3 py-2.5 transition-colors hover:bg-black/[.035] focus-visible:outline-2 focus-visible:outline-[#7259B5]">
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-baseline gap-2">
                        <span className="truncate text-[0.9375rem] font-normal text-[#282525]">{evento.titulo}</span>
                        {situacaoAVista && <span className="flex-none text-[0.75rem]">{situacao}</span>}
                      </span>
                      {pedacos.length > 0 && (
                        <span className="mt-0.5 block truncate text-[0.75rem] text-black/45 sm:hidden">
                          {pedacos.map(([c, v], k) => <span key={c}>{k > 0 && " · "}{v}</span>)}
                        </span>
                      )}
                      {focado && (
                        <span className="painel-entra mt-0.5 block truncate text-[0.75rem] tabular-nums text-[#282525]">
                          {focado.porVir === 0 ? "Sem sessão por vir" : `${focado.porVir} ${focado.porVir === 1 ? "sessão por vir" : "sessões por vir"} · ${focado.lugares > 0 ? `${focado.vendidos.toLocaleString("pt-BR")} de ${focado.lugares.toLocaleString("pt-BR")} lugares vendidos` : `${focado.vendidos.toLocaleString("pt-BR")} vendidos`}`}
                        </span>
                      )}
                      {marcada && marca && <span className="painel-entra mt-0.5 block truncate text-[0.75rem] text-[#5B4596]">{textoDaMarca(marca)}</span>}
                    </span>
                    {visiveis.map(c => (
                      <span key={c} className={`painel-entra hidden flex-none truncate text-[0.8125rem] sm:block ${DA_COLUNA[c].direita ? "text-right tabular-nums" : ""} ${c === "quando" ? `tabular-nums ${destacaData ? "text-[#282525]" : "text-black/60"}` : "text-black/60"}`} style={{ width: `${DA_COLUNA[c].largura}rem` }}>
                        {celula(c)}
                      </span>
                    ))}
                  </Link>
                  {marcada && (
                    <button type="button" onClick={() => void desfazer()} disabled={desfazendo} className="painel-entra mr-2 h-7 flex-none rounded-full px-2.5 text-[0.75rem] text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-50">Desfazer</button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

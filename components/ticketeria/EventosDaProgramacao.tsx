"use client";

import Link from "next/link";
import { useEffect, useImperativeHandle, useMemo, useState, type ReactNode, type Ref } from "react";
import { ArrowDownUp, CalendarDays, ChevronRight, Plus, Ticket, X } from "lucide-react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import type { SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { COLUNAS, COLUNAS_PADRAO, ORDENS, QUANDOS, aplicarColunas, recorteVazio, type Coluna, type Ordem, type Quando, type Recorte } from "@/lib/ticketeria/assistente";
import { ROTULO_DA_SITUACAO_DO_EVENTO, partesNoFuso, proximaSessao } from "@/lib/ticketeria/eventos";
import { pedirAProgramacao, type AlcaDaTela, type Foco, type Mudanca, type RespostaDosEventos } from "@/components/ticketeria/AssistenteDaProgramacao";
import { focarChat } from "@/lib/ticketeria/conversa-aberta";
import { ListEmptyState } from "@/components/list/ListPagePrimitives";
import { useColunasGuardadas } from "@/components/ticketeria/colunas-guardadas";
import { PolvoCarregando, TelaCarregando } from "@/components/ticketeria/PolvoCarregando";
import { CampoNoLugar } from "@/components/ticketeria/DadosDoEvento";
import { EventoNaLista, usePrecosDaLista, type EventoDaLista, type ParteDaLinha, type SessaoDaLista } from "@/components/ticketeria/EventoNaLista";
import { executarNoEvento, type Marca } from "@/components/ticketeria/acoes-do-evento";
import { catalogoDoEvento, precoNaLista, prontoParaPublicar } from "@/lib/ticketeria/evento-na-lista";
import { EM_VOLTA } from "@/components/ticketeria/PecasDoToque";
import { emPaginas } from "@/lib/ticketeria/paginas";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";

type Evento = EventoDaLista;
type Sessao = SessaoDaLista;
type Vendas = { vendidos: number; lugares: number };
type Local = { id: string; nome: string; cidade: string | null; fuso: string };

const ROTULO_DO_FILTRO: Record<SituacaoDoEvento, string> = { rascunho: "Rascunhos", publicado: "Publicados", cancelado: "Cancelados" };
const SITUACOES: readonly SituacaoDoEvento[] = ["rascunho", "publicado", "cancelado"];
const ROTULO_DO_QUANDO: Record<Quando, string> = { hoje: "Com sessão hoje", semana: "Com sessão esta semana", mes: "Com sessão este mês", sem_sessao: "Sem sessão por vir" };
const ROTULO_DA_ORDEM: Record<Ordem, string> = { vendas: "Do mais vendido", data: "Da sessão mais próxima", nome: "De A a Z" };
const SEM_RECORTE: Recorte = { situacao: null, quando: null, ordem: null };

/** As colunas: o título, a largura (rem, no computador) e se o número fica à direita. A escolha (pelo chat) fica guardada neste aparelho. */
const DA_COLUNA: Record<Coluna, { titulo: string; largura: number; direita?: boolean }> = {
  quando: { titulo: "Próxima sessão", largura: 14.5 },
  onde: { titulo: "Onde", largura: 12 },
  preco: { titulo: "Preço", largura: 8.5 },
  sessoes: { titulo: "Sessões", largura: 6, direita: true },
  vendidos: { titulo: "Vendidos", largura: 8, direita: true },
  situacao: { titulo: "Situação", largura: 6 },
};
const CHAVE_DAS_COLUNAS = "jards:programacao-colunas";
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
export function Peca({ rotulo, icone, aoTrocar, aoTirar }: { rotulo: string; icone?: ReactNode; aoTrocar: () => void; aoTirar: () => void }) {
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
/** O que se toca para mudar: no computador é o próprio texto da coluna; no celular, uma peça com área para o dedo. O amarelo é o que ainda falta. */
const TOCAVEL = "rounded-lg text-left transition-colors hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5] aria-expanded:bg-white aria-expanded:text-[#282525] aria-expanded:ring-2 aria-expanded:ring-inset aria-expanded:ring-[#7259B5]";
const NA_COLUNA = `-mx-2 block h-9 w-[calc(100%+1rem)] truncate px-2 ${TOCAVEL}`;
const NO_CELULAR = `min-h-10 max-w-full truncate px-3 text-[0.8125rem] ${TOCAVEL}`;
const FALTA = "bg-[#B07A14]/[.1] text-[#8A5A00]";
/** Cabe tudo em colunas a partir desta largura da própria lista (não da janela: o menu do lado também ocupa). */
const COLUNA_FLEX = (largura: number) => ({ flex: `0 1 ${largura}rem`, minWidth: "4.5rem" });
type Aberta = { evento: string; parte: ParteDaLinha };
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
 * O nome, a data, o lugar e o preço também se mudam tocando neles, na própria linha (components/ticketeria/EventoNaLista.tsx).
 */
export function EventosDaProgramacao({ ref, lojaId, novo, aoCriar }: { ref?: Ref<AlcaDaTela<RespostaDosEventos>>; lojaId: string | null; novo: ReactNode; aoCriar: () => void }) {
  const organizationId = useOrganizationId();
  const podeEditar = podeEditarATicketeria(useOrganizationRole());
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [locais, setLocais] = useState<Local[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Recorte>(SEM_RECORTE);
  const [vendas, setVendas] = useState<Map<string, Vendas> | null>(null);
  // As colunas que a pessoa pediu ao chat, guardadas neste aparelho (no servidor, o padrão).
  const { colunas, mudar: mudarColunas } = useColunasGuardadas(CHAVE_DAS_COLUNAS, COLUNAS, COLUNAS_PADRAO);
  // "Por vir" é contado a partir de quando a tela abriu (a lista é lida de novo a cada mudança).
  const [agora] = useState(() => Date.now());
  const [foco, setFoco] = useState<Foco | null>(null);
  const [marca, setMarca] = useState<Mudanca | null>(null);
  const [desfazendo, setDesfazendo] = useState(false);
  const [versao, setVersao] = useState(0);
  // Mudar na própria linha: o que está aberto embaixo dela, e a última mudança tocada, com o Desfazer.
  const [aberta, setAberta] = useState<Aberta | null>(null);
  const [feita, setFeita] = useState<{ evento: string; marca: Marca } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const precos = usePrecosDaLista(organizationId, sessoes, agora);

  useImperativeHandle(ref, () => ({
    responder(r) {
      // Pôr ou tirar coluna não mexe no recorte: a lista continua a mesma, com outras colunas.
      if (r.colunas) {
        const pedido = r.colunas;
        mudarColunas(atuais => aplicarColunas(atuais, pedido));
        return null;
      }
      setFiltro(r.filtro ?? SEM_RECORTE);
      setFoco(r.foco ?? null);
      setMarca(r.mudanca ?? null);
      setFeita(null);
      setAberta(null);
      const m = r.mudanca;
      if (m) {
        // A lista muda na hora; a leitura de novo (versao) confirma com o banco.
        if (m.tipo === "criar") setEventos(lista => [{ id: m.evento, loja_id: lojaId ?? "", titulo: m.titulo, situacao: "rascunho" }, ...(lista ?? [])]);
        if (m.tipo === "renomear") setEventos(lista => (lista ?? []).map(e => (e.id === m.evento ? { ...e, titulo: m.depois } : e)));
        setVersao(v => v + 1);
        rolarAteAMarca();
      }
      // O recorte aparece nas peças em cima da lista; no campo do chat fica só o evento em foco.
      return r.foco ? eventos?.find(e => e.id === r.foco!.evento)?.titulo ?? null : null;
    },
    limpar() { setFiltro(SEM_RECORTE); setFoco(null); },
    novo: aoCriar,
  }), [eventos, lojaId, aoCriar, mudarColunas]);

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

  /** Fecha a faixa e devolve o foco à parte da linha que a abriu. */
  const fechar = () => {
    if (!aberta) return;
    const alvo = `${aberta.evento}|${aberta.parte}`;
    // Enquanto gravava, pode ter aberto outra parte: essa fica.
    setAberta(atual => (atual === aberta ? null : atual));
    requestAnimationFrame(() => document.activeElement === document.body && [...document.querySelectorAll<HTMLElement>("[data-parte]")].find(e => e.dataset.parte === alvo && e.getClientRects().length > 0)?.focus({ preventScroll: true }));
  };
  const abrir = (evento: string, parte: ParteDaLinha) => { setErro(null); if (aberta?.evento === evento && aberta.parte === parte) fechar(); else setAberta({ evento, parte }); };
  /** Mudou: a linha diz o que foi, com o Desfazer, e a lista é lida de novo. A data nova pode levar a linha para outro lugar da lista. */
  const feito = (evento: string, m: Marca, continua = false) => {
    setErro(null);
    setMarca(null);
    setFeita({ evento, marca: m });
    if (!continua) fechar();
    setVersao(v => v + 1);
    rolarAteAMarca();
  };
  const mudarEvento = async (evento: Evento, acao: { tipo: "renomear"; titulo: string } | { tipo: "situacao"; situacao: "publicado" }) => {
    if (!organizationId) return;
    setOcupado(true);
    const r = await executarNoEvento(acao, { organizationId, evento: { ...evento, descricao: null, imagem_url: null, classificacao: null }, sessoes: [], locais: [], salas: [] });
    setOcupado(false);
    if ("aviso" in r) setErro(r.aviso);
    else if ("texto" in r) {
      setEventos(lista => (lista ?? []).map(e => (e.id !== evento.id ? e : acao.tipo === "renomear" ? { ...e, titulo: acao.titulo } : { ...e, situacao: acao.situacao })));
      feito(evento.id, r);
    }
  };
  const desfazerFeita = async () => {
    if (!feita?.marca.desfazer) return;
    setDesfazendo(true);
    const aviso = await feita.marca.desfazer();
    setDesfazendo(false);
    if (aviso) { setErro(aviso); return; }
    setFeita(null);
    setVersao(v => v + 1);
  };

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const ticketeria = clienteDaTicketeria(createClient());
      const [ev, se, lo] = await Promise.all([
        emPaginas<Evento>((de, ate) => ticketeria.from("ticketeria_eventos").select("id, loja_id, titulo, situacao").eq("organization_id", organizationId).order("created_at", { ascending: false }).order("id").range(de, ate)),
        emPaginas<Sessao>((de, ate) => ticketeria.from("ticketeria_sessoes").select("id, evento_id, local_id, sala_id, inicio, fim, abertura_portas, cancelada_em").eq("organization_id", organizationId).order("inicio").order("id").range(de, ate)),
        ticketeria.from("ticketeria_locais").select("id, nome, cidade, fuso").eq("organization_id", organizationId),
      ]);
      if (!ativo) return;
      setEventos(ev.data);
      setSessoes(se.data);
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
        evento, delas, porVir, lugares: new Set(porVir.map(s => s.local_id)).size, preco: precos && precoNaLista(porVir, catalogoDoEvento(precos, evento.id), agora), inicioDaProxima: proxima ? Date.parse(proxima.inicio) : null, venda: vendas?.get(evento.id) ?? { vendidos: 0, lugares: 0 },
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
  }, [eventos, sessoes, locais, filtro, foco, vendas, precos, agora]);

  const temRecorte = !recorteVazio(filtro);
  const trocar = (parte: Partial<Recorte>) => setFiltro(atual => ({ ...atual, ...parte }));
  const destacaData = filtro.quando !== null && filtro.quando !== "sem_sessao" || filtro.ordem === "data";
  // Mais um pedaço: leva ao chat (o recorte nasce de uma frase).
  const pedirMais = focarChat;

  return (
    <>
      {erro && <p role="alert" className="mb-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p>}
      {/* As peças do pedido: a lista é uma resposta do chat, e cada parte do pedido fica à vista para tirar ou trocar. */}
      {/* Sem pedido, nada em cima: a lista começa direto nas colunas (Luan, 18/12/2026). */}
      {eventos !== null && eventos.length > 0 && temRecorte && (
        <div className="mb-4 flex flex-wrap items-center gap-1.5" aria-label="Recorte da lista">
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
      {/* A lista ocupa toda a largura da área (Luan, 18/12/2026): o nome cresce, as outras colunas mantêm a largura delas. */}
      <div className="@container -mx-3">
        {/* Os títulos das colunas, discretos, para o olho saber o que está lendo (só no computador). */}
        {eventos !== null && linhas.length > 0 && (
          <div aria-hidden="true" className="hidden items-center gap-4 px-3 pb-1 text-[0.75rem] text-black/50 @min-[56rem]:flex">
            <span className="min-w-56 flex-1">Evento</span>
            {visiveis.map(c => <span key={c} className={`painel-entra truncate ${DA_COLUNA[c].direita ? "text-right" : ""}`} style={COLUNA_FLEX(DA_COLUNA[c].largura)}>{DA_COLUNA[c].titulo}</span>)}
            {podeEditar && <span className="w-14 flex-none" />}
          </div>
        )}
        {eventos === null ? (
          <TelaCarregando rotulo={"Carregando os eventos"} />
        ) : eventos.length === 0 ? (
          <ListEmptyState icon={Ticket} title="Nenhum evento ainda" action={novo} />
        ) : linhas.length === 0 ? (
          <ListEmptyState icon={Ticket} title="Nenhum evento aqui" />
        ) : (
          <ul key={`${filtro.situacao}-${filtro.quando}-${filtro.ordem}`} className="painel-entra space-y-0.5">
            {linhas.map(({ evento, delas, proxima, venda, porVir, preco, lugares }) => {
              const editavel = podeEditar && evento.situacao !== "cancelado";
              const mudou = marca?.evento === evento.id ? { texto: textoDaMarca(marca), desfazer } : feita?.evento === evento.id ? { texto: feita.marca.texto, desfazer: feita.marca.desfazer ? desfazerFeita : null } : null;
              const focado = foco?.evento === evento.id ? foco : null, parte = aberta?.evento === evento.id && editavel ? aberta.parte : null;
              const mais = visiveis.includes("sessoes") ? 0 : porVir.length - 1;
              const situacaoAVista = evento.situacao !== "publicado" && !visiveis.includes("situacao");
              const nSessoes = `${porVir.length} ${porVir.length === 1 ? "sessão" : "sessões"}`;
              const textoVendido = vendas === null ? "…" : venda.vendidos === 0 && venda.lugares === 0 ? "" : venda.lugares > 0 ? `${venda.vendidos.toLocaleString("pt-BR")} de ${venda.lugares.toLocaleString("pt-BR")}` : `${venda.vendidos.toLocaleString("pt-BR")} vendidos`;
              const situacao = <span style={{ color: COR_DA_SITUACAO[evento.situacao] }}>{ROTULO_DA_SITUACAO_DO_EVENTO[evento.situacao]}</span>;
              // Falta de verdade é nunca ter tido data: o que já aconteceu só está sem data nova.
              const faltaData = editavel && delas.length === 0;
              /** O texto de cada coluna, igual no computador e no celular; null quando não há o que dizer. */
              const texto = (c: Coluna): ReactNode => {
                if (c === "quando") return proxima ? <>{proxima.dia} <span className="opacity-85">· {proxima.hora}</span>{mais > 0 && <span className="opacity-85"> · +{mais} {mais === 1 ? "data" : "datas"}</span>}</> : faltaData ? "Que dia?" : "Sem data";
                if (c === "onde") return proxima ? <>{proxima.local}{lugares > 1 ? <span className="opacity-85"> · +{lugares - 1} {lugares === 2 ? "lugar" : "lugares"}</span> : proxima.cidade && <span className="opacity-85"> · {proxima.cidade}</span>}</> : null;
                if (c === "preco") return preco ? (preco.falta && !editavel ? "Sem preço" : preco.texto) : null;
                if (c === "sessoes") return porVir.length ? nSessoes : null;
                if (c === "situacao") return situacao;
                return textoVendido || null;
              };
              const celula = (c: Coluna): ReactNode => {
                if (c === "sessoes") return texto(c) ?? <span className="text-black/45">Nenhuma</span>;
                if (c !== "vendidos") return texto(c);
                return (
                  <>
                    <span className="block text-[#282525]">{vendas === null ? <PolvoCarregando tamanho={24} rotulo="Contando as vendas" className="justify-end" /> : textoVendido || <span className="text-black/30">Nenhum</span>}</span>
                    {venda.lugares > 0 && <span className="mt-1 block h-1 overflow-hidden rounded-full bg-black/[.07]"><span className="block h-full rounded-full bg-[#282525]/80" style={{ width: `${Math.min(100, Math.round((venda.vendidos / venda.lugares) * 100))}%` }} /></span>}
                  </>
                );
              };
              /** O que se muda tocando nesta coluna, com o que ela é para quem ouve a tela. */
              const toque = (c: Coluna) => {
                if (!editavel || texto(c) === null) return null;
                const t = c === "quando" || c === "sessoes" ? { parte: "quando" as const, rotulo: "Mudar a data", falta: c === "quando" && faltaData } : c === "onde" ? { parte: "onde" as const, rotulo: "Mudar o lugar", falta: false } : c === "preco" ? { parte: "preco" as const, rotulo: preco?.falta ? "Pôr o preço" : "Mudar o preço", falta: Boolean(preco?.falta) } : null;
                return t && { falta: t.falta, props: { type: "button" as const, "data-parte": `${evento.id}|${t.parte}`, "aria-expanded": parte === t.parte, title: t.rotulo, onClick: () => abrir(evento.id, t.parte) } };
              };
              const publicar = editavel && prontoParaPublicar(evento.situacao, preco) && (
                <button type="button" disabled={ocupado} onClick={() => void mudarEvento(evento, { tipo: "situacao", situacao: "publicado" })} className="min-h-10 flex-none rounded-lg bg-white px-3 text-[0.8125rem] text-[#282525] ring-1 ring-inset ring-black/[.16] transition hover:ring-black/40 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#7259B5] @min-[56rem]:min-h-9 @min-[56rem]:px-2.5 @min-[56rem]:text-[0.75rem]">Publicar</button>
              );
              const cor = (c: Coluna) => (c === "quando" && destacaData ? "text-[#282525]" : "text-black/60");
              const doFoco = focado && (
                <span className="painel-entra mt-0.5 block truncate text-[0.75rem] tabular-nums text-[#282525]">
                  {focado.porVir === 0 ? "Sem sessão por vir" : `${focado.porVir} ${focado.porVir === 1 ? "sessão por vir" : "sessões por vir"} · ${focado.lugares > 0 ? `${focado.vendidos.toLocaleString("pt-BR")} de ${focado.lugares.toLocaleString("pt-BR")} lugares vendidos` : `${focado.vendidos.toLocaleString("pt-BR")} vendidos`}`}
                </span>
              );
              const colunasAlinhadas = visiveis.map(c => {
                const t = toque(c);
                return (
                  <span key={c} className={`painel-entra hidden min-w-0 text-[0.8125rem] tabular-nums @min-[56rem]:block ${t ? "" : "truncate"} ${DA_COLUNA[c].direita ? "text-right" : ""} ${cor(c)}`} style={COLUNA_FLEX(DA_COLUNA[c].largura)}>
                    {t ? <button {...t.props} className={`${NA_COLUNA} ${t.falta ? FALTA : ""} ${DA_COLUNA[c].direita ? "text-right" : ""}`}>{celula(c)}</button> : celula(c)}
                  </span>
                );
              });
              const pedacos = visiveis.filter(c => texto(c) !== null);
              return (
                <li key={evento.id} data-marcado={mudou ? true : undefined} onKeyDown={e => { if (e.key === "Escape" && parte) { e.stopPropagation(); fechar(); } }} className={`rounded-lg transition-colors duration-200 ${mudou || parte ? EM_VOLTA : ""}`}>
                  {/* Como uma lista de compras (Luan, 18/12/2026): o nome manda; ao lado, em colunas alinhadas, o que a pessoa pediu ao chat. Cada parte se muda
                      tocando nela (Luan, 24/12/2026), e "Abrir" leva à página do evento. Quem só lê toca na linha inteira. */}
                  {editavel ? (
                    <div className="flex items-start gap-4 rounded-lg px-3 py-1.5 transition-colors hover:bg-black/[.025] @min-[56rem]:items-center">
                      <div className="min-w-0 flex-1 @min-[56rem]:min-w-56">
                        {parte === "nome" ? (
                          <CampoNoLugar rotulo="Nome do evento" antes={evento.titulo} max={200} ocupado={ocupado} classe="-mx-2 h-10 px-2 text-[0.9375rem] text-[#282525] @min-[56rem]:h-9" aoFechar={fechar}
                            aoGravar={novo => { if (!novo || novo === evento.titulo) fechar(); else void mudarEvento(evento, { tipo: "renomear", titulo: novo }); }} />
                        ) : (
                          <span className="flex min-w-0 items-center gap-2">
                            <button type="button" data-parte={`${evento.id}|nome`} title="Trocar o nome" onClick={() => abrir(evento.id, "nome")} className={`-ml-2 h-10 min-w-24 truncate px-2 text-[0.9375rem] text-[#282525] @min-[56rem]:h-9 ${TOCAVEL}`}>{evento.titulo}</button>
                            {situacaoAVista && <span className="flex-none text-[0.75rem]">{situacao}</span>}
                            {publicar && <span className="hidden @min-[56rem]:contents">{publicar}</span>}
                          </span>
                        )}
                        {doFoco}
                      </div>
                      {colunasAlinhadas}
                      <Link href={`/ingressos/eventos/${evento.id}`} aria-label={`Abrir ${evento.titulo}`} onMouseDown={e => { if (parte === "nome") e.preventDefault(); }} onClick={() => { if (parte === "nome") (document.activeElement as HTMLElement | null)?.blur(); }}
                        className="-mr-2 flex h-10 w-16 flex-none items-center justify-end gap-0.5 rounded-lg px-2 text-[0.75rem] text-black/60 transition-colors hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5] @min-[56rem]:h-9">Abrir<ChevronRight size={13} aria-hidden="true" /></Link>
                    </div>
                  ) : (
                    <Link href={`/ingressos/eventos/${evento.id}`} className="flex min-w-0 items-center gap-4 rounded-lg px-3 py-2.5 transition-colors hover:bg-black/[.035] focus-visible:outline-2 focus-visible:outline-[#7259B5]">
                      <span className="min-w-0 flex-1 @min-[56rem]:min-w-56">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="truncate text-[0.9375rem] font-normal text-[#282525]">{evento.titulo}</span>
                          {situacaoAVista && <span className="flex-none text-[0.75rem]">{situacao}</span>}
                        </span>
                        {pedacos.length > 0 && <span className="mt-0.5 block truncate text-[0.75rem] text-black/55 @min-[56rem]:hidden">{pedacos.map((c, k) => <span key={c}>{k > 0 && " · "}{texto(c)}{c === "vendidos" && venda.lugares > 0 && " vendidos"}</span>)}</span>}
                        {doFoco}
                      </span>
                      {colunasAlinhadas}
                      {podeEditar && <span aria-hidden="true" className="hidden w-14 flex-none @min-[56rem]:block" />}
                    </Link>
                  )}
                  {/* No celular, as colunas descem e cada uma é uma peça para o dedo. */}
                  {editavel && (pedacos.length > 0 || publicar) && (
                    <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2.5 text-[0.8125rem] tabular-nums text-black/60 @min-[56rem]:hidden">
                      {pedacos.map(c => { const t = toque(c); return t ? <button key={c} {...t.props} className={`${NO_CELULAR} ${t.falta ? FALTA : `bg-black/[.04] ${cor(c)}`}`}>{texto(c)}</button> : <span key={c} className="px-1.5">{texto(c)}{c === "vendidos" && venda.lugares > 0 && " vendidos"}</span>; })}
                      {publicar}
                    </div>
                  )}
                  {/* O que mudou e o Desfazer numa linha própria, embaixo: as colunas não se mexem. */}
                  {mudou && (
                    <div className="painel-entra flex items-center gap-1 px-3 pb-1.5 text-[0.75rem]">
                      <span role="status" className="min-w-0 truncate text-[#282525]">{mudou.texto}</span>
                      {mudou.desfazer && <button type="button" onClick={() => void mudou.desfazer!()} disabled={desfazendo} className="min-h-8 flex-none rounded-full px-2 text-black/60 transition-colors hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[#7259B5]">Desfazer</button>}
                    </div>
                  )}
                  {parte && parte !== "nome" && organizationId && (
                    <div data-faixa-da-linha="" className="scroll-mb-36 scroll-mt-28 px-1 pb-2 pt-0.5 sm:px-3">
                      <EventoNaLista key={parte} parte={parte} evento={evento} sessoes={delas} organizationId={organizationId} versao={versao} aoFazer={(m, continua) => feito(evento.id, m, continua)} aoTrocar={p => setAberta({ evento: evento.id, parte: p })} aoFechar={fechar} />
                    </div>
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

"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Check, MapPin, X } from "lucide-react";
import { CalendarioDoMes } from "@/components/ticketeria/CalendarioDoMes";
import { DURACAO, FAZER_TOQUE, FOLHA, Grupo, OPCAO, PORTAS, Passo, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { LinkDeVenda } from "@/components/ticketeria/LinkDeVenda";
import { ReguaDasSessoes } from "@/components/ticketeria/ReguaDePreco";
import type { QuadroDoEvento } from "@/lib/ticketeria/precificacao";
import { VendaDaSessao } from "@/components/ticketeria/PrevisaoDeSessaoView";
import { apagarSessoes, criarSessoes, gravarPrecos, mudarSessoes, type ResultadoDoToque } from "@/components/ticketeria/acoes-do-toque";
import type { Marca } from "@/components/ticketeria/acoes-do-evento";
import { levarIngressos, type IngressoPronto } from "@/lib/ticketeria/costume-da-casa";
import { mudarComIngressos } from "@/components/ticketeria/por-ingressos";
import type { DadosDoCatalogo } from "@/components/ticketeria/CatalogoDoEvento";
import type { LinhaDeSessao } from "@/lib/ticketeria/evento-na-lista";
import type { SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { partesNoFuso, quandoDaSessao } from "@/lib/ticketeria/eventos";
import { salaDaSessao, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import {
  AJUSTE_ZERADO, acoesDoToque, ajustarQuando, ajusteMexeu, horaCurta, juntarAoToque, nomeDoToque, precoDaSessao, quandoCurto, quemJaComprou,
  type AcaoDoToque, type AjusteDeQuando, type CatalogoDoToque, type SessaoNova,
} from "@/lib/ticketeria/toque-nas-sessoes";

export type { LinhaDeSessao };
const ROTULO = { agendada: "Por vir", realizada: "Realizada", cancelada: "Cancelada" } as const;
const DIA_MS = 86_400_000;
/** O espaço do botão da conversa, preso ao pé da tela. */
const PE_DA_TELA = 80;

/** Quem rola a página, para a linha tocada não sair de baixo do dedo quando as ações trocam de lugar. */
function quemRola(e: HTMLElement): Element {
  for (let p = e.parentElement; p; p = p.parentElement) if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  return document.scrollingElement ?? document.documentElement;
}

/**
 * As sessões do evento, por toque (Luan, 24/12/2026): toca-se numa ou em várias e, logo abaixo da última, aparecem só as ações que servem a elas, com o efeito no
 * botão. A mais indicada pelos números vem em destaque, com o motivo. Vale na hora, com Desfazer; o que atinge quem já comprou pede confirmação ali mesmo.
 */
export function SessoesPorToque({ linhas, catalogo, quadro, situacaoDoEvento, extra, editavel, organizationId, eventoId, locais, salas, agora, hoje, dinamico, tocadas, setTocadas, aoFazer, aoConversar, comecaMudando = false, limite = Infinity }: {
  linhas: readonly LinhaDeSessao[]; catalogo: DadosDoCatalogo | null; /** O que a previsão e as noites passadas dizem, para a régua de preço. */ quadro: QuadroDoEvento | null; situacaoDoEvento: SituacaoDoEvento; extra: (SessaoNova & { fuso: string; previsao: string }) | null; editavel: boolean;
  organizationId: string; eventoId: string; locais: readonly { id: string; nome: string; fuso: string; arquivado: boolean }[]; salas: readonly SalaDoEspaco[]; agora: number; hoje: string; /** O preço dinâmico está ligado: o que se muda aqui é o valor de que ele parte. */ dinamico: boolean;
  tocadas: readonly string[]; setTocadas: (ids: string[]) => void; /** Mudou: a página lê de novo e mostra o que foi feito, com o Desfazer. */ aoFazer: (m: Marca) => void;
  /** "Pedir de outro jeito": abre a conversa, já nesta sessão quando é uma só. */ aoConversar?: (sessao: string | null) => void;
  /** Quem tocou veio mudar a data: as ações já abrem no dia, na hora e no lugar. */ comecaMudando?: boolean; /** Quantas mostrar (as tocadas aparecem sempre). */ limite?: number;
}) {
  const escolhidas = tocadas.flatMap(id => linhas.find(l => l.id === id) ?? []);
  const ultima = escolhidas.at(-1)?.id ?? null;
  const onde = useRef<{ id: string; topo: number } | null>(null), lista = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    const antes = onde.current;
    onde.current = null;
    const linha = antes && lista.current?.querySelector<HTMLElement>(`[data-sessao="${antes.id}"]`);
    if (!linha) return;
    const rola = quemRola(linha);
    rola.scrollTop += linha.getBoundingClientRect().top - antes.topo;
    // As ações abriram abaixo do que se vê (o último da tela, no celular): a lista sobe até elas aparecerem, sem esconder a sessão tocada.
    const faixa = lista.current?.querySelector<HTMLElement>("[data-faixa]");
    if (!faixa) return;
    const caixa = rola === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : rola.getBoundingClientRect();
    const falta = faixa.getBoundingClientRect().bottom + PE_DA_TELA - caixa.bottom, cabe = faixa.parentElement!.getBoundingClientRect().top - caixa.top - 8;
    if (falta > 0 && cabe > 0) rola.scrollBy({ top: Math.min(falta, cabe), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ultima]);
  const tocar = (id: string, linha: HTMLElement) => {
    onde.current = { id, topo: linha.getBoundingClientRect().top };
    setTocadas(tocadas.includes(id) ? tocadas.filter(x => x !== id) : [...tocadas, id]);
  };
  return (
    <ul ref={lista} className="-mx-3 space-y-0.5">
      {linhas.filter((l, i) => i < limite || tocadas.includes(l.id)).map(l => {
        const marcada = tocadas.includes(l.id), preco = l.situacao === "agendada" && catalogo ? precoDaSessao(l, catalogo, agora) : null;
        const conteudo = (
          <>
            {editavel && <span aria-hidden="true" className={`grid size-[1.125rem] flex-none place-items-center rounded-full border transition ${marcada ? "border-[#7259B5] bg-[#7259B5] text-white" : "border-black/20 bg-white text-transparent group-hover:border-black/45"}`}><Check size={11} strokeWidth={3} /></span>}
            <span className="min-w-0 flex-1 basis-52">
              <span className={`block text-[0.8125rem] tabular-nums ${l.situacao === "cancelada" ? "text-black/40 line-through" : "text-[#282525]"}`}>{quandoDaSessao(l.inicio, l.fuso)}</span>
              <span className="flex items-center gap-1.5 text-[0.6875rem] text-black/60"><MapPin size={12} aria-hidden="true" className="flex-none text-black/40" /><span className="min-w-0 truncate">{l.onde}</span></span>
            </span>
            <span className={`flex flex-wrap items-center gap-x-4 gap-y-1 ${editavel ? "max-sm:w-full max-sm:pl-[1.875rem]" : ""}`}>
              {preco && <span key={preco} className="painel-entra text-[0.75rem] tabular-nums text-[#282525]">{preco}</span>}
              {l.situacao !== "cancelada" && l.vendidos !== null && l.lugares !== null && <VendaDaSessao vendidos={l.vendidos} lugares={l.lugares} esgotou={l.esgotou} />}
              <span className="text-[0.6875rem] text-black/60">{ROTULO[l.situacao]}</span>
            </span>
          </>
        );
        const caixa = "group flex w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg px-3 py-2.5 text-left transition-colors";
        return (
          <li key={l.id} data-sessao={l.id}>
            {editavel
              ? <button type="button" aria-pressed={marcada} onClick={e => tocar(l.id, e.currentTarget.parentElement!)} className={`${caixa} focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#7259B5] ${marcada ? "bg-black/[.05]" : "hover:bg-black/[.03]"}`}>{conteudo}</button>
              : <div className={caixa}>{conteudo}{situacaoDoEvento === "publicado" && l.situacao === "agendada" && <LinkDeVenda sessaoId={l.id} />}</div>}
            {editavel && ultima === l.id && (
              <FaixaDoToque key={[...tocadas].sort().join()} {...{ escolhidas, linhas, catalogo, quadro, situacaoDoEvento, extra, organizationId, eventoId, locais, salas, agora, hoje, dinamico, tocadas, setTocadas, aoFazer, aoConversar, comecaMudando }} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

type Faixa = Omit<Parameters<typeof SessoesPorToque>[0], "editavel" | "limite"> & { escolhidas: LinhaDeSessao[] };

export function FaixaDoToque({ escolhidas, linhas, catalogo, quadro, situacaoDoEvento, extra, organizationId, eventoId, locais, salas, agora, hoje, dinamico, tocadas, setTocadas, aoFazer, aoConversar, comecaMudando = false }: Faixa) {
  const [mudando, setMudando] = useState(() => comecaMudando && situacaoDoEvento !== "cancelado" && escolhidas.every(s => s.situacao === "agendada")), [confirmando, setConfirmando] = useState<"cancelar" | "apagar" | null>(null);
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null);
  const { acoes, porque } = acoesDoToque({ tocadas: escolhidas, todas: linhas, catalogo, situacaoDoEvento, extra, agora });
  const juntar = juntarAoToque(escolhidas, linhas), nome = nomeDoToque(escolhidas), uma = escolhidas.length === 1 ? escolhidas[0] : null, varias = !uma;
  const comprou = quemJaComprou(escolhidas, situacaoDoEvento);

  async function fazer(pedido: Promise<ResultadoDoToque>, soltar = true) {
    setOcupado(true);
    setErro(null);
    const r = await pedido;
    setOcupado(false);
    if ("aviso" in r) { setErro(r.aviso); return; }
    if (soltar) setTocadas([]);
    aoFazer(r);
  }
  const cancelar = (sim: boolean) => fazer(mudarSessoes(escolhidas.map(s => ({ id: s.id, antes: { cancelada_em: s.cancelada_em }, depois: { cancelada_em: sim ? new Date().toISOString() : null } })), `${sim ? (varias ? "Canceladas" : "Cancelada") : "De volta"}: ${nome}`));
  const apagar = () => fazer(apagarSessoes(organizationId, eventoId, escolhidas, catalogo?.precos ?? [], `${varias ? "Apagadas" : "Apagada"}: ${nome}`));
  function tocar(a: AcaoDoToque) {
    setErro(null);
    if (a.tipo === "criar") void fazer(criarSessoes(organizationId, eventoId, a.novas, `${a.novas.length === 1 ? "Sessão nova" : `${a.novas.length} sessões novas`}: ${a.novas.length <= 3 ? a.novas.map((n, i) => quandoCurto(n.inicio, escolhidas[i]?.fuso ?? escolhidas[0].fuso)).join("; ") : a.efeito}`));
    else if (a.tipo === "quando") setMudando(true);
    else if (a.tipo === "reabrir") void cancelar(false);
    // Rascunho não tem comprador e o Desfazer traz de volta: apaga na hora. Cancelar com venda (ou sem saber dela) pergunta antes.
    else if (a.tipo === "apagar") { if (comprou) setConfirmando("apagar"); else void apagar(); }
    else if (comprou) setConfirmando("cancelar"); else void cancelar(true);
  }
  // O preço é a régua; o que os números sugerem entra nela como o caminho curto.
  const precos = acoes.filter(a => a.tipo === "preco"), grandes = acoes.filter(a => a.tipo === "quando" || a.tipo === "reabrir" || (a.tipo === "criar" && a.forte)), pequenas = acoes.filter(a => a.tipo !== "preco" && !grandes.includes(a));

  return (
    <div data-faixa tabIndex={-1} role="group" aria-label={`O que fazer com ${nome}`} aria-busy={ocupado || undefined} onKeyDown={e => { if (e.key !== "Escape") return; e.stopPropagation(); if (mudando && !comecaMudando) setMudando(false); else if (confirmando) setConfirmando(null); else setTocadas([]); }} className={`painel-entra mb-2 mt-1 px-3 py-3 outline-none sm:px-4 ${FOLHA}`}>
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 pt-1 text-[0.8125rem] text-[#282525]"><span className="font-medium">{nome}</span>{porque && !mudando && !confirmando && <span className="text-black/60"> · {porque}</span>}</p>
        <button type="button" onClick={() => setTocadas([])} aria-label="Soltar o que foi tocado" title="Soltar" className="grid size-9 max-sm:size-10 flex-none place-items-center rounded-full text-black/45 transition hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5]"><X size={15} aria-hidden="true" /></button>
      </div>
      {confirmando ? (
        <div role="alert" className="mt-2">
          <p className="text-[0.8125rem] text-[#282525]">{comprou}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" autoFocus onClick={() => setConfirmando(null)} className={OPCAO}>Manter</button>
            <button type="button" disabled={ocupado} onClick={() => void (confirmando === "cancelar" ? cancelar(true) : apagar())} className="min-h-10 rounded-xl border border-[#B23B3B]/35 bg-white px-3.5 text-[0.8125rem] text-[#B23B3B] transition hover:bg-[#B23B3B]/[.06] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">{confirmando === "cancelar" ? `Cancelar ${varias ? "as sessões" : "a sessão"} mesmo assim` : "Apagar mesmo assim"}</button>
          </div>
        </div>
      ) : mudando ? (
        <MudarQuando {...{ escolhidas, locais, salas, agora, hoje, catalogo, situacaoDoEvento, comprou, ocupado }} voltar={comecaMudando ? "Outras mudanças" : "Voltar"} aoVoltar={() => setMudando(false)} aoMudar={(novas, texto, prontos) => void fazer(mudarComIngressos(escolhidas.map((s, i) => ({ id: s.id, antes: { local_id: s.local_id, ...(s.sala_id ? { sala_id: s.sala_id } : {}), inicio: s.inicio, fim: s.fim, abertura_portas: s.abertura_portas }, depois: novas[i] })), texto, prontos, { organizationId, eventoId, ordem: catalogo?.ingressos.length }, catalogo?.precos ?? []))} />
      ) : (
        <>
          {catalogo && precos.length > 0 && <ReguaDasSessoes tocadas={escolhidas} catalogo={catalogo} quadro={quadro} agora={agora} sugestao={precos.find(a => a.forte) ?? null} ocupado={ocupado} aoGravar={(m, efeito) => void fazer(gravarPrecos(organizationId, m, `${nome}: ${efeito}`), false)} />}
          {grandes.length > 0 && (
            <div className="mt-3 grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,13rem),1fr))]">
              {grandes.map(a => {
                const forte = "forte" in a && a.forte;
                return (
                  <button key={a.rotulo} type="button" disabled={ocupado} onClick={() => tocar(a)} className={`min-h-12 rounded-xl px-3.5 py-2 text-left transition disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] ${forte ? "bg-[#7259B5] text-white hover:bg-[#634ca3]" : "bg-white text-[#282525] ring-1 ring-inset ring-black/[.1] hover:ring-black/30"}`}>
                    <span className="block text-[0.8125rem]">{a.rotulo}</span>
                    {"efeito" in a && <span className={`block text-[0.75rem] tabular-nums ${forte ? "text-white/85" : "text-black/55"}`}>{a.efeito}</span>}
                  </button>
                );
              })}
            </div>
          )}
          {dinamico && precos.length > 0 && <p className="mt-2 text-[0.75rem] text-black/55">O preço dinâmico está ligado e parte destes valores.</p>}
          {juntar.length > 0 && (
            <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[0.75rem] text-black/55">
              <span className="mr-0.5">Juntar</span>
              {juntar.map(j => <button key={j.rotulo} type="button" onClick={() => setTocadas([...j.ids, ...tocadas])} className="min-h-8 rounded-full bg-white px-3 text-[0.75rem] text-[#282525] ring-1 ring-inset ring-black/[.1] transition hover:ring-black/30 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]">{j.rotulo}</button>)}
            </p>
          )}
          <div className="-mx-2 mt-2 flex flex-wrap items-center gap-x-1">
            {pequenas.map(a => <button key={a.rotulo} type="button" disabled={ocupado} onClick={() => tocar(a)} title={"efeito" in a ? a.efeito : undefined} className={SOLTO}>{a.rotulo}{"efeito" in a && <span className="text-black/45"> · {a.efeito}</span>}</button>)}
            {uma && uma.situacao === "agendada" && situacaoDoEvento === "publicado" && <LinkDeVenda sessaoId={uma.id} />}
            {aoConversar && <button type="button" onClick={() => aoConversar(uma?.id ?? null)} className={SOLTO}>Pedir de outro jeito</button>}
          </div>
        </>
      )}
      {erro && <p role="alert" className="mt-2 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
    </div>
  );
}

const minutosEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 60_000);
/** O valor que todas têm em comum; undefined quando cada uma tem o seu. */
const emComum = <T,>(valores: readonly T[]): T | undefined => (valores.every(v => v === valores[0]) ? valores[0] : undefined);
const quanto = (n: number, um: string, muitos: string, igual: string) => (n === 0 ? igual : `${Math.abs(n)} ${Math.abs(n) === 1 ? um : muitos} ${n > 0 ? "depois" : "antes"}`);

/** Mudar dia, hora, lugar, portas e fim aos toques, com o resultado escrito antes de valer. Com várias sessões, todas andam o mesmo tanto. */
function MudarQuando({ escolhidas, locais, salas, agora, hoje, catalogo, situacaoDoEvento, comprou, ocupado, voltar, aoVoltar, aoMudar }: Pick<Faixa, "escolhidas" | "locais" | "salas" | "agora" | "hoje" | "catalogo" | "situacaoDoEvento"> & {
  comprou: string | null; ocupado: boolean; voltar: string; aoVoltar: () => void; aoMudar: (novas: { local_id: string; sala_id?: string; inicio: string; fim: string | null; abertura_portas: string | null }[], texto: string, prontos: readonly IngressoPronto[]) => void;
}) {
  const [a, setA] = useState<AjusteDeQuando>(AJUSTE_ZERADO), [calendario, setCalendario] = useState(false);
  const novas = escolhidas.map(s => ajustarQuando(s, a)), uma = escolhidas.length === 1 ? escolhidas[0] : null;
  const passou = novas.some(n => Date.parse(n.inicio) <= agora), mexeu = ajusteMexeu(a);
  const p = uma && partesNoFuso(novas[0].inicio, uma.fuso);
  const portas = a.portas !== undefined ? a.portas : emComum(escolhidas.map(s => (s.abertura_portas ? minutosEntre(s.abertura_portas, s.inicio) : null)));
  const duracao = a.duracao !== undefined ? a.duracao : emComum(escolhidas.map(s => (s.fim ? minutosEntre(s.inicio, s.fim) : null)));
  const local = a.local ?? emComum(escolhidas.map(s => s.local_id)), ativos = locais.filter(l => !l.arquivado || escolhidas.some(s => s.local_id === l.id));
  const resumo = novas.length <= 3 ? novas.map((n, i) => quandoCurto(n.inicio, escolhidas[i].fuso)).join("; ") : `${novas.length} sessões, ${[a.dias ? quanto(a.dias, "dia", "dias", "") : "", a.minutos ? quanto(a.minutos, "minuto", "minutos", "") : ""].filter(Boolean).join(" e ") || "nos mesmos dias e horas"}`;
  const nomeDoLocal = a.local && a.local !== emComum(escolhidas.map(s => s.local_id)) ? locais.find(l => l.id === a.local)?.nome : null;
  const junto = a.local ? levarIngressos({ catalogo, sessoes: escolhidas, local: a.local, salas, situacao: situacaoDoEvento }) : null, semIngresso = junto?.aviso ?? null;
  return (
    <div className="mt-2 space-y-3">
      <div className="flex flex-wrap gap-x-8 gap-y-3">
        <Passo rotulo="Dia" menos="Um dia antes" mais="Um dia depois" aoMenos={() => setA(x => ({ ...x, dias: x.dias - 1 }))} aoMais={() => setA(x => ({ ...x, dias: x.dias + 1 }))}>
          {p ? <button type="button" aria-expanded={calendario} onClick={() => setCalendario(c => !c)} className="min-h-10 min-w-24 rounded-lg px-2 text-[0.875rem] tabular-nums text-[#282525] underline decoration-[#7259B5]/40 decoration-2 underline-offset-4 transition hover:decoration-[#7259B5] focus-visible:outline-2 focus-visible:outline-[#7259B5]">{quandoCurto(novas[0].inicio, uma.fuso).split(",")[0]}</button> : quanto(a.dias, "dia", "dias", "O mesmo")}
        </Passo>
        <Passo rotulo="Hora" menos="30 minutos antes" mais="30 minutos depois" aoMenos={() => setA(x => ({ ...x, minutos: x.minutos - 30 }))} aoMais={() => setA(x => ({ ...x, minutos: x.minutos + 30 }))}>{p ? horaCurta(p.hora) : quanto(a.minutos, "min", "min", "A mesma")}</Passo>
      </div>
      {calendario && p && uma && <div className="painel-entra rounded-xl bg-white px-2 py-3 ring-1 ring-inset ring-black/[.08]"><CalendarioDoMes valores={[p.dia]} hoje={hoje} onChange={datas => { const novo = datas.find(d => d !== p.dia); if (novo) { setA(x => ({ ...x, dias: x.dias + Math.round((Date.parse(novo) - Date.parse(p.dia)) / DIA_MS) })); setCalendario(false); } }} /></div>}
      {ativos.length > 1 && <Grupo rotulo="Lugar" opcoes={ativos.map(l => ({ v: l.id, r: l.nome }))} valor={local} aoEscolher={v => setA(x => ({ ...x, local: v }))} />}
      <Grupo rotulo="Portas" opcoes={PORTAS} valor={portas} aoEscolher={v => setA(x => ({ ...x, portas: v }))} />
      <Grupo rotulo="Duração" opcoes={DURACAO} valor={duracao} aoEscolher={v => setA(x => ({ ...x, duracao: v }))} />
      {mexeu && comprou && <p className="text-[0.75rem] text-[#8A5A0B]">{comprou}</p>}
      {semIngresso && <p className="text-[0.75rem] text-[#8A5A0B]">{semIngresso}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {mexeu && !passou && <button type="button" disabled={ocupado} onClick={() => aoMudar(novas.map((n, i) => { const outro = a.local && a.local !== escolhidas[i].local_id ? a.local : null, sala = outro ? salaDaSessao(salas, outro) : escolhidas[i].sala_id; return { ...n, local_id: outro ?? escolhidas[i].local_id, ...(sala ? { sala_id: sala } : {}) }; }), `Agora: ${resumo}${nomeDoLocal ? `, ${nomeDoLocal}` : ""}${junto?.texto ?? ""}`, junto?.prontos ?? [])} className={FAZER_TOQUE}>{comprou || semIngresso ? "Mudar mesmo assim" : "Mudar"}</button>}
        <button type="button" onClick={aoVoltar} className={SOLTO}>{voltar}</button>
        <span aria-live="polite" className={`text-[0.8125rem] tabular-nums ${passou ? "text-[#B23B3B]" : "text-black/60"}`}>{passou ? "Esse dia e essa hora já passaram" : mexeu ? `Fica ${resumo}${nomeDoLocal ? `, ${nomeDoLocal}` : ""}${junto?.texto ?? ""}` : "Toque no que quer trocar"}</span>
      </div>
    </div>
  );
}

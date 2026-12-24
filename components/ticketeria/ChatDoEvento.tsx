"use client";

import { TetoDaIA, fecharTeto } from "@/components/ticketeria/TetoDaIA";
import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { mensagemDoErroDoEvento, quandoDaSessao } from "@/lib/ticketeria/eventos";
import type { SalaDoEspaco } from "@/lib/ticketeria/salas";
import { normalizar } from "@/lib/ticketeria/assistente";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { abreNaPagina, entenderNoEvento, type AbrirNaPagina } from "@/lib/ticketeria/chat-do-evento";
import { DE_INGRESSO, entenderNoCatalogo } from "@/lib/ticketeria/chat-dos-ingressos";
import { DA_PAGINA_DE_COMPRA } from "@/lib/ticketeria/pagina-de-compra";
import { DA_PORTA } from "@/lib/ticketeria/porta-blocos";
import { ajustarPagina, desfazerPagina } from "@/components/ticketeria/PaginaDeCompraDoEvento";
import { executarNoEvento, type EventoDoChat, type LocalDaPagina, type Marca, type SessaoDaPagina } from "@/components/ticketeria/acoes-do-evento";
import { apagarIngresso, executarNoCatalogo } from "@/components/ticketeria/acoes-do-catalogo";
import type { DadosDoCatalogo } from "@/components/ticketeria/CatalogoDoEvento";
import { ChevronDown, MessageCircle } from "lucide-react";
import { AssistentePequeno } from "@/components/ticketeria/AssistenteDaProgramacao";
import { proximosPassosDoEvento, type ProximoPasso } from "@/lib/ticketeria/proximos-passos-do-evento";

/**
 * A conversa da página do evento, recolhida num botão pequeno (Luan, 24/12/2026: a tela se usa tocando nas coisas; o chat é para o que foge disso). Aberta, a frase vira
 * ação (lib/ticketeria/chat-do-evento.ts) e grava na hora. O que mudou, pelo toque ou pela frase, aparece aqui com "Desfazer", e cancelar e apagar o evento pedem um
 * "sim" ali mesmo, sem janela, com a conversa aberta ou não.
 */

export type Confirmacao = { tipo: "cancelar-evento" } | { tipo: "apagar-evento" } | { tipo: "apagar-ingresso"; id: string; nome: string };
/** Onde o chat está: uma sessão (o Editar da linha), um ingresso ou um lote (a aba Ingressos). */
export type FocoDoChat = { tipo: "sessao" | "ingresso" | "lote"; id: string };

const FUSO = "America/Sao_Paulo";
const CHIP = "inline-flex h-7 items-center rounded-full border border-black/12 bg-white px-3 text-[0.75rem] text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5] disabled:opacity-50";

export function ChatDoEvento({ organizationId, evento, sessoes, locais, salas, catalogo, foco, aoLimparFoco, dica, confirmar, setConfirmar, onMudou, aoMudarCatalogo, onApagado, criadoAgora = false, aoPedirDica, lojaId, naPaginaDeCompra = false, naPorta = false, aoMudarPagina, aoAbrir, aberto, setAberto, marca, setMarca }: {
  /** A conversa está aberta, ou só o botão. */ aberto: boolean; setAberto: (a: boolean) => void;
  /** A última mudança da página, venha de onde vier: uma só, para um Desfazer antigo nunca passar por cima de uma mudança nova. */ marca: Marca | null; setMarca: (m: Marca | null) => void;
  organizationId: string; evento: EventoDoChat; sessoes: readonly SessaoDaPagina[]; locais: readonly LocalDaPagina[]; salas: readonly SalaDoEspaco[];
  /** Os ingressos e lotes do evento (a aba Ingressos), para o chat mexer neles. */ catalogo: DadosDoCatalogo | null; aoMudarCatalogo: () => void;
  foco: FocoDoChat | null; aoLimparFoco: () => void;
  dica: readonly string[]; confirmar: Confirmacao | null; setConfirmar: (c: Confirmacao | null) => void; onMudou: () => void; onApagado: () => void;
  /** Chegou agora da criação (Programação → Criar): mostra os próximos passos antes de qualquer ação. */ criadoAgora?: boolean;
  /** Põe um exemplo no campo e o foco nele (o próximo passo que depende de algo que só a pessoa sabe). */ aoPedirDica?: (dica: string) => void;
  /** A página de compra em blocos: com a aba dela aberta (ou a frase falando dela), o pedido vai para a IA da página. */
  lojaId?: string; naPaginaDeCompra?: boolean; aoMudarPagina?: () => void;
  /** Abre na página, já preenchido, o que a frase pediu (uma pergunta para quem compra, o preço dinâmico). Gravar e ligar ficam com a pessoa. */ aoAbrir?: (o: AbrirNaPagina) => void;
  /** A porta em blocos: o mesmo, com a aba Porta aberta (ou a frase falando da porta). */ naPorta?: boolean;
}) {
  const [ocupado, setOcupado] = useState(false);
  const t = () => clienteDaTicketeria(createClient());
  const fusoDe = (localId: string) => locais.find(l => l.id === localId)?.fuso ?? FUSO;
  const quando = (s: { inicio: string; local_id: string }) => quandoDaSessao(s.inicio, fusoDe(s.local_id));
  const sessaoEmFoco = foco?.tipo === "sessao" ? sessoes.find(s => s.id === foco.id) ?? null : null;
  const ingressoDoLote = (loteId: string) => { const l = catalogo?.lotes.find(x => x.id === loteId); return l ? { lote: l, ingresso: catalogo?.ingressos.find(i => i.id === l.ingresso_id) } : null; };
  const etiqueta = sessaoEmFoco ? quando(sessaoEmFoco)
    : foco?.tipo === "ingresso" ? catalogo?.ingressos.find(i => i.id === foco.id)?.nome ?? null
    : foco?.tipo === "lote" ? (() => { const x = ingressoDoLote(foco.id); return x ? `${x.ingresso?.nome ?? "Ingresso"} · ${x.lote.nome}` : null; })()
    : null;

  async function confirmarAgora(c: Confirmacao) {
    setOcupado(true);
    if (c.tipo === "apagar-ingresso") {
      const falhou = await apagarIngresso(c.id);
      setOcupado(false);
      setConfirmar(null);
      setMarca({ texto: falhou ?? `Apagado: ${c.nome}` });
      if (!falhou && foco && foco.tipo !== "sessao") aoLimparFoco();
      aoMudarCatalogo();
      return;
    }
    const r = c.tipo === "cancelar-evento"
      ? await t().from("ticketeria_eventos").update({ situacao: "cancelado" }).eq("id", evento.id)
      : await t().from("ticketeria_eventos").delete().eq("id", evento.id);
    setOcupado(false);
    setConfirmar(null);
    if (r.error) { setMarca({ texto: mensagemDoErroDoEvento(r.error) }); return; }
    if (c.tipo === "apagar-evento") onApagado();
    else { setMarca({ texto: "Evento cancelado" }); onMudou(); }
  }

  async function pedir(frase: string): Promise<{ aviso?: string }> {
    fecharTeto();
    // Com a confirmação na tela, "sim" confirma e "não" desiste.
    if (confirmar) {
      const f = normalizar(frase).trim();
      if (/^(?:sim|pode|confirm\w*|isso|ok)\b/.test(f)) { await confirmarAgora(confirmar); return {}; }
      if (/^(?:nao|deixa|esquece|desist\w*)\b/.test(f)) { setConfirmar(null); return {}; }
    }
    // A página de compra e a porta em blocos: a frase que fala de uma delas vai direto para a IA dela, que ajusta os blocos e grava
    // ("Desfazer" volta os de antes). Palavra de bloco sem dono ("põe um aviso") vale para a aba aberta. Na aba delas, o resto passa
    // antes pelo evento e pelos ingressos ("sessão sábado 20h" é sessão); só o que eles não entendem vai para os blocos.
    const paraOsBlocos = async (parte: "compra" | "porta"): Promise<{ aviso?: string }> => {
      if (!lojaId) return { aviso: "Não entendi. Ex.: sessão sábado 20h" };
      const caminho = parte === "porta" ? "porta-blocos" : "pagina-de-compra";
      const r = await ajustarPagina(lojaId, evento.id, frase, caminho);
      if ("aviso" in r) return { aviso: r.aviso };
      setConfirmar(null);
      setMarca({ texto: r.resposta, desfazer: async () => { const erro = await desfazerPagina(lojaId, evento.id, r.antes, caminho); aoMudarPagina?.(); return erro; } });
      aoMudarPagina?.();
      return {};
    };
    const abrir = aoAbrir ? abreNaPagina(frase) : null;
    if (abrir) { setConfirmar(null); setMarca(null); aoAbrir?.(abrir); return {}; }
    const f = normalizar(frase);
    const parteDaFrase = /\b(?:pagina\s+de\s+(?:compra|venda)|checkout)\b/.test(f) ? "compra"
      : DA_PORTA.test(f) ? "porta"
        : DA_PAGINA_DE_COMPRA.test(f) ? (naPorta ? "porta" : "compra") : null;
    const parteDaAba = naPorta ? "porta" : naPaginaDeCompra ? "compra" : null;
    if (lojaId && parteDaFrase) return paraOsBlocos(parteDaFrase);
    // A aba Ingressos: com um ingresso ou lote em foco, ou quando a frase fala de ingresso, lote, meia, cortesia…
    if (catalogo && ((foco && foco.tipo !== "sessao") || DE_INGRESSO.test(normalizar(frase)))) {
      const usados = new Set(sessoes.map(s => s.local_id));
      const setores = catalogo.setores.filter(s => !s.arquivado && (usados.size === 0 || usados.has(s.local_id)));
      const doCatalogo = entenderNoCatalogo(frase, {
        ingressos: catalogo.ingressos, lotes: catalogo.lotes, setores: setores.length ? setores : catalogo.setores.filter(s => !s.arquivado),
        foco: foco && foco.tipo !== "sessao" ? { tipo: foco.tipo, id: foco.id } : null, hoje: hojeEmBrasilia(),
      });
      if (doCatalogo) {
        if ("aviso" in doCatalogo) return doCatalogo;
        const r = await executarNoCatalogo(doCatalogo, catalogo, { organizationId, eventoId: evento.id });
        if ("aviso" in r) return r;
        if ("confirmar" in r) { setMarca(null); setConfirmar(r.confirmar); return {}; }
        setConfirmar(null);
        setMarca(r);
        if (doCatalogo.tipo === "apagar-lote" && foco?.id === doCatalogo.lote) aoLimparFoco();
        aoMudarCatalogo();
        return {};
      }
    }
    const acao = entenderNoEvento(frase, {
      descricao: evento.descricao,
      sessoes: sessoes.map(s => ({ id: s.id, local_id: s.local_id, inicio: s.inicio, cancelada: Boolean(s.cancelada_em), fuso: fusoDe(s.local_id) })),
      locais: locais.map(l => ({ id: l.id, titulo: l.nome, fuso: l.fuso, arquivado: l.arquivado })),
      foco: foco?.tipo === "sessao" ? foco.id : null, hoje: hojeEmBrasilia(),
    });
    if (!acao) return parteDaAba ? paraOsBlocos(parteDaAba) : { aviso: "Não entendi. Ex.: sessão sábado 20h" };
    if ("aviso" in acao) return acao;
    const r = await executarNoEvento(acao, { organizationId, evento, sessoes, locais, salas });
    if ("aviso" in r) return r;
    if ("confirmar" in r) { setMarca(null); setConfirmar(r.confirmar); return {}; }
    if (acao.tipo === "apagar-sessao" && foco?.id === acao.sessao) aoLimparFoco();
    setConfirmar(null);
    setMarca(r);
    onMudou();
    return {};
  }

  const passos = catalogo ? proximosPassosDoEvento({
    situacao: evento.situacao, sessoesAtivas: sessoes.filter(s => !s.cancelada_em).length, ingressos: catalogo.ingressos.length,
    setores: catalogo.setores.filter(s => !s.arquivado).map(s => s.nome),
  }) : null;
  async function seguir(o: ProximoPasso) {
    if (o.dica) { aoPedirDica?.(o.dica); return; }
    if (!o.frase) return;
    setOcupado(true);
    const r = await pedir(o.frase);
    setOcupado(false);
    if (r.aviso) setMarca({ texto: r.aviso });
  }

  async function desfazer() {
    if (!marca?.desfazer) return;
    setOcupado(true);
    const erro = await marca.desfazer();
    setOcupado(false);
    setMarca(erro ? { texto: erro } : null);
    onMudou();
  }

  // Recolhida, só o que mudou e o Desfazer, para não cobrir a página a cada toque; os próximos passos, só ao chegar da criação.
  const comPassos = !confirmar && Boolean(passos) && (criadoAgora && !marca ? true : aberto && Boolean(marca)), temAviso = Boolean(confirmar || marca || comPassos);
  const recolher = () => { setAberto(false); requestAnimationFrame(() => document.getElementById("abrir-conversa")?.focus({ preventScroll: true })); };
  const avisos = temAviso && (
    <div className={aberto ? "mb-2 space-y-2" : "pointer-events-auto min-w-0 space-y-2 rounded-2xl bg-white px-4 py-2.5 shadow-[0_.5rem_2rem_rgba(28,14,51,.14)] ring-1 ring-black/[.08] max-sm:flex-1"}>
        {confirmar ? (
          <div role="alert" className="painel-entra flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-[#282525]">
            <span>{confirmar.tipo === "cancelar-evento" ? `Cancelar “${evento.titulo}”? Não volta; as sessões ficam registradas.` : confirmar.tipo === "apagar-ingresso" ? `Apagar “${confirmar.nome}”? Leva a meia, os lotes e os cupons dele.` : `Apagar “${evento.titulo}” e as sessões dele?`}</span>
            <span className="flex items-center gap-1">
              <button type="button" autoFocus onClick={() => setConfirmar(null)} disabled={ocupado} className="min-h-9 rounded-lg px-3 text-[0.75rem] text-black/60 transition hover:bg-black/[.05] focus-visible:outline-2 focus-visible:outline-[#7259B5]">Não</button>
              <button type="button" onClick={() => void confirmarAgora(confirmar)} disabled={ocupado} className="min-h-9 rounded-lg bg-[#B23B3B] px-3 text-[0.75rem] text-white transition hover:bg-[#9b3232] disabled:opacity-50">{confirmar.tipo === "cancelar-evento" ? "Cancelar o evento" : "Apagar"}</button>
            </span>
          </div>
        ) : marca && (
          <p role="status" aria-live="polite" className="painel-entra flex items-center gap-1 text-[0.75rem]">
            <span className="min-w-0 text-[#5B4596] [overflow-wrap:anywhere]">{marca.texto}</span>
            {marca.desfazer && <button type="button" onClick={() => void desfazer()} disabled={ocupado} className="min-h-8 flex-none rounded-full px-2.5 text-black/60 transition-colors hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-50">Desfazer</button>}
          </p>
        )}
        {/* Os próximos passos (padrão "Follow-up"): depois de criar o evento ou de uma mudança pelo chat, o que falta agora, com o
            motivo à frente e uma saída para outro assunto. Convite leve, separado do que mudou. */}
        {comPassos && passos && (
          <div className="painel-entra flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[0.75rem] text-black/45">{passos.motivo}</span>
            {passos.opcoes.map(o => o.href ? (
              <Link key={o.rotulo} href={o.href} className={CHIP}>{o.rotulo}</Link>
            ) : (
              <button key={o.rotulo} type="button" disabled={ocupado} onClick={() => void seguir(o)} className={CHIP}>{o.rotulo}</button>
            ))}
          </div>
        )}
    </div>
  );
  const teto = <TetoDaIA aoRepetir={frase => void pedir(frase).then(r => { if (r.aviso) setMarca({ texto: r.aviso }); })} className="pointer-events-auto mb-2 rounded border border-black/10" />;

  if (!aberto) return (
    <div className="pointer-events-none sticky bottom-0 z-20 mt-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:px-8">
      <div className="w-full max-w-[68rem]">
        {teto}
        <div className={`flex items-end justify-end gap-2 sm:gap-3 ${confirmar || comPassos ? "max-sm:flex-col" : ""}`}>
          {avisos}
          <button id="abrir-conversa" type="button" onClick={() => { setAberto(true); requestAnimationFrame(() => document.getElementById("assistente-programacao")?.focus()); }} className="pointer-events-auto inline-flex h-11 flex-none items-center gap-2 rounded-full bg-[#1C0E33] px-4 text-[0.8125rem] text-white shadow-[0_.5rem_1.5rem_rgba(28,14,51,.22)] transition hover:bg-[#2a1748] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]"><MessageCircle size={16} aria-hidden="true" /> Pedir</button>
        </div>
      </div>
    </div>
  );
  return (
    <div className="sticky bottom-0 z-20 mt-auto bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:px-8" onKeyDown={e => { if (e.key === "Escape" && !(e.target instanceof HTMLInputElement && e.target.value)) recolher(); }}>
      <div className="w-full max-w-[68rem]">
        {avisos}
        {teto}
        <div className="flex items-end gap-1.5">
          <div className="min-w-0 flex-1"><AssistentePequeno pedir={pedir} dica={dica} etiqueta={etiqueta} aoLimpar={aoLimparFoco} aoResponder={() => undefined} aoAtender={() => setMarca(null)} className="w-full" /></div>
          <button type="button" onClick={recolher} aria-label="Recolher a conversa" title="Recolher" className="grid size-10 flex-none place-items-center rounded-full text-black/50 transition hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5]"><ChevronDown size={18} aria-hidden="true" /></button>
        </div>
      </div>
    </div>
  );
}

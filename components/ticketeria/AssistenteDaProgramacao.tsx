"use client";

import { useState, type FormEvent } from "react";
import { CornerDownLeft, Loader2, Mic, Square, X } from "lucide-react";
import { useDitado } from "@/lib/ticketeria/ditado";
import type { SituacaoDoEvento } from "@/lib/ticketeria/estados";

import type { Destino } from "@/lib/ticketeria/assistente-programacao";

export type Mudanca = { tipo: "criar"; evento: string; titulo: string } | { tipo: "renomear"; evento: string; antes: string; depois: string } | { tipo: "sessao"; evento: string; sessao: string; quando: string };
export type Foco = { evento: string; porVir: number; vendidos: number; lugares: number };
export type RespostaDosEventos = { filtro?: SituacaoDoEvento; foco?: Foco; mudanca?: Mudanca };
export type MudancaDoEspaco =
  | { tipo: "criar"; espaco: string; nome: string }
  | { tipo: "renomear"; espaco: string; antes: string; depois: string }
  | { tipo: "setor"; espaco: string; setor: string; nome: string; lugares: number };
export type FocoDoEspaco = { espaco: string; arquivado: boolean; sessoesPorVir: number };
export type RespostaDosEspacos = { arquivados?: boolean; foco?: FocoDoEspaco; mudanca?: MudancaDoEspaco };
/** A resposta do chat: a tela (`alvo`) e o que mostrar nela; ou um `aviso`, que fica no campo. */
export type RespostaDaProgramacao = { alvo?: Destino; eventos?: RespostaDosEventos; espacos?: RespostaDosEspacos; aviso?: string; desfeito?: boolean };

/** O que cada tela da Programação oferece ao chat: mostrar a resposta (devolve a etiqueta do campo), limpar o foco e criar. */
export type AlcaDaTela<R> = { responder: (r: R) => string | null; limpar: () => void; novo: () => void };

/** Fala com a rota do chat: um pedido ({ pergunta }) ou o desfazer de uma mudança ({ desfazer, alvo }). */
export async function pedirAProgramacao(lojaId: string, corpo: { pergunta: string } | { desfazer: Mudanca; alvo: "eventos" } | { desfazer: MudancaDoEspaco; alvo: "espacos" }): Promise<RespostaDaProgramacao> {
  try {
    const r = await fetch(`/api/ticketeria/lojas/${lojaId}/assistente`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
    return r.ok ? ((await r.json()) as RespostaDaProgramacao) : { aviso: "Não deu agora. Tente de novo." };
  } catch {
    return { aviso: "Sem conexão. Tente de novo." };
  }
}

/**
 * O chat pequeno da Ticketeria (pedido do dono, 18/12/2026): a Programação gira em torno dele. A resposta é a própria tela: o
 * pedido leva a uma tela, filtra, foca um item ou muda um dado, e a linha que mudou fica marcada (na página). O filtro ou o item em
 * foco aparece como etiqueta dentro do campo; o que não deu aparece no lugar do texto de exemplo. `pedir` fala com a rota.
 */
export function AssistentePequeno<R extends { aviso?: string }>({ pedir, dica, etiqueta, aoLimpar, aoResponder, className = "sm:w-[19rem]", doca = false }: { pedir: (pergunta: string) => Promise<R>; dica: string; etiqueta: string | null; aoLimpar: () => void; aoResponder: (r: R) => void; className?: string; /** Fixo embaixo da tela, maior e com sombra (a Programação). */ doca?: boolean }) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const ditado = useDitado(t => { setTexto(t); setAviso(null); }, setAviso);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const pergunta = texto.trim();
    if (!pergunta || ocupado) return;
    if (ditado.ouvindo) ditado.parar();
    setOcupado(true);
    setAviso(null);
    const r = await pedir(pergunta);
    setOcupado(false);
    if (r.aviso) { setAviso(r.aviso); return; }
    setTexto("");
    aoResponder(r);
  }

  return (
    <form onSubmit={e => void enviar(e)} className={`flex w-full items-center rounded-full bg-white transition-colors ${doca ? "h-14 gap-2 pl-5 pr-2 shadow-[0_2px_6px_rgba(13,13,13,.08),0_16px_44px_-10px_rgba(20,10,45,.35)] ring-1 ring-black/10 focus-within:ring-[#282525]/40" : "h-8 gap-1 border border-black/12 pl-3.5 pr-1 focus-within:border-[#282525]/40"} ${className}`}>
      {etiqueta && (
        <span className={`painel-entra inline-flex max-w-[45%] flex-none items-center gap-1 rounded-full bg-black/[.06] pr-1 text-[#282525] ${doca ? "py-1 pl-3 text-[0.8125rem]" : "py-0.5 pl-2 text-[0.6875rem]"}`}>
          <span className="truncate">{etiqueta}</span>
          <button type="button" onClick={aoLimpar} aria-label={`Tirar ${etiqueta}`} className="grid size-4 place-items-center rounded-full text-black/45 hover:bg-black/10 hover:text-[#282525]"><X size={10} aria-hidden="true" /></button>
        </span>
      )}
      <label htmlFor="assistente-programacao" className="sr-only">Pedir ao assistente</label>
      <input id="assistente-programacao" value={texto} onChange={e => { setTexto(e.target.value); setAviso(null); }} autoComplete="off" maxLength={300}
        placeholder={ditado.ouvindo ? "Ouvindo…" : aviso ?? (etiqueta ? "" : "Pergunte ou peça")} title={aviso ?? dica}
        className={`min-w-0 flex-1 border-0 bg-transparent p-0 ${doca ? "text-[1rem]" : "text-[0.8125rem]"} text-[#282525] outline-none ${aviso ? "placeholder:text-[#B23B3B]/80" : "placeholder:text-black/40"}`} />
      <span role="status" aria-live="polite" className="sr-only">{aviso ?? ""}</span>
      {ditado.suportado && (
        <button type="button" onClick={ditado.ouvindo ? ditado.parar : ditado.comecar} aria-label={ditado.ouvindo ? "Parar de ouvir" : "Falar"} aria-pressed={ditado.ouvindo}
          className={`grid ${doca ? "size-10" : "size-6"} flex-none place-items-center rounded-full transition-colors ${ditado.ouvindo ? "bg-[#7259B5]/10 text-[#7259B5]" : "text-black/40 hover:bg-black/5 hover:text-[#282525]"}`}>
          {ditado.ouvindo ? <Square size={doca ? 12 : 10} fill="currentColor" aria-hidden="true" /> : <Mic size={doca ? 18 : 14} aria-hidden="true" />}
        </button>
      )}
      <button type="submit" aria-label="Enviar" disabled={ocupado}
        className={`grid ${doca ? "size-10" : "size-6"} flex-none place-items-center rounded-full transition-colors ${texto.trim() || ocupado ? "bg-[#1C0E33] text-white" : "text-black/30"}`}>
        {ocupado ? <Loader2 size={doca ? 17 : 13} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <CornerDownLeft size={doca ? 17 : 13} aria-hidden="true" />}
      </button>
    </form>
  );
}

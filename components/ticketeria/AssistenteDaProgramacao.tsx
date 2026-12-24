"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { CornerDownLeft, Mic, Square, X } from "lucide-react";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import { ouvirFrase } from "@/lib/ticketeria/conversa-aberta";
import { RespostaDoApp } from "@/components/ticketeria/RespostaDoApp";
import { tentarNoApp } from "@/lib/ticketeria/pedir-ao-app";
import { useDitado } from "@/lib/ticketeria/ditado";

import type { Destino } from "@/lib/ticketeria/assistente-programacao";
import type { PedidoDeColunas, Recorte } from "@/lib/ticketeria/assistente";
import type { ColunaDoEspaco } from "@/lib/ticketeria/assistente-espacos";
import type { EventoExtraido } from "@/lib/ticketeria/extrair-evento";

export type Mudanca = { tipo: "criar"; evento: string; titulo: string } | { tipo: "renomear"; evento: string; antes: string; depois: string } | { tipo: "sessao"; evento: string; sessao: string; quando: string };
export type Foco = { evento: string; porVir: number; vendidos: number; lugares: number };
export type RespostaDosEventos = { filtro?: Recorte; colunas?: PedidoDeColunas; foco?: Foco; mudanca?: Mudanca };
export type MudancaDoEspaco =
  | { tipo: "criar"; espaco: string; nome: string }
  | { tipo: "renomear"; espaco: string; antes: string; depois: string }
  | { tipo: "setor"; espaco: string; setor: string; nome: string; lugares: number }
  | { tipo: "lugares"; espaco: string; setor: string; nome: string; antes: number; depois: number }
  | { tipo: "editar"; espaco: string; antes: DadosDoEspaco; depois: DadosDoEspaco }
  | { tipo: "arquivar"; espaco: string; arquivado: boolean }
  | { tipo: "sala"; espaco: string; sala: string; nome: string; renomeada: { id: string; antes: string } | null };
export type DadosDoEspaco = { cidade: string | null; uf: string | null; endereco: string | null; fuso: string };
export type FocoDoEspaco = { espaco: string; arquivado: boolean; sessoesPorVir: number };
export type RespostaDosEspacos = { arquivados?: boolean; colunas?: PedidoDeColunas<ColunaDoEspaco>; foco?: FocoDoEspaco; mudanca?: MudancaDoEspaco };
/** A resposta do chat: a tela (`alvo`) e o que mostrar nela; ou um `aviso`, que fica no campo. */
export type RespostaDaProgramacao = { /** Os tokens de IA acabaram. */ teto?: boolean; alvo?: Destino; eventos?: RespostaDosEventos; espacos?: RespostaDosEspacos; aviso?: string; desfeito?: boolean; /** O evento novo descrito com quando: volta como rascunho, para conferir antes de criar. */ rascunho?: EventoExtraido };

/** O que cada tela da Programação oferece ao chat: mostrar a resposta (devolve a etiqueta do campo), limpar o foco e criar. */
export type AlcaDaTela<R> = { responder: (r: R) => string | null; limpar: () => void; novo: () => void };

/** Fala com a rota do chat: um pedido ({ pergunta }) ou o desfazer de uma mudança ({ desfazer, alvo }). */
export async function pedirAProgramacao(lojaId: string, corpo: { pergunta: string; tela?: "eventos" | "espacos"; /** O espaço em que o chat está. */ foco?: string | null } | { desfazer: Mudanca; alvo: "eventos" } | { desfazer: MudancaDoEspaco; alvo: "espacos" }): Promise<RespostaDaProgramacao> {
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
export function AssistentePequeno<R extends { aviso?: string }>({ pedir, dica, etiqueta, aoLimpar, aoResponder, aoAtender, className = "sm:w-[19rem]", acao, aoColar, visivel = true }: { /** Falso com a conversa recolhida: o microfone não fica ouvindo escondido. */ visivel?: boolean; /** Um texto de várias linhas colado no campo: true = a tela ficou com ele. */ aoColar?: (texto: string) => boolean; /** O pedido foi do menu, de uma tela criada ou da memória: o que a tela dizia em cima do campo já não vale. */ aoAtender?: () => void; pedir: (pergunta: string) => Promise<R>; /** Um exemplo, ou vários que se revezam no campo vazio (o chat não é só filtro: cria, edita, informa, molda a lista). */ dica: string | readonly string[]; etiqueta: string | null; aoLimpar: () => void; aoResponder: (r: R) => void; className?: string; /** Botão que mora dentro do campo, à esquerda do microfone (o "Novo evento" da Programação). */ acao?: ReactNode }) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const ditado = useDitado(t => { setTexto(t); setAviso(null); }, setAviso);
  const { ouvindo, parar } = ditado;
  useEffect(() => { if (!visivel && ouvindo) parar(); }, [visivel, ouvindo, parar]);
  useEffect(() => ouvirFrase(f => { setTexto(f); setAviso(null); }), []);
  const exemplos = typeof dica === "string" ? [dica] : dica;
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (exemplos.length < 2 || !visivel) return;
    const t = setInterval(() => setVez(v => v + 1), 4500);
    return () => clearInterval(t);
  }, [exemplos.length, visivel]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const pergunta = texto.trim();
    if (!pergunta || ocupado) return;
    if (ditado.ouvindo) ditado.parar();
    setOcupado(true);
    setAviso(null);
    // O menu, as telas criadas pela pessoa e a memória valem em qualquer página: só o resto é com a tela aberta.
    if (await tentarNoApp(pergunta)) { aoAtender?.(); setOcupado(false); setTexto(""); return; }
    const r = await pedir(pergunta);
    setOcupado(false);
    if (r.aviso) { setAviso(r.aviso); return; }
    setTexto("");
    aoResponder(r);
  }

  return (
    <>
    <RespostaDoApp />
    <form onSubmit={e => void enviar(e)} className={`flex h-10 w-full items-center gap-1 rounded-full border border-black/12 bg-white pl-4 pr-1.5 transition-colors focus-within:border-[#282525]/40 ${className}`}>
      {etiqueta && (
        <span className="painel-entra inline-flex max-w-[45%] flex-none items-center gap-1 rounded-full bg-black/[.06] py-0.5 pl-2.5 pr-1 text-[0.75rem] text-[#282525]">
          <span className="truncate">{etiqueta}</span>
          <button type="button" onClick={aoLimpar} aria-label={`Tirar ${etiqueta}`} className="grid size-4 place-items-center rounded-full text-black/45 hover:bg-black/10 hover:text-[#282525]"><X size={10} aria-hidden="true" /></button>
        </span>
      )}
      <label htmlFor="assistente-programacao" className="sr-only">Pedir ao assistente</label>
      <input id="assistente-programacao" value={texto} onChange={e => { setTexto(e.target.value); setAviso(null); }} onPaste={e => { const colado = e.clipboardData.getData("text/plain"); if (/\n|\t/.test(colado.trim()) && aoColar?.(colado)) { e.preventDefault(); setTexto(""); } }} autoComplete="off" maxLength={300}
        placeholder={ditado.ouvindo ? "Ouvindo…" : aviso ?? (exemplos.length ? exemplos[vez % exemplos.length] : "Pergunte ou peça")} title={aviso ?? exemplos.join(" · ")}
        className={`min-w-0 flex-1 border-0 bg-transparent p-0 text-[0.875rem] text-[#282525] outline-none ${aviso ? "placeholder:text-[#B23B3B]/80" : "placeholder:text-black/40"}`} />
      <span role="status" aria-live="polite" className="sr-only">{aviso ?? ""}</span>
      {acao}
      {ditado.suportado && (
        <button type="button" onClick={ditado.ouvindo ? ditado.parar : ditado.comecar} aria-label={ditado.ouvindo ? "Parar de ouvir" : "Falar"} aria-pressed={ditado.ouvindo}
          className={`grid size-7 flex-none place-items-center rounded-full transition-colors ${ditado.ouvindo ? "bg-[#7259B5]/10 text-[#7259B5]" : "text-black/40 hover:bg-black/5 hover:text-[#282525]"}`}>
          {ditado.ouvindo ? <Square size={11} fill="currentColor" aria-hidden="true" /> : <Mic size={15} aria-hidden="true" />}
        </button>
      )}
      {/* Enquanto o chat pensa, o polvo (branco) mexe os tentáculos no lugar da seta. */}
      <button type="submit" aria-label={ocupado ? "Pensando" : "Enviar"} aria-busy={ocupado || undefined} disabled={ocupado}
        className={`grid size-7 flex-none place-items-center rounded-full transition-colors ${texto.trim() || ocupado ? "bg-[#1C0E33] text-white" : "text-black/30"}`}>
        {ocupado ? <PolvoCarregando tamanho={20} claro enfeite /> : <CornerDownLeft size={14} aria-hidden="true" />}
      </button>
    </form>
    </>
  );
}

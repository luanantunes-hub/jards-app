"use client";

import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { ChevronDown, MessageCircle, X } from "lucide-react";
import { RespostaDoApp, useRecadoDoApp } from "@/components/ticketeria/RespostaDoApp";
import { BOTAO_DO_CHAT, abrirConversa, conversaAberta, escreverNoChat, focarChat, ouvirConversa, recolherConversa } from "@/lib/ticketeria/conversa-aberta";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const SOLTO = "pointer-events-auto bg-white shadow-[0_.5rem_1.5rem_rgba(28,14,51,.12)] ring-1 ring-black/[.08]";

/** Criar algo desta tela: dentro do campo com a conversa aberta, ao lado do botão com ela recolhida. */
export type AcaoDoPe = { rotulo: string; titulo?: string; icone: ReactNode; fazer: () => void };

/** As ações no formato pequeno, para dentro do campo. */
export const acoesNoCampo = (acoes: readonly AcaoDoPe[]) => acoes.map(a => (
  <button key={a.rotulo} type="button" onClick={a.fazer} aria-label={a.rotulo} title={a.titulo ?? a.rotulo}
    className="flex h-7 flex-none items-center gap-1 rounded-full px-1.5 text-[0.8125rem] text-black/45 transition-colors hover:bg-black/[.04] hover:text-black/70 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5] sm:px-3">
    {a.icone}<span className="max-sm:hidden">{a.rotulo}</span>
  </button>
));

/** “Peça assim”: o exemplo é tocável e abre a conversa com a frase escrita. */
export function ExemploDoChat({ frase, children }: { /** Sem frase, só abre o campo. */ frase?: string; children?: ReactNode }) {
  return <button type="button" onClick={() => (frase ? escreverNoChat(frase) : focarChat())} className={`rounded text-left text-[#5B4596] underline decoration-[#7259B5]/35 underline-offset-4 transition [overflow-wrap:anywhere] hover:decoration-[#7259B5] ${FOCO}`}>{children ?? frase}</button>;
}

/**
 * O pé de uma tela da Ticketeria: a conversa recolhida num botão pequeno, ou aberta. Recolhida, continua à vista só o que a pessoa precisa: o que mudou com
 * “Desfazer”, o recorte da lista com o × e o limite de tokens. Um cartão para preencher (`preso`) ou uma pergunta da tela (`duvida`) a mostra aberta sozinha.
 */
export function PeDoChat({ preso = false, children, conversa, temConversa = false, teto, duvida, aoFecharDuvida, marca, etiqueta = null, aoLimpar, campo, acoes = [], lado, sangra = false }: {
  /** Há um cartão que se preenche escrevendo: não dá para recolher. */ preso?: boolean; children?: ReactNode;
  conversa: ReactNode; /** Há uma resposta guardada na conversa. */ temConversa?: boolean; teto: ReactNode; duvida?: ReactNode; aoFecharDuvida?: () => void; marca?: ReactNode;
  /** O recorte que o chat fez na lista. */ etiqueta?: string | null; aoLimpar?: () => void;
  /** O campo. Sem ele (só leitura), não há botão. */ campo: ((visivel: boolean) => ReactNode) | null;
  acoes?: readonly AcaoDoPe[]; /** Para onde olhar (Eventos, Espaços): embaixo do campo, ou à esquerda do botão. */ lado?: (recolhida: boolean) => ReactNode;
  /** A tela já tem margem: a barra passa por cima dela. */ sangra?: boolean;
}) {
  const aberta = useSyncExternalStore(ouvirConversa, conversaAberta, () => false);
  const recado = useRecadoDoApp();
  // Cada tela começa com a conversa recolhida.
  useEffect(() => recolherConversa, []);
  const visivel = campo !== null && (aberta || preso || Boolean(duvida));
  const recolher = () => { aoFecharDuvida?.(); recolherConversa(); requestAnimationFrame(() => document.getElementById(BOTAO_DO_CHAT)?.focus({ preventScroll: true })); };
  const margem = sangra ? "-mx-4 md:-mx-8" : "", temCartao = Boolean(recado || marca || etiqueta), emDuasLinhas = Boolean(lado || acoes.length);
  const cartao = !visivel && temCartao && (
    <div className={`painel-entra min-w-0 rounded-2xl px-4 py-2 ${SOLTO} ${emDuasLinhas ? "ml-auto w-fit max-w-full" : "max-sm:flex-1"}`}>
      {recado && <RespostaDoApp className="" />}
      {marca}
      {etiqueta && (
        <p className="m-0 flex min-h-7 items-center gap-1 text-[0.8125rem] text-[#282525]">
          <span className="min-w-0 truncate">{etiqueta}</span>
          <button type="button" onClick={aoLimpar} aria-label={`Tirar ${etiqueta}`} className={`grid size-7 flex-none place-items-center rounded-full text-black/50 transition hover:bg-black/[.05] hover:text-[#282525] ${FOCO}`}><X size={13} aria-hidden="true" /></button>
        </p>
      )}
    </div>
  );
  return (
    <div className={`sticky bottom-0 z-20 mt-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:px-8 ${margem} ${visivel ? "bg-white" : "pointer-events-none"}`}
      onKeyDown={e => { if (visivel && !preso && e.key === "Escape" && !e.defaultPrevented && !(e.target instanceof HTMLInputElement && e.target.value)) recolher(); }}>
      <div className="w-full max-w-[68rem]">
        {children}
        <div hidden={!visivel}>{conversa}</div>
        <div className="pointer-events-auto">{teto}</div>
        {duvida}
        {visivel && marca}
        {emDuasLinhas && cartao && <div className="mb-2 flex">{cartao}</div>}
        {/* O campo continua montado quando se recolhe: o que a pessoa já tinha escrito não se perde. */}
        {campo && (
          <div hidden={!visivel} className="flex items-end gap-0.5 sm:gap-1.5">
            <div className="min-w-0 flex-1">{campo(visivel)}</div>
            {!preso && <button type="button" onClick={recolher} aria-label="Recolher a conversa" title="Recolher" className={`grid size-10 flex-none place-items-center rounded-full max-sm:-mr-3 text-black/50 transition hover:bg-black/[.05] hover:text-[#282525] ${FOCO}`}><ChevronDown size={18} aria-hidden="true" /></button>}
          </div>
        )}
        {visivel ? lado?.(false) : (
          <div className={`flex items-end justify-end gap-2 ${emDuasLinhas ? "flex-wrap" : "sm:gap-3"}`}>
            {lado && <div className={`mr-auto rounded-full p-1 ${SOLTO}`}>{lado(true)}</div>}
            {!emDuasLinhas && cartao}
            {campo && acoes.map(a => (
              <button key={a.rotulo} type="button" onClick={a.fazer} aria-label={a.rotulo} title={a.titulo ?? a.rotulo}
                className={`inline-flex h-11 min-w-11 flex-none items-center justify-center gap-1.5 rounded-full text-[0.8125rem] text-[#282525] transition hover:bg-[#F7F7F5] sm:px-4 ${SOLTO} ${FOCO}`}>{a.icone}<span className="max-sm:hidden">{a.rotulo}</span></button>
            ))}
            {campo && (
              <button id={BOTAO_DO_CHAT} type="button" onClick={() => { abrirConversa(); focarChat(); }}
                className={`pointer-events-auto inline-flex h-11 flex-none items-center gap-2 rounded-full bg-[#1C0E33] px-4 text-[0.8125rem] text-white shadow-[0_.5rem_1.5rem_rgba(28,14,51,.22)] transition hover:bg-[#2a1748] ${FOCO}`}>
                <MessageCircle size={16} aria-hidden="true" /> {temConversa ? "Voltar à conversa" : "Pedir"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

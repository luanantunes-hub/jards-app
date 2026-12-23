"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
/** Os botões do pé: o que faz (escuro), o que ajuda (contorno) e o que desiste (só texto). */
export const FAZER = `min-h-10 rounded-xl bg-[#1C0E33] px-4 py-2 text-[0.8125rem] text-white transition hover:bg-[#2a1748] disabled:opacity-40 ${FOCO}`;
export const AJUDAR = `min-h-10 rounded-xl border border-black/[.12] bg-white px-4 py-2 text-[0.8125rem] text-[#282525] transition hover:bg-black/[.04] disabled:opacity-40 ${FOCO}`;
export const DESISTIR = `min-h-10 rounded-xl px-3 py-2 text-[0.8125rem] text-black/55 transition hover:text-[#282525] disabled:opacity-40 ${FOCO}`;

/**
 * O que antes abria numa janela por cima da tela agora abre na própria página (Luan, 23/12/2026: "tirar tudo modal, tudo pop-up"): um trecho no alto, com o resto
 * da tela à vista e em uso. Ao abrir, vem à vista e recebe o foco. Serve a qualquer tela da Ticketeria.
 */
export function NaPagina({ titulo, etiqueta, aoFechar, rotuloDeFechar = "Fechar", ocupado, pe, children }: {
  titulo: string; etiqueta?: ReactNode; aoFechar: () => void; rotuloDeFechar?: string; ocupado?: boolean; pe?: ReactNode; children: ReactNode;
}) {
  const alto = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Quem pediu pelo chat continua escrevendo nele.
    if (document.activeElement?.id !== "assistente-programacao") alto.current?.focus({ preventScroll: true });
    alto.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  }, []);
  return (
    <section aria-label={titulo} aria-busy={ocupado || undefined} className="painel-entra min-w-0 rounded-2xl border border-[#7259B5]/25 bg-[#FBFAFD] px-4 pb-4 pt-3 sm:px-6 sm:pb-5 sm:pt-4">
      <div className="flex items-start gap-3">
        <h2 ref={alto} tabIndex={-1} className="min-w-0 flex-1 pt-1 text-[1rem] font-medium text-[#282525] outline-none [overflow-wrap:anywhere]">{titulo}{etiqueta && <span className="ml-2 text-[0.8125rem] font-normal text-black/50">{etiqueta}</span>}</h2>
        <button type="button" onClick={aoFechar} disabled={ocupado} aria-label={rotuloDeFechar} title={rotuloDeFechar} className={`grid size-8 flex-none place-items-center rounded-full text-black/40 transition hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-40 ${FOCO}`}><X size={16} aria-hidden="true" /></button>
      </div>
      <div className="mt-3">{children}</div>
      {pe && <div className="mt-5 flex flex-wrap items-center justify-end gap-2 max-sm:[&>button]:flex-1">{pe}</div>}
    </section>
  );
}

"use client";

import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import { useModalDismiss } from "@/hooks/useModalDismiss";

/**
 * Folha que entra pela direita, na altura toda da tela: branca e sem enfeite, como o site da Ticketeria
 * (pedido do dono, 20/12/2026, para o mapa de lugares). Cabeçalho com etiqueta pequena, título e fechar;
 * o conteúdo rola; a base, separada por uma linha fina, leva as ações. Mesma forma de uso da TopSheet.
 */
export function RightSheet({ titulo, etiqueta, onClose, children, footer, largura = "32rem" }: {
  titulo: string;
  etiqueta?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer: (close: () => void) => React.ReactNode;
  /** A largura da folha (padrão 32rem): editores largos, como o mapa de lugares, pedem mais. No celular, a tela toda. */
  largura?: string;
}) {
  const [visivel, setVisivel] = useState(false);
  const titleId = useId();

  useEffect(() => {
    requestAnimationFrame(() => requestAnimationFrame(() => setVisivel(true)));
  }, []);

  function close() {
    setVisivel(false);
    setTimeout(onClose, 260);
  }

  useModalDismiss(close);

  return (
    <div
      className={`fixed inset-0 z-50 transition-colors duration-[260ms] motion-reduce:transition-none ${visivel ? "bg-[#0D0D0D]/20" : "bg-transparent"}`}
      onClick={close}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="absolute inset-y-0 right-0 flex max-w-full flex-col border-l border-black/[.08] bg-white transition-transform duration-[260ms] ease-[cubic-bezier(.32,.72,0,1)] motion-reduce:transition-none"
        style={{ width: largura, transform: visivel ? "translateX(0)" : "translateX(100%)" }}
        onClick={event => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 px-6 pb-5 pt-6 sm:px-8 sm:pt-7">
          <div className="min-w-0">
            {etiqueta && <p className="text-[0.8125rem] text-black/45">{etiqueta}</p>}
            <h3 id={titleId} className={`text-[1.5rem] font-medium leading-[1.1] tracking-[-.03em] text-[#282525] [text-wrap:balance] sm:text-[1.75rem] ${etiqueta ? "mt-1" : ""}`}>{titulo}</h3>
          </div>
          <button type="button" onClick={close} aria-label="Fechar"
            className="-mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-black/40 transition-colors hover:bg-black/[.04] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#282525]/40">
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 sm:px-8">{children}</div>
        <div className="flex shrink-0 items-center justify-end gap-3 border-t border-black/[.08] px-6 py-4 sm:px-8">
          {footer(close)}
        </div>
      </div>
    </div>
  );
}

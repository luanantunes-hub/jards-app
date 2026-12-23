"use client";

import { useState, type ReactNode } from "react";
import { AssistentePequeno } from "@/components/ticketeria/AssistenteDaProgramacao";
import { DuvidaDoChat } from "@/components/ticketeria/DuvidaDoChat";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";

/** O que o chat acabou de fazer, com a saída: “Desfazer”, ou outra palavra quando voltar atrás não é o mesmo que desfazer. */
export type Marca = { texto: string; volta?: { rotulo: string; fazer: () => Promise<string | null> } };

export const focarChat = () => requestAnimationFrame(() => document.getElementById("assistente-programacao")?.focus());

/**
 * A barra do chat de uma tela da Ticketeria, presa ao pé (Luan, 23/12/2026: um chat só, igual em todas). De cima para baixo: o cartão de conferência
 * (`children`), a dúvida com respostas prontas, o que acabou de mudar com “Desfazer”, e o campo. A tela só diz o que fazer com a frase (`pedir`).
 */
export function ChatDaTela({ pedir, dica, etiqueta = null, aoLimpar, acao, duvida, aoFecharDuvida, marca, aoMudarMarca, children }: {
  pedir: (frase: string) => Promise<{ aviso?: string }>; dica: string | readonly string[]; etiqueta?: string | null; aoLimpar: () => void; acao?: ReactNode;
  duvida: Duvida | null; aoFecharDuvida: () => void; marca: Marca | null; aoMudarMarca: (m: Marca | null) => void; children?: ReactNode;
}) {
  const [voltando, setVoltando] = useState(false);
  async function voltar() {
    if (!marca?.volta || voltando) return;
    setVoltando(true);
    const erro = await marca.volta.fazer();
    setVoltando(false);
    aoMudarMarca(erro ? { texto: erro } : null);
  }
  return (
    <div className="sticky bottom-0 z-20 mt-auto bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:px-8">
      <div className="w-full max-w-[68rem]">
        {children}
        {duvida && <DuvidaDoChat duvida={duvida} aoFechar={aoFecharDuvida} aoResponder={frase => { void pedir(frase); focarChat(); }} />}
        {marca && (
          <p role="status" aria-live="polite" className="painel-entra mb-2 flex items-center gap-1 text-[0.75rem]">
            <span className="min-w-0 text-[#5B4596] [overflow-wrap:anywhere]">{marca.texto}</span>
            {marca.volta && <button type="button" onClick={() => void voltar()} disabled={voltando} className="h-6 flex-none rounded-full px-2 text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-50">{marca.volta.rotulo}</button>}
          </p>
        )}
        <AssistentePequeno pedir={pedir} dica={dica} etiqueta={etiqueta} aoLimpar={aoLimpar} aoResponder={() => undefined} className="w-full" acao={acao} />
      </div>
    </div>
  );
}

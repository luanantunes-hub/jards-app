"use client";

import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";

/** O acompanhamento em cima do chat quando a frase não foi entendida inteira: a pergunta e as respostas prontas. */
export function DuvidaDoChat({ duvida, aoResponder, aoFechar }: { duvida: Duvida; aoResponder: (frase: string) => void; aoFechar: () => void }) {
  return (
    <section aria-label="Acompanhamento do chat" className="mb-2 rounded border border-black/10 bg-white px-4 py-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <p role="status" aria-live="polite" className="mr-1 text-[0.8125rem] text-[#282525]">{duvida.pergunta}</p>
        {duvida.opcoes.map(o => (
          <button key={o.frase} type="button" onClick={() => aoResponder(o.frase)}
            className="h-7 rounded-full border border-black/12 bg-white px-3 text-[0.75rem] text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]">{o.rotulo}</button>
        ))}
        <span className="text-[0.75rem] text-black/35">ou escreva de outro jeito</span>
        <button type="button" onClick={aoFechar} className="ml-auto h-7 px-1 text-[0.75rem] text-black/35 transition hover:text-black/60 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]">Fechar</button>
      </div>
    </section>
  );
}

"use client";

import { useId } from "react";
import { AVISO_DO_PARCELAMENTO, ESCOLHAS_DE_PARCELAS, frasesDoParcelamento, rotuloDaEscolha } from "@/lib/ticketeria/parcelas";

// O parcelamento no cartão, em Recebimentos: as escolhas ficam no próprio cartão e valem no toque, com “Desfazer” no chat (sem janela, 23/12/2026).

export function CartaoDoParcelamento({ parcelasMax, podeEditar = false, onEscolher }: { parcelasMax: number; podeEditar?: boolean; onEscolher?: (n: number) => void }) {
  const id = useId();
  return (
    <section aria-label="Parcelamento no cartão" className="rounded-xl border border-black/[.1] bg-white px-5 py-4">
      <h2 id={id} className="text-[0.9375rem] font-normal text-[#282525]">Parcelamento no cartão</h2>
      <p className="mt-1 max-w-xl text-[0.8125rem] text-black/60">{frasesDoParcelamento(parcelasMax)}</p>
      {podeEditar && onEscolher && (
        <>
          <div role="group" aria-labelledby={id} className="mt-3 flex flex-wrap gap-1.5">
            {ESCOLHAS_DE_PARCELAS.map(n => (
              <button key={n} type="button" aria-pressed={parcelasMax === n} onClick={() => { if (n !== parcelasMax) onEscolher(n); }}
                className={`min-h-9 rounded-full border px-3 text-[0.8125rem] transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5] ${parcelasMax === n ? "border-[#7259B5]/60 bg-[#7259B5]/[.1] text-[#5B4596]" : "border-black/[.12] bg-white text-[#282525] hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06]"}`}>{rotuloDaEscolha(n)}</button>
            ))}
          </div>
          <p className="mt-3 max-w-xl text-[0.75rem] text-black/55">{AVISO_DO_PARCELAMENTO}</p>
        </>
      )}
    </section>
  );
}

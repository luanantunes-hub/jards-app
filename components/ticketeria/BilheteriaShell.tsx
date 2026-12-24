import type { ReactNode } from "react";
import { Ticket } from "lucide-react";
import { SairDaBilheteria } from "@/components/ticketeria/SairDaBilheteria";

// A moldura da bilheteria: menu fixo à esquerda, sem logo nem seletor de organização (no celular, uma faixa no alto, para a venda ficar com a largura toda), só com o que a conta pode fazer. Cada fatia acrescenta o seu item.

export function BilheteriaShell({ nome, loja, children }: { nome: string; loja: string; children: ReactNode }) {
  return (
    <div data-ticketeria="" className="flex min-h-screen flex-col md:flex-row bg-[#FAF9FB] text-[#282525]">
      <aside className="flex shrink-0 items-center gap-3 border-b bg-white px-4 py-2 md:sticky md:top-0 md:h-screen md:w-[13.75rem] md:flex-col md:items-stretch md:gap-0 md:border-b-0 md:border-r md:px-3 md:py-6" style={{ borderColor: "rgba(13,13,13,.08)" }}>
        <p className="hidden px-3 pb-3 md:block text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">Bilheteria</p>
        <nav aria-label="Bilheteria" className="flex flex-col gap-0.5">
          <span aria-current="page" className="flex items-center gap-2.5 rounded-xl bg-[#F1EEF8] px-3 py-2.5 text-[0.8125rem] font-medium text-[#1C0E33]"><Ticket size={16} aria-hidden="true" />Vender</span>
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-3 md:ml-0 md:mt-auto md:block md:border-t md:px-3 md:pt-4" style={{ borderColor: "rgba(13,13,13,.08)" }}>
          <div className="min-w-0">
            <p className="truncate text-[0.8125rem]">{nome}</p>
            <p className="truncate text-[0.6875rem] text-black/45">Bilheteria · {loja}</p>
          </div>
          <SairDaBilheteria />
        </div>
      </aside>
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}

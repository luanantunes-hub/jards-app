"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { voltaDaRota } from "@/lib/ticketeria/menu";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";

/**
 * O caminho de volta das páginas de cada caixa de Vendas (a Bilheteria, a Loja online): "← Vendas". As abas que ficavam aqui (Financeiro, Marketing)
 * viraram subitens do menu lateral em 18/12/2026 (SUBITENS_DO_MENU em lib/ticketeria/menu.ts): não há mais menu horizontal no alto das páginas.
 * A altura é fixa e sai da altura da página que vem depois: sem isso sobrava uma rolagem, e o chat descia para fora da tela.
 */
export function SubmenuDaTicketeria() {
  const volta = voltaDaRota(usePathname());
  return volta ? (
    <nav aria-label="Voltar" className="h-12 px-4 pt-4 md:px-8 [&+.min-h-full]:min-h-[calc(100%-3rem)]">
      <Link href={volta.href} prefetch={false} className={`-ml-2.5 inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[0.8125rem] font-normal text-black/50 transition hover:bg-black/[.04] hover:text-black/75 ${FOCO}`}>
        <ArrowLeft size={13} aria-hidden="true" /> {volta.rotulo}
      </Link>
    </nav>
  ) : null;
}

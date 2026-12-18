"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { correspondeRota } from "@/lib/navigation/rotas";
import type { Aba } from "@/lib/ticketeria/menu";

const semAviso = () => () => {};

/**
 * As páginas de Financeiro e Marketing como subitens do item aberto no menu lateral (eram abas no alto da página até 18/12/2026).
 * Só aparecem depois de a página montar: no servidor o menu ainda não sabe o módulo, e desenhar lá dava diferença na hidratação.
 */
export function SubitensDoMenu({ rotulo, abas, path }: { rotulo: string; abas: readonly Aba[]; path: string }) {
  const montado = useSyncExternalStore(semAviso, () => true, () => false);
  if (!montado) return null;
  return (
    <ul aria-label={`Páginas de ${rotulo}`} className="m-0 mb-1.5 ml-[1.125rem] mt-0.5 list-none space-y-px border-l border-black/[.08] p-0 pl-1.5">
      {abas.map(aba => {
        const acesa = correspondeRota(path, aba.href);
        return (
          <li key={aba.href}>
            <Link href={aba.href} prefetch={false} aria-current={acesa ? "page" : undefined}
              className={`block truncate rounded-lg py-[0.4375rem] pl-2.5 pr-3 text-[0.8125rem] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#282525]/40 ${acesa ? "bg-black/[.06] text-[#282525]" : "text-black/55 hover:bg-black/[.04] hover:text-[#282525]"}`}>
              {aba.rotulo}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";

/** Nas telas da Ticketeria (/ingressos) o carregamento é o polvo; nos outros módulos, o esqueleto de sempre. */
export function EsqueletoOuPolvo({ esqueleto }: { esqueleto: ReactNode }) {
  const path = usePathname();
  return path === "/ingressos" || path?.startsWith("/ingressos/") ? <TelaCarregando /> : <>{esqueleto}</>;
}

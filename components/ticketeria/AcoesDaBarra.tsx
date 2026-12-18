"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// As ações de uma página com abas (o assistente e o botão de criar) moram na mesma linha das abas, à direita (pedido do dono,
// 18/12/2026): a aba já diz onde a pessoa está, então a página não repete o nome num título grande. A barra
// (SubmenuDaTicketeria) guarda o lugar; a página manda as ações para lá com <AcoesNaBarra>.

const Lugar = createContext<{ lugar: HTMLElement | null; marcar: (el: HTMLElement | null) => void }>({ lugar: null, marcar: () => {} });

export function BarraDaTicketeria({ children }: { children: ReactNode }) {
  const [lugar, marcar] = useState<HTMLElement | null>(null);
  return <Lugar.Provider value={{ lugar, marcar }}>{children}</Lugar.Provider>;
}

/** O lugar das ações na barra de abas (só existe quando a página tem abas). */
export function useMarcarLugarDasAcoes() { return useContext(Lugar).marcar; }

/** Põe as ações na linha das abas; sem abas na página, ficam num cabeçalho simples, à direita. */
export function AcoesNaBarra({ children }: { children: ReactNode }) {
  const { lugar } = useContext(Lugar);
  if (lugar) return createPortal(children, lugar);
  return <div className="flex justify-end px-4 pt-5 md:px-8">{children}</div>;
}

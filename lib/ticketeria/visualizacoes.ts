"use client";

import { useCallback, useEffect, useState } from "react";
import { CATALOGO, type Periodo, type Receita } from "@/lib/ticketeria/paineis";

// As visualizações do Início da Ticketeria: as prontas do catálogo e as que a pessoa criou perguntando.
// Ficam neste navegador, por organização, e são lidas por dois lugares: o Início (components/ticketeria/PaineisView.tsx)
// e a lista no menu lateral (components/ticketeria/VisualizacoesDoMenu.tsx). Quem muda avisa o outro por um evento da janela.
// Arquivar só tira da lista: a visualização continua guardada e volta pelo grupo "Arquivadas".

export type Lembrado = { id?: string; receita?: Receita; periodo?: Periodo; evento?: string | null };
export type Visualizacoes = { seus: { chave: string; receita: Receita }[]; lembra: Record<string, Lembrado>; arquivadas: string[] };

const VAZIO: Visualizacoes = { seus: [], lembra: {}, arquivadas: [] };
const AVISO = "ticketeria-visualizacoes";
const chaveDe = (orgId: string) => `ticketeria-visualizacoes:${orgId}`;

/** A identidade de uma visualização no endereço (`/ingressos?v=…`) e na lista de arquivadas. */
export const idDoSeu = (chave: string) => `seu:${chave}`;
export const PRONTAS = CATALOGO.filter(c => !c.precisaEvento).map(c => ({ id: c.id, titulo: c.receita.titulo }));

function ler(orgId: string): Visualizacoes {
  try {
    const v = JSON.parse(localStorage.getItem(chaveDe(orgId)) ?? "null") as Partial<Visualizacoes> | null;
    if (v && Array.isArray(v.seus) && v.lembra) return { seus: v.seus, lembra: v.lembra, arquivadas: Array.isArray(v.arquivadas) ? v.arquivadas : [] };
  } catch { /* sem armazenamento: começa vazio */ }
  return VAZIO;
}

export function useVisualizacoes(orgId: string | null) {
  const [v, setV] = useState<Visualizacoes>(VAZIO);
  useEffect(() => {
    if (!orgId) return;
    const atualizar = () => setV(ler(orgId));
    const deOutraAba = (e: StorageEvent) => { if (e.key === chaveDe(orgId)) atualizar(); };
    atualizar();
    window.addEventListener(AVISO, atualizar);
    window.addEventListener("storage", deOutraAba);
    return () => { window.removeEventListener(AVISO, atualizar); window.removeEventListener("storage", deOutraAba); };
  }, [orgId]);
  const mudar = useCallback((f: (v: Visualizacoes) => Visualizacoes) => {
    if (!orgId) return;
    const novo = f(ler(orgId));
    setV(novo);
    try { localStorage.setItem(chaveDe(orgId), JSON.stringify(novo)); } catch { /* sem armazenamento: fica só nesta visita */ }
    window.dispatchEvent(new Event(AVISO));
  }, [orgId]);
  return [v, mudar] as const;
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { lerDepois, sossegarAte, type Decisao } from "@/lib/ticketeria/decisoes";

/** Quem volta à aba depois deste tempo vê a lista lida de novo. */
const VELHA_MS = 10 * 60_000;
const chaveDe = (lojaId: string) => `ticketeria-decisoes-depois:${lojaId}`;
const guardado = (lojaId: string) => { try { return localStorage.getItem(chaveDe(lojaId)); } catch { return null; } };

export type Decisoes = {
  /** Null: ainda não leu, ou não deu para ler (o Início segue sem elas). */ lista: Decisao[] | null; /** A hora do servidor quando a lista foi montada. */ agora: number;
  ler: () => Promise<Decisao[] | null>; tirar: (id: string) => void; devolver: (d: Decisao) => void; deixarParaDepois: (d: Decisao) => () => void;
};

/** As decisões prontas da casa. O “agora não” fica neste navegador por uma semana. */
export function useDecisoes(lojaId: string): Decisoes {
  const [lida, setLida] = useState<{ decisoes: Decisao[]; agora: number } | null>(null);
  const [depois, setDepois] = useState<Record<string, number>>(() => (typeof window === "undefined" ? {} : lerDepois(guardado(lojaId), Date.now())));
  const lendo = useRef<Promise<Decisao[] | null> | null>(null), lidaEm = useRef(0), vivo = useRef(true), quietas = useRef(depois);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const ler = useCallback((): Promise<Decisao[] | null> => {
    if (lendo.current) return lendo.current;
    lidaEm.current = Date.now();
    lendo.current = (async () => {
      const r = await fetch(`/api/ticketeria/lojas/${lojaId}/decisoes`, { cache: "no-store" }).catch(() => null);
      const j = r?.ok ? ((await r.json().catch(() => null)) as { decisoes?: Decisao[]; agora?: number } | null) : null;
      lendo.current = null;
      if (!j?.decisoes || !vivo.current) return null;
      setLida({ decisoes: j.decisoes, agora: j.agora ?? Date.now() });
      return j.decisoes.filter(d => !quietas.current[d.id]);
    })();
    return lendo.current;
  }, [lojaId]);

  useEffect(() => {
    void ler();
    const voltou = () => { if (document.visibilityState === "visible" && Date.now() - lidaEm.current > VELHA_MS) void ler(); };
    document.addEventListener("visibilitychange", voltou);
    return () => document.removeEventListener("visibilitychange", voltou);
  }, [ler]);

  const sossegar = useCallback((mudar: (d: Record<string, number>) => Record<string, number>) => {
    // Lê de novo antes de gravar: outra aba pode ter deixado outro assunto para depois.
    const novo = mudar({ ...lerDepois(guardado(lojaId), Date.now()), ...quietas.current });
    quietas.current = novo;
    setDepois(novo);
    try { localStorage.setItem(chaveDe(lojaId), JSON.stringify(novo)); } catch { /* sem armazenamento: vale só nesta visita */ }
  }, [lojaId]);

  const tirar = useCallback((id: string) => setLida(l => l && { ...l, decisoes: l.decisoes.filter(d => d.id !== id) }), []);
  const devolver = useCallback((d: Decisao) => setLida(l => l && { ...l, decisoes: [d, ...l.decisoes.filter(x => x.id !== d.id)] }), []);
  const deixarParaDepois = useCallback((d: Decisao) => {
    sossegar(q => ({ ...q, [d.id]: sossegarAte(Date.now()) }));
    return () => sossegar(q => Object.fromEntries(Object.entries(q).filter(([id]) => id !== d.id)));
  }, [sossegar]);
  const lista = useMemo(() => lida && lida.decisoes.filter(d => !depois[d.id]), [lida, depois]);
  return { lista, agora: lida?.agora ?? 0, ler, tirar, devolver, deixarParaDepois };
}

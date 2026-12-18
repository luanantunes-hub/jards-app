"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

// As colunas que a pessoa pediu ao chat para uma lista da Programação (eventos, espaços), guardadas neste aparelho. Lidas depois
// que a página abre (no servidor vale o padrão), para o servidor e o navegador não desencontrarem.

const AVISO = "jards:colunas-mudaram";
const ouvir = (avisar: () => void) => {
  window.addEventListener(AVISO, avisar);
  window.addEventListener("storage", avisar);
  return () => { window.removeEventListener(AVISO, avisar); window.removeEventListener("storage", avisar); };
};
const lerTexto = (chave: string) => { try { return window.localStorage.getItem(chave); } catch { return null; } };

function interpretar<C extends string>(texto: string | null, validas: readonly C[], padrao: readonly C[]): C[] {
  try {
    const v = JSON.parse(texto ?? "null") as unknown;
    if (Array.isArray(v)) return v.filter((c): c is C => validas.includes(c as C));
  } catch { /* escolha inválida: vale o padrão */ }
  return [...padrao];
}

/** As colunas guardadas de uma lista; `mudar` recebe as atuais e devolve as novas (e avisa as outras telas abertas). */
export function useColunasGuardadas<C extends string>(chave: string, validas: readonly C[], padrao: readonly C[]) {
  const ler = useCallback(() => lerTexto(chave), [chave]);
  const texto = useSyncExternalStore(ouvir, ler, () => null);
  const colunas = useMemo(() => interpretar(texto, validas, padrao), [texto, validas, padrao]);
  const mudar = useCallback((como: (atuais: C[]) => C[]) => {
    const novas = como(interpretar(lerTexto(chave), validas, padrao));
    try { window.localStorage.setItem(chave, JSON.stringify(novas)); } catch { /* vale só nesta tela */ }
    window.dispatchEvent(new Event(AVISO));
  }, [chave, validas, padrao]);
  return { colunas, mudar };
}

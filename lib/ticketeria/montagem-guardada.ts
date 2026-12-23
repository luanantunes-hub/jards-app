"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ehPadrao, lerMontagem, montagemPadrao, type Montagem, type Tela } from "@/lib/ticketeria/montagem";

// Onde a montagem de uma tela mora: no banco, de cada pessoa em cada loja (vale em qualquer computador), com uma cópia neste navegador. A cópia abre a tela já
// montada, sem piscar, e segura a mudança que o banco ainda não guardou: ela sobe na próxima abertura.

const ESPERA_MS = 800;
type Copia = { montagem: unknown; pendente?: boolean };
const chave = (loja: string, pessoa: string, tela: string) => `ticketeria-montagem:${tela}:${loja}:${pessoa}`;
function lerCopia(k: string): Copia | null { try { return JSON.parse(localStorage.getItem(k) ?? "null") as Copia | null; } catch { return null; } }
function gravarCopia(k: string, tela: Tela, montagem: Montagem, pendente: boolean) {
  try { if (ehPadrao(tela, montagem) && !pendente) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify({ montagem, ...(pendente ? { pendente } : {}) })); } catch { /* sem armazenamento: vale nesta visita */ }
}

/** A montagem da pessoa nesta tela e como trocá-la. `pronta`: já se sabe qual é (antes disso, a tela não deve mostrar a de sempre e pular). */
export function useMontagem(tela: Tela, lojaId: string, pessoa: string): { montagem: Montagem; pronta: boolean; trocar: (m: Montagem) => void } {
  const [estado, setEstado] = useState<{ montagem: Montagem; pronta: boolean }>(() => ({ montagem: montagemPadrao(tela), pronta: false }));
  const k = chave(lojaId, pessoa, tela.id);
  const url = `/api/ticketeria/lojas/${lojaId}/montagens`;
  // Uma mudança feita antes de a leitura chegar vale mais do que ela; e as gravações saem uma de cada vez, a última por último.
  const mexeu = useRef(false);
  const fila = useRef<Promise<void>>(Promise.resolve());

  const guardar = useCallback((montagem: Montagem) => {
    gravarCopia(k, tela, montagem, true);
    fila.current = fila.current.then(async () => {
      try {
        const r = await fetch(url, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ tela: tela.id, montagem }) });
        const j = r.ok ? ((await r.json()) as { montagem?: unknown }) : null;
        // Só deixa de estar pendente se nada mudou enquanto gravava.
        if (j?.montagem && JSON.stringify(lerCopia(k)?.montagem) === JSON.stringify(montagem)) gravarCopia(k, tela, montagem, false);
      } catch { /* sem rede: fica pendente neste navegador */ }
    });
  }, [k, tela, url]);

  useEffect(() => {
    let ativo = true;
    mexeu.current = false;
    void (async () => {
      const copia = lerCopia(k);
      if (copia) { await null; if (ativo && !mexeu.current) setEstado({ montagem: lerMontagem(tela, copia.montagem), pronta: true }); }
      if (copia?.pendente) { if (ativo) guardar(lerMontagem(tela, copia.montagem)); return; }
      let lida: Montagem | null = null;
      try {
        const r = await fetch(`${url}?tela=${tela.id}`, { cache: "no-store" });
        const j = r.ok ? ((await r.json()) as { montagem?: unknown }) : null;
        if (j?.montagem) lida = lerMontagem(tela, j.montagem);
      } catch { /* sem rede: fica a cópia, ou a de sempre */ }
      if (!ativo || mexeu.current) return;
      if (lida) gravarCopia(k, tela, lida, false);
      setEstado(e => ({ montagem: lida ?? e.montagem, pronta: true }));
    })();
    // Rede lenta: a tela de sempre aparece logo, e a montagem entra quando chegar.
    const espera = setTimeout(() => { if (ativo) setEstado(e => (e.pronta ? e : { ...e, pronta: true })); }, ESPERA_MS);
    return () => { ativo = false; clearTimeout(espera); };
  }, [k, tela, url, guardar]);

  const trocar = useCallback((montagem: Montagem) => { mexeu.current = true; setEstado({ montagem, pronta: true }); guardar(montagem); }, [guardar]);
  return { ...estado, trocar };
}

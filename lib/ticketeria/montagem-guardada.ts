"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { lerVersoes, type Versao } from "@/lib/ticketeria/meu-espaco";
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

const endereco = (lojaId: string) => `/api/ticketeria/lojas/${lojaId}/montagens`;

/** O que o banco guarda: a montagem; "sem_lugar" se ele ainda não guarda montagens; null se não deu para ler. */
async function lerDoBanco(tela: Tela, lojaId: string): Promise<Montagem | "sem_lugar" | null> {
  try {
    const r = await fetch(`${endereco(lojaId)}?tela=${tela.id}`, { cache: "no-store" });
    const j = r.ok ? ((await r.json()) as { montagem?: unknown; indisponivel?: boolean }) : null;
    return j?.montagem ? lerMontagem(tela, j.montagem) : j?.indisponivel ? "sem_lugar" : null;
  } catch { return null; }
}

/** Grava no navegador e no banco; sem o banco, fica pendente no navegador e sobe na próxima abertura. */
async function gravar(tela: Tela, lojaId: string, k: string, montagem: Montagem): Promise<void> {
  try {
    const r = await fetch(endereco(lojaId), { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ tela: tela.id, montagem }) });
    const j = r.ok ? ((await r.json()) as { montagem?: unknown }) : null;
    // Só deixa de estar pendente se nada mudou enquanto gravava.
    if (j?.montagem && JSON.stringify(lerCopia(k)?.montagem) === JSON.stringify(montagem)) gravarCopia(k, tela, montagem, false);
  } catch { /* sem rede: fica pendente neste navegador */ }
}

/** Muda a montagem de uma tela que não está aberta. "recusada": `mudar` devolveu null; null: não deu para ler a que está guardada (nada muda). */
export async function mudarOutraTela(tela: Tela, lojaId: string, pessoa: string, mudar: (m: Montagem) => Montagem | null): Promise<{ antes: Montagem; mudou: boolean } | "recusada" | null> {
  const k = chave(lojaId, pessoa, tela.id), copia = lerCopia(k);
  const doBanco = copia?.pendente ? "sem_lugar" : await lerDoBanco(tela, lojaId);
  if (doBanco === null) return null;
  const antes = doBanco === "sem_lugar" ? lerMontagem(tela, copia?.montagem) : doBanco;
  const nova = mudar(antes);
  if (!nova) return "recusada";
  if (nova === antes || JSON.stringify(nova) === JSON.stringify(antes)) return { antes, mudou: false };
  gravarCopia(k, tela, nova, true);
  await gravar(tela, lojaId, k, nova);
  return { antes, mudou: true };
}

/** A montagem da pessoa nesta tela e como trocá-la. `pronta`: já se sabe qual é (antes disso, a tela não deve mostrar a de sempre e pular). */
export function useMontagem(tela: Tela, lojaId: string, pessoa: string, /** Desligado, não lê nem grava nada: a tela ainda é um rascunho. */ ligado = true): { montagem: Montagem; pronta: boolean; trocar: (m: Montagem) => void } {
  const [estado, setEstado] = useState<{ montagem: Montagem; pronta: boolean }>(() => ({ montagem: montagemPadrao(tela), pronta: false }));
  const k = chave(lojaId, pessoa, tela.id);
  // Uma mudança feita antes de a leitura chegar vale mais do que ela; e as gravações saem uma de cada vez, a última por último.
  const mexeu = useRef(false);
  const fila = useRef<Promise<void>>(Promise.resolve());

  const guardar = useCallback((montagem: Montagem) => {
    gravarCopia(k, tela, montagem, true);
    fila.current = fila.current.then(() => gravar(tela, lojaId, k, montagem));
  }, [k, tela, lojaId]);

  useEffect(() => {
    if (!ligado) return;
    let ativo = true;
    mexeu.current = false;
    void (async () => {
      const copia = lerCopia(k);
      if (copia) { await null; if (ativo && !mexeu.current) setEstado({ montagem: lerMontagem(tela, copia.montagem), pronta: true }); }
      if (copia?.pendente) { if (ativo) guardar(lerMontagem(tela, copia.montagem)); return; }
      const doBanco = await lerDoBanco(tela, lojaId);
      const lida = doBanco === "sem_lugar" ? null : doBanco;
      if (!ativo || mexeu.current) return;
      if (lida) gravarCopia(k, tela, lida, false);
      setEstado(e => ({ montagem: lida ?? e.montagem, pronta: true }));
    })();
    // Rede lenta: a tela de sempre aparece logo, e a montagem entra quando chegar.
    const espera = setTimeout(() => { if (ativo) setEstado(e => (e.pronta ? e : { ...e, pronta: true })); }, ESPERA_MS);
    return () => { ativo = false; clearTimeout(espera); };
  }, [k, tela, lojaId, guardar, ligado]);

  const trocar = useCallback((montagem: Montagem) => { mexeu.current = true; setEstado({ montagem, pronta: true }); guardar(montagem); }, [guardar]);
  return { ...estado, trocar };
}

/** Como a tela já esteve, a mais nova primeiro, e desde quando está como está (null: desde sempre). null: não deu para ler. */
export async function lerVersoesDoBanco(tela: Tela, lojaId: string): Promise<{ versoes: Versao[]; desde: string | null } | null> {
  try {
    const r = await fetch(`${endereco(lojaId)}?tela=${tela.id}&versoes=1`, { cache: "no-store" });
    const j = r.ok ? ((await r.json()) as { versoes?: unknown; desde?: string | null; indisponivel?: boolean }) : null;
    return j && !j.indisponivel ? { versoes: lerVersoes(tela.id, j.versoes), desde: j.desde ?? null } : null;
  } catch { return null; }
}

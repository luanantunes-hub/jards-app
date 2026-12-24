"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { DESISTIR, FAZER } from "@/components/ticketeria/NaPagina";
import { SOLTO } from "@/components/ticketeria/PecasDoToque";
import { TITULO_DA_PARTE } from "@/components/ticketeria/EstiloDaTela";
import { MIN_DO_EXEMPLO, TRACOS, nomeDoTraco, separarTextos, trocarTraco, type Jeito } from "@/lib/ticketeria/jeito-da-casa";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const TRACO = `min-h-9 rounded-full bg-white px-3 text-[0.75rem] text-[#282525] ring-1 ring-inset ring-black/[.12] transition hover:ring-[#7259B5]/60 disabled:opacity-50 ${FOCO}`;

/** O jeito de falar da casa, à vista: cada traço troca com um toque, e colar textos antigos ensina todos de uma vez. */
export function JeitoDaCasa({ jeito, ocupado, aoMudar, aoAprender }: { jeito: Jeito; ocupado: boolean; aoMudar: (j: Jeito) => void; /** Devolve o erro, ou null se aprendeu. */ aoAprender: (textos: string[]) => Promise<string | null> }) {
  const [colado, setColado] = useState<string | null>(null), [lendo, setLendo] = useState(false), [erro, setErro] = useState<string | null>(null);
  const textos = colado === null ? [] : separarTextos(colado);
  async function aprender() {
    setLendo(true); setErro(null);
    const e = await aoAprender(textos);
    setLendo(false);
    if (e) setErro(e); else setColado(null);
  }
  return (
    <section aria-labelledby="jeito-da-casa" aria-busy={lendo || undefined}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 id="jeito-da-casa" className={TITULO_DA_PARTE}>O jeito da casa</h2>
        {colado === null && <button type="button" disabled={ocupado} onClick={() => { setErro(null); setColado(""); }} className={`${SOLTO} -mr-2.5`}>{jeito.exemplos.length ? "Ensinar com outros textos" : "Ensinar com textos meus"}</button>}
      </div>
      {jeito.resumo && <p className="mt-0.5 max-w-2xl text-[0.8125rem] text-black/60">{jeito.resumo}</p>}
      <div role="group" aria-label="Como a casa fala; toque para trocar" className="mt-2 flex flex-wrap gap-1.5">
        {TRACOS.map(t => <button key={t} type="button" disabled={ocupado || lendo} title="Trocar" aria-label={`${nomeDoTraco(jeito, t)}; trocar por ${nomeDoTraco(trocarTraco(jeito, t), t).toLowerCase()}`} onClick={() => aoMudar(trocarTraco(jeito, t))} className={TRACO}>{nomeDoTraco(jeito, t)}</button>)}
        {jeito.expressoes.map(e => (
          <button key={e} type="button" disabled={ocupado || lendo} aria-label={`Parar de usar “${e}”`} title="Parar de usar" onClick={() => aoMudar({ ...jeito, expressoes: jeito.expressoes.filter(x => x !== e) })} className={`${TRACO} inline-flex items-center gap-1 text-left text-[#5B4596]`}>“{e}” <X size={12} aria-hidden="true" className="flex-none" /></button>
        ))}
      </div>
      {colado !== null && (
        <div className="painel-entra mt-3 max-w-2xl">
          <textarea autoFocus rows={6} value={colado} disabled={lendo} onChange={e => setColado(e.target.value.slice(0, 6000))} aria-label="Textos que a casa já publicou" placeholder="Cole dois ou três textos que a casa já publicou, com duas linhas em branco entre eles"
            onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setColado(null); } }}
            className="w-full resize-y rounded-xl border-0 bg-white px-3.5 py-3 text-[0.8125rem] leading-relaxed text-[#282525] outline-none ring-1 ring-inset ring-black/[.12] placeholder:text-black/45 focus:ring-2 focus:ring-[#7259B5]/50 max-sm:text-[1rem]" />
          {erro && <p role="alert" className="mt-1.5 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => void aprender()} disabled={lendo || !textos.length} className={FAZER}>{lendo ? "Lendo…" : textos.length > 1 ? `Aprender com ${textos.length} textos` : "Aprender"}</button>
            <button type="button" onClick={() => setColado(null)} disabled={lendo} className={DESISTIR}>Cancelar</button>
            {colado.trim().length > 0 && !textos.length && <span className="text-[0.75rem] text-black/55">Cole um texto com pelo menos {MIN_DO_EXEMPLO} letras</span>}
          </div>
        </div>
      )}
    </section>
  );
}

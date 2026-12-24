"use client";

import { useEffect, useRef } from "react";
import { Miniatura } from "@/components/ticketeria/Miniatura";
import { nomeDoItem, type Montagem, type Tela } from "@/lib/ticketeria/montagem";
import { quandoFoi, type Versao } from "@/lib/ticketeria/meu-espaco";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
export type VersoesAbertas = { versoes: Versao[]; desde: string | null; /** Qual está à vista; null = a de agora. */ vendo: number | null; atual: Montagem; ver: (n: number | null) => void; ficar: () => void; fechar: () => void };

/**
 * Como a tela já esteve, numa linha do tempo de miniaturas em cima dela (Luan, 23/12/2026: nem tudo é chat). Tocar numa mostra a versão ali mesmo, com os números de
 * hoje; nada muda até “Ficar com esta”. As setas do teclado andam entre elas.
 */
export function VersoesDaTela({ tela, versoes: v, className = "" }: { tela: Tela; versoes: VersoesAbertas; className?: string }) {
  const agora = new Date(), faixa = useRef<HTMLUListElement>(null);
  // Da mais antiga à de agora, como uma linha do tempo: o fim, que é o hoje, fica à vista.
  const pontos = [...v.versoes.map((x, n) => ({ n: n as number | null, montagem: x.montagem, rotulo: Date.parse(x.em) === 0 ? "Como veio" : quandoFoi(x.em, agora) })).reverse(), { n: null, montagem: v.atual, rotulo: "Agora" }];
  useEffect(() => { faixa.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" }); }, [v.vendo]);
  const andar = (passo: number) => { const i = pontos.findIndex(p => p.n === v.vendo) + passo; if (pontos[i]) { v.ver(pontos[i].n); requestAnimationFrame(() => faixa.current?.querySelector<HTMLElement>("[aria-pressed=true]")?.focus({ preventScroll: true })); } };
  return (
    <section id="versoes-da-tela" aria-label="Versões da tela" onKeyDown={e => { if (e.key === "Escape") v.fechar(); if (e.key === "ArrowLeft") { e.preventDefault(); andar(-1); } if (e.key === "ArrowRight") { e.preventDefault(); andar(1); } }} className={`painel-entra mb-10 min-w-0 scroll-mt-6 ${className}`}>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="m-0 min-w-0 flex-1 basis-48 text-[0.8125rem] text-black/55">{v.vendo === null ? "Toque numa versão para ver a tela como estava" : "Você está vendo uma versão antiga, com os números de hoje"}</p>
        {v.vendo !== null && <button type="button" onClick={v.ficar} className={`min-h-9 rounded-xl bg-[#1C0E33] px-3.5 py-1.5 text-[0.8125rem] text-white transition hover:bg-[#2D1A53] ${FOCO}`}>Ficar com esta</button>}
        <button type="button" onClick={v.fechar} className={`min-h-9 rounded-xl px-2 text-[0.8125rem] text-black/50 transition hover:text-[#282525] ${FOCO}`}>Fechar</button>
      </div>
      <ul ref={faixa} className="m-0 flex list-none snap-x items-stretch gap-0 overflow-x-auto p-0 pb-2">
        {pontos.map((p, i) => {
          const aqui = p.n === v.vendo;
          return (
            <li key={i} className="relative flex flex-none snap-center flex-col items-center px-1.5 pt-1">
              <button type="button" aria-pressed={aqui} onClick={() => v.ver(p.n)} aria-label={`${p.rotulo}: ${p.montagem.map(x => nomeDoItem(tela, x)).join(", ")}`}
                className={`flex w-28 flex-1 flex-col rounded-xl border p-1.5 transition ${aqui ? "border-[#7259B5] bg-white" : "border-black/[.08] bg-white hover:border-[#7259B5]/40"} ${FOCO}`}>
                <Miniatura montagem={p.montagem} className="h-24 w-full" />
              </button>
              <span aria-hidden="true" className="relative mt-2.5 block h-2 w-full">
                <span className={`absolute top-1/2 h-px -translate-y-1/2 bg-black/15 ${i === 0 ? "left-1/2" : "-left-1.5"} ${i === pontos.length - 1 ? "right-1/2" : "-right-1.5"}`} />
                <span className={`absolute left-1/2 top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ${aqui ? "bg-[#7259B5]" : "bg-[#C9C5D3]"}`} />
              </span>
              <span className={`mt-1.5 text-[0.75rem] ${aqui ? "text-[#282525]" : "text-black/50"}`}>{p.rotulo}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

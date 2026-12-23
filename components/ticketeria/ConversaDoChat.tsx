"use client";

import { Fragment, useEffect, useRef } from "react";
import { Square, X } from "lucide-react";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import type { Conversa, TurnoNaTela } from "@/components/ticketeria/useConversa";
import { lerBlocosDaConversa, separarSeguir, type Fonte, type Pedaco } from "@/lib/ticketeria/conversa";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]";
const casa = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };

/** O número da fonte ao lado da frase: abre a página original. */
function Texto({ pedacos, fontes }: { pedacos: Pedaco[]; fontes: Fonte[] }) {
  return pedacos.map((p, i) => {
    if (p.tipo === "texto") return p.forte ? <strong key={i} className="font-medium">{p.v}</strong> : <Fragment key={i}>{p.v}</Fragment>;
    const f = fontes.find(x => x.n === p.n);
    return f && (
      <a key={i} href={f.url} target="_blank" rel="noopener noreferrer nofollow" title={f.titulo} aria-label={`Fonte ${f.n}: ${f.titulo}`}
        className={`mx-0.5 inline-grid h-4 min-w-4 place-items-center rounded-full bg-[#7259B5]/10 px-1 align-[.15em] text-[0.625rem] leading-none text-[#5B4596] no-underline transition-colors hover:bg-[#7259B5]/20 ${FOCO}`}>{f.n}</a>
    );
  });
}

function Resposta({ turno, ultimo, aoSeguir }: { turno: TurnoNaTela; ultimo: boolean; aoSeguir: (frase: string) => void }) {
  const { corpo, seguir } = separarSeguir(turno.texto);
  const pensando = turno.estado === "pensando";
  return (
    <div data-turno={turno.id} className="border-black/[.07] py-4 max-sm:pt-0 [&+&]:border-t max-sm:[&+&]:pt-4">
      <p className="m-0 text-[0.8125rem] text-black/50 [overflow-wrap:anywhere]">{turno.pergunta}</p>
      <div className="mt-2 grid gap-2.5 text-[0.9375rem] leading-relaxed text-[#282525] [overflow-wrap:anywhere]">
        {lerBlocosDaConversa(corpo).map((b, i) => (
          b.tipo === "paragrafo" ? <p key={i} className="m-0 max-w-[44rem]"><Texto pedacos={b.pedacos} fontes={turno.fontes} /></p>
          : b.tipo === "titulo" ? <p key={i} className="m-0 mt-1 font-medium"><Texto pedacos={b.pedacos} fontes={turno.fontes} /></p>
          : b.tipo === "lista" ? <ul key={i} className="m-0 grid max-w-[44rem] list-disc gap-1 pl-5 marker:text-black/30">{b.itens.map((item, j) => <li key={j}><Texto pedacos={item} fontes={turno.fontes} /></li>)}</ul>
          : (
            <div key={i} tabIndex={0} role="group" aria-label="Comparação" className={`max-w-[44rem] overflow-x-auto rounded border border-black/10 ${FOCO}`}>
              <table className="w-full border-collapse text-left text-[0.8125rem] leading-snug">
                <thead><tr className="bg-[#F7F7F5]">{b.cabeca.map((c, j) => <th key={j} scope="col" className="px-3 py-2 font-medium max-sm:px-2"><Texto pedacos={c} fontes={turno.fontes} /></th>)}</tr></thead>
                <tbody>{b.linhas.map((l, j) => <tr key={j} className="border-t border-black/[.07]">{l.map((c, k) => <td key={k} className="min-w-[4.75rem] px-3 py-2 align-top max-sm:px-2"><Texto pedacos={c} fontes={turno.fontes} /></td>)}</tr>)}</tbody>
              </table>
            </div>
          )
        ))}
      </div>
      {pensando && !corpo && (
        <p className="m-0 flex items-center gap-2 text-[0.8125rem] text-black/50">
          <PolvoCarregando tamanho={22} enfeite />
          <span className="min-w-0 truncate">{turno.procura ? `Pesquisando: ${turno.procura}` : "Pensando…"}</span>
        </p>
      )}
      {turno.estado === "parada" && <p className="m-0 mt-2 text-[0.8125rem] text-black/50">Resposta interrompida</p>}
      {turno.estado === "erro" && <p role="alert" className="m-0 mt-2 text-[0.875rem] text-[#B42318]">{turno.erro} <button type="button" onClick={() => aoSeguir(turno.pergunta)} className={`ml-1 rounded underline underline-offset-4 ${FOCO}`}>Tentar de novo</button></p>}
      {!pensando && turno.fontes.length > 0 && (
        <ul aria-label="Fontes" className="m-0 mt-3 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-[0.75rem]">
          {turno.fontes.map(f => (
            <li key={f.n} className="min-w-0 max-w-full">
              <a href={f.url} target="_blank" rel="noopener noreferrer nofollow" title={f.titulo} className={`flex min-h-6 items-center gap-1.5 rounded text-black/55 no-underline hover:text-[#282525] ${FOCO}`}>
                <span className="flex-none text-[#5B4596]">{f.n}</span><span className="min-w-0 truncate">{casa(f.url)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {ultimo && turno.estado === "pronta" && seguir.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {seguir.map(q => <button key={q} type="button" onClick={() => aoSeguir(q)} className={`min-h-8 rounded-2xl border border-black/12 bg-white px-3 py-1 text-left text-[0.8125rem] text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] ${FOCO}`}>{q}</button>)}
        </div>
      )}
    </div>
  );
}

/**
 * A conversa em cima do chat (Luan, 23/12/2026, na linha do Pierre): a resposta em texto, a casa ao lado do mercado numa tabela pequena, cada número de fora com a
 * fonte, e as próximas perguntas. Sem janela: é um cartão que rola por dentro e fecha no X. `aoSeguir` recebe a sugestão tocada.
 */
export function ConversaDoChat({ conversa, aoSeguir, apertada = false, className = "mb-2 rounded border border-black/10" }: { conversa: Conversa; aoSeguir: (frase: string) => void; /** Divide o pé da tela com outro cartão. */ apertada?: boolean; className?: string }) {
  const rolagem = useRef<HTMLDivElement>(null);
  const { turnos } = conversa;
  const ultimo = turnos.at(-1)?.id;
  const cartao = useRef<HTMLElement>(null);
  // A pergunta nova sobe para o alto do cartão e fica lá enquanto a resposta cresce, até a pessoa rolar.
  const acompanha = useRef<{ turno?: number; ligado: boolean }>({ ligado: true });
  useEffect(() => {
    if (acompanha.current.turno !== ultimo) acompanha.current = { turno: ultimo, ligado: true };
    const caixa = rolagem.current;
    const alvo = caixa?.querySelector<HTMLElement>(`[data-turno="${ultimo}"]`);
    if (caixa && alvo && acompanha.current.ligado) caixa.scrollTop = alvo.offsetTop;
  }, [turnos, ultimo]);
  const soltar = () => { acompanha.current.ligado = false; };
  // No Início o cartão abre embaixo do campo e pode nascer fora da tela: a página vai até ele ao perguntar e quando a resposta termina.
  useEffect(() => {
    if (ultimo === undefined || !acompanha.current.ligado) return;
    const parado = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const quadro = requestAnimationFrame(() => cartao.current?.scrollIntoView({ block: "nearest", behavior: parado ? "auto" : "smooth" }));
    return () => cancelAnimationFrame(quadro);
  }, [ultimo, conversa.ocupada]);
  if (!turnos.length) return null;
  return (
    <section ref={cartao} aria-label="Conversa" className={`painel-entra relative scroll-my-3 bg-white text-left max-sm:pt-9 ${className}`}>
      <div className="absolute right-2 top-2 z-10 flex gap-1 bg-white">
        {conversa.ocupada && <button type="button" onClick={conversa.parar} aria-label="Parar a resposta" title="Parar" className={`grid size-8 place-items-center rounded-full text-black/45 transition hover:bg-black/5 hover:text-[#282525] ${FOCO}`}><Square size={11} fill="currentColor" aria-hidden="true" /></button>}
        <button type="button" onClick={conversa.fechar} aria-label="Fechar a conversa" title="Fechar" className={`grid size-8 place-items-center rounded-full text-black/40 transition hover:bg-black/5 hover:text-[#282525] ${FOCO}`}><X size={15} aria-hidden="true" /></button>
      </div>
      {/* No celular deitado sobra pouca altura: o cartão nunca passa da metade da tela. */}
      <div ref={rolagem} onWheel={soltar} onTouchMove={soltar} onKeyDown={soltar} aria-live="polite" aria-busy={conversa.ocupada} className={`relative ${apertada ? "max-h-[28dvh]" : "max-h-[min(50dvh,32rem)]"} overflow-y-auto overscroll-contain px-4 sm:pl-5 sm:pr-12`}>
        {turnos.map(t => <Resposta key={t.id} turno={t} ultimo={t.id === ultimo} aoSeguir={aoSeguir} />)}
      </div>
    </section>
  );
}

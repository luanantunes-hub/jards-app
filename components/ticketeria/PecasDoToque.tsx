"use client";

import type { ReactNode } from "react";
import { Minus, Plus, X } from "lucide-react";

// As peças do que se faz por toque na Ticketeria: mais e menos, opções e os botões. Alvos de 40 px, para o dedo.

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
/**
 * As cores do que se toca (Luan, 24/12/2026: "cores quase neutras e agradáveis"): a folha é branca, o que está em volta dela é cinza quente, e o roxo fica só no
 * contorno do que está escolhido e no botão de confirmar. Assim o olho vai para o nome, a data e o preço.
 */
export const FOLHA = "rounded-2xl bg-white ring-1 ring-inset ring-black/[.08]";
export const EM_VOLTA = "bg-[#F7F7F5]";
export const OPCAO = `min-h-10 rounded-xl bg-white px-3.5 text-[0.8125rem] text-[#282525] ring-1 ring-inset ring-black/[.12] transition hover:ring-black/30 disabled:opacity-50 ${FOCO}`;
export const OPCAO_ESCOLHIDA = `min-h-10 rounded-xl bg-white px-3.5 text-[0.8125rem] text-[#282525] ring-2 ring-inset ring-[#7259B5] transition disabled:opacity-50 ${FOCO}`;
export const FAZER_TOQUE = `min-h-10 rounded-xl bg-[#7259B5] px-4 text-[0.8125rem] text-white transition hover:bg-[#634ca3] disabled:opacity-50 ${FOCO}`;
export const SOLTO = `min-h-9 rounded-xl px-2.5 py-1.5 text-left text-[0.75rem] text-black/60 transition hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-50 ${FOCO}`;
const REDONDO = `grid size-10 flex-none place-items-center rounded-full bg-white text-[#282525] ring-1 ring-inset ring-black/[.12] transition hover:ring-black/30 active:scale-95 disabled:opacity-35 ${FOCO}`;

/** O único jeito de fechar o que se abriu por toque: o x no canto. */
export const FecharNoCanto = ({ aoFechar, rotulo = "Fechar" }: { aoFechar: () => void; rotulo?: string }) => (
  <button type="button" onClick={aoFechar} aria-label={rotulo} title={rotulo} className={`grid size-9 flex-none place-items-center rounded-full text-black/60 transition hover:bg-black/[.05] hover:text-[#282525] max-sm:size-10 ${FOCO}`}><X size={15} aria-hidden="true" /></button>
);

/** Mais e menos em volta de um valor. `largo`: o nome ocupa a linha e o valor fica à direita, para uma lista deles. */
export function Passo({ rotulo, detalhe, largo, menos, mais, aoMenos, aoMais, semMenos, semMais, children }: { rotulo: string; detalhe?: string; largo?: boolean; /** O que cada botão faz, para quem ouve a tela. */ menos: string; mais: string; aoMenos: () => void; aoMais: () => void; semMenos?: boolean; semMais?: boolean; children: ReactNode }) {
  return (
    <div role="group" aria-label={rotulo} className="flex items-center gap-2">
      {largo ? <span className="min-w-0 flex-1 text-[0.8125rem] text-[#282525]"><span data-nome className="line-clamp-2 break-words">{rotulo}</span>{detalhe && <span className="block truncate text-[0.75rem] tabular-nums text-black/60">{detalhe}</span>}</span>
        : <span className="w-16 flex-none text-[0.75rem] text-black/55">{rotulo}</span>}
      <button type="button" aria-label={menos} title={menos} disabled={semMenos} onClick={aoMenos} className={REDONDO}><Minus size={15} aria-hidden="true" /></button>
      <span aria-live="polite" className="min-w-16 text-center text-[0.875rem] tabular-nums min-[360px]:min-w-24 text-[#282525]">{children}</span>
      <button type="button" aria-label={mais} title={mais} disabled={semMais} onClick={aoMais} className={REDONDO}><Plus size={15} aria-hidden="true" /></button>
    </div>
  );
}

/** Um número que se muda com mais e menos ou escrevendo nele mesmo. `valor` e `aoMudar` em inteiros (centavos, lugares). */
export function PassoComNumero({ rotulo, valor, passo, min, max, mostrar, ler, aoMudar, unidade }: { rotulo: string; valor: number; passo: number; min: number; max: number; mostrar: (n: number) => string; ler: (t: string) => number | null; aoMudar: (n: number) => void; unidade: string }) {
  const dentro = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <Passo rotulo={rotulo} menos={`Menos ${mostrar(passo)} ${unidade}`.trim()} mais={`Mais ${mostrar(passo)} ${unidade}`.trim()} aoMenos={() => aoMudar(dentro(valor - passo))} aoMais={() => aoMudar(dentro(valor + passo))} semMenos={valor <= min} semMais={valor >= max}>
      <input key={valor} aria-label={rotulo} inputMode="decimal" defaultValue={mostrar(valor)} maxLength={12} onFocus={e => e.currentTarget.select()}
        onBlur={e => { const n = ler(e.currentTarget.value); if (n === null) e.currentTarget.value = mostrar(valor); else if (dentro(n) !== valor) aoMudar(dentro(n)); else e.currentTarget.value = mostrar(valor); }} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
        className="h-10 w-16 rounded-lg border-0 bg-transparent min-[360px]:w-24 text-center text-[0.875rem] tabular-nums text-[#282525] outline-none transition hover:bg-black/[.03] focus:bg-white focus:ring-2 focus:ring-[#7259B5]/40" />
    </Passo>
  );
}

export type OpcaoDeToque<T> = { v: T; r: string };
/** Uma escolha entre poucas, todas à vista. */
export function Grupo<T extends number | string | boolean | null>({ rotulo, opcoes, valor, aoEscolher, desabilitado, children }: { rotulo: string; opcoes: readonly OpcaoDeToque<T>[]; valor: T | undefined; aoEscolher: (v: T) => void; desabilitado?: boolean; /** O que vem depois das opções, na mesma linha. */ children?: ReactNode }) {
  return (
    <div role="group" aria-label={rotulo} className="flex flex-wrap items-center gap-1.5">
      <span className="w-full text-[0.75rem] text-black/55 sm:mr-0.5 sm:w-16 sm:flex-none">{rotulo}</span>
      {opcoes.map(o => <button key={String(o.v)} type="button" disabled={desabilitado} aria-pressed={valor === o.v} onClick={() => aoEscolher(o.v)} className={valor === o.v ? OPCAO_ESCOLHIDA : OPCAO}>{o.r}</button>)}
      {children}
    </div>
  );
}
export const PORTAS: readonly OpcaoDeToque<number | null>[] = [{ v: 30, r: "30 min antes" }, { v: 60, r: "1 h antes" }, { v: null, r: "Sem hora" }];
export const DURACAO: readonly OpcaoDeToque<number | null>[] = [{ v: 60, r: "1 h" }, { v: 90, r: "1h30" }, { v: 120, r: "2 h" }, { v: null, r: "Sem hora" }];

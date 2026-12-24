"use client";

import { useId, useState } from "react";
import { FAZER_TOQUE, Grupo, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { emCentavos, lerValorEmReais } from "@/lib/producao/dinheiro";
import { precoParaMostrar } from "@/lib/ticketeria/catalogo";
import type { LinhaDoQuadro, NoiteDaCasa, QuadroDoEvento } from "@/lib/ticketeria/precificacao";
import {
  alvoDaRegua, casaCheia, lerRegua, limitesDaRegua, lotacaoDaNoite, mudancasDaRegua, noitesPerto, oQueACasaJaViu, quandoCompensa, quemAndaJunto, reaisInteiros,
  type LeituraDaRegua,
} from "@/lib/ticketeria/regua-de-preco";
import type { AcaoDoToque, CatalogoDoToque, MudancaDePreco, SessaoTocavel } from "@/lib/ticketeria/toque-nas-sessoes";

// A régua de preço (Luan, 24/12/2026): arrasta-se e a conta muda junto, sem gastar IA. Nada vale até tocar em "Mudar para". As contas e o que elas NÃO dizem: lib/ticketeria/regua-de-preco.ts.

/** Meia largura do puxador: o desenho e o controle de verdade, invisível por cima dele, andam juntos. */
const MEIO = 14;
const onde = (p: number) => `calc(${MEIO}px + ${p} * (100% - ${MEIO * 2}px))`;
const variacao = (de: number, para: number) => { const v = Math.round((para / de - 1) * 100); return v === 0 ? "" : `${v > 0 ? "+" : "−"}${Math.abs(v)}%`; };
const faixa = (a: number, b: number, mostrar: (n: number) => string) => (mostrar(a) === mostrar(b) ? mostrar(a) : `${mostrar(a)} a ${mostrar(b)}`);
const numero = (n: number) => n.toLocaleString("pt-BR");

/** A régua em si. `precos` com mais de um valor: cada ingresso tem o seu, e todos andam na mesma proporção. */
export function ReguaDePreco({ de, valor, aoMudar, precos = [de], proximos = [], partes, noites, quantas = 1, desabilitado }: {
  de: number; valor: number; aoMudar: (centavos: number) => void; precos?: readonly number[]; /** Lotes seguintes, que andam junto. */ proximos?: readonly number[];
  /** O que a previsão sabe do que esta régua move; null enquanto não chegou ou quando não se aplica. */ partes: readonly LinhaDoQuadro[] | null; noites: readonly NoiteDaCasa[]; quantas?: number; desabilitado?: boolean;
}) {
  const [escrito, setEscrito] = useState(valor), id = useId();
  const { min, max, passo } = limitesDaRegua(de, escrito), p = (c: number) => Math.min(1, Math.max(0, (c - min) / (max - min))), um = precos.length === 1, mexeu = valor !== de;
  const pontos = um ? noites.filter(n => n.precoCentavos >= min && n.precoCentavos <= max) : [], perto = new Set(noitesPerto(pontos, valor)), junto = [...(um ? [] : precos), ...proximos];
  const hoje = p(de), leitura = partes && lerRegua(partes, de, valor);
  return (
    <div className="min-w-0 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-x-10">
     <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-3">
        {um ? (
          <input key={valor} aria-label="Preço" inputMode="decimal" maxLength={12} disabled={desabilitado} defaultValue={precoParaMostrar(valor)} onFocus={e => e.currentTarget.select()} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
            onBlur={e => { const r = lerValorEmReais(e.currentTarget.value), c = r === null ? null : emCentavos(r); if (c === null || c < 50 || c > 10_000_000 || c === valor) { e.currentTarget.value = precoParaMostrar(valor); return; } setEscrito(c); aoMudar(c); }}
            style={{ width: `calc(${precoParaMostrar(valor).length * 0.56}em + 0.75rem)` }} className="-mx-1.5 h-10 max-w-full rounded-lg border-0 bg-transparent px-1.5 text-[1.375rem] tracking-[-.01em] tabular-nums text-[#282525] outline-none transition hover:bg-black/[.04] focus:bg-white focus:ring-2 focus:ring-[#7259B5]/40" />
        ) : <span className="flex h-10 items-center text-[1.375rem] tabular-nums tracking-[-.01em] text-[#282525]">{variacao(de, valor) || "Preços de hoje"}</span>}
        {mexeu && um && <span className="text-[0.8125rem] tabular-nums text-black/55">{variacao(de, valor)}</span>}
      </div>
      {pontos.length > 0 && (
        <div aria-hidden="true" className="relative mt-1 h-11 border-t border-dashed border-black/[.12]">
          <span className="absolute right-0 top-0.5 text-[0.6875rem] text-black/45">casa cheia</span>
          {pontos.map((n, i) => <span key={i} className={`absolute size-2 -translate-x-1/2 translate-y-1/2 rounded-full ${perto.has(n) ? "bg-[#7259B5]" : "bg-black/20"}`} style={{ left: onde(p(n.precoCentavos)), bottom: `${lotacaoDaNoite(n)}%` }} />)}
        </div>
      )}
      <div className="relative h-11">
        <input type="range" aria-label={um ? "Arraste o preço" : "Arraste os preços"} aria-valuetext={`${um ? precoParaMostrar(valor) : variacao(de, valor) || "Preços de hoje"}${mexeu && um ? `, ${variacao(de, valor)}` : ""}`} aria-describedby={`${id}-conta`}
          min={min} max={max} step={passo} value={valor} disabled={desabilitado} onChange={e => aoMudar(Math.abs(Number(e.target.value) - de) < passo ? de : Number(e.target.value))}
          className="peer absolute inset-0 z-10 m-0 size-full cursor-grab touch-pan-y appearance-none opacity-0 active:cursor-grabbing disabled:cursor-default [&::-moz-range-thumb]:h-11 [&::-moz-range-thumb]:w-7 [&::-moz-range-thumb]:border-0 [&::-webkit-slider-thumb]:h-11 [&::-webkit-slider-thumb]:w-7 [&::-webkit-slider-thumb]:appearance-none" />
        <span aria-hidden="true" className="absolute inset-x-3.5 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[#7259B5]/15" />
        <span aria-hidden="true" className="absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[#7259B5]/60" style={{ left: onde(Math.min(hoje, p(valor))), width: `calc(${Math.abs(p(valor) - hoje)} * (100% - ${MEIO * 2}px))` }} />
        <span aria-hidden="true" className="absolute top-1/2 h-4 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#1C0E33]/55" style={{ left: onde(hoje) }} />
        <span aria-hidden="true" className="absolute top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_4px_rgba(28,14,51,.22)] ring-2 ring-[#7259B5] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-[#7259B5] peer-disabled:opacity-60" style={{ left: onde(p(valor)) }} />
      </div>
      <div aria-hidden="true" className="relative h-4 text-[0.6875rem] tabular-nums text-black/50">
        {hoje > 0.25 && <span className="absolute left-0">{um ? precoParaMostrar(min) : variacao(de, min)}</span>}
        <span className="absolute whitespace-nowrap text-[#282525]" style={{ left: onde(hoje), transform: `translateX(-${hoje * 100}%)` }}>hoje{um ? ` ${precoParaMostrar(de)}` : ""}</span>
        {hoje < 0.7 && <span className="absolute right-0">{um ? precoParaMostrar(max) : variacao(de, max)}</span>}
      </div>
     </div>
      <div id={`${id}-conta`} className="mt-3 min-w-0 space-y-1.5">
        {mexeu && junto.length > 0 && <p className="text-[0.75rem] tabular-nums text-black/60">{um ? "O lote seguinte anda junto: " : ""}{quemAndaJunto(junto.slice(0, 4), de, valor)}{junto.length > 4 ? " e os outros na mesma proporção" : ""}</p>}
        {partes && <Conta {...{ leitura, partes, de, valor, quantas }} />}
        {pontos.length > 0 && <p className="text-[0.75rem] tabular-nums text-black/60">{oQueACasaJaViu(pontos, valor) ?? "Nenhuma sessão sua com preço perto desse"}</p>}
      </div>
    </div>
  );
}

function Conta({ leitura: l, partes, de, valor, quantas }: { leitura: LeituraDaRegua | null; partes: readonly LinhaDoQuadro[]; de: number; valor: number; quantas: number }) {
  if (!l) {
    const cheia = casaCheia(partes, de, valor);
    return (
      <>
        {cheia !== null && cheia > 0 && <p className="text-[0.8125rem] tabular-nums text-[#282525]">{quantas > 1 ? "Todas cheias" : "Casa cheia"} e sem meia: {reaisInteiros(cheia)}</p>}
        <p className="text-[0.75rem] text-black/60">Ainda não dá para prever quanto vai vender: {partes.some(p => p.vendidos > 0) ? "faltam sessões parecidas na sua casa para comparar" : "a venda ainda não começou"}.</p>
      </>
    );
  }
  const mexeu = de !== valor, compensa = quandoCompensa(l, de, valor), cabe = Math.max(l.lugares, l.vendidos), pct = (n: number) => `${(Math.min(n, cabe) / cabe) * 100}%`;
  return (
    <>
      <p className="text-[0.8125rem] tabular-nums text-[#282525]">
        {mexeu ? "Vendendo o previsto, fecha em " : "Deve fechar em "}<span className="font-medium">{faixa(l.fecha.baixo, l.fecha.alto, reaisInteiros)}</span>
        {mexeu && <span className="mt-0.5 block text-[0.75rem] text-black/60">No preço de hoje, {faixa(l.hoje.baixo, l.hoje.alto, reaisInteiros)}</span>}
      </p>
      <div aria-hidden="true" className="relative !my-2.5 h-2 overflow-hidden rounded-full bg-black/[.07]">
        <span className="absolute inset-y-0 left-0 bg-[#7259B5]/25" style={{ width: pct(l.previsto) }} />
        <span className={`absolute inset-y-0 left-0 ${valor < de ? "bg-[#C98A2B]/70" : "bg-[#7259B5]"}`} style={{ width: pct(l.empata) }} />
        {valor < de && <span className="absolute inset-y-0 left-0 bg-[#7259B5]" style={{ width: pct(l.previsto) }} />}
        <span className="absolute inset-y-0 left-0 bg-[#1C0E33]" style={{ width: pct(l.vendidos) }} />
      </div>
      {compensa && <p className="text-[0.8125rem] tabular-nums text-[#282525]">{compensa}</p>}
      <p className="text-[0.75rem] tabular-nums text-black/60">{numero(l.vendidos)} {l.vendidos === 1 ? "vendido" : "vendidos"}, previsão de {faixa(l.baixo, l.alto, numero)} em {numero(l.lugares)} lugares{l.semPrevisao > 0 ? `. Conta de ${l.comPrevisao} ${l.comPrevisao === 1 ? "sessão" : "sessões"}: ${l.semPrevisao === 1 ? "a outra ainda não tem" : `as outras ${l.semPrevisao} ainda não têm`} previsão` : ""}</p>
    </>
  );
}

type Sugestao = Extract<AcaoDoToque, { tipo: "preco" }>;
/** A régua nas sessões tocadas: num setor de cada vez ou em todos, com o caminho curto que os números sugerem. */
export function ReguaDasSessoes({ tocadas, catalogo, quadro, agora, sugestao, ocupado, aoGravar }: {
  tocadas: readonly SessaoTocavel[]; catalogo: CatalogoDoToque; quadro: QuadroDoEvento | null; agora: number; sugestao: Sugestao | null; ocupado: boolean; aoGravar: (m: MudancaDePreco[], efeito: string) => void;
}) {
  const [setor, setSetor] = useState<string | null>(null);
  const alvo = alvoDaRegua(tocadas, catalogo, setor, agora) ?? alvoDaRegua(tocadas, catalogo, null, agora);
  if (!alvo) return null;
  const ids = new Set(alvo.setores.filter(s => setor === null || s.nome === setor).flatMap(s => s.ids)), sessoes = new Set(tocadas.map(s => s.id));
  return (
    <div className="mt-1">
      {alvo.setores.length > 1 && <div className="mb-2 mt-2"><Grupo rotulo="Setor" opcoes={[{ v: null, r: "Todos" }, ...alvo.setores.map(s => ({ v: s.nome, r: s.nome }))]} valor={setor} aoEscolher={setSetor} /></div>}
      <Mover key={`${setor}|${alvo.precos.join()}`} {...{ ocupado, quantas: tocadas.length, sugestao: setor === null ? sugestao : null, aoGravar, alvo }}
        partes={quadro && quadro.linhas.filter(l => sessoes.has(l.sessaoId) && ids.has(l.setorId))} noites={ids.size === 1 ? (quadro?.noites ?? []).filter(n => ids.has(n.setorId)) : []}
        mudancas={para => mudancasDaRegua(tocadas, catalogo, setor, alvo.de, para, agora)} />
    </div>
  );
}
function Mover({ alvo, partes, noites, quantas, sugestao, ocupado, mudancas, aoGravar }: {
  alvo: NonNullable<ReturnType<typeof alvoDaRegua>>; partes: LinhaDoQuadro[] | null; noites: NoiteDaCasa[]; quantas: number; sugestao: Sugestao | null; ocupado: boolean; mudancas: (para: number) => MudancaDePreco[]; aoGravar: Parameters<typeof ReguaDasSessoes>[0]["aoGravar"];
}) {
  const [valor, setValor] = useState(alvo.de), um = alvo.precos.length === 1, efeito = um ? `${precoParaMostrar(alvo.de)} vira ${precoParaMostrar(valor)}` : quemAndaJunto(alvo.precos, alvo.de, valor);
  /** O botão some depois de gravar: o foco fica nas ações da sessão, para o teclado seguir dali. */
  const gravar = (botao: HTMLElement, m: MudancaDePreco[], texto: string) => { botao.closest<HTMLElement>("[data-faixa]")?.focus({ preventScroll: true }); aoGravar(m, texto); };
  return (
    <>
      <ReguaDePreco de={alvo.de} valor={valor} aoMudar={setValor} precos={alvo.precos} proximos={alvo.proximos} partes={partes} noites={noites} quantas={quantas} desabilitado={ocupado} />
      {valor !== alvo.de ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" disabled={ocupado} onClick={e => gravar(e.currentTarget, mudancas(valor), efeito)} className={FAZER_TOQUE}>{um ? `Mudar para ${precoParaMostrar(valor)}` : `Mudar todos ${variacao(alvo.de, valor)}`}</button>
          <button type="button" disabled={ocupado} onClick={() => setValor(alvo.de)} className={`${SOLTO} min-h-10`}>Deixar como está</button>
        </div>
      ) : sugestao && (
        <button type="button" disabled={ocupado} onClick={e => gravar(e.currentTarget, sugestao.mudancas, sugestao.efeito)} className={`${FAZER_TOQUE} mt-3 py-2 text-left`}>{sugestao.rotulo} <span className="tabular-nums text-white/85">· {sugestao.efeito}</span></button>
      )}
    </>
  );
}

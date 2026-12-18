"use client";

import Link from "next/link";
import { useState, type PointerEvent } from "react";
import type { GraficoCalculado } from "@/lib/ticketeria/paineis-calculo";
import { formatar, formatarCurto } from "@/lib/ticketeria/paineis-formato";
import { tetoDoEixo } from "@/components/ticketeria/InicioView";

// O desenho dos blocos montados (o Lego dos painéis): barras, barras empilhadas, linha com uma ou várias séries, rosca, tabela e
// mapa de calor. Os números chegam prontos de lib/ticketeria/paineis-calculo.ts; aqui só se desenha.
// Cores (guia de gráficos, 18/12/2026): uma série é o roxo do Jards; várias seguem a ordem fixa abaixo, validada para daltonismo
// (scripts/validate_palette.js: diferença mínima entre vizinhas 11,8 em protanopia; passa em todos os testes de cor). Quatro cores
// ficam abaixo de 3:1 sobre o fundo claro, então todo bloco com várias cores leva legenda com os nomes e os valores à mostra.
// "Outros" é sempre cinza. O mapa de calor usa um tom só (roxo do claro ao escuro). Os textos ficam em grafite, nunca na cor da série.

const TINTA = "text-[#282525]";
const ROXO = "#7259B5";
export const CORES_DAS_SERIES = ["#7259B5", "#f47230", "#00b894", "#f2a600", "#257de0", "#ee7fac"] as const;
const CINZA_OUTROS = "#B9B7B2";
const corDa = (rotulo: string, i: number) => (rotulo === "Outros" ? CINZA_OUTROS : CORES_DAS_SERIES[i % CORES_DAS_SERIES.length]);

const Vazio = () => <p className="m-0 py-6 text-center text-[0.8125rem] text-black/45">Nada neste período.</p>;
const semDados = (g: GraficoCalculado) => g.categorias.length === 0 || g.series.every(s => s.valores.every(v => v === 0));

/** O bloco montado, já desenhado. Barras com segunda separação viram empilhadas; empilhadas de uma medida que não soma viram tabela. */
export function GraficoDoPainel({ g }: { g: GraficoCalculado }) {
  if (g.conectar?.length) return <Conectar redes={g.conectar} />;
  if (semDados(g)) return <Vazio />;
  const visual = g.visual === "barras" && g.series.length > 1 ? (g.somavel ? "empilhadas" : "tabela") : g.visual === "empilhadas" && !g.somavel ? "tabela" : g.visual;
  switch (visual) {
    case "barras": return <Barras g={g} />;
    case "empilhadas": return <Empilhadas g={g} />;
    case "linha": return <Linha g={g} />;
    case "rosca": return <Rosca g={g} />;
    case "calor": return <Calor g={g} />;
    default: return <Tabela g={g} />;
  }
}

const NOME_DA_FONTE = { meta: "Meta Ads", google_ads: "Google Ads", ga4: "Google Analytics" } as const;

/** O dado depende de uma conexão que a loja não tem: em vez de um gráfico zerado, o porquê e o caminho para conectar. */
function Conectar({ redes }: { redes: NonNullable<GraficoCalculado["conectar"]> }) {
  const nomes = redes.map(r => NOME_DA_FONTE[r]);
  const de = nomes.length > 1 ? `do ${nomes.slice(0, -1).join(", do ")} ou do ${nomes[nomes.length - 1]}` : `do ${nomes[0]}`;
  return (
    <div className="flex flex-col items-start gap-3 py-2">
      <p className="m-0 max-w-[34ch] text-[0.875rem] leading-snug text-black/60">Esse número vem {de}, que ainda não {nomes.length > 1 ? "estão conectados" : "está conectado"}.</p>
      <Link href="/ingressos/divulgacao?aba=conexoes" className="rounded-full bg-[#1C0E33] px-3.5 py-1.5 text-[0.8125rem] font-medium text-white transition-opacity hover:opacity-90">Conectar</Link>
    </div>
  );
}

/** Quanto o bloco ocupa: os que andam na largura (linha, empilhadas, tabela, mapa de calor) vão de ponta a ponta. */
export const graficoLargo = (g: GraficoCalculado) => g.visual === "linha" || g.visual === "empilhadas" || g.visual === "tabela" || g.visual === "calor" || (g.visual === "barras" && g.series.length > 1);

function Legenda({ g, valores }: { g: GraficoCalculado; valores?: number[] }) {
  return (
    <ul className="m-0 mb-4 flex list-none flex-wrap gap-x-4 gap-y-1.5 p-0 text-[0.75rem] text-black/60">
      {g.series.map((s, i) => (
        <li key={s.rotulo} className="flex items-center gap-1.5">
          <i aria-hidden="true" className="inline-block size-2.5 rounded-[3px]" style={{ background: corDa(s.rotulo, i) }} />
          <span className={TINTA}>{s.rotulo}</span>
          {valores && <span className="tabular-nums">{formatarCurto(valores[i], g.formato)}</span>}
        </li>
      ))}
    </ul>
  );
}

function Barras({ g }: { g: GraficoCalculado }) {
  const valores = g.series[0].valores;
  const maior = Math.max(...valores, 1);
  const itens = g.categorias.map((rotulo, i) => ({ rotulo, valor: valores[i] }));
  return (
    <ul className="m-0 grid list-none gap-3 p-0">
      {itens.map((i, n) => (
        <li key={i.rotulo} title={`${i.rotulo}: ${formatar(i.valor, g.formato)}${g.somavel && g.total ? ` · ${Math.round((i.valor / g.total) * 100)}% do total` : ""}`}
          className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-3 text-[0.8125rem] max-sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto]">
          <span className={`truncate ${TINTA}`}>{i.rotulo}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-black/[.06]">
            <span className="barra-cresce block h-full rounded-full" style={{ width: `${i.valor ? Math.max(1.5, (i.valor / maior) * 100) : 0}%`, background: corDa(i.rotulo, 0), animationDelay: `${n * 40}ms` }} />
          </span>
          <span className={`min-w-[4.5rem] whitespace-nowrap text-right tabular-nums ${i.valor ? TINTA : "text-black/30"}`}>{formatarCurto(i.valor, g.formato)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Uma barra por categoria, dividida pelas séries (com 2px de folga entre as partes), e o total na ponta. */
function Empilhadas({ g }: { g: GraficoCalculado }) {
  const totais = g.categorias.map((_, c) => g.series.reduce((s, x) => s + x.valores[c], 0));
  const maior = Math.max(...totais, 1);
  return (
    <>
      <Legenda g={g} valores={g.series.map(s => s.valores.reduce((a, b) => a + b, 0))} />
      <ul className="m-0 grid list-none gap-3 p-0">
        {g.categorias.map((rotulo, c) => (
          <li key={rotulo} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-3 text-[0.8125rem] max-sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto]">
            <span title={rotulo} className={`truncate ${TINTA}`}>{rotulo}</span>
            <span className="flex h-3 gap-[2px] overflow-hidden rounded-full" style={{ width: `${totais[c] ? Math.max(1.5, (totais[c] / maior) * 100) : 0}%` }}>
              {g.series.map((s, i) => s.valores[c] > 0 && (
                <span key={s.rotulo} title={`${rotulo} · ${s.rotulo}: ${formatar(s.valores[c], g.formato)}`} className="h-full first:rounded-l-full last:rounded-r-full"
                  style={{ flexGrow: s.valores[c], flexBasis: 0, background: corDa(s.rotulo, i) }} />
              ))}
            </span>
            <span className={`min-w-[4.5rem] whitespace-nowrap text-right tabular-nums ${totais[c] ? TINTA : "text-black/30"}`}>{formatarCurto(totais[c], g.formato)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Uma linha por série sobre o eixo do tempo (ou das horas), com uma régua que acompanha o ponteiro e mostra os valores daquele ponto. */
function Linha({ g }: { g: GraficoCalculado }) {
  const [foco, setFoco] = useState<number | null>(null);
  const n = g.categorias.length;
  const teto = tetoDoEixo(Math.max(0, ...g.series.flatMap(s => s.valores)));
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const y = (v: number) => 100 - (v / teto) * 100;
  const caminho = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const uma = g.series.length === 1;
  const mover = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left) / Math.max(1, r.width)) * (n - 1));
    setFoco(Math.min(n - 1, Math.max(0, i)));
  };
  const ultimo = n - 1;
  return (
    <figure className="m-0">
      {!uma && <Legenda g={g} />}
      <div className="relative h-52 pr-[4.5rem]">
        <div className="relative h-full" onPointerMove={mover} onPointerLeave={() => setFoco(null)}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${g.rotulo}: ${g.series.map(s => `${s.rotulo} ${formatar(s.valores[ultimo] ?? 0, g.formato)}`).join(", ")} no último ponto`} className="absolute inset-0 h-full w-full overflow-visible">
            {[0, 50, 100].map(l => <line key={l} x1="0" x2="100" y1={l} y2={l} stroke="rgba(13,13,13,.08)" vectorEffect="non-scaling-stroke" />)}
            {uma && <path d={`${caminho(g.series[0].valores)} L${x(ultimo).toFixed(2)},100 L0,100 Z`} fill={ROXO} fillOpacity="0.1" />}
            {g.series.map((s, i) => <path key={s.rotulo} d={caminho(s.valores)} fill="none" stroke={corDa(s.rotulo, i)} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
            {foco !== null && <line x1={x(foco)} x2={x(foco)} y1="0" y2="100" stroke="rgba(13,13,13,.25)" vectorEffect="non-scaling-stroke" />}
          </svg>
          {foco !== null && g.series.map((s, i) => (
            <span key={s.rotulo} aria-hidden="true" className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(13,13,13,.1)]" style={{ left: `${x(foco)}%`, top: `${y(s.valores[foco])}%`, background: corDa(s.rotulo, i) }} />
          ))}
          {foco !== null && (
            <div role="status" className={`pointer-events-none absolute top-0 z-10 min-w-[9rem] rounded-xl bg-white px-3 py-2 text-[0.75rem] shadow-[0_8px_24px_-8px_rgba(13,13,13,.3)] ring-1 ring-black/5 ${x(foco) > 60 ? "-translate-x-[calc(100%+.75rem)]" : "translate-x-3"}`} style={{ left: `${x(foco)}%` }}>
              <p className="m-0 mb-1 text-black/50">{g.categorias[foco]}</p>
              {g.series.map((s, i) => (
                <p key={s.rotulo} className="m-0 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-black/60"><i className="inline-block size-2 rounded-[2px]" style={{ background: corDa(s.rotulo, i) }} />{uma ? g.rotulo.split(" por ")[0] : s.rotulo}</span>
                  <span className={`tabular-nums ${TINTA}`}>{formatar(s.valores[foco], g.formato)}</span>
                </p>
              ))}
            </div>
          )}
        </div>
        {[1, 0.5, 0].map(m => <span key={m} aria-hidden="true" className="absolute right-0 w-16 -translate-y-1/2 text-right text-[0.6875rem] tabular-nums text-black/40" style={{ top: `${100 - m * 100}%` }}>{formatarCurto(Math.round(teto * m), g.formato)}</span>)}
      </div>
      <figcaption className="mr-[4.5rem] mt-3 flex items-center justify-between gap-3 text-[0.6875rem] text-black/45">
        <span>{g.categorias[0]}</span>
        <span>{g.categorias[ultimo]}</span>
      </figcaption>
    </figure>
  );
}

/** A rosca: só para o que soma (a tela já trocou o resto por barras). O total no meio; cada fatia com nome, valor e parte na lista ao lado. */
function Rosca({ g }: { g: GraficoCalculado }) {
  const [foco, setFoco] = useState<number | null>(null);
  const valores = g.series[0].valores;
  const soma = valores.reduce((a, b) => a + b, 0) || 1;
  const R = 42, C = 2 * Math.PI * R, FOLGA = valores.filter(v => v > 0).length > 1 ? 1.2 : 0;
  // Onde cada fatia começa: a soma das partes de antes.
  const partes = valores.map(v => (v / soma) * C);
  const fatias = g.categorias.map((rotulo, i) => ({
    rotulo, valor: valores[i], cor: corDa(rotulo, i), inicio: partes.slice(0, i).reduce((a, b) => a + b, 0), tamanho: Math.max(0, partes[i] - FOLGA),
  }));
  const destaque = foco !== null ? fatias[foco] : null;
  return (
    <div className="grid items-center gap-6 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <div className="relative mx-auto size-44">
        <svg viewBox="0 0 100 100" role="img" aria-label={`${g.rotulo}: ${fatias.map(f => `${f.rotulo} ${formatar(f.valor, g.formato)}`).join(", ")}`} className="size-full -rotate-90">
          <circle cx="50" cy="50" r={R} fill="none" stroke="rgba(13,13,13,.06)" strokeWidth="12" />
          {fatias.map((f, i) => f.valor > 0 && (
            <circle key={f.rotulo} cx="50" cy="50" r={R} fill="none" stroke={f.cor} strokeWidth={foco === i ? 14 : 12} strokeDasharray={`${f.tamanho} ${C - f.tamanho}`} strokeDashoffset={-f.inicio}
              onPointerEnter={() => setFoco(i)} onPointerLeave={() => setFoco(null)} className="transition-[stroke-width] duration-150" />
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <span className={`text-[1.125rem] font-semibold tabular-nums tracking-[-.02em] ${TINTA}`}>{formatarCurto(destaque ? destaque.valor : g.total, g.formato)}</span>
          <span className="max-w-[6.5rem] truncate text-[0.6875rem] text-black/45">{destaque ? destaque.rotulo : "Total"}</span>
        </div>
      </div>
      <ul className="m-0 grid list-none gap-2 p-0 text-[0.8125rem]">
        {fatias.map((f, i) => (
          <li key={f.rotulo} onPointerEnter={() => setFoco(i)} onPointerLeave={() => setFoco(null)} className="grid grid-cols-[auto_minmax(0,1fr)_auto_3rem] items-center gap-2">
            <i aria-hidden="true" className="inline-block size-2.5 rounded-[3px]" style={{ background: f.cor }} />
            <span title={f.rotulo} className={`truncate ${TINTA}`}>{f.rotulo}</span>
            <span className={`tabular-nums ${TINTA}`}>{formatarCurto(f.valor, g.formato)}</span>
            <span className="text-right tabular-nums text-black/45">{Math.round((f.valor / soma) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A tabela: uma linha por categoria; com segunda separação, uma coluna por série (tabela cruzada) e o total quando soma. */
function Tabela({ g }: { g: GraficoCalculado }) {
  const cruzada = g.series.length > 1;
  const totalDaLinha = (c: number) => g.series.reduce((s, x) => s + x.valores[c], 0);
  const th = "pb-2.5 pr-4 text-[0.625rem] font-medium uppercase tracking-[.08em] text-black/45";
  const td = "border-t border-black/[.06] py-2.5 pr-4";
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[0.8125rem]">
        <thead>
          <tr className="text-left">
            <th className={th}>{g.eixo ?? ""}</th>
            {(cruzada ? g.series.map(s => s.rotulo) : [g.series[0].rotulo]).map(r => <th key={r} className={`${th} text-right`}>{r}</th>)}
            {cruzada && g.somavel && <th className={`${th} text-right`}>Total</th>}
            {!cruzada && g.somavel && <th className={`${th} text-right`}>Parte</th>}
          </tr>
        </thead>
        <tbody className={TINTA}>
          {g.categorias.map((rotulo, c) => (
            <tr key={rotulo}>
              <td className={`${td} max-w-[16rem] truncate`} title={rotulo}>{rotulo}</td>
              {g.series.map(s => <td key={s.rotulo} className={`${td} text-right tabular-nums ${s.valores[c] ? "" : "text-black/30"}`}>{formatar(s.valores[c], g.formato)}</td>)}
              {cruzada && g.somavel && <td className={`${td} text-right tabular-nums`}>{formatar(totalDaLinha(c), g.formato)}</td>}
              {!cruzada && g.somavel && <td className={`${td} text-right tabular-nums text-black/45`}>{g.total ? `${Math.round((g.series[0].valores[c] / g.total) * 100)}%` : "–"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** O mapa de calor: as categorias nas linhas, as séries nas colunas, e a cor (um tom só, do claro ao escuro) diz quanto. */
function Calor({ g }: { g: GraficoCalculado }) {
  const maior = Math.max(1, ...g.series.flatMap(s => s.valores));
  const colunas = g.series.length;
  return (
    <figure className="m-0 overflow-x-auto">
      <div className="grid min-w-fit gap-[2px] text-[0.6875rem]" style={{ gridTemplateColumns: `minmax(4.5rem,max-content) repeat(${colunas}, minmax(1.25rem,1fr))` }}>
        <span />
        {g.series.map(s => <span key={s.rotulo} title={s.rotulo} className="truncate pb-1 text-center text-black/45">{s.rotulo}</span>)}
        {g.categorias.map((rotulo, c) => (
          <div key={rotulo} className="contents">
            <span title={rotulo} className={`truncate pr-2 leading-7 ${TINTA}`}>{rotulo}</span>
            {g.series.map(s => {
              const v = s.valores[c];
              return <span key={s.rotulo} title={`${rotulo} · ${s.rotulo}: ${formatar(v, g.formato)}`} className="h-7 rounded-[4px]" style={{ background: v ? ROXO : "rgba(13,13,13,.04)", opacity: v ? 0.15 + 0.85 * (v / maior) : 1 }} />;
            })}
          </div>
        ))}
      </div>
      <figcaption className="mt-3 flex items-center gap-2 text-[0.6875rem] text-black/45">
        <span>Menos</span>
        <span aria-hidden="true" className="h-2 w-24 rounded-full" style={{ background: `linear-gradient(90deg, ${ROXO}26, ${ROXO})` }} />
        <span>Mais ({formatarCurto(maior, g.formato)})</span>
      </figcaption>
    </figure>
  );
}

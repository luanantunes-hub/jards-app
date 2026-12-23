"use client";

import { ArrowDownRight, ArrowUpRight, Check, Clock, GripVertical, X } from "lucide-react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GraficoDoPainel, graficoLargo } from "@/components/ticketeria/GraficoDoPainel";
import { tetoDoEixo } from "@/components/ticketeria/InicioView";
import type { BlocoCalculado } from "@/lib/ticketeria/paineis-calculo";
import { formatar, formatarCurto, formatarGrande } from "@/lib/ticketeria/paineis-formato";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";

// As peças dos painéis: o número, os gráficos e as listas já calculados, e a alça que arrasta e tira. O Início (PaineisView.tsx) e as telas que se montam
// (TelaMontavel.tsx) desenham com as mesmas.

const TINTA = "text-[#282525]";
const ROTULO = "text-[0.625rem] font-medium uppercase tracking-[.08em] text-black/45";
const SUPERFICIE = "rounded-3xl bg-[#F7F7F5]";
const ROXO = "#7259B5";
const variacao = (d: number) => (Math.abs(d) > 999 ? `${d > 0 ? "+" : "−"}999%` : `${d > 0 ? "+" : ""}${d}%`);

export function Numero({ b }: { b: Extract<BlocoCalculado, { tipo: "numero" }> }) {
  const delta = b.anterior !== null && b.anterior > 0 ? Math.round(((b.valor - b.anterior) / b.anterior) * 100) : null;
  const Seta = delta !== null && delta < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <div className="@container min-w-0">
      <div title={formatar(b.valor, b.formato)} className={`overflow-hidden text-ellipsis whitespace-nowrap text-[clamp(1.5rem,13cqi,2.625rem)] font-semibold leading-none tracking-[-.035em] tabular-nums ${b.valor ? TINTA : "text-black/30"}`}>{formatarGrande(b.valor, b.formato)}</div>
      <div className={`mt-2.5 ${ROTULO}`}>{b.rotulo}</div>
      {delta !== null && b.sobre && (
        <div className="mt-1.5 flex items-center gap-1 text-[0.75rem] text-black/50">
          <Seta size={12} aria-hidden="true" className="text-black/40" />
          <span className="min-w-0"><span className="tabular-nums">{variacao(delta)}</span> sobre {b.sobre}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Um bloco que se arrasta (pela alça) e se tira (pelo ×). As duas aparecem ao passar o mouse ou ao chegar pelo teclado; no toque, ficam à mostra.
 * O teclado também arrasta: espaço pega, as setas levam, espaço solta.
 */
export function Arrastavel({ id, rotulo, tirar, className, canto, de = "do painel", children }: { /** De onde o × tira, para quem usa leitor de tela. */ de?: string; id: string; rotulo: string; tirar?: () => void; className: string; canto: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const botao = "grid size-8 place-items-center rounded-full text-black/40 transition hover:bg-black/5 hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5]";
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`group relative ${className} ${isDragging ? "z-20 shadow-[0_18px_40px_-16px_rgba(20,10,45,.35)]" : ""}`}>
      {children}
      <div className={`absolute ${canto} z-10 flex items-center rounded-full bg-white/90 opacity-0 shadow-[0_1px_3px_rgba(13,13,13,.1)] backdrop-blur transition-opacity duration-150 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 [@media(hover:none)]:opacity-100 ${isDragging ? "opacity-100" : ""}`}>
        <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Arrastar ${rotulo}`} className={`${botao} cursor-grab touch-none active:cursor-grabbing`}><GripVertical size={15} aria-hidden="true" /></button>
        {tirar && <button type="button" onClick={tirar} aria-label={`Tirar ${rotulo} ${de}`} className={botao}><X size={15} aria-hidden="true" /></button>}
      </div>
    </div>
  );
}

export const blocoLargo = (b: BlocoCalculado) => b.tipo === "pedidos" || b.tipo === "linha" || b.tipo === "sessoes" || (b.tipo === "grafico" && graficoLargo(b));

export function Bloco({ b, titulo, superficie = SUPERFICIE }: { b: BlocoCalculado; /** No lugar do nome do bloco. */ titulo?: string; superficie?: string }) {
  const rotulo = titulo ?? (b.tipo === "sessoes" ? "Próximas sessões" : b.tipo === "numero" ? "" : b.rotulo);
  return (
    <section aria-label={rotulo} className={`h-full min-w-0 p-6 ${superficie}`}>
      <div className="mb-5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 pr-20">
        <h3 className={`m-0 text-[0.9375rem] font-medium tracking-[-.01em] ${TINTA}`}>{rotulo}</h3>
        {b.tipo === "grafico" && b.filtros.map(f => <span key={f} className="rounded-full bg-white px-2.5 py-0.5 text-[0.75rem] text-black/55">{f}</span>)}
      </div>
      {b.tipo === "grafico" && <GraficoDoPainel g={b} />}
      {b.tipo === "barras" && <Barras b={b} />}
      {b.tipo === "linha" && <Linha b={b} />}
      {b.tipo === "sessoes" && <Sessoes b={b} />}
      {b.tipo === "pedidos" && <Compras b={b} />}
    </section>
  );
}

const Vazio = ({ texto = "Nada neste período." }: { texto?: string }) => <p className="m-0 py-6 text-center text-[0.8125rem] text-black/45">{texto}</p>;

function Barras({ b }: { b: Extract<BlocoCalculado, { tipo: "barras" }> }) {
  if (b.itens.length === 0) return <Vazio />;
  const maior = Math.max(...b.itens.map(i => i.valor), 1);
  const total = b.itens.reduce((s, i) => s + i.valor, 0);
  return (
    <ul className="m-0 grid list-none gap-3 p-0">
      {b.itens.map((i, n) => (
        <li key={i.rotulo} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-3 text-[0.8125rem] max-sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto]">
          <span title={i.rotulo} className={`truncate ${TINTA}`}>{i.rotulo}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-black/[.06]">
            <span className="barra-cresce block h-full rounded-full" style={{ width: `${Math.max(1.5, (i.valor / maior) * 100)}%`, background: ROXO, animationDelay: `${n * 40}ms` }} />
          </span>
          <span className={`min-w-[4.5rem] whitespace-nowrap text-right tabular-nums ${TINTA}`} title={`${formatar(i.valor, b.formato)}${total ? ` · ${Math.round((i.valor / total) * 100)}% do total` : ""}`}>{formatarCurto(i.valor, b.formato)}</span>
        </li>
      ))}
    </ul>
  );
}

function Linha({ b }: { b: Extract<BlocoCalculado, { tipo: "linha" }> }) {
  if (b.rotulos.length === 0 || (Math.max(0, ...b.valores) === 0 && Math.max(0, ...(b.anteriores ?? [])) === 0)) return <Vazio />;
  const n = b.rotulos.length;
  const teto = tetoDoEixo(Math.max(0, ...b.valores, ...(b.anteriores ?? [])));
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const y = (v: number) => 100 - (v / teto) * 100;
  const caminho = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const linha = caminho(b.valores);
  const ultimo = b.valores.length - 1;
  const area = `${linha} L${x(ultimo).toFixed(2)},100 L0,100 Z`;
  return (
    <figure className="m-0">
      <div className="relative h-52">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${b.rotulo}: ${formatar(b.valores[ultimo] ?? 0, b.formato)} no último ponto`} className="absolute inset-y-0 left-0 h-full w-[calc(100%-4.5rem)] overflow-visible">
          {[0, 50, 100].map(g => <line key={g} x1="0" x2="100" y1={g} y2={g} stroke="rgba(13,13,13,.08)" vectorEffect="non-scaling-stroke" />)}
          <path d={area} fill={ROXO} fillOpacity="0.1" />
          {b.anteriores && <path d={caminho(b.anteriores)} fill="none" stroke="rgba(13,13,13,.35)" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
          <path d={linha} fill="none" stroke={ROXO} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span aria-hidden="true" className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(13,13,13,.1)]" style={{ left: `calc((100% - 4.5rem) * ${x(ultimo) / 100})`, top: `${y(b.valores[ultimo] ?? 0)}%`, background: ROXO }} />
        {[1, 0.5, 0].map(m => <span key={m} aria-hidden="true" className="absolute right-0 w-16 -translate-y-1/2 text-right text-[0.6875rem] tabular-nums text-black/40" style={{ top: `${100 - m * 100}%` }}>{formatarCurto(Math.round(teto * m), b.formato)}</span>)}
      </div>
      <figcaption className="mr-[4.5rem] mt-3 flex items-center justify-between gap-3 text-[0.6875rem] text-black/45">
        <span>{b.rotulos[0]}</span>
        {b.anteriores && (
          <span className="flex gap-4">
            <span className="flex items-center gap-1.5"><i className="inline-block w-4 border-t-2" style={{ borderColor: ROXO }} />Hoje</span>
            <span className="flex items-center gap-1.5"><i className="inline-block w-4 border-t-[1.5px] border-dashed border-black/35" />Ontem</span>
          </span>
        )}
        <span>{b.rotulos[n - 1]}</span>
      </figcaption>
    </figure>
  );
}

const FUSO = "America/Sao_Paulo";
const diaDaSessao = (iso: string) => {
  const d = new Date(iso);
  const dia = (t: Date) => t.toLocaleDateString("pt-BR", { timeZone: FUSO });
  const hoje = new Date();
  const amanha = new Date(hoje.getTime() + 86_400_000);
  const nome = dia(d) === dia(hoje) ? "Hoje" : dia(d) === dia(amanha) ? "Amanhã" : d.toLocaleDateString("pt-BR", { weekday: "short", timeZone: FUSO }).replace(".", "");
  return { nome, data: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: FUSO }).replace(".", ""), hora: d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO }) };
};

function Sessoes({ b }: { b: Extract<BlocoCalculado, { tipo: "sessoes" }> }) {
  if (b.itens.length === 0) return <Vazio texto="Nenhuma sessão marcada." />;
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {b.itens.map(s => {
        const ocupacao = s.lugares ? Math.min(1, s.vendidos / s.lugares) : 0;
        const d = diaDaSessao(s.inicio);
        return (
          <li key={s.id} className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-4 rounded-2xl bg-white px-4 py-3 max-sm:grid-cols-[4.5rem_minmax(0,1fr)]">
            <span className="leading-tight">
              <span className={`block text-[0.8125rem] font-medium capitalize ${TINTA}`}>{d.nome}</span>
              <span className="block text-[0.75rem] text-black/45">{d.data} · {d.hora}</span>
            </span>
            <span className="min-w-0">
              <span className={`block truncate text-[0.875rem] ${TINTA}`}>{s.evento}</span>
              {s.lugares > 0 && <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-black/[.06]"><span className="barra-cresce block h-full rounded-full" style={{ width: `${Math.max(ocupacao ? 1.5 : 0, ocupacao * 100)}%`, background: ROXO }} /></span>}
            </span>
            <span className="text-right leading-tight max-sm:col-start-2 max-sm:text-left">
              <span className={`block text-[0.9375rem] font-semibold tabular-nums ${s.vendidos ? TINTA : "text-black/30"}`}>{s.lugares ? `${Math.round(ocupacao * 100)}%` : s.vendidos.toLocaleString("pt-BR")}</span>
              <span className="block text-[0.6875rem] text-black/45">{s.lugares ? `${s.vendidos.toLocaleString("pt-BR")} de ${s.lugares.toLocaleString("pt-BR")}` : "ingressos"}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const SITUACAO: Record<string, { texto: string; Icone: typeof Check }> = {
  pago: { texto: "Paga", Icone: Check }, aguardando_pagamento: { texto: "Aguardando", Icone: Clock }, cancelado: { texto: "Cancelada", Icone: X },
};

function Compras({ b }: { b: Extract<BlocoCalculado, { tipo: "pedidos" }> }) {
  if (b.itens.length === 0) return <Vazio />;
  const th = `pb-2.5 pr-3 font-medium ${ROTULO}`;
  const td = "border-t border-black/[.06] py-3 pr-3 max-sm:block max-sm:border-0 max-sm:py-0.5";
  return (
    <table className="w-full border-collapse text-[0.8125rem]">
      <thead className="max-sm:hidden"><tr className="text-left"><th className={th}>Código</th><th className={th}>Comprador</th><th className={th}>Evento</th><th className={th}>Situação</th><th className={`${th} text-right`}>Valor</th></tr></thead>
      <tbody>
        {b.itens.map(p => {
          const s = SITUACAO[p.situacao] ?? { texto: p.situacao, Icone: Clock };
          return (
            <tr key={p.codigo} className={`${TINTA} max-sm:block max-sm:border-t max-sm:border-black/[.06] max-sm:py-2.5`}>
              <td className={`${td} font-mono text-[0.75rem] text-black/55`}>{p.codigo}</td>
              <td className={`${td} max-w-[14rem] truncate`}>{p.nome}</td>
              <td className={`${td} max-w-[14rem] truncate text-black/60`}>{p.evento}</td>
              <td className={td}><span className="inline-flex items-center gap-1.5 text-black/60"><s.Icone size={12} aria-hidden="true" className="text-black/40" />{s.texto}</span></td>
              <td className={`${td} text-right tabular-nums max-sm:text-left`}>{formatarMoeda(p.valor)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

"use client";

import type { ReactNode } from "react";
import { Tag } from "lucide-react";
import type { SituacaoDoCupom } from "@/lib/ticketeria/cupom";

// A lista dos cupons de desconto (a tela do produtor). Só desenho: criar e mudar é pelo chat (components/ticketeria/CuponsPeloChat.tsx).

const BORDA = "rgba(13,13,13,.08)";
// `relative`: o texto `sr-only` do cabeçalho (posicionado de forma absoluta) fica dentro da célula; solto, contava como parte da página e criava um segundo scroll, com espaço em branco, em listas compridas.
const CABECALHO = "relative px-4 py-2.5 text-left text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/35";
const CELULA = "px-4 py-3 text-[0.8125rem] text-[#282525]";

export type { SituacaoDoCupom } from "@/lib/ticketeria/cupom";
export type CupomDaLista = { id: string; codigo: string; desconto: string; alcance: string; usos: number; limite: number | null; validade: string | null; situacao: SituacaoDoCupom };

const ETIQUETA: Record<SituacaoDoCupom, { texto: string; cor: string }> = {
  ativo: { texto: "ATIVO", cor: "#2E8932" }, esgotado: { texto: "ESGOTADO", cor: "#B07A14" }, vencido: { texto: "VENCIDO", cor: "#6b6767" }, desativado: { texto: "DESATIVADO", cor: "#6b6767" },
};

export function EtiquetaDoCupom({ situacao }: { situacao: SituacaoDoCupom }) {
  const { texto, cor } = ETIQUETA[situacao];
  return <span className="inline-flex shrink-0 rounded-xl border bg-white px-2 py-1 text-[0.625rem] font-normal" style={{ borderColor: cor + "47", color: cor }}>{texto}</span>;
}

/** Os cupons da loja: código, desconto, a que vale, quantas vezes foi usado, até quando e a situação. */
export function CuponsDaLoja({ cupons, onEditar, marcado, convite, recortada = false }: {
  cupons: CupomDaLista[]; onEditar?: (id: string) => void; /** O cupom aberto no chat, ou o que acabou de mudar. */ marcado?: string | null; convite?: ReactNode; /** A lista é uma parte (recorte) e nada coube nela. */ recortada?: boolean;
}) {
  if (cupons.length === 0) {
    return (
      <div className="rounded-xl border bg-white" style={{ borderColor: BORDA }}>
        <div className="flex flex-col items-center px-4 py-20 text-center">
          <Tag size={28} className="mb-3 text-black/15" aria-hidden="true" />
          <p className="text-[0.875rem] font-medium text-black/55">{recortada ? "Nenhum cupom assim" : "Nenhum cupom ainda"}</p>
          {!recortada && <p className="mt-1.5 max-w-sm text-[0.75rem] leading-relaxed text-black/50">Escreva no chat: “20% para estudante até sexta, 50 usos”. Quem digitar o código na compra paga menos.</p>}
          {convite && <div className="mt-5">{convite}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border bg-white" style={{ borderColor: BORDA }}>
      <table className="w-full min-w-[44rem] border-collapse">
        <thead><tr className="border-b" style={{ borderColor: BORDA }}><th className={CABECALHO}>Cupom</th><th className={CABECALHO}>Desconto</th><th className={CABECALHO}>Vale para</th><th className={`${CABECALHO} text-right`}>Usos</th><th className={CABECALHO}>Validade</th><th className={CABECALHO}><span className="sr-only">Situação</span></th></tr></thead>
        <tbody className="divide-y divide-black/[.08]">
          {cupons.map(c => (
            <tr key={c.id} aria-current={c.id === marcado || undefined} className={`transition-colors ${c.id === marcado ? "bg-[#7259B5]/[.06]" : ""}`}>
              <td className={CELULA}><button type="button" onClick={() => onEditar?.(c.id)} className="rounded-xl font-normal tracking-[.06em] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">{c.codigo}</button></td>
              <td className={CELULA}>{c.desconto}</td>
              <td className={`${CELULA} text-black/70`}>{c.alcance}</td>
              <td className={`${CELULA} text-right tabular-nums`}>{c.usos}{c.limite !== null && <span className="text-black/45"> de {c.limite}</span>}</td>
              <td className={`${CELULA} tabular-nums text-black/70`}>{c.validade ?? "Sem prazo"}</td>
              <td className={`${CELULA} text-right`}><EtiquetaDoCupom situacao={c.situacao} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

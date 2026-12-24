"use client";

import type { ReactNode } from "react";
import { Tag } from "lucide-react";
import { ExemploDoChat } from "@/components/ticketeria/PeDoChat";
import type { SituacaoDoCupom } from "@/lib/ticketeria/cupom";
import { CABECALHO, CELULA, Etiqueta, LINHAS, LISTA, SUPERFICIE } from "@/components/ticketeria/EstiloDaTela";

// A lista dos cupons de desconto (a tela do produtor). Só desenho: criar e mudar é pelo chat (components/ticketeria/CuponsPeloChat.tsx).


export type { SituacaoDoCupom } from "@/lib/ticketeria/cupom";
export type CupomDaLista = { id: string; codigo: string; desconto: string; alcance: string; usos: number; limite: number | null; validade: string | null; situacao: SituacaoDoCupom };

const ETIQUETA: Record<SituacaoDoCupom, { texto: string; cor: string }> = {
  ativo: { texto: "Ativo", cor: "#2E8932" }, esgotado: { texto: "Esgotado", cor: "#B07A14" }, vencido: { texto: "Vencido", cor: "#6b6767" }, desativado: { texto: "Desativado", cor: "#6b6767" },
};

export function EtiquetaDoCupom({ situacao }: { situacao: SituacaoDoCupom }) {
  return <Etiqueta {...ETIQUETA[situacao]} />;
}

/** Os cupons da loja: código, desconto, a que vale, quantas vezes foi usado, até quando e a situação. */
export function CuponsDaLoja({ cupons, onEditar, marcado, convite, recortada = false }: {
  cupons: CupomDaLista[]; onEditar?: (id: string) => void; /** O cupom aberto no chat, ou o que acabou de mudar. */ marcado?: string | null; convite?: ReactNode; /** A lista é uma parte (recorte) e nada coube nela. */ recortada?: boolean;
}) {
  if (cupons.length === 0) {
    return (
      <div className={SUPERFICIE}>
        <div className="flex flex-col items-center px-4 py-20 text-center">
          <Tag size={28} className="mb-3 text-black/15" aria-hidden="true" />
          <p className="text-[0.875rem] font-medium text-[#282525]">{recortada ? "Nenhum cupom assim" : "Nenhum cupom ainda"}</p>
          {!recortada && <p className="mt-1.5 max-w-sm text-[0.75rem] leading-relaxed text-black/50">Quem digita o código na compra paga menos. Peça assim: <ExemploDoChat frase="20% para estudante até sexta, 50 usos" /></p>}
          {convite && <div className="mt-5">{convite}</div>}
        </div>
      </div>
    );
  }
  return (
    <div className={LISTA}>
      <table className="w-full min-w-[44rem] border-collapse">
        <thead><tr><th className={CABECALHO}>Cupom</th><th className={CABECALHO}>Desconto</th><th className={CABECALHO}>Vale para</th><th className={`${CABECALHO} text-right`}>Usos</th><th className={CABECALHO}>Validade</th><th className={CABECALHO}><span className="sr-only">Situação</span></th></tr></thead>
        <tbody className={LINHAS}>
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

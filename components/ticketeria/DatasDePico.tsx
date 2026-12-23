"use client";

import { X } from "lucide-react";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import type { CamposDaDataDePico, DataDePico } from "@/lib/ticketeria/modelo-controles";

// As datas de pico da casa (a festa da cidade, a semana do teatro), que o modelo soma ao calendário nacional. Abrem ali mesmo, na linha do modelo que fala delas. Só desenho.

const dataBr = (iso: string) => iso.split("-").reverse().join("/");

export function DatasDePico({ datas, valores, erro, salvando, onMudar, onClose, onAdicionar, onApagar }: {
  datas: DataDePico[]; valores: CamposDaDataDePico; erro?: string | null; salvando?: boolean;
  onMudar?: (campo: keyof CamposDaDataDePico, valor: string) => void; onClose: () => void; onAdicionar?: () => void; onApagar?: (id: string) => void;
}) {
  return (
    <NaPagina titulo="Datas de pico da casa" aoFechar={onClose} ocupado={salvando} pe={<><button type="button" onClick={onClose} disabled={salvando} className={DESISTIR}>Pronto</button><button type="button" onClick={onAdicionar} disabled={salvando || !valores.dia || !valores.nome.trim()} className={FAZER}>{salvando ? "Gravando…" : "Adicionar data"}</button></>}>
      <div className="space-y-3">
        <FraseComLacunas travada={salvando} aoMudar={(chave, v) => onMudar?.(chave as keyof CamposDaDataDePico, v)} partes={[
          "No dia ", { chave: "dia", rotulo: "Dia", valor: valores.dia, vazio: "qual dia", opcoes: [], campo: { tipo: "data" } },
          " tem ", { chave: "nome", rotulo: "Nome", valor: valores.nome, vazio: "festa da cidade, semana do teatro…", opcoes: [], campo: { tipo: "texto", exemplo: "Festa da cidade", max: 60 } }, ".",
        ]} />
        {erro && <Aviso texto={erro} />}
        {datas.length > 0 && (
          <ul aria-label="As suas datas" className="flex flex-wrap gap-1.5">
            {datas.map(d => (
              <li key={d.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-white py-1 pl-3 pr-1 text-[0.8125rem] text-[#282525] ring-1 ring-black/[.1]">
                <span className="min-w-0 [overflow-wrap:anywhere]"><span className="tabular-nums text-black/50">{dataBr(d.dia)}</span> {d.nome}</span>
                <button type="button" onClick={() => onApagar?.(d.id)} disabled={salvando} aria-label={`Tirar ${d.nome}`} title="Tirar" className="grid size-7 flex-none place-items-center rounded-full text-black/40 transition hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-40"><X size={13} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
        <p className="max-w-2xl text-[0.75rem] leading-relaxed text-black/50">O modelo já conhece Carnaval, Dia das Mães, Black Friday, Natal e os outros feriados. A semana de cada data sua também conta como semana de pico.</p>
      </div>
    </NaPagina>
  );
}

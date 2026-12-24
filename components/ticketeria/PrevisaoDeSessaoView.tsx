"use client";

import { useEffect, useState } from "react";
import { SeloDePrecisao } from "@/components/ticketeria/PainelView";
import { type DiaEHorario, type ProcuraSobrando } from "@/lib/ticketeria/previsao-sessao";
import type { PrevisaoDaLoja } from "@/lib/ticketeria/previsao-sessao-servidor";
import { Etiqueta } from "@/components/ticketeria/EstiloDaTela";

// A previsão por sessão (lib/ticketeria/previsao-sessao.ts): o aviso de procura sobrando na página do evento, e o gráfico de como cada dia
// vende na casa (página Eventos). Os dados vêm de GET /api/ticketeria/lojas/{id}/previsao-sessao; só quem edita a Ticketeria lê (para os outros, nada aparece).

const BORDA = "rgba(13,13,13,.08)";

/** A previsão da loja (e do evento, quando há). Null enquanto carrega ou quando não dá para ler (quem não edita a Ticketeria, por exemplo): a tela segue sem ela. Ao ler de novo (`versao`), fica a de antes até a nova chegar. */
export function usePrevisaoDaSessao(lojaId: string | null, eventoId: string | null, versao = 0): PrevisaoDaLoja | null {
  const [dados, setDados] = useState<{ chave: string; previsao: PrevisaoDaLoja } | null>(null);
  const chave = `${lojaId}|${eventoId}`;
  useEffect(() => {
    if (!lojaId) return;
    let ativo = true;
    void fetch(`/api/ticketeria/lojas/${lojaId}/previsao-sessao${eventoId ? `?evento=${eventoId}` : ""}`)
      .then(r => (r.ok ? (r.json() as Promise<PrevisaoDaLoja>) : null))
      .then(p => { if (ativo && p) setDados({ chave, previsao: p }); })
      .catch(() => {});
    return () => { ativo = false; };
  }, [lojaId, eventoId, chave, versao]);
  return dados?.chave === chave ? dados.previsao : null;
}

/** O aviso na página do evento: só com sinal medido (sessões esgotadas e lista de espera). */
export function ProcuraSobrandoAviso({ procura, temOpcoes, onAbrir }: { procura: ProcuraSobrando; temOpcoes: boolean; onAbrir: () => void }) {
  const esgotaram = procura.esgotadas === procura.sessoes ? (procura.sessoes === 1 ? "A sessão esgotou" : `As ${procura.sessoes} sessões esgotaram`) : `${procura.esgotadas} das ${procura.sessoes} sessões ${procura.esgotadas === 1 ? "esgotou" : "esgotaram"}`;
  const espera = procura.naEspera > 0 ? ` e há ${procura.naEspera} ${procura.naEspera === 1 ? "pessoa" : "pessoas"} na lista de espera` : "";
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border px-5 py-4" style={{ borderColor: "rgba(114,89,181,.28)", background: "#FAF8FE" }}>
      <div className="min-w-0 flex-1 basis-72">
        <p className="text-[0.875rem] text-[#282525]">Procura sobrando</p>
        <p className="mt-1 text-[0.78rem] leading-relaxed text-black/55">
          {esgotaram}{espera}. {temOpcoes ? "Uma sessão a mais tende a vender bem; veja quanto, por dia e horário." : "A sua casa ainda não tem sessões suficientes em cada dia e horário para estimar uma sessão a mais."}
        </p>
      </div>
      {temOpcoes && <button type="button" onClick={onAbrir} className="inline-flex h-10 shrink-0 items-center rounded-xl bg-[#1C0E33] px-4 text-[0.75rem] font-normal text-white transition hover:bg-[#2A1A47] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">E se eu acrescentar uma sessão?</button>}
    </div>
  );
}

/** A venda da sessão na lista de sessões do evento ("198 de 200 · esgotou"). */
export function VendaDaSessao({ vendidos, lugares, esgotou }: { vendidos: number; lugares: number; esgotou: boolean }) {
  if (lugares <= 0) return null;
  return (
    <span className="inline-flex items-center gap-2 text-[0.6875rem] tabular-nums text-black/60">
      {Math.min(vendidos, lugares)} de {lugares}
      {esgotou && <Etiqueta texto="Esgotou" cor="#256F29" />}
    </span>
  );
}

/** Como cada dia vende na casa: a lotação média por dia e horário, das sessões que já aconteceram (com 4 ou mais). Nada aparece sem nenhum dia medido. */
export function ComoCadaDiaVende({ dias, frase }: { dias: DiaEHorario[]; frase: string | null }) {
  if (dias.length === 0) return null;
  const linhas = [0, 25, 50, 75, 100];
  return (
    <section aria-labelledby="como-cada-dia-vende" className="mb-6">
      <div className="rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="como-cada-dia-vende" className="text-[0.875rem] font-normal text-[#282525]">Como cada dia vende na sua casa</h2>
            <p className="mt-0.5 text-[0.75rem] text-black/45">Lotação média das sessões que já aconteceram, por dia e horário (só os que têm 4 sessões ou mais).</p>
          </div>
          <SeloDePrecisao selo="medido" />
        </div>
        <div className="mt-2 overflow-x-auto pt-4">
          <div className="relative flex min-w-max gap-3 pl-9" style={{ height: "11.5rem" }}>
            <div className="pointer-events-none absolute inset-x-0 top-0" style={{ height: "8.5rem" }} aria-hidden="true">
              {linhas.map(l => (
                <div key={l} className="absolute inset-x-0 flex items-center" style={{ bottom: `${l}%`, transform: "translateY(50%)" }}>
                  <span className="w-8 pr-1 text-right text-[0.5625rem] tabular-nums text-black/30">{l}%</span>
                  <span className="h-px flex-1 bg-black/[.06]" />
                </div>
              ))}
            </div>
            {dias.map(d => (
              <figure key={`${d.diaDaSemana}|${d.turno}`} className="relative flex w-16 flex-col items-center sm:w-20">
                <div className="relative w-full" style={{ height: "8.5rem" }}>
                  <div className="absolute inset-x-0 bottom-0 rounded-t bg-[#7259B5]" style={{ height: `${Math.max(1, d.ocupacao * 100)}%` }} />
                  <span className="absolute inset-x-0 text-center text-[0.625rem] tabular-nums text-black/60" style={{ bottom: `calc(${Math.max(1, d.ocupacao * 100)}% + 2px)` }}>{Math.round(d.ocupacao * 100)}%</span>
                </div>
                <figcaption className="mt-1.5 text-center">
                  <span className="block whitespace-nowrap text-[0.625rem] text-black/55">{d.rotulo}</span>
                  <span className="block text-[0.5625rem] text-black/35">{d.sessoes} sessões</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      </div>
      {frase && <p className="mt-2 text-[0.75rem] text-black/45">{frase} Isso é da sua casa: em outro espaço pode ser bem diferente.</p>}
    </section>
  );
}

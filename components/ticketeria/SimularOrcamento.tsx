"use client";

import { useMemo, useState } from "react";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { AJUDAR, NaPagina } from "@/components/ticketeria/NaPagina";
import { emCentavos, lerValorEmReais } from "@/lib/producao/dinheiro";
import { rotuloDoCanalDeGasto, type Confianca } from "@/lib/ticketeria/modelo";
import { canaisComCurva, dividirOrcamento, orcamentoMaximo, preverDivisao, type Previsao } from "@/lib/ticketeria/modelo-recomendacao";
import type { CanalDoResultado } from "@/lib/ticketeria/modelo-resultado";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";

// Simular o orçamento de anúncios (padrão Variations do shapeof.ai): três caminhos lado a lado (como hoje, o mesmo dinheiro dividido melhor, e outro valor), cada um com o que
// esperar dele. A pessoa compara e, se quiser, leva um para o calendário. É uma PREVISÃO a partir da curva de resposta de cada canal (lib/ticketeria/modelo-recomendacao.ts).

const reaisParaCampo = (centavos: number) => (centavos / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");
const redondo = (centavos: number) => Math.max(500, Math.round(centavos / 1000) * 1000);
type Caminho = { id: "hoje" | "melhor" | "outro"; nome: string; porCanal: Record<string, number>; totalCentavos: number; previsao: Previsao };

export function SimularOrcamento({ canais, gastoSemanal, onClose, onUsar, pedido, confianca = "boa", semanas }: {
  canais: CanalDoResultado[]; gastoSemanal: Record<string, number>; onClose: () => void; /** Leva o gasto por semana deste caminho para o calendário de um evento. */ onUsar?: (centavosPorSemana: number) => void;
  /** O valor por semana que o chat pediu. */ pedido?: { valor?: string }; confianca?: Confianca; semanas?: number;
}) {
  const comCurva = useMemo(() => canaisComCurva(canais).filter(c => (gastoSemanal[c.canal] ?? 0) > 0), [canais, gastoSemanal]);
  const hojePorCanal = useMemo(() => Object.fromEntries(comCurva.map(c => [c.canal, gastoSemanal[c.canal] ?? 0])), [comCurva, gastoSemanal]);
  const totalHoje = Object.values(hojePorCanal).reduce((s, n) => s + n, 0);
  const [texto, setTexto] = useState(pedido?.valor ?? reaisParaCampo(redondo(totalHoje * 1.2)));
  const [visto, setVisto] = useState(pedido);
  if (pedido !== visto) { setVisto(pedido); if (pedido?.valor) setTexto(pedido.valor); }
  const reais = lerValorEmReais(texto);
  const total = reais === null ? null : emCentavos(reais);
  const maximo = orcamentoMaximo(comCurva);

  const caminhos = useMemo<Caminho[]>(() => {
    const montar = (id: Caminho["id"], nome: string, d: { porCanal: Record<string, number>; totalCentavos: number }): Caminho => ({ id, nome, ...d, previsao: preverDivisao(comCurva, d.porCanal) });
    return [
      montar("hoje", "Como hoje", { porCanal: hojePorCanal, totalCentavos: totalHoje }),
      montar("melhor", "O mesmo dinheiro, dividido melhor", dividirOrcamento(comCurva, totalHoje)),
      ...(total === null ? [] : [montar("outro", "Outro valor", dividirOrcamento(comCurva, total))]),
    ];
  }, [comCurva, hojePorCanal, totalHoje, total]);
  const hoje = caminhos[0].previsao;

  /** O que muda em relação a hoje, em uma frase. */
  function diferenca(c: Caminho) {
    const d = c.totalCentavos - totalHoje, ganho = Math.round(c.previsao.ingressos) - Math.round(hoje.ingressos);
    const ingressos = ganho === 0 ? "o mesmo número de ingressos" : `${Math.abs(ganho)} ${Math.abs(ganho) === 1 ? "ingresso" : "ingressos"} a ${ganho > 0 ? "mais" : "menos"}`;
    if (c.id === "hoje") return "É a base da comparação";
    return Math.abs(d) < 500 ? `Sem gastar mais: ${ingressos}` : `${formatarMoeda(Math.abs(d))} a ${d > 0 ? "mais" : "menos"} por semana: ${ingressos}`;
  }

  if (comCurva.length === 0) return <NaPagina titulo="Simular orçamento" aoFechar={onClose}><p className="text-[0.875rem] text-black/60">Ainda não há canal com anúncio e curva para simular</p></NaPagina>;
  return (
    <NaPagina titulo="Simular orçamento" aoFechar={onClose}>
      <div className="space-y-4">
        <FraseComLacunas aoMudar={(_, v) => setTexto(v)} partes={[
          `Hoje você gasta ${formatarMoeda(totalHoje)} por semana em anúncios. E se fossem `,
          { chave: "valor", rotulo: "Gasto por semana, em reais", valor: texto, vazio: "quanto", campo: { tipo: "dinheiro", exemplo: "250", max: 12 }, opcoes: [0.5, 1.2, 1.5, 2].map(f => redondo(totalHoje * f)).filter((v, i, l) => l.indexOf(v) === i).map(v => ({ value: reaisParaCampo(v), label: formatarMoeda(v) })) }, "?",
        ]} />
        {reais === null && <p role="alert" className="text-[0.8125rem] text-[#B23B3B]">Digite um valor em reais, como 250 ou 250,50.</p>}
        <div className="grid gap-3 lg:grid-cols-3">
          {caminhos.map(c => (
            <section key={c.id} aria-label={c.nome} className="flex min-w-0 flex-col rounded-xl bg-white p-4 ring-1 ring-black/[.08]">
              <h3 className="text-[0.8125rem] text-black/60">{c.nome}</h3>
              <p className="mt-1 text-[1.25rem] font-medium tabular-nums tracking-[-.02em] text-[#282525]">{formatarMoeda(c.totalCentavos)}<span className="ml-1 text-[0.75rem] font-normal tracking-normal text-black/45">por semana</span></p>
              <p className="mt-2.5 text-[0.875rem] text-[#282525]">Cerca de {Math.round(c.previsao.ingressos)} {Math.round(c.previsao.ingressos) === 1 ? "ingresso" : "ingressos"} por semana</p>
              <p className="text-[0.75rem] text-black/50">entre {c.previsao.baixo} e {c.previsao.alto}, com margem alargada</p>
              <ul className="mt-3 space-y-1.5" aria-label="Divisão por canal">
                {comCurva.map(k => {
                  const v = c.porCanal[k.canal] ?? 0;
                  return (
                    <li key={k.canal} className="text-[0.75rem] text-black/60">
                      <span className="flex justify-between gap-2"><span>{rotuloDoCanalDeGasto(k.canal)}</span><span className="tabular-nums text-[#282525]">{formatarMoeda(v)}</span></span>
                      <span aria-hidden="true" className="mt-1 block h-1 overflow-hidden rounded-full bg-black/[.05]"><span className="block h-full rounded-full bg-[#7259B5]" style={{ width: `${c.totalCentavos > 0 ? (v / c.totalCentavos) * 100 : 0}%` }} /></span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-3 text-[0.75rem] text-black/50">Custo por ingresso: <span className="tabular-nums text-[#282525]">{c.previsao.custoPorIngressoCentavos === null ? "—" : formatarMoeda(c.previsao.custoPorIngressoCentavos)}</span></p>
              <p className="mt-1 text-[0.75rem] text-[#5B4596]">{diferenca(c)}</p>
              {c.previsao.foraDaFaixa.length > 0 && <p className="mt-1.5 text-[0.75rem] leading-relaxed text-[#8A5A00]">{c.previsao.foraDaFaixa.map(rotuloDoCanalDeGasto).join(" e ")} {c.previsao.foraDaFaixa.length > 1 ? "passam" : "passa"} do que você já testou. Suba devagar e confira.</p>}
              {onUsar && c.totalCentavos > 0 && <button type="button" onClick={() => onUsar(c.totalCentavos)} className={`mt-3 ${AJUDAR}`}>Planejar com este valor</button>}
            </section>
          ))}
        </div>
        <p className="max-w-3xl text-[0.75rem] leading-relaxed text-black/50">É uma previsão, não uma garantia.{total !== null && total > maximo && ` A curva cobre até ${formatarMoeda(maximo)} por semana; acima disso o modelo não sabe prever, e o que passa não foi dividido.`}{confianca !== "boa" && ` ${semanas ? `Com ${semanas} semanas` : "Com este histórico"} de dados, trate este resultado como indício: o modelo costuma errar mais quando tem menos de 104 semanas.`}</p>
      </div>
    </NaPagina>
  );
}

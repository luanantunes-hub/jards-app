"use client";

import { useMemo, useState } from "react";
import { Aviso, ROTULO } from "@/components/ticketeria/FolhasDosEventos";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { SeloDePrecisao } from "@/components/ticketeria/PainelView";
import { emCentavos, lerValorEmReais } from "@/lib/producao/dinheiro";
import { rotuloDoCanalDeGasto } from "@/lib/ticketeria/modelo";
import { canaisComCurva } from "@/lib/ticketeria/modelo-recomendacao";
import { canaisDoCalendario, eventosParaPlanejar, lerPedidoDoCalendario, montarCalendario, periodoDoEvento, planilhaDoCalendario, porQueAssim, SEMANAS_DO_ATRASO, semanasEmCartaz, type Calendario, type TipoDoEvento } from "@/lib/ticketeria/modelo-calendario";
import type { CanalDoResultado } from "@/lib/ticketeria/modelo-resultado";
import type { SessaoParaDivulgar } from "@/lib/ticketeria/divulgacao";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";

// O calendário de divulgação de um evento (aba Modelo): a frase do plano (evento, quanto gastar até a sessão, a partir de quando, canais) com os passos que ela dá, para aprovar; o calendário semana a semana com a
// comparação e o gráfico, e a prévia com exemplo enquanto o modelo não tem histórico para isso. O cálculo é lib/ticketeria/modelo-calendario.ts. Só desenho: os dados chegam por props.

const BORDA = "rgba(13,13,13,.08)";
const CABECALHO = "relative px-4 py-2.5 text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/35";
const CELULA = "px-4 py-2.5 text-[0.8125rem] text-[#282525]";
const CANCELAR = "rounded-xl px-4 py-2.5 text-[0.75rem] font-normal text-black/35 transition hover:text-black/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";
const SECUNDARIO = "rounded-xl border bg-white px-3 py-1.5 text-[0.75rem] font-normal text-[#282525] transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const CORES = ["#7259B5", "#B9A9E0", "#E4DCF5", "#9C8BC9", "#D3C8EE"];
const diaMes = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const inteiro = (n: number) => Math.round(n).toLocaleString("pt-BR");
const reaisParaCampo = (centavos: number) => String(Math.round(centavos / 100));

export type PlanoDoCalendario = {
  eventoId: string; evento: string; tipo: TipoDoEvento; periodo: string; diaDaSessao: string; inicio: string; totalCentavos: number; canais: string[];
  lugaresRestantes?: number | null; diasEmCartaz?: string[];
};

/** Planejar a divulgação de um evento (padrão Plan of Action do shapeof.ai): uma frase com o evento, o total, o começo e os canais, e os passos que ela dá, semana a semana. A pessoa lê o plano e aprova; só então ele vira o calendário da tela. */
export function PlanejarDivulgacao({ sessoes, canais, gastoSemanal, hoje, inicial, pedido, bocaABoca = null, onMontar, onClose }: {
  sessoes: SessaoParaDivulgar[]; canais: CanalDoResultado[]; gastoSemanal: Record<string, number>; hoje: string; inicial?: PlanoDoCalendario | null; /** O que o chat ou o simulador pediu: só o que foi dito. */ pedido?: { eventoId?: string; total?: string; inicio?: string; /** Do simulador, em centavos. */ porSemana?: number }; bocaABoca?: number | null;
  onMontar: (p: PlanoDoCalendario) => void; onClose: () => void;
}) {
  const eventos = useMemo(() => eventosParaPlanejar(sessoes, hoje), [sessoes, hoje]);
  const disponiveis = useMemo(() => canaisDoCalendario(canaisComCurva(canais)), [canais]);
  const [eventoId, setEventoId] = useState(eventos.find(e => e.eventoId === pedido?.eventoId)?.eventoId ?? inicial?.eventoId ?? eventos[0]?.eventoId ?? "");
  const [inicio, setInicio] = useState(pedido?.inicio ?? inicial?.inicio ?? hoje);
  const [escolhidos, setEscolhidos] = useState<string[]>(inicial?.canais ?? disponiveis.map(c => c.canal));
  const evento = eventos.find(e => e.eventoId === eventoId) ?? null;
  const porSemana = pedido?.porSemana ?? disponiveis.reduce((s, c) => s + (gastoSemanal[c.canal] ?? 0), 0);
  const leituraDasSemanas = evento ? lerPedidoDoCalendario({ totalCentavos: 1e9, inicio, diaDaSessao: evento.ultimoDia }) : null;
  const semanas = leituraDasSemanas?.ok ? leituraDasSemanas.semanas : null;
  const emCartaz = evento && semanas ? semanasEmCartaz({ inicio, diasEmCartaz: evento.diasEmCartaz }, semanas).filter(Boolean).length : 0;
  const [texto, setTexto] = useState(pedido?.total ? pedido.total : inicial && !pedido?.porSemana ? reaisParaCampo(inicial.totalCentavos) : porSemana > 0 && semanas ? reaisParaCampo(Math.round((porSemana * semanas) / 10000) * 10000) : "");
  const [visto, setVisto] = useState(pedido);
  if (pedido !== visto) { setVisto(pedido); if (pedido?.eventoId && eventos.some(e => e.eventoId === pedido.eventoId)) setEventoId(pedido.eventoId); if (pedido?.total) setTexto(pedido.total); if (pedido?.inicio) setInicio(pedido.inicio); }
  const reais = lerValorEmReais(texto);
  const total = reais === null ? null : emCentavos(reais);
  const leitura = evento && total !== null ? lerPedidoDoCalendario({ totalCentavos: total, inicio, diaDaSessao: evento.ultimoDia }) : null;
  const problema = !leitura || leitura.ok ? null
    : leitura.problema === "valor" ? "Digite um valor a partir de R$ 50."
    : leitura.problema === "sessao_passou" ? "A data de início é depois da última sessão."
    : leitura.problema === "longe_demais" ? "A última sessão está a mais de 16 semanas: comece mais perto da data."
    : "Confira a data de início.";
  const pode = !!evento && leitura?.ok === true && escolhidos.length > 0;
  const alternar = (c: string) => setEscolhidos(x => (x.includes(c) ? x.filter(y => y !== c) : [...x, c]));
  const plano = pode && evento && total !== null ? { eventoId: evento.eventoId, evento: evento.evento, tipo: evento.tipo, periodo: periodoDoEvento(evento), diaDaSessao: evento.ultimoDia, inicio, totalCentavos: total, canais: escolhidos, lugaresRestantes: evento.lugaresRestantes, diasEmCartaz: evento.diasEmCartaz } : null;
  const cal = plano && montarCalendario(disponiveis.filter(c => escolhidos.includes(c.canal)), { totalCentavos: plano.totalCentavos, inicio: plano.inicio, diaDaSessao: plano.diaDaSessao, lugaresRestantes: plano.lugaresRestantes ?? null, diasEmCartaz: plano.diasEmCartaz, bocaABoca });
  const quantasSemanas = semanas === null ? null
    : evento?.tipo === "sessao_unica" ? (semanas === 1 ? "é a semana da sessão" : `${semanas} semanas até a sessão`)
    : semanas - emCartaz <= 0 ? `${emCartaz === 1 ? "1 semana" : `${emCartaz} semanas`} em cartaz`
    : `${semanas - emCartaz === 1 ? "1 semana" : `${semanas - emCartaz} semanas`} antes da estreia e ${emCartaz === 1 ? "1" : emCartaz} em cartaz`;
  const mudar = (chave: string, v: string) => { if (chave === "evento") setEventoId(v); else if (chave === "total") setTexto(v); else if (chave === "inicio") setInicio(v); else alternar(v); };

  return (
    <NaPagina titulo="Planejar a divulgação de um evento" aoFechar={onClose} pe={eventos.length > 0 && (
      <>
        <button type="button" onClick={onClose} className={DESISTIR}>Cancelar</button>
        <button type="button" disabled={!plano} className={FAZER} onClick={() => { if (plano) onMontar(plano); }}>Usar este plano</button>
      </>
    )}>
      {eventos.length === 0 ? <Aviso texto="Não há sessão à venda pela frente. O calendário é montado para um evento que ainda vai acontecer." /> : (
        <div className="space-y-4">
          <FraseComLacunas aoMudar={mudar} partes={[
            "Quero divulgar ", { chave: "evento", rotulo: "Evento", valor: eventoId, vazio: "qual evento", opcoes: eventos.map(e => ({ value: e.eventoId, label: e.evento })) },
            " com ", { chave: "total", rotulo: "Quanto gastar em anúncios até o fim, em reais", valor: texto, vazio: "quanto", opcoes: [], campo: { tipo: "dinheiro", exemplo: "3000", max: 14 } },
            " em anúncios, a partir de ", { chave: "inicio", rotulo: "A partir de", valor: inicio, vazio: "qual dia", opcoes: [], campo: { tipo: "data", min: hoje } },
            ", em ", { chave: "canais", rotulo: "Canais", valor: "", vazio: "quais canais", marcadas: escolhidos, opcoes: disponiveis.map(c => ({ value: c.canal, label: rotuloDoCanalDeGasto(c.canal) })) }, ".",
          ]} />
          {evento && <p className="text-[0.75rem] text-black/50">{[periodoDoEvento(evento), evento.tipo === "temporada" ? `${evento.sessoes} sessões` : evento.tipo === "exposicao" ? "aberta todos os dias" : null, typeof evento.lugaresRestantes === "number" ? `faltam ${inteiro(evento.lugaresRestantes)} lugares` : null, quantasSemanas, porSemana > 0 ? `em geral você gasta ${formatarMoeda(porSemana)} por semana` : null].filter(Boolean).join(" · ")}</p>}
          {problema && texto !== "" && <p role="alert" className="text-[0.8125rem] text-[#B23B3B]">{problema}</p>}
          {escolhidos.length === 0 && <p role="alert" className="text-[0.8125rem] text-[#B23B3B]">Escolha pelo menos um canal.</p>}
          {cal && (
            <div>
              <span className={ROTULO}>O plano, semana a semana</span>
              <ol className="max-h-80 divide-y divide-black/[.06] overflow-y-auto rounded-xl bg-white ring-1 ring-black/[.08]">
                {cal.semanas.map((s, n) => {
                  const canaisDaSemana = Object.entries(s.porCanal).filter(([, v]) => v > 0);
                  return (
                    <li key={s.inicio} className="flex gap-3 px-4 py-2.5 text-[0.8125rem]">
                      <span aria-hidden="true" className="grid size-5 flex-none place-items-center rounded-full bg-[#7259B5]/[.12] text-[0.6875rem] tabular-nums text-[#5B4596]">{n + 1}</span>
                      <span className="min-w-0 flex-1 text-black/60"><span className="text-[#282525]">Semana de {diaMes(s.inicio)}{s.daSessao ? evento?.tipo === "sessao_unica" ? ", a da sessão" : ", a última" : ""}:</span> {canaisDaSemana.length ? canaisDaSemana.map(([c, v]) => `${formatarMoeda(v)} em ${rotuloDoCanalDeGasto(c)}`).join(", ") : "sem anúncio"}</span>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-2 text-[0.8125rem] text-[#282525]">Deve trazer cerca de {inteiro(cal.ingressos)} {Math.round(cal.ingressos) === 1 ? "ingresso" : "ingressos"} <span className="text-black/50">(entre {inteiro(cal.baixo)} e {inteiro(cal.alto)}) pelos anúncios. É uma previsão, não uma garantia.</span></p>
              <p className="mt-1 text-[0.75rem] text-black/50">O Jards não cria nem paga anúncios: o plano é para você seguir nas plataformas.</p>
            </div>
          )}
        </div>
      )}
    </NaPagina>
  );
}

/** O gráfico dos ingressos esperados por semana, empilhados por canal, com o que sobra depois da sessão em cinza. */
function GraficoDoCalendario({ cal, canais, diaDaSessao, periodo, unica }: { cal: Calendario; canais: string[]; diaDaSessao: string; periodo: string; unica: boolean }) {
  const S = cal.semanas.length, n = S + Math.min(4, SEMANAS_DO_ATRASO);
  const W = 900, H = 230, pl = 40, pb = 40, pt = 16;
  const totais = Array.from({ length: n }, (_, t) => canais.reduce((s, c) => s + (cal.porSemana[c]?.[t] ?? 0), 0));
  const maximo = Math.max(1, ...totais) * 1.15;
  const passo = maximo > 60 ? 20 : maximo > 24 ? 10 : 5;
  const Y = (v: number) => H - pb - (v / maximo) * (H - pb - pt);
  const bw = (W - pl - 20) / n;
  const xs = pl + S * bw;
  const linhas = Array.from({ length: Math.floor(maximo / passo) + 1 }, (_, i) => i * passo);
  const primeira = cal.semanas.findIndex(s => s.emCartaz);
  const x0 = pl + Math.max(0, primeira) * bw;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Ingressos esperados por semana, pelos anúncios">
      {!unica && primeira >= 0 && <g><rect x={x0} y={pt} width={xs - x0} height={H - pb - pt} fill="#F3EFFA" /><text x={(x0 + xs) / 2} y={pt + 11} fontSize={11} fill="#7259B5" textAnchor="middle">em cartaz</text></g>}
      {linhas.map(v => <g key={v}><line x1={pl} x2={W - 10} y1={Y(v)} y2={Y(v)} stroke="rgba(13,13,13,.07)" /><text x={4} y={Y(v) + 4} fontSize={10} fill="rgba(13,13,13,.4)">{v}</text></g>)}
      {Array.from({ length: n }, (_, t) => {
        let y0 = H - pb;
        const x = pl + t * bw + 6, depois = t >= S;
        return (
          <g key={t}>
            {canais.map((c, i) => {
              const h = ((cal.porSemana[c]?.[t] ?? 0) / maximo) * (H - pb - pt);
              y0 -= h;
              return <rect key={c} x={x} y={y0} width={Math.max(1, bw - 12)} height={h} fill={depois ? "#D9D6DE" : CORES[i % CORES.length]} />;
            })}
            {!depois && <text x={x + (bw - 12) / 2} y={H - pb + 15} fontSize={10} fill="rgba(13,13,13,.45)" textAnchor="middle">{diaMes(cal.semanas[t].inicio)}</text>}
          </g>
        );
      })}
      <line x1={xs} x2={xs} y1={pt} y2={H - pb + 4} stroke="#282525" strokeDasharray="3 3" />
      <text x={xs + 6} y={pt + 10} fontSize={11} fill="#282525">{unica ? `sessão, ${diaMes(diaDaSessao)}` : `fim, ${diaMes(diaDaSessao)}`}</text>
      <text x={xs + ((n - S) * bw) / 2} y={H - pb + 15} fontSize={10} fill="rgba(13,13,13,.45)" textAnchor="middle">{unica ? "depois da sessão: o efeito que sobra não vende mais" : "depois da última sessão: não vende mais"}</text>
      <title>{periodo}</title>
    </svg>
  );
}

/** O calendário de um evento: a tabela semana a semana, o mesmo dinheiro gasto de outros jeitos, por que assim e o gráfico. */
export function CalendarioDeDivulgacao({ plano, canais, semanasDoModelo, bocaABoca = null, onAjustar, onFechar }: {
  plano: PlanoDoCalendario; canais: CanalDoResultado[]; semanasDoModelo: number; /** A parte das vendas do boca a boca, quando o modelo mediu e ela pesa (0,09 = 9%). */ bocaABoca?: number | null; onAjustar: () => void; onFechar: () => void;
}) {
  const usados = useMemo(() => canaisDoCalendario(canaisComCurva(canais)).filter(c => plano.canais.includes(c.canal)), [canais, plano.canais]);
  const pedido = useMemo(() => ({ totalCentavos: plano.totalCentavos, inicio: plano.inicio, diaDaSessao: plano.diaDaSessao, lugaresRestantes: plano.lugaresRestantes ?? null, diasEmCartaz: plano.diasEmCartaz }), [plano]);
  const cal = useMemo(() => montarCalendario(usados, { ...pedido, bocaABoca }), [usados, pedido, bocaABoca]);
  // Para a frase do boca a boca: quanto a primeira semana teria sem ele.
  const semBoca = useMemo(() => (bocaABoca ? montarCalendario(usados, pedido) : null), [usados, pedido, bocaABoca]);
  if (!cal) return <Aviso texto="Não deu para montar o calendário com esses dados. Ajuste o evento, o valor ou os canais." />;
  const nomes = Object.keys(cal.totalPorCanal);
  const maxCelula = Math.max(1, ...cal.semanas.flatMap(s => Object.values(s.porCanal)));
  const planilha = `data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${planilhaDoCalendario(cal, rotuloDoCanalDeGasto)}`)}`;
  const diferenca = (x: number) => { const d = Math.round(x - cal.comparacao.ingressos); return d === 0 ? "o mesmo" : `${d > 0 ? "+" : ""}${inteiro(d)} ${Math.abs(d) === 1 ? "ingresso" : "ingressos"}`; };
  const S = cal.semanas.length;
  const emCartaz = cal.semanas.filter(x => x.emCartaz).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3" style={{ borderColor: "rgba(114,89,181,.28)", background: "#FAF8FE" }}>
        <p className="text-[0.8125rem] text-black/55"><span className="text-[#282525]">Calendário de divulgação: {plano.evento}{plano.tipo === "sessao_unica" ? "" : `, ${plano.periodo.charAt(0).toLowerCase()}${plano.periodo.slice(1)}`}.</span> {plano.tipo === "sessao_unica"
          ? `Como dividir ${formatarMoeda(cal.totalCentavos)} em anúncios ${S === 1 ? "na semana da sessão" : `nas ${S} semanas até a sessão`}, para vender o máximo antes da data.`
          : `Como dividir ${formatarMoeda(cal.totalCentavos)} ${emCartaz === S ? `nas ${S} semanas em cartaz` : `nas ${S - emCartaz} ${S - emCartaz === 1 ? "semana" : "semanas"} antes da estreia e nas ${emCartaz} em cartaz`}, para vender o máximo até a última sessão.`}</p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onAjustar} className={SECUNDARIO} style={{ borderColor: BORDA }}>Ajustar</button>
          <a href={planilha} download={`calendario-${plano.diaDaSessao}.csv`} className={SECUNDARIO} style={{ borderColor: BORDA }}>Baixar planilha</a>
          <button type="button" onClick={onFechar} className={CANCELAR}>Fechar</button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-white" style={{ borderColor: BORDA }}>
        <div className="flex items-center justify-between px-4 pb-1 pt-3.5"><p className="text-[0.875rem] text-[#282525]">O calendário que o modelo aponta</p><SeloDePrecisao selo="razoavel" /></div>
        <table className="w-full min-w-[40rem] border-collapse">
          <thead><tr className="border-b" style={{ borderColor: BORDA }}><th className={`${CABECALHO} text-left`}>Semana</th>{nomes.map(c => <th key={c} className={`${CABECALHO} text-right`}>{rotuloDoCanalDeGasto(c)}</th>)}<th className={`${CABECALHO} text-right`}>Total da semana</th></tr></thead>
          <tbody className="divide-y divide-black/[.08]">
            {cal.semanas.map(s => (
              <tr key={s.inicio} className={plano.tipo !== "sessao_unica" && s.emCartaz ? "bg-[#FAF8FE]" : undefined}>
                <td className={CELULA}>Semana de {diaMes(s.inicio)}{plano.tipo === "sessao_unica" ? (s.daSessao ? " (a da sessão)" : "") : s.emCartaz && <span className="ml-2 rounded-xl border px-2 py-0.5 text-[0.625rem] text-[#7259B5]" style={{ borderColor: "rgba(114,89,181,.35)" }}>em cartaz</span>}</td>
                {nomes.map(c => {
                  const v = s.porCanal[c] ?? 0;
                  return <td key={c} className={`${CELULA} whitespace-nowrap text-right tabular-nums ${v === 0 ? "text-black/25" : ""}`}>{v === 0 ? "—" : formatarMoeda(v)}{v > 0 && <span aria-hidden="true" className="ml-2 inline-block h-1.5 rounded-full bg-[#7259B5]/55 align-middle" style={{ width: `${Math.max(4, (v / maxCelula) * 46)}px` }} />}</td>;
                })}
                <td className={`${CELULA} text-right tabular-nums`}>{formatarMoeda(s.totalCentavos)}</td>
              </tr>
            ))}
            <tr><td className={CELULA}>Total</td>{nomes.map(c => <td key={c} className={`${CELULA} text-right tabular-nums`}>{formatarMoeda(cal.totalPorCanal[c])}</td>)}<td className={`${CELULA} text-right tabular-nums`}>{formatarMoeda(cal.totalCentavos)}</td></tr>
          </tbody>
        </table>
      </div>
      {cal.sobraCentavos > 0 && <p className="rounded-xl border px-3 py-2 text-[0.75rem] text-black/60" style={{ borderColor: "rgba(176,122,20,.25)", background: "#FFFBF2" }}>{cal.parouNaLotacao
        ? `${formatarMoeda(cal.sobraCentavos)} ficaram de fora: faltam ${inteiro(plano.lugaresRestantes ?? 0)} lugares ${plano.tipo === "temporada" ? "nas sessões" : "nesta sessão"}, e com ${formatarMoeda(cal.totalCentavos)} os anúncios já venderiam isso. Parte dos lugares ainda vende sem anúncio, então dá para gastar até menos.`
        : `${formatarMoeda(cal.sobraCentavos)} ficaram de fora: acima disso, nestas semanas, os canais já rendem quase nada pelo que o modelo viu.`}</p>}
      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <div className="rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
          <div className="flex items-start justify-between gap-3"><p className="text-[0.875rem] text-[#282525]">O mesmo dinheiro, gasto de outros jeitos</p><SeloDePrecisao selo="razoavel" /></div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border px-3.5 py-3" style={{ borderColor: "rgba(114,89,181,.45)", background: "#FAF8FE" }}><p className="text-[0.78rem] text-[#282525]">Como o calendário aponta</p><p className="mt-1 text-[1.25rem] tabular-nums text-[#282525]">{inteiro(cal.comparacao.ingressos)}</p><p className="text-[0.6875rem] text-black/50">ingressos, entre {inteiro(cal.baixo)} e {inteiro(cal.alto)}</p></div>
            <div className="rounded-xl border px-3.5 py-3" style={{ borderColor: BORDA }}><p className="text-[0.78rem] text-[#282525]">Igual toda semana</p><p className="mt-1 text-[1.25rem] tabular-nums text-[#282525]">{inteiro(cal.comparacao.igual)}</p><p className="text-[0.6875rem] text-black/50">{diferenca(cal.comparacao.igual)}</p></div>
            <div className="rounded-xl border px-3.5 py-3" style={{ borderColor: BORDA }}><p className="text-[0.78rem] text-[#282525]">{S <= 2 ? "Tudo no fim" : "Tudo nas 2 últimas semanas"}</p><p className="mt-1 text-[1.25rem] tabular-nums text-[#282525]">{inteiro(cal.comparacao.noFim)}</p><p className="text-[0.6875rem] text-black/50">{diferenca(cal.comparacao.noFim)}</p></div>
          </div>
          <p className="mt-2.5 text-[0.75rem] leading-relaxed text-black/50">{plano.tipo === "sessao_unica" ? "Ingressos vendidos pelos anúncios até a sessão" : "Ingressos de todas as sessões, pelos anúncios, até a última"}, sem contar o que venderia de qualquer jeito. Deixar para o fim rende menos porque o efeito dos anúncios demora a aparecer e parte dele cai depois da data. Cada canal fica com o mesmo total nos três jeitos.</p>
        </div>
        <div className="rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
          <p className="text-[0.875rem] text-[#282525]">Por que assim</p>
          <div className="mt-2 space-y-1 text-[0.78rem] leading-relaxed text-[#282525]">
            {usados.map(c => <p key={c.canal}>{rotuloDoCanalDeGasto(c.canal)}: <span className="text-black/50">{porQueAssim(c, cal.semanas.map(s => s.porCanal[c.canal] ?? 0))}</span></p>)}
          </div>
          {bocaABoca && semBoca && cal.semanas.length > 1 && (
            <p className="mt-1 text-[0.78rem] leading-relaxed text-[#282525]">Quem comprou traz outros: <span className="text-black/50">na sua casa, cerca de {Math.round(bocaABoca * 100)}% das vendas vêm do boca a boca. Quem compra na primeira semana ainda tem tempo de contar para outras pessoas{cal.semanas[0].totalCentavos !== semBoca.semanas[0].totalCentavos ? `, então o calendário põe ${formatarMoeda(cal.semanas[0].totalCentavos)} nela, e não os ${formatarMoeda(semBoca.semanas[0].totalCentavos)} que poria sem isso` : ", e o calendário já começa forte por isso"}.</span></p>
          )}
          <p className="mt-2 text-[0.75rem] leading-relaxed text-black/50">O calendário deixa um pouco mais perto da data do que a conta pura do modelo manda: o anúncio pode render mais perto da sessão, e esse cuidado custa pouco se não for assim.</p>
          <p className="mt-1.5 text-[0.75rem] leading-relaxed text-black/50">{plano.tipo === "temporada" ? "Se as sessões lotarem antes, pare de gastar" : "Se a sessão lotar antes, pare de gastar"}: o calendário não sabe o que você vende fora dos anúncios.</p>
        </div>
      </div>
      <div className="rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
        <p className="text-[0.8125rem] text-[#282525]">Ingressos esperados por semana, pelos anúncios</p>
        <div className="mb-2 mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[0.6875rem] text-black/50">{nomes.map((c, i) => <span key={c} className="inline-flex items-center gap-1.5"><i aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: CORES[i % CORES.length] }} />{rotuloDoCanalDeGasto(c)}</span>)}</div>
        <GraficoDoCalendario cal={cal} canais={nomes} diaDaSessao={plano.diaDaSessao} periodo={plano.periodo} unica={plano.tipo === "sessao_unica"} />
      </div>
      <p className="max-w-4xl text-[0.75rem] leading-relaxed text-black/50">
        É o que o modelo aponta, não uma garantia: vem das curvas que ele estimou com as suas {semanasDoModelo} semanas de histórico e vale perto do que você já gastou por semana. A faixa costuma ser otimista.
        {cal.foraDaFaixa.length > 0 && ` Em algumas semanas, ${cal.foraDaFaixa.map(rotuloDoCanalDeGasto).join(" e ")} passa${cal.foraDaFaixa.length > 1 ? "m" : ""} do maior gasto semanal que você já testou: ali a previsão é menos firme.`}
      </p>
    </div>
  );
}

const EXEMPLO_DO_CALENDARIO = [{ semana: "27/10", meta: 65000, google: 15000 }, { semana: "10/11", meta: 25000, google: 15000 }, { semana: "01/12", meta: 0, google: 10000 }];

/** Antes de o modelo ter histórico para isso: o calendário com exemplo e a regra geral que já vale. */
export function PreviaDoCalendario({ motivo, acao, onAcao }: { motivo: string; acao?: string; onAcao?: () => void }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="relative rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
        <div className="absolute right-4 top-3.5"><SeloDePrecisao selo="exemplo" /></div>
        <div aria-hidden="true" className="opacity-50">
          <p className="text-[0.875rem] text-black/60">Calendário de divulgação do evento</p>
          <table className="mt-2 w-full border-collapse text-[0.75rem] text-[#282525]">
            <thead><tr className="text-[0.625rem] uppercase tracking-[.08em] text-black/40"><th className="py-1 text-left font-normal">Semana</th><th className="py-1 text-right font-normal">Meta Ads</th><th className="py-1 text-right font-normal">Google Ads</th></tr></thead>
            <tbody>{EXEMPLO_DO_CALENDARIO.map(l => <tr key={l.semana}><td className="py-1">{l.semana}</td><td className="py-1 text-right">{l.meta ? formatarMoeda(l.meta) : "—"}</td><td className="py-1 text-right">{formatarMoeda(l.google)}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="mt-2.5 text-[0.75rem] leading-relaxed text-black/50">{motivo}{acao && onAcao && <> <button type="button" onClick={onAcao} className="rounded-xl text-[#7259B5] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">{acao}</button></>}</p>
      </div>
      <div className="rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
        <div className="flex items-start justify-between gap-3"><p className="text-[0.875rem] text-[#282525]">O que já vale para qualquer evento</p><span className="inline-flex shrink-0 items-center rounded-xl border px-2 py-0.5 text-[0.625rem]" style={{ color: "#B07A14", borderColor: "rgba(176,122,20,.4)" }}>regra geral</span></div>
        <div className="mt-1.5 space-y-1.5 text-[0.75rem] leading-relaxed text-black/50">
          <p>O anúncio continua vendendo nas semanas seguintes; o que você paga na semana da sessão tem pouco tempo para render.</p>
          <p>Deixar quase tudo para o fim costuma vender menos que espalhar o mesmo valor pelas semanas antes.</p>
          <p>Não é medido com os seus dados: é como os anúncios costumam se comportar. O quanto vale para você, só o modelo diz.</p>
        </div>
      </div>
    </div>
  );
}

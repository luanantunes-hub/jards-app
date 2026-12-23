"use client";

import { MIN_PARTE_EM_COMUM } from "@/lib/ticketeria/publico-em-comum";
import { useCallback, useEffect, useState } from "react";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { SeloDePrecisao } from "@/components/ticketeria/PainelView";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";
import { DIAS_DA_CURVA, MIN_VENDIDO_DO_PARECIDO, type Candidato, type PrevisaoPorComparacao } from "@/lib/ticketeria/ritmo-comparado";
import type { RitmoDoEvento } from "@/lib/ticketeria/modelo-painel";

// O ritmo de venda comparado com eventos parecidos (a lotação prevista), na aba Modelo: a previsão com faixa, o gráfico das vendas acumuladas contra a faixa dos parecidos, a tabela dos eventos usados e,
// sem parecido, a expectativa do próprio produtor. Não é MMM. Só desenho: os dados e as ações chegam por props. A escolha dos parecidos e a expectativa ficam NESTE navegador (conveniência de quem usa).

const BORDA = "rgba(13,13,13,.08)";
const ROXO = "#7259B5";
const numero = (n: number) => Math.round(n).toLocaleString("pt-BR");
// `relative`: o texto `sr-only` do cabeçalho (posicionado de forma absoluta) fica dentro da célula; solto, contava como parte da página e criava um segundo scroll, com espaço em branco, em listas compridas.
const CABECALHO = "relative px-4 py-2.5 text-left text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/35";
const CELULA = "px-4 py-2.5 text-[0.8125rem] text-[#282525]";
const BOTAO = "rounded-xl border bg-white px-3.5 py-2 text-[0.75rem] font-normal text-[#282525] transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";

// ─── O que fica neste navegador ─────────────────────────────────────────────

const ler = <T,>(chave: string, padrao: T): T => { try { const v = window.localStorage.getItem(chave); return v ? (JSON.parse(v) as T) : padrao; } catch { return padrao; } };
const gravar = (chave: string, valor: unknown | null) => { try { if (valor === null) window.localStorage.removeItem(chave); else window.localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* sem armazenamento: vale só nesta tela */ } };

/** Guarda a expectativa de uma sessão que ainda não está na tela (pedido do chat, com a aba Modelo fechada). */
export const guardarExpectativa = (lojaId: string, sessaoId: string, valor: number) => gravar(`ticketeria:expectativa:${lojaId}:${sessaoId}`, valor);

/** A escolha dos eventos parecidos e a expectativa de venda de uma sessão, guardadas só neste navegador (não vão ao servidor). */
export function useEscolhasDoRitmo(lojaId: string | null, sessaoId: string | null) {
  const chaveEscolhas = lojaId && sessaoId ? `ticketeria:parecidos:${lojaId}:${sessaoId}` : null;
  const chaveExpectativa = lojaId && sessaoId ? `ticketeria:expectativa:${lojaId}:${sessaoId}` : null;
  const [escolhas, setEscolhas] = useState<Record<string, boolean>>({});
  const [expectativa, setExpectativa] = useState<number | null>(null);
  useEffect(() => {
    queueMicrotask(() => {
      setEscolhas(chaveEscolhas ? ler<Record<string, boolean>>(chaveEscolhas, {}) : {});
      setExpectativa(chaveExpectativa ? ler<number | null>(chaveExpectativa, null) : null);
    });
  }, [chaveEscolhas, chaveExpectativa]);
  const salvarEscolhas = useCallback((novas: Record<string, boolean>) => { setEscolhas(novas); if (chaveEscolhas) gravar(chaveEscolhas, novas); }, [chaveEscolhas]);
  const salvarExpectativa = useCallback((valor: number | null) => { setExpectativa(valor); if (chaveExpectativa) gravar(chaveExpectativa, valor); }, [chaveExpectativa]);
  return { escolhas, salvarEscolhas, expectativa, salvarExpectativa };
}

// ─── A previsão por comparação ──────────────────────────────────────────────

function Grafico({ ritmo, previsao }: { ritmo: RitmoDoEvento; previsao: PrevisaoPorComparacao }) {
  const comparacao = ritmo.comparacao;
  const W = 640, H = 300, pl = 40, pb = 30, pt = 10;
  const X = (d: number) => pl + ((DIAS_DA_CURVA - d) / DIAS_DA_CURVA) * (W - pl - 14);
  const Y = (v: number) => H - pb - (Math.min(100, v) / 100) * (H - pb - pt);
  const faixa = previsao.faixa;
  const banda = [...faixa.map(f => `${X(f.d).toFixed(1)},${Y(f.max * 100).toFixed(1)}`), ...[...faixa].reverse().map(f => `${X(f.d).toFixed(1)},${Y(f.min * 100).toFixed(1)}`)].join(" ");
  const linha = comparacao ? Array.from({ length: DIAS_DA_CURVA - ritmo.diasAteASessao + 1 }, (_, i) => DIAS_DA_CURVA - i).map(d => `${X(d).toFixed(1)},${Y(((comparacao.acumulado[d] ?? 0) / ritmo.lugares) * 100).toFixed(1)}`).join(" ") : "";
  const hoje = ritmo.lugares > 0 ? (ritmo.vendidos / ritmo.lugares) * 100 : 0;
  const barra = previsao.baixo !== null && previsao.alto !== null ? { de: Y((previsao.alto / ritmo.lugares) * 100), ate: Y((previsao.baixo / ritmo.lugares) * 100) } : null;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[640px]" role="img" aria-label="Vendas acumuladas deste evento contra a faixa dos eventos parecidos">
      {[0, 25, 50, 75, 100].map(v => <g key={v}><line x1={pl} x2={W - 14} y1={Y(v)} y2={Y(v)} stroke="rgba(13,13,13,.07)" /><text x={4} y={Y(v) + 4} fontSize="10" fill="rgba(13,13,13,.4)">{v}%</text></g>)}
      <polygon points={banda} fill="#EFECF6" />
      <line x1={X(ritmo.diasAteASessao)} x2={X(ritmo.diasAteASessao)} y1={pt} y2={H - pb} stroke="rgba(13,13,13,.25)" strokeDasharray="3 3" />
      <polyline fill="none" stroke={ROXO} strokeWidth="2.6" points={linha} />
      <circle cx={X(ritmo.diasAteASessao)} cy={Y(hoje)} r="5" fill="#fff" stroke={ROXO} strokeWidth="2.4" />
      {barra ? <rect x={X(0) - 9} y={barra.de} width="12" height={Math.max(3, barra.ate - barra.de)} rx="3" fill={ROXO} opacity=".28" /> : <circle cx={X(0) - 3} cy={Y((previsao.ingressos / ritmo.lugares) * 100)} r="4" fill={ROXO} opacity=".35" />}
      {[60, 45, 30, 15, 0].map(d => <text key={d} x={X(d)} y={H - 10} fontSize="10" fill="rgba(13,13,13,.4)" textAnchor="middle">{d} d</text>)}
      <text x={X(ritmo.diasAteASessao) + 8} y={Y(hoje) + 18} fontSize="11" fill={ROXO}>hoje, a {ritmo.diasAteASessao} {ritmo.diasAteASessao === 1 ? "dia" : "dias"}: {Math.round(hoje)}%</text>
    </svg>
  );
}

/** Os eventos com que este pode ser comparado: a sugestão já vem marcada (pelo público, ou pelo local, preço e quanto vendeu), e a pessoa sabe o que o Jards não sabe. */
function EventosParecidos({ ritmo, candidatos, porPublico, onEscolher, onVoltarASugestao }: { ritmo: RitmoDoEvento; candidatos: Candidato[]; porPublico: boolean; onEscolher?: (id: string, usado: boolean) => void; onVoltarASugestao?: () => void }) {
  const pontoDe = (c: Candidato["curva"]) => (c.lugares > 0 ? Math.round(((c.acumulado[Math.min(DIAS_DA_CURVA, ritmo.diasAteASessao)] ?? 0) / c.lugares) * 100) : 0);
  const fimDe = (c: Candidato["curva"]) => (c.lugares > 0 ? Math.round(((c.acumulado[0] ?? 0) / c.lugares) * 100) : 0);
  return (
    <div className="space-y-2.5">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h3 className="text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">Marque os eventos que se parecem com este</h3>
        {onVoltarASugestao && <button type="button" onClick={onVoltarASugestao} className={BOTAO} style={{ borderColor: BORDA }}>Voltar à sugestão</button>}
      </div>
      <div className="overflow-x-auto rounded-xl border bg-white" style={{ borderColor: BORDA }}>
        <table className="w-full min-w-[40rem] border-collapse">
          <thead><tr className="border-b" style={{ borderColor: BORDA }}><th className={CABECALHO}>Evento</th><th className={CABECALHO}>Quando</th>{porPublico ? <th className={`${CABECALHO} text-right`}>Público em comum</th> : <><th className={CABECALHO}>Onde</th><th className={`${CABECALHO} text-right`}>Preço médio</th></>}<th className={`${CABECALHO} text-right`}>Vendido a {ritmo.diasAteASessao} dias</th><th className={`${CABECALHO} text-right`}>Vendido no fim</th></tr></thead>
          <tbody className="divide-y divide-black/[.08]">
            {candidatos.map(c => (
              <tr key={c.curva.id} className={c.usado ? "" : "text-black/35"}>
                <td className={`${CELULA} ${c.usado ? "" : "!text-black/35"}`}><label className={`inline-flex items-center gap-2 py-1 ${onEscolher ? "cursor-pointer" : ""}`}><input type="checkbox" checked={c.usado} disabled={!onEscolher} onChange={e => onEscolher?.(c.curva.id, e.target.checked)} aria-label={`Comparar com ${c.curva.nome}`} className="size-4 flex-none accent-[#7259B5]" /><span>{c.curva.nome}</span></label>{c.curva.mesmoArtista && <span className="ml-2 rounded-xl border px-2 py-0.5 text-[0.625rem] text-[#7259B5]" style={{ borderColor: "rgba(114,89,181,.35)" }}>mesmo artista</span>}{!c.veredito.parecido && <span className="ml-2 text-[0.6875rem]">({c.veredito.motivo})</span>}</td>
                <td className={`${CELULA} ${c.usado ? "" : "!text-black/35"}`}>{c.curva.quando}</td>
                {porPublico
                  ? <td className={`${CELULA} text-right tabular-nums ${c.usado ? "" : "!text-black/35"}`}>{typeof c.curva.publicoEmComum === "number" ? `${Math.round(c.curva.publicoEmComum * 100)}%` : "—"}{typeof c.curva.publicoEmComum === "number" && c.curva.publicoEmComum > 0 && <span aria-hidden="true" className="ml-2 inline-block h-1.5 rounded-full bg-[#7259B5]/60 align-middle" style={{ width: `${Math.min(60, c.curva.publicoEmComum * 120)}px` }} />}</td>
                  : <><td className={`${CELULA} ${c.usado ? "" : "!text-black/35"}`}>{c.curva.local}</td>
                    <td className={`${CELULA} text-right tabular-nums ${c.usado ? "" : "!text-black/35"}`}>{c.curva.precoMedioCentavos > 0 ? formatarMoeda(c.curva.precoMedioCentavos) : "—"}</td></>}
                <td className={`${CELULA} text-right tabular-nums ${c.usado ? "" : "!text-black/35"}`}>{c.usado ? `${pontoDe(c.curva)}%` : "—"}</td>
                <td className={`${CELULA} text-right tabular-nums ${c.usado ? "" : "!text-black/35"}`}>{c.usado ? `${fimDe(c.curva)}%` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** A previsão da lotação por comparação com eventos parecidos: a frase com a faixa e o selo, o gráfico e a tabela dos eventos, em que marcar ou desmarcar um refaz a conta na hora. */
export function RitmoComparado({ ritmo, previsao, candidatos, onEscolher, onVoltarASugestao, porPublico = false }: { ritmo: RitmoDoEvento; previsao: PrevisaoPorComparacao; candidatos: Candidato[]; onEscolher?: (id: string, usado: boolean) => void; /** Só quando a pessoa já mudou a escolha. */ onVoltarASugestao?: () => void; /** Parecido escolhido pelo público em comum (o evento tem compradores suficientes). */ porPublico?: boolean }) {
  const hojePct = ritmo.lugares > 0 ? (ritmo.vendidos / ritmo.lugares) * 100 : 0;
  const { min, max } = previsao.noMesmoPonto;
  const posicao = hojePct / 100 < min ? "abaixo do que eles tinham" : hojePct / 100 > max ? "acima do que eles tinham" : "dentro do que eles tinham";
  return (
    <section className="space-y-3.5" aria-label="O ritmo comparado com eventos parecidos">
      <div className="rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
        <div className="flex items-start justify-between gap-3">
          <p className="text-[0.875rem] text-[#282525]">{previsao.baixo !== null && previsao.alto !== null ? `No ritmo dos eventos parecidos, você chega a ${numero(previsao.baixo)} a ${numero(previsao.alto)} ingressos` : `No ritmo do evento parecido, você chega a cerca de ${numero(previsao.ingressos)} ingressos`}</p>
          <SeloDePrecisao selo={previsao.selo} />
        </div>
        <p className="mt-1.5 max-w-3xl text-[0.75rem] leading-relaxed text-black/50">
          {previsao.baixo !== null && previsao.alto !== null ? `É ${Math.round((previsao.baixo / ritmo.lugares) * 100)}% a ${Math.round((previsao.alto / ritmo.lugares) * 100)}% dos ${numero(ritmo.lugares)} lugares. ` : "Só há um evento parecido: sem faixa, é uma estimativa solta. "}
          Hoje você está em {Math.round(hojePct)}% da lotação a {ritmo.diasAteASessao} {ritmo.diasAteASessao === 1 ? "dia" : "dias"} da sessão, {posicao} no mesmo ponto ({Math.round(min * 100)}% a {Math.round(max * 100)}%). A conta: o que cada evento parecido vendeu no fim, ajustado pela diferença de hoje.
        </p>
      </div>
      <div className="rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
        <p className="text-[0.8125rem] text-[#282525]">Vendas acumuladas até a sessão</p>
        <p className="mb-2 mt-0.5 text-[0.75rem] text-black/45">Roxo: este evento. Cinza: a faixa dos eventos parecidos. A barra roxa clara no fim é onde a conta termina.</p>
        <Grafico ritmo={ritmo} previsao={previsao} />
      </div>
      <EventosParecidos ritmo={ritmo} candidatos={candidatos} porPublico={porPublico} onEscolher={onEscolher} onVoltarASugestao={onVoltarASugestao} />
      {porPublico && <p className="max-w-3xl text-[0.75rem] leading-relaxed text-black/45">Público em comum: de quem comprou este evento, a parte que também comprou aquele. Entra quem divide {Math.round(MIN_PARTE_EM_COMUM * 100)}% ou mais e vendeu pelo menos {Math.round(MIN_VENDIDO_DO_PARECIDO * 100)}% da lotação. O Jards não usa rótulo de gênero (comédia, rock, infantil): o que é parecido vem do seu público.</p>}
      <p className="max-w-3xl text-[0.75rem] leading-relaxed text-black/45" hidden={porPublico}>Parecido quer dizer mesmo local, preço na mesma faixa e que vendeu pelo menos {Math.round(MIN_VENDIDO_DO_PARECIDO * 100)}% da lotação. A faixa estreita com mais eventos. É uma comparação, não uma garantia: um grande nome ou uma final muda tudo, e o Jards não sabe disso.</p>
    </section>
  );
}

// ─── Sem evento parecido ────────────────────────────────────────────────────

/** Sem parecido: o que é medido (já está nos outros blocos), por que não há comparação e a expectativa do próprio produtor, que vira o ponto de partida. */
export function SemParecido({ ritmo, temHistorico, expectativa, candidatos = [], porPublico = false, onExpectativa, onImportar, onEscolher, onVoltarASugestao }: {
  ritmo: RitmoDoEvento; temHistorico: boolean; expectativa: number | null; /** Os eventos anteriores, para marcar à mão um parecido. */ candidatos?: Candidato[]; porPublico?: boolean;
  onExpectativa?: (valor: number | null) => void; onImportar?: () => void; onEscolher?: (id: string, usado: boolean) => void; onVoltarASugestao?: () => void;
}) {
  const [erro, setErro] = useState<string | null>(null);
  function dizer(v: string) {
    const n = Number(v.replace(/\./g, "").replace(",", "."));
    if (v.trim() === "") { setErro(null); return onExpectativa?.(null); }
    if (!Number.isInteger(n) || n < 1 || (ritmo.lugares > 0 && n > ritmo.lugares)) return setErro(ritmo.lugares > 0 ? `Digite um número de ingressos entre 1 e ${numero(ritmo.lugares)}.` : "Digite um número de ingressos.");
    setErro(null); onExpectativa?.(n);
  }
  const partesDaCasa = ritmo.lugares > 0 ? [0.5, 0.7, 0.85, 1].map(f => Math.max(1, Math.round(ritmo.lugares * f))) : [];
  const passaDoPalpite = expectativa !== null && ritmo.projecao > expectativa;
  return (
    <section className="space-y-3.5" aria-label="Sem evento parecido">
      <div className="grid gap-3.5 md:grid-cols-2">
        <div className="rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
          <div className="flex items-start justify-between gap-3"><p className="text-[0.875rem] text-[#282525]">Sem evento parecido, sem previsão por comparação</p><SeloDePrecisao selo="medido" /></div>
          <p className="mt-1.5 text-[0.75rem] leading-relaxed text-black/50">{temHistorico ? "Os seus eventos anteriores são de outro local, de outro preço ou venderam pouco." : "Este é o seu primeiro evento com venda."} Em vez de inventar um número, o Jards mostra o que já aconteceu: {numero(ritmo.vendidos)}{ritmo.lugares > 0 ? ` de ${numero(ritmo.lugares)}` : ""} ingressos{ritmo.porcento !== null ? ` (${ritmo.porcento}%)` : ""} a {ritmo.diasAteASessao} {ritmo.diasAteASessao === 1 ? "dia" : "dias"} da sessão. A conta simples dos últimos 7 dias está no bloco ao lado.</p>
        </div>
        <div className="rounded-xl border px-5 py-4" style={{ borderColor: "rgba(114,89,181,.28)", background: "#FAF8FE" }}>
          <div className="flex items-start justify-between gap-3"><p className="text-[0.875rem] text-[#282525]">Quanto você espera vender?</p><span className="inline-flex shrink-0 rounded-xl border px-2 py-0.5 text-[0.625rem]" style={{ borderColor: "rgba(176,122,20,.4)", color: "#B07A14" }}>sua expectativa</span></div>
          <FraseComLacunas className="mt-2 text-[1.0625rem]" travada={!onExpectativa} aoMudar={(_, v) => dizer(v)} partes={["Espero vender ", {
            chave: "expectativa", rotulo: "Ingressos esperados", valor: expectativa === null ? "" : String(expectativa), vazio: "quantos ingressos", opcional: true, campo: { tipo: "numero", exemplo: "140", max: 7 },
            opcoes: [...partesDaCasa.map((n, i) => ({ value: String(n), label: `${numero(n)}, ${["metade da casa", "70% da casa", "85% da casa", "casa cheia"][i]}` })), ...(expectativa !== null ? [{ value: "", label: "não sei dizer" }] : [])],
          }, expectativa === null ? "." : ` ingressos${ritmo.lugares > 0 ? ` (${Math.round((expectativa / ritmo.lugares) * 100)}% da lotação)` : ""}.`]} />
          {erro && <p role="alert" className="mt-1.5 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
          <p className="mt-1.5 text-[0.75rem] leading-relaxed text-black/50">{expectativa === null
            ? "Se você tem uma ideia, ela vira o ponto de partida, e os primeiros dias de venda a corrigem. É opcional e fica neste navegador."
            : `Você já vendeu ${numero(ritmo.vendidos)} dos ${numero(expectativa)} que espera${passaDoPalpite ? ": com o ritmo de hoje, o evento passa do seu palpite." : ritmo.projecao < expectativa ? `: com o ritmo de hoje chega a cerca de ${numero(ritmo.projecao)}, abaixo do palpite.` : "."}`}</p>
        </div>
      </div>
      {candidatos.length > 0 && onEscolher && <EventosParecidos ritmo={ritmo} candidatos={candidatos} porPublico={porPublico} onEscolher={onEscolher} onVoltarASugestao={onVoltarASugestao} />}
      <p className="max-w-3xl text-[0.75rem] leading-relaxed text-black/45">Depois da sessão, este evento passa a valer como parecido para os próximos no mesmo local, na mesma faixa de preço.{" "}{onImportar && <>Se você já vendeu aqui antes e ainda não importou, <button type="button" onClick={onImportar} className="rounded-xl text-[#7259B5] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">importar as vendas anteriores</button> traz esse histórico agora.</>} Não ter evento parecido é um fato, não uma falha: a final de um campeonato não se parece com uma rodada comum.</p>
    </section>
  );
}

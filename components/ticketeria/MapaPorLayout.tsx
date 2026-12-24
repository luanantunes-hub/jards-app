"use client";

import { useState } from "react";
import { calcularLayout, rotuloDoGrupo, type Layout } from "@/lib/ticketeria/mapa-layout";
import type { EstadoDoAssento } from "@/lib/ticketeria/mapa";
import type { AreaNoDesenho } from "@/lib/ticketeria/mapa-sala";
import { SELO_DO_TIPO, TIPO_CURTO, TIPO_EM_TEXTO, type TipoDeLugar } from "@/lib/ticketeria/mapa-acessibilidade";

// O mapa de assentos desenhado pelo motor de layout (lib/ticketeria/mapa-layout.ts): um SVG que se ajusta à largura, com cada lugar na posição que o motor calculou.
// Só desenho: o estado de cada lugar e o que acontece ao tocar chegam por props. Serve à compra e ao bloqueio de lugares; quem monta a sala usa outro, o MapaDeMontar.

/** A chave de um lugar no mapa de estados: setor (ou vazio), fileira e número. */
export const chaveDoLugar = (setor: string | null, fileira: string, numero: number) => `${setor ?? ""}|${fileira}|${numero}`;

const PASSO = 28; // pixels de um passo (distância entre dois lugares) no tamanho natural
const LADO = 0.84; // o lado do lugar, em passos
const COM_NUMERO_ATE = 400; // acima disso o número do lugar não cabe e sai do desenho

/** O enquadramento do desenho (o que o SVG mostra), em passos. */
type Quadro = { x0: number; y0: number; largura: number; altura: number };

/** A planta de fundo (M4): a imagem por baixo do desenho, no lugar e tamanho dados (em lugares), com a opacidade de 10 a 100. */
export type FundoNoDesenho = { url: string; x: number; y: number; largura: number; altura: number; opacidade: number };

export function MapaPorLayout({ layout, estados, tipos, modo, onAlternar, rotuloDoMapa = "Mapa de lugares", ampliado = false, cores, contexto, rotulos, fundo, areas }: {
  layout: Layout;
  /** O estado de cada lugar, pela `chaveDoLugar`; o que não está aqui é livre. */
  estados?: ReadonlyMap<string, EstadoDoAssento>;
  /** O tipo de cada lugar, pela `chaveDoLugar`; o que não está aqui é comum. Os lugares de acessibilidade levam um selo com letra e são ditos pelo leitor de tela (Decreto 9.404/2018, art. 23-B). */
  tipos?: ReadonlyMap<string, TipoDeLugar>;
  modo: "comprador" | "produtor";
  onAlternar?: (lugar: { setor: string | null; fileira: string; numero: number }) => void;
  rotuloDoMapa?: string;
  /** Lugares maiores, com rolagem para o lado; sem isso o mapa se ajusta à largura da tela. */
  ampliado?: boolean;
  /** O mapa da sala: a cor de cada setor (pelo id que os blocos levam em `setor`). Sem ela, o desenho é o de sempre. */
  cores?: ReadonlyMap<string, string>;
  /** Setores só para situar a pessoa (o resto da sala): tingidos e sem resposta ao toque, nem para o leitor de tela. */
  contexto?: ReadonlySet<string>;
  /** O nome de cada setor, escrito em cima dele no desenho. */
  rotulos?: ReadonlyMap<string, string>;
  /** A planta de fundo, por baixo de tudo. O enquadramento passa a incluí-la. */
  fundo?: FundoNoDesenho;
  /** As áreas em pé (pista): retângulos coloridos com nome e capacidade, entre os setores. Os setores de `contexto` ficam tingidos e sem resposta ao toque. */
  areas?: readonly AreaNoDesenho[];
}) {
  const { lugares, caixa, grupos } = calcularLayout(layout);
  const folga = 0.8;
  const dosLugares: Quadro = { x0: caixa.x0 - folga, y0: caixa.y0 - folga, largura: caixa.x1 - caixa.x0 + 2 * folga, altura: caixa.y1 - caixa.y0 + 2 * folga };
  // Com planta de fundo, o enquadramento é a união do desenho com ela.
  // Sem nenhum lugar (só áreas em pé), a caixa dos lugares não traz o palco: ele entra aqui.
  const palcoSozinho = layout.palco && lugares.length === 0 ? [{ x: layout.palco.x - layout.palco.largura / 2 - folga, y: layout.palco.y - layout.palco.altura / 2 - folga, largura: layout.palco.largura + 2 * folga, altura: layout.palco.altura + 2 * folga }] : [];
  const retangulos = [...palcoSozinho, ...(fundo ? [{ x: fundo.x, y: fundo.y, largura: fundo.largura, altura: fundo.altura }] : []), ...(areas ?? []).map(a => ({ x: a.x - folga, y: a.y - folga, largura: a.largura + 2 * folga, altura: a.altura + 2 * folga }))];
  const q: Quadro = retangulos.length === 0 ? dosLugares : (() => {
    const todos = [...(lugares.length > 0 ? [{ x: dosLugares.x0, y: dosLugares.y0, largura: dosLugares.largura, altura: dosLugares.altura }] : []), ...retangulos];
    const x0 = Math.min(...todos.map(r => r.x)), y0 = Math.min(...todos.map(r => r.y)), x1 = Math.max(...todos.map(r => r.x + r.largura)), y1 = Math.max(...todos.map(r => r.y + r.altura));
    return { x0, y0, largura: x1 - x0, altura: y1 - y0 };
  })();
  // Quem navega pelo teclado precisa ver onde está: o anel do navegador, dentro de um SVG, sai em unidades do desenho (enorme), então cada lugar desenha o próprio foco.
  const [focado, setFocado] = useState<string | null>(null);
  const comNumero = lugares.length <= COM_NUMERO_ATE;
  const p = layout.palco;
  const nomesNoDesenho = (() => {
    if (!rotulos || rotulos.size === 0) return [];
    const caixas = new Map<string, { x0: number; x1: number; y0: number }>();
    for (const l of lugares) {
      if (!l.setor || !rotulos.has(l.setor)) continue;
      const c = caixas.get(l.setor);
      if (!c) caixas.set(l.setor, { x0: l.x, x1: l.x, y0: l.y });
      else { c.x0 = Math.min(c.x0, l.x); c.x1 = Math.max(c.x1, l.x); c.y0 = Math.min(c.y0, l.y); }
    }
    return [...caixas].map(([setor, c]) => ({ setor, nome: rotulos.get(setor) ?? "", x: (c.x0 + c.x1) / 2, y: c.y0 - 0.95 }));
  })();

  return (
    <div className={ampliado ? "overflow-x-auto pb-1" : ""}>
    <svg
      viewBox={`${q.x0} ${q.y0} ${q.largura} ${q.altura}`} width={ampliado ? q.largura * PASSO * 1.35 : "100%"}
      style={{ maxWidth: ampliado ? undefined : q.largura * PASSO, height: "auto" }} role="group" aria-label={rotuloDoMapa} className="mx-auto block"
    >
      {fundo && (
        <image href={fundo.url} x={fundo.x} y={fundo.y} width={fundo.largura} height={fundo.altura} preserveAspectRatio="none" opacity={fundo.opacidade / 100} pointerEvents="none" aria-hidden="true" />
      )}
      {p && (
        <g aria-hidden="true">
          <rect x={p.x - p.largura / 2} y={p.y - p.altura / 2} width={p.largura} height={p.altura} rx={0.5} fill="rgba(0,0,0,.04)" stroke="rgba(0,0,0,.15)" strokeWidth={0.06} />
          <text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize={0.62} letterSpacing={0.18} fill="rgba(0,0,0,.45)">{p.rotulo.toUpperCase()}</text>
        </g>
      )}
      {areas?.map(a => {
        const soContexto = !!contexto?.has(a.setor);
        return (
          <g key={`area-${a.setor}`} role="img" aria-label={`${a.nome}, ${a.detalhe}`} pointerEvents="none">
            <rect x={a.x} y={a.y} width={a.largura} height={a.altura} rx={0.8} fill={`${a.cor}${soContexto ? "2E" : "22"}`} stroke={a.cor} strokeWidth={0.1} strokeDasharray={soContexto ? undefined : "0.5 0.3"} />
            <text x={a.x + a.largura / 2} y={a.y + a.altura / 2 - 0.7} textAnchor="middle" dominantBaseline="central" fontSize={1.1} fontWeight={600} fill={a.cor} pointerEvents="none" aria-hidden="true">{a.nome}</text>
            <text x={a.x + a.largura / 2} y={a.y + a.altura / 2 + 0.7} textAnchor="middle" dominantBaseline="central" fontSize={0.75} fill={a.cor} opacity={0.85} pointerEvents="none" aria-hidden="true">{a.detalhe}</text>
          </g>
        );
      })}
      {grupos.map(g => {
        // Mesa (disco com as cadeiras em volta) ou camarote (caixa com os lugares dentro). Ao comprar, tocar num grupo que vende inteiro o escolhe todo.
        const cor = g.setor ? cores?.get(g.setor) : undefined;
        const soContexto = !!g.setor && !!contexto?.has(g.setor);
        const traco = cor ?? "rgba(0,0,0,.2)";
        const preenche = cor ? `${cor}${soContexto ? "26" : "10"}` : "rgba(0,0,0,.035)";
        const primeiro = lugares.find(l => l.bloco === g.bloco);
        const aoTocarNoGrupo = modo === "comprador" && !soContexto && g.inteiro && primeiro ? () => onAlternar?.({ setor: primeiro.setor, fileira: primeiro.fileira, numero: primeiro.numero }) : undefined;
        return (
          <g key={`grupo-${g.bloco}`} aria-hidden="true" onClick={aoTocarNoGrupo} pointerEvents={aoTocarNoGrupo ? undefined : "none"} style={{ cursor: aoTocarNoGrupo ? "pointer" : undefined }}>
            {g.forma === "mesa"
              ? <circle cx={g.x} cy={g.y} r={Math.max(0.5, g.raio - 0.75)} fill={preenche} stroke={traco} strokeWidth={0.07} />
              : <rect x={g.x - g.largura / 2} y={g.y - g.altura / 2} width={g.largura} height={g.altura} rx={0.5} fill={preenche} stroke={traco} strokeWidth={0.07} strokeDasharray={g.inteiro ? undefined : "0.3 0.2"} transform={`rotate(${g.angulo} ${g.x} ${g.y})`} />}
            <text x={g.x} y={g.forma === "mesa" ? g.y : g.y - g.altura / 2 - 0.45} textAnchor="middle" dominantBaseline="central" fontSize={0.5} fontWeight={600} fill={cor ?? "rgba(0,0,0,.55)"} pointerEvents="none"><title>{rotuloDoGrupo(g.nome, g.forma)}</title>{g.nome}</text>
          </g>
        );
      })}
      {nomesNoDesenho.map(n => (
        <text key={n.setor} x={n.x} y={n.y} textAnchor="middle" dominantBaseline="central" fontSize={0.7} fontWeight={600} letterSpacing={0.05} fill={cores?.get(n.setor) ?? "rgba(0,0,0,.55)"} opacity={contexto?.has(n.setor) ? 0.7 : 1} pointerEvents="none" aria-hidden="true">{n.nome}</text>
      ))}
      {lugares.map(l => {
        const estado = estados?.get(chaveDoLugar(l.setor, l.fileira, l.numero)) ?? "livre";
        const tipo = tipos?.get(chaveDoLugar(l.setor, l.fileira, l.numero)) ?? "comum";
        const selo = tipo === "comum" ? null : SELO_DO_TIPO[tipo];
        const nome = `Fileira ${l.fileira}, lugar ${l.numero}${tipo === "comum" ? "" : `, ${TIPO_CURTO[tipo]}`}`;
        const cor = l.setor ? cores?.get(l.setor) : undefined;
        const soContexto = !!l.setor && !!contexto?.has(l.setor);
        if (soContexto) {
          return (
            <g key={`${l.bloco}|${l.fileira}|${l.numero}`} aria-hidden="true" pointerEvents="none">
              <rect x={l.x - LADO / 2} y={l.y - LADO / 2} width={LADO} height={LADO} rx={0.2} fill={cor ? `${cor}38` : "rgba(0,0,0,.08)"} />
            </g>
          );
        }
        const desligado = estado === "ocupado" || (modo === "comprador" && (estado === "bloqueado" || estado === "reservado"));
        const preenchimento = estado === "selecionado" ? "#282525" : estado === "ocupado" ? "rgba(0,0,0,.09)" : estado === "bloqueado" ? "rgba(0,0,0,.05)" : estado === "reservado" ? "rgba(29,78,216,.07)" : cor ? `${cor}14` : "#fff";
        const borda = estado === "selecionado" || estado === "ocupado" ? "none" : estado === "reservado" ? "rgba(29,78,216,.5)" : cor ?? "rgba(0,0,0,.3)";
        const texto = estado === "selecionado" ? "#fff" : estado === "ocupado" ? "rgba(0,0,0,.25)" : estado === "reservado" ? "rgba(29,78,216,.6)" : "#282525";
        const aoTocar = () => onAlternar?.({ setor: l.setor, fileira: l.fileira, numero: l.numero });
        const rotulo = `${nome}, ${estado === "selecionado" ? "escolhido" : estado === "ocupado" ? "ocupado" : estado === "bloqueado" ? "bloqueado" : estado === "reservado" ? "reservado" : "livre"}`;
        return (
          <g
            key={`${l.bloco}|${l.fileira}|${l.numero}`}
            data-bloco={l.bloco}
            role="button"
            tabIndex={desligado ? -1 : 0}
            aria-label={rotulo}
            aria-pressed={estado === "selecionado" || estado === "bloqueado"}
            aria-disabled={desligado || undefined}
            onClick={desligado ? undefined : aoTocar}
            onKeyDown={desligado ? undefined : e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); aoTocar(); } }}
            onFocus={e => { if (e.currentTarget.matches(":focus-visible")) setFocado(`${l.bloco}|${l.fileira}|${l.numero}`); }} onBlur={() => setFocado(null)}
            style={{ cursor: desligado ? "not-allowed" : "pointer", outline: "none" }}
          >
            {focado === `${l.bloco}|${l.fileira}|${l.numero}` && <rect x={l.x - LADO / 2 - 0.12} y={l.y - LADO / 2 - 0.12} width={LADO + 0.24} height={LADO + 0.24} rx={0.3} fill="none" stroke="#6450D2" strokeWidth={0.14} pointerEvents="none" />}
            <rect x={l.x - LADO / 2} y={l.y - LADO / 2} width={LADO} height={LADO} rx={0.2} fill={preenchimento} stroke={borda} strokeWidth={0.05} strokeDasharray={estado === "bloqueado" || estado === "reservado" ? "0.18 0.12" : undefined} />
            {comNumero && <text x={l.x} y={l.y} textAnchor="middle" dominantBaseline="central" fontSize={0.4} fill={texto} pointerEvents="none">{l.numero}</text>}
            {selo && (
              <g pointerEvents="none" aria-hidden="true">
                <circle cx={l.x + LADO / 2 - 0.04} cy={l.y - LADO / 2 + 0.04} r={0.27} fill={selo.cor} stroke="#fff" strokeWidth={0.05} />
                <text x={l.x + LADO / 2 - 0.04} y={l.y - LADO / 2 + 0.05} textAnchor="middle" dominantBaseline="central" fontSize={0.32} fontWeight={700} fill="#fff">{selo.letra}</text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
    </div>
  );
}

/** A legenda dos tipos de lugar que aparecem no mapa (nenhuma, se só há lugares comuns). */
export function LegendaDeTiposDoMapa({ tipos }: { tipos: readonly Exclude<TipoDeLugar, "comum">[] }) {
  if (tipos.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1.5" aria-label="Legenda dos lugares de acessibilidade">
      {tipos.map(t => (
        <li key={t} className="flex items-center gap-2 text-[0.75rem] text-black/60">
          <span className="flex h-4 w-4 items-center justify-center rounded-full text-[0.625rem] font-bold text-white" style={{ background: SELO_DO_TIPO[t].cor }} aria-hidden="true">{SELO_DO_TIPO[t].letra}</span>
          {TIPO_EM_TEXTO[t]}
        </li>
      ))}
    </ul>
  );
}

"use client";

import { memo, useEffect, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as PonteiroDoReact, type Ref } from "react";
import { calcularLayout, rotuloDoGrupo, type Bloco } from "@/lib/ticketeria/mapa-layout";
import { caixaDoDesenho, type AreaDoDesenho, type DesenhoDaSala } from "@/lib/ticketeria/desenho-da-sala";
import { PASSO_DA_ALCA, comAngulo } from "@/lib/ticketeria/mapa-layout-editor";
import type { FundoDaPlanta } from "@/lib/ticketeria/mapa-sala";
import { abrirEspaco, acabar, alinhar, areaDaEscolha, lugarDosNomes, caixaDe, deslocar, escolhaDaArea, lugaresDe, maisColunas, maisFileiras, maisLugares, medidaDe, pousar, type Guias, type Montagem } from "@/lib/ticketeria/montar-sala";

// O mapa em que se monta a sala com as mãos: tocar escolhe a peça, arrastar leva, puxar a borda dela faz crescer. Tudo é medido em pixels da tela (nomes e alças têm sempre o mesmo tamanho, seja a
// sala de 40 ou de 4.000 lugares). As contas estão em lib/ticketeria/montar-sala.ts. O mapa de quem compra é outro: MapaPorLayout.

const ROXO = "#7259B5", TINTA = "#282525";
/** Acima disto os lugares viram pontos de um traço só: o desenho continua leve e ninguém contaria cada um. */
const LUGARES_SOLTOS = 900, GENTE_NA_PISTA = 220;
const halton = (i: number, base: number) => { let f = 1, r = 0; for (let n = i; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r; };
const calmo = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** Um toque leve na mão, nos telefones que têm: a peça encaixou. */
export const sentir = () => { try { navigator.vibrate?.(8); } catch { /* sem vibração */ } };

type Vista = { cx: number; cy: number; escala: number };
export type AlcaDoMapa = { /** Um ponto da tela em lugares da sala; nulo fora do mapa. */ ponto: (x: number, y: number) => { x: number; y: number } | null; /** Quantos lugares valem estes pixels. */ emLugares: (px: number) => number };

// ─── As peças ───────────────────────────────────────────────────────────────

/** Os lugares de um bloco, no próprio eixo dele: mover e girar a peça não redesenha nenhum. */
const LugaresDoBloco = memo(function LugaresDoBloco({ bloco, cor, soltos, comNumero, comLetra }: { bloco: Bloco; cor: string; soltos: boolean; comNumero: boolean; comLetra: boolean }) {
  const { lugares, grupos } = useMemo(() => calcularLayout({ versao: 1, blocos: [bloco], palco: null }), [bloco]);
  const g = grupos[0], mesa = g?.forma === "mesa", raio = mesa ? 0.4 : 0.41;
  return (
    <>
      {g && (mesa ? <circle r={Math.max(0.5, g.raio - 0.7)} fill={cor} opacity={0.16} /> : <rect x={-g.largura / 2} y={-g.altura / 2} width={g.largura} height={g.altura} rx={0.5} fill={cor} opacity={0.12} />)}
      {soltos ? lugares.map((l, i) => (
        <g key={`${l.fileira}|${l.indice}`} transform={`translate(${l.x} ${l.y})`}>
          {mesa ? <circle className="lugar-nasce" style={{ animationDelay: `${Math.min(i, 140)}ms` }} r={raio} fill={cor} opacity={0.82} /> : <rect className="lugar-nasce" style={{ animationDelay: `${Math.min(i, 140)}ms` }} x={-raio} y={-raio} width={raio * 2} height={raio * 2} rx={0.24} fill={cor} opacity={0.82} />}
          {comNumero && <text textAnchor="middle" dominantBaseline="central" fontSize={0.4} fill="#fff">{l.numero}</text>}
        </g>
      )) : <path d={lugares.map(l => `M${l.x.toFixed(2)} ${l.y.toFixed(2)}h.001`).join("")} stroke={cor} strokeWidth={0.76} strokeLinecap="round" opacity={0.82} />}
      {g && comLetra && <text textAnchor="middle" dominantBaseline="central" fontSize={mesa ? 0.8 : 0.6} y={mesa ? 0 : -g.altura / 2 - 0.45} fill={TINTA}>{g.nome.replace(/^[MC]/, "")}</text>}
      {!g && comLetra && bloco.fileiras.map((f, k) => { const primeiro = lugares.find(l => l.fileira === f.nome && l.indice === 0); return primeiro ? <text key={k} x={primeiro.x - 1} y={primeiro.y} textAnchor="middle" dominantBaseline="central" fontSize={0.5} fill="rgba(0,0,0,.6)">{f.nome}</text> : null; })}
    </>
  );
});

const GenteDaPista = memo(function GenteDaPista({ largura, altura, pessoas, cor }: { largura: number; altura: number; pessoas: number; cor: string }) {
  const gente = Math.min(GENTE_NA_PISTA, pessoas), raio = Math.min(0.42, Math.sqrt((largura * altura) / Math.max(1, gente)) * 0.26);
  return <>{Array.from({ length: gente }, (_, i) => <circle key={i} className="lugar-nasce" style={{ animationDelay: `${Math.min(i, 140)}ms` }} cx={raio + 0.4 + halton(i + 1, 2) * (largura - 2 * raio - 0.8)} cy={raio + 0.4 + halton(i + 1, 3) * (altura - 2 * raio - 0.8)} r={raio} fill={cor} opacity={0.5} />)}</>;
});

// ─── O mapa ─────────────────────────────────────────────────────────────────

type Puxada = "largura" | "altura" | "giro";
type Gesto = { tipo: "toque"; id: string | null; px: number; py: number; longe: boolean } | { tipo: "mover" | Puxada; base: Montagem; ids: readonly string[]; px: number; py: number; andou: boolean; ultimo: string; novo: DesenhoDaSala } | { tipo: "vista"; px: number; py: number; cx: number; cy: number } | { tipo: "planta"; px: number; py: number; x: number; y: number; novo: DesenhoDaSala };

export function MapaDeMontar({ ref, m, parado, escolha, ids, guias, urlDaPlanta, movendoPlanta, aoEscolher, aoPrever, aoSoltar, aoTeclar, className }: {
  ref?: Ref<AlcaDoMapa>; m: Montagem; /** Algo está no ar: a vista não anda enquanto isso. */ parado: boolean;
  escolha: string | null; /** As peças que andam e crescem juntas com a escolhida. */ ids: readonly string[]; guias: Guias | null; urlDaPlanta: string | null; movendoPlanta: boolean;
  aoEscolher: (id: string | null) => void; aoPrever: (d: DesenhoDaSala, guias: Guias | null) => void; /** Nulo: desistiu no meio. */ aoSoltar: (d: DesenhoDaSala | null) => void; aoTeclar: (e: KeyboardEvent, id: string) => void; className?: string;
}) {
  const { d, setores } = m;
  const quadro = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null);
  const [tela, setTela] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = quadro.current;
    if (!el) return;
    const olho = new ResizeObserver(([e]) => setTela({ w: e.contentRect.width, h: e.contentRect.height }));
    olho.observe(el);
    return () => olho.disconnect();
  }, []);

  // ── A vista: a sala inteira cabe sempre, e quando ela cresce o mapa se afasta devagar ──
  const [zoom, setZoom] = useState(1);
  const [centro, setCentro] = useState<{ x: number; y: number } | null>(null);
  const alvo = useMemo((): Vista | null => {
    const c = caixaDoDesenho(d);
    if (!tela.w || !c) return null;
    const p = d.palco, f = d.fundo, xs = [c.x0, c.x1, ...(p ? [p.x - p.largura / 2, p.x + p.largura / 2] : []), ...(f ? [f.x, f.x + f.largura] : [])], ys = [c.y0, c.y1, ...(p ? [p.y - p.altura / 2, p.y + p.altura / 2] : []), ...(f ? [f.y, f.y + f.altura] : [])];
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), lados = tela.w < 520 ? 36 : 56;
    const escala = Math.max(0.5, Math.min((tela.w - 2 * lados) / (x1 - x0), (tela.h - 76) / (y1 - y0), 26)) * zoom;
    return { cx: centro?.x ?? (x0 + x1) / 2, cy: centro?.y ?? (y0 + y1) / 2 + 8 / escala, escala };
  }, [d, tela, zoom, centro]);
  const [vista, setVista] = useState<Vista | null>(null);
  const daqui = useRef<Vista | null>(null);
  const semPressa = useRef(false);
  useEffect(() => {
    if (!alvo || parado) return;
    const de = daqui.current, ir = (v: Vista) => { daqui.current = v; setVista(v); };
    let quadroDaVez = 0;
    if (!de || calmo() || semPressa.current) { quadroDaVez = requestAnimationFrame(() => ir(alvo)); return () => cancelAnimationFrame(quadroDaVez); }
    const inicio = performance.now(), passo = (agora: number) => {
      const t = Math.min(1, (agora - inicio) / 320), k = 1 - (1 - t) ** 3;
      ir({ cx: de.cx + (alvo.cx - de.cx) * k, cy: de.cy + (alvo.cy - de.cy) * k, escala: de.escala * (alvo.escala / de.escala) ** k });
      if (t < 1) quadroDaVez = requestAnimationFrame(passo);
    };
    quadroDaVez = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadroDaVez);
  }, [alvo, parado]);
  const v = vista ?? alvo, u = v ? 1 / v.escala : 1;
  const ponto = (x: number, y: number) => { const r = svg.current?.getBoundingClientRect(); return r && v ? { x: v.cx + (x - r.left - r.width / 2) * u, y: v.cy + (y - r.top - r.height / 2) * u } : null; };
  useImperativeHandle(ref, () => ({
    ponto(x, y) { const r = quadro.current?.getBoundingClientRect(); return !r || x < r.left || x > r.right || y < r.top || y > r.bottom ? null : ponto(x, y) ?? { x: 0, y: 0 }; },
    emLugares: px => px * u,
  }));

  const aproximar = (f: number, x?: number, y?: number) => {
    if (!v || !alvo) return;
    const novo = Math.min(5, Math.max(1, zoom * f));
    if (novo === 1) { setZoom(1); setCentro(null); return; }
    const c = { x: v.cx, y: v.cy }, q = x === undefined || y === undefined ? c : ponto(x, y) ?? c, k = zoom / novo;
    setZoom(novo);
    setCentro({ x: q.x + (c.x - q.x) * k, y: q.y + (c.y - q.y) * k });
  };
  const rodar = useRef(aproximar);
  useEffect(() => { rodar.current = aproximar; });
  useEffect(() => {
    const el = quadro.current;
    if (!el) return;
    // Ctrl ou Cmd com a roda (e a pinça do trackpad). O ouvinte é nativo porque o do React não segura a rolagem da página.
    const aoRolar = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); semPressa.current = true; rodar.current(Math.exp(-e.deltaY * 0.004), e.clientX, e.clientY); setTimeout(() => { semPressa.current = false; }, 80); };
    // touch-action não vale dentro de um svg: é aqui que a peça escolhida, as alças e a pinça seguram o dedo.
    const aoTocar = (e: TouchEvent) => { if (e.cancelable && (e.touches.length > 1 || (e.target as Element).closest("[data-alca], [data-peca][aria-pressed=true]"))) e.preventDefault(); };
    el.addEventListener("wheel", aoRolar, { passive: false });
    el.addEventListener("touchstart", aoTocar, { passive: false });
    return () => { el.removeEventListener("wheel", aoRolar); el.removeEventListener("touchstart", aoTocar); };
  }, []);

  // ── Os gestos ──
  const gesto = useRef<Gesto | null>(null);
  const dedos = useRef(new Map<number, { x: number; y: number }>());
  const pinca = useRef<number | null>(null);
  const [puxando, setPuxando] = useState<Puxada | "mover" | null>(null);
  const [pousou, setPousou] = useState<string | null>(null);

  function largar(desistiu: boolean) {
    const g = gesto.current;
    gesto.current = null;
    setPuxando(null);
    semPressa.current = false;
    if (!g || g.tipo === "vista") return;
    if (g.tipo === "toque") { if (!desistiu && !g.longe) aoEscolher(g.id); return; }
    if (g.tipo === "planta") { aoSoltar(desistiu ? null : g.novo); return; }
    if (!g.andou || desistiu) { aoSoltar(null); return; }
    aoSoltar(acabar(g.tipo === "mover" ? pousar(g.novo, g.ids) : abrirEspaco(g.novo, g.ids)));
    sentir();
    setPousou(g.ids[0]);
    setTimeout(() => setPousou(null), 260);
  }
  function descer(e: PonteiroDoReact<SVGSVGElement>) {
    if (e.button !== 0 || !v) return;
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { svg.current?.setPointerCapture(e.pointerId); } catch { /* ponteiro que já não existe */ }
    if (dedos.current.size === 2) {
      // Dois dedos: aproximar. O que estava no ar volta ao lugar.
      if (gesto.current) largar(true);
      gesto.current = null;
      const [a, b] = [...dedos.current.values()];
      pinca.current = Math.hypot(a.x - b.x, a.y - b.y);
      return;
    }
    const alvoDoToque = e.target as Element, alca = alvoDoToque.closest("[data-alca]")?.getAttribute("data-alca") as Puxada | undefined, id = alvoDoToque.closest("[data-peca]")?.getAttribute("data-peca") ?? null;
    const comum = { base: m, px: e.clientX, py: e.clientY, andou: false, ultimo: "", novo: d };
    if (movendoPlanta && d.fundo) { gesto.current = { tipo: "planta", px: e.clientX, py: e.clientY, x: d.fundo.x, y: d.fundo.y, novo: d }; return; }
    if (alca && escolha) { gesto.current = { ...comum, tipo: alca, ids }; return; }
    // No dedo, o primeiro toque escolhe e só a peça escolhida se arrasta: assim passar o dedo por cima do mapa rola a página sem tirar nada do lugar.
    if (e.pointerType === "touch" && !(id && ids.includes(id)) && zoom === 1) { gesto.current = { tipo: "toque", id, px: e.clientX, py: e.clientY, longe: false }; return; }
    if (id) { gesto.current = { ...comum, tipo: "mover", ids: ids.includes(id) ? ids : [id] }; if (!ids.includes(id)) aoEscolher(id); return; }
    aoEscolher(null);
    if (zoom > 1) { semPressa.current = true; gesto.current = { tipo: "vista", px: e.clientX, py: e.clientY, cx: v.cx, cy: v.cy }; }
  }
  function mexer(e: PonteiroDoReact<SVGSVGElement>) {
    if (!dedos.current.has(e.pointerId)) return;
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dedos.current.size >= 2 && pinca.current) {
      const [a, b] = [...dedos.current.values()], agora = Math.hypot(a.x - b.x, a.y - b.y);
      semPressa.current = true;
      aproximar(agora / pinca.current, (a.x + b.x) / 2, (a.y + b.y) / 2);
      pinca.current = agora;
      return;
    }
    const g = gesto.current;
    if (!g) return;
    const px = e.clientX - g.px, py = e.clientY - g.py;
    if (g.tipo === "toque") { if (Math.hypot(px, py) > 10) g.longe = true; return; }
    if (g.tipo === "vista") { setCentro({ x: g.cx - px * u, y: g.cy - py * u }); return; }
    if (g.tipo === "planta") { g.novo = { ...g.novo, fundo: { ...g.novo.fundo!, x: Math.round((g.x + px * u) * 2) / 2, y: Math.round((g.y + py * u) * 2) / 2 } }; aoPrever(g.novo, null); return; }
    if (!g.andou && Math.hypot(px, py) < 5) return;
    if (!g.andou) { g.andou = true; setPuxando(g.tipo); }
    const antes = g.base.d;
    let novo: DesenhoDaSala, marca: string, linhas: Guias | null = null;
    if (g.tipo === "mover") {
      const r = alinhar(antes, g.ids, px * u, py * u, Math.min(1, 8 * u));
      novo = deslocar(antes, g.ids, r.dx, r.dy);
      linhas = r.guias;
      marca = `${r.guias.x}|${r.guias.y}`;
      if (marca !== g.ultimo && marca !== "null|null") sentir();
    } else {
      const b = antes.blocos.find(x => x.id === g.ids[0]), a = ((b?.angulo ?? 0) * Math.PI) / 180;
      // O quanto se puxou, no eixo da própria peça (uma lateral girada cresce para o lado que ela aponta).
      const deLado = (px * Math.cos(a) + py * Math.sin(a)) * u, paraBaixo = (-px * Math.sin(a) + py * Math.cos(a)) * u, area = areaDaEscolha(g.ids[0]);
      if (g.tipo === "giro") {
        const q = ponto(e.clientX, e.clientY), i = ponto(g.px, g.py);
        if (!q || !i || !b) return;
        const giro = (Math.atan2(q.x - b.x, b.y - q.y) - Math.atan2(i.x - b.x, b.y - i.y)) * (180 / Math.PI), novoAngulo = Math.round((b.angulo + giro) / PASSO_DA_ALCA) * PASSO_DA_ALCA;
        const reto = ((novoAngulo + 540) % 360) - 180;
        novo = { ...antes, blocos: comAngulo(antes, b.id, reto === 0 ? 0 : reto).blocos };
        marca = String(reto);
      } else if (g.tipo === "largura") {
        // As fileiras crescem para os dois lados; a mesa abre em roda; o camarote ganha cadeiras em cada fila.
        const n = area ? Math.round(deLado * 2) / 2 : b?.grupo?.forma === "mesa" ? Math.round(deLado / 0.5) : b?.grupo ? Math.round((deLado * 2) / 1.25) : Math.round(deLado * 2);
        novo = b?.grupo?.forma === "camarote" ? maisColunas(antes, b.id, n) : maisLugares(antes, g.ids, n);
        marca = `l${n}`;
      } else {
        const n = area ? Math.round(paraBaixo * 2) / 2 : Math.round(b?.grupo ? (paraBaixo * 2) / 1.25 : paraBaixo / (b?.espacoFileira ?? 1.25));
        novo = maisFileiras(antes, g.ids, n);
        marca = `a${n}`;
      }
      if (marca !== g.ultimo && g.ultimo) sentir();
    }
    if (marca === g.ultimo && g.tipo !== "mover") return;
    g.ultimo = marca;
    g.novo = novo;
    aoPrever(novo, linhas);
  }
  function subir(e: PonteiroDoReact<SVGSVGElement>, desistiu: boolean) {
    dedos.current.delete(e.pointerId);
    if (dedos.current.size < 2) pinca.current = null;
    if (dedos.current.size === 0) largar(desistiu);
  }

  // ── O desenho ──
  const total = useMemo(() => d.blocos.reduce((s, b) => s + b.fileiras.reduce((t, f) => t + f.lugares, 0), 0), [d.blocos]);
  const soltos = total <= LUGARES_SOLTOS, comNumero = soltos && !!v && v.escala >= 21, comLetra = !!v && v.escala >= 13;
  const caixas = useMemo(() => new Map([...d.blocos.map(b => b.id), ...d.areas.map(a => escolhaDaArea(a.setor))].map(id => [id, caixaDe(d, [id])] as const)), [d]);
  const nomeDe = (setor: string | null) => setores.find(s => s.id === setor)?.nome ?? "";
  // O nome vai embaixo do maior pedaço do setor (os camarotes dos dois lados são um setor em dois pedaços).
  const letreiros = useMemo(() => {
    const porSetor = new Map<string, { x0: number; x1: number; y1: number; y0: number }[]>();
    for (const b of d.blocos) if (b.setor) porSetor.set(b.setor, [...(porSetor.get(b.setor) ?? []), caixas.get(b.id)!]);
    for (const a of d.areas) porSetor.set(a.setor, [caixas.get(escolhaDaArea(a.setor))!]);
    return [...porSetor].map(([setor, lista]) => {
      const r = lista.map(c => ({ ...c }));
      for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].x0 - 2.2 < r[j].x1 && r[j].x0 - 2.2 < r[i].x1 && r[i].y0 - 2.2 < r[j].y1 && r[j].y0 - 2.2 < r[i].y1) { r[i] = { x0: Math.min(r[i].x0, r[j].x0), x1: Math.max(r[i].x1, r[j].x1), y0: Math.min(r[i].y0, r[j].y0), y1: Math.max(r[i].y1, r[j].y1) }; r.splice(j, 1); i = -1; break; }
      const maior = r.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 + 0.1 ? b : a));
      return { setor, ...maior };
    });
  }, [d, caixas]);
  const escolhida = escolha ? d.blocos.find(b => b.id === escolha) : undefined, areaEscolhida = areaDaEscolha(escolha), area = areaEscolhida ? d.areas.find(a => a.setor === areaEscolhida) : undefined;
  /** A peça escolhida no próprio eixo dela: é onde ficam a moldura e as alças. */
  const local = useMemo(() => {
    if (area) return { x: area.x, y: area.y, angulo: 0, x0: 0, y0: 0, x1: area.largura, y1: area.altura };
    if (!escolhida) return null;
    const c = caixaDe({ ...d, blocos: [{ ...escolhida, x: 0, y: 0, angulo: 0 }], areas: [] }, [escolhida.id]);
    // A letra da fileira fica dentro da moldura.
    return { x: escolhida.x, y: escolhida.y, angulo: escolhida.angulo, ...c, x0: c.x0 - (comLetra && !escolhida.grupo ? 1 : 0) };
  }, [d, escolhida, area, comLetra]);
  const varias = ids.length > 1, p = d.palco;
  const nomes = !v ? [] : lugarDosNomes(letreiros.map(l => ({ ...l, nome: nomeDe(l.setor), comAlcas: !varias && (l.setor === areaEscolhida || (escolhida?.setor === l.setor && !escolhida.grupo && escolhida.angulo === 0)) })),
    [...caixas.values(), ...(p ? [{ x0: p.x - p.largura / 2, x1: p.x + p.largura / 2, y0: p.y - p.altura / 2, y1: p.y + p.altura / 2 }] : [])], u, { x0: v.cx - (tela.w / 2) * u, x1: v.cx + (tela.w / 2) * u, y0: v.cy - (tela.h / 2) * u, y1: v.cy + (tela.h / 2) * u });
  const medida = escolha ? `${medidaDe(m, ids)}${escolhida && !escolhida.grupo ? ` · ${lugaresDe(d, ids).toLocaleString("pt-BR")} lugares` : ""}` : "";

  return (
    <div ref={quadro} className={`relative overflow-hidden ${className ?? ""}`}>
      {v && (
        <svg ref={svg} viewBox={`${v.cx - (tela.w / 2) * u} ${v.cy - (tela.h / 2) * u} ${tela.w * u} ${tela.h * u}`} role="group" aria-label="Sala em montagem" className="absolute inset-0 h-full w-full select-none"
          // Tocar no vazio deixa a página rolar; as peças e as alças seguram o dedo.
          style={{ touchAction: zoom > 1 || movendoPlanta ? "none" : "pan-y" }} onPointerDown={descer} onPointerMove={mexer} onPointerUp={e => subir(e, false)} onPointerCancel={e => subir(e, true)}>
          {d.fundo && urlDaPlanta && <image href={urlDaPlanta} x={d.fundo.x} y={d.fundo.y} width={d.fundo.largura} height={d.fundo.altura} preserveAspectRatio="none" opacity={opacidadeDaPlanta(d.fundo)} style={{ cursor: movendoPlanta ? "grab" : undefined }} pointerEvents={movendoPlanta ? undefined : "none"} aria-hidden="true" />}
          {p && (
            <g aria-hidden="true" pointerEvents="none">
              <rect x={p.x - p.largura / 2} y={p.y - p.altura / 2} width={p.largura} height={p.altura} rx={Math.min(p.altura / 2, 8 * u)} fill="#E3DFD7" />
              {p.altura * v.escala > 13 && <text x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize={11 * u} fill="rgba(0,0,0,.6)">{p.rotulo.toLowerCase()}</text>}
            </g>
          )}
          <g pointerEvents={movendoPlanta ? "none" : undefined} opacity={movendoPlanta ? 0.45 : 1}>
            {d.areas.map(a => <PecaDaPista key={a.setor} a={a} nome={nomeDe(a.setor)} pessoas={setores.find(s => s.id === a.setor)?.lugares ?? 0} cor={d.cores[a.setor] ?? ROXO} escolhida={areaEscolhida === a.setor} noAr={puxando === "mover" && ids.includes(escolhaDaArea(a.setor))} pousou={pousou === escolhaDaArea(a.setor)} aoTeclar={aoTeclar} />)}
            {d.blocos.map(b => <PecaDeLugares key={b.id} b={b} nome={nomeDe(b.setor)} cor={(b.setor && d.cores[b.setor]) || "#8A857E"} escolhida={ids.includes(b.id) && !!escolha} noAr={puxando === "mover" && ids.includes(b.id)} pousou={pousou === b.id} soltos={soltos} comNumero={comNumero} comLetra={comLetra} aoTeclar={aoTeclar} />)}
          </g>
          {nomes.map(l => (
            <text key={l.setor} x={l.x} y={l.y} textAnchor="middle" dominantBaseline="central" fontSize={12.5 * u} fill={TINTA} stroke="#F7F7F5" strokeWidth={4 * u} paintOrder="stroke" strokeLinejoin="round" pointerEvents="none" aria-hidden="true">{nomeDe(l.setor)}</text>
          ))}
          {guias && (
            <g stroke={ROXO} strokeWidth={u} strokeDasharray={`${4 * u} ${3 * u}`} pointerEvents="none" aria-hidden="true">
              {guias.x !== null && <line x1={guias.x} x2={guias.x} y1={v.cy - tela.h * u} y2={v.cy + tela.h * u} />}
              {guias.y !== null && <line y1={guias.y} y2={guias.y} x1={v.cx - tela.w * u} x2={v.cx + tela.w * u} />}
            </g>
          )}
          {varias && ids.map(id => { const c = caixas.get(id); return c && <rect key={id} x={c.x0 - 5 * u} y={c.y0 - 5 * u} width={c.x1 - c.x0 + 10 * u} height={c.y1 - c.y0 + 10 * u} rx={8 * u} fill="none" stroke={ROXO} strokeWidth={1.5 * u} pointerEvents="none" />; })}
          {local && !varias && (
            <g transform={`translate(${local.x} ${local.y}) rotate(${local.angulo})`} aria-hidden="true">
              <rect x={local.x0 - 6 * u} y={local.y0 - 6 * u} width={local.x1 - local.x0 + 12 * u} height={local.y1 - local.y0 + 12 * u} rx={9 * u} fill="none" stroke={ROXO} strokeWidth={1.5 * u} pointerEvents="none" />
              {puxando !== "mover" && (
                <>
                  <Alca tipo="largura" x={local.x1 + 6 * u} y={(local.y0 + local.y1) / 2} u={u} dica={area ? "Puxe para alargar" : escolhida?.grupo ? "Puxe para mais cadeiras" : "Puxe para mais lugares por fileira"} />
                  {escolhida?.grupo?.forma !== "mesa" && <Alca tipo="altura" x={(local.x0 + local.x1) / 2} y={local.y1 + 6 * u} u={u} dica={area ? "Puxe para esticar" : "Puxe para mais fileiras"} />}
                  {escolhida && escolhida.grupo?.forma !== "mesa" && <Alca tipo="giro" x={local.x1 + 6 * u} y={local.y0 - 6 * u} u={u} dica="Gire" />}
                </>
              )}
            </g>
          )}
        </svg>
      )}
      {puxando && medida && <p aria-hidden="true" className="painel-entra pointer-events-none absolute left-3 top-3 max-w-[90%] truncate rounded-full bg-[#1C0E33] px-3.5 py-1.5 text-[0.8125rem] tabular-nums text-white">{puxando === "giro" && escolhida ? `Girada ${Math.abs(escolhida.angulo)}°` : medida}</p>}
      {v && (
        <div className="absolute bottom-2 right-2 flex items-center gap-1">
          {zoom > 1 && <button type="button" onClick={() => { setZoom(1); setCentro(null); }} className={`${ZOOM} px-3 text-[0.75rem]`}>Ver a sala toda</button>}
          <button type="button" aria-label="Afastar" title="Afastar" disabled={zoom <= 1} onClick={() => aproximar(1 / 1.5)} className={`${ZOOM} w-9 text-[1.0625rem]`}>−</button>
          <button type="button" aria-label="Aproximar" title="Aproximar" disabled={zoom >= 5} onClick={() => { const c = escolha ? caixas.get(escolha) : null; if (c && zoom === 1) { setZoom(1.6); setCentro({ x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2 }); } else aproximar(1.5); }} className={`${ZOOM} w-9 text-[1.0625rem]`}>+</button>
        </div>
      )}
    </div>
  );
}
const ZOOM = "grid h-9 place-items-center rounded-full bg-white/90 text-black/70 ring-1 ring-inset ring-black/[.1] transition hover:text-[#282525] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const opacidadeDaPlanta = (f: FundoDaPlanta) => f.opacidade / 100;

const ESTILO_DA_PECA = { outline: "none" } as const;
const PecaDeLugares = memo(function PecaDeLugares({ b, nome, cor, escolhida, noAr, pousou, soltos, comNumero, comLetra, aoTeclar }: { b: Bloco; nome: string; cor: string; escolhida: boolean; noAr: boolean; pousou: boolean; soltos: boolean; comNumero: boolean; comLetra: boolean; aoTeclar: (e: KeyboardEvent, id: string) => void }) {
  const { id, setor, raio, espacoFileira, larguraCorredor, numeracao, primeiroNumero, corredores, fileiras, grupo } = b;
  // Só o que muda a forma redesenha os lugares.
  const forma = useMemo((): Bloco => ({ id, setor, x: 0, y: 0, angulo: 0, raio, espacoFileira, larguraCorredor, numeracao, primeiroNumero, corredores, fileiras, grupo }), [id, setor, raio, espacoFileira, larguraCorredor, numeracao, primeiroNumero, corredores, fileiras, grupo]);
  const c = useMemo(() => caixaDe({ versao: 1, blocos: [forma], areas: [], cores: {}, palco: null }, [forma.id]), [forma]);
  const lugares = fileiras.reduce((s, f) => s + f.lugares, 0), quem = grupo ? `${rotuloDoGrupo(fileiras[0].nome, grupo.forma)}, ${nome}` : `${nome}, ${fileiras.length} ${fileiras.length === 1 ? "fileira" : "fileiras"}`;
  return (
    <g data-peca={id} tabIndex={0} role="button" aria-pressed={escolhida} aria-label={`${quem}, ${lugares} lugares`} onKeyDown={e => aoTeclar(e, id)} transform={`translate(${b.x} ${b.y}) rotate(${b.angulo})`} style={{ ...ESTILO_DA_PECA, cursor: noAr ? "grabbing" : "grab" }} className="peca-da-sala">
      <rect className="peca-foco" x={c.x0 - 0.3} y={c.y0 - 0.3} width={c.x1 - c.x0 + 0.6} height={c.y1 - c.y0 + 0.6} rx={0.7} fill={noAr ? "rgba(114,89,181,.07)" : "transparent"} />
      <g className={pousou ? "peca-pousa" : undefined}><LugaresDoBloco bloco={forma} cor={cor} soltos={soltos} comNumero={comNumero} comLetra={comLetra} /></g>
    </g>
  );
});
function PecaDaPista({ a, nome, pessoas, cor, escolhida, noAr, pousou, aoTeclar }: { a: AreaDoDesenho; nome: string; pessoas: number; cor: string; escolhida: boolean; noAr: boolean; pousou: boolean; aoTeclar: (e: KeyboardEvent, id: string) => void }) {
  const id = escolhaDaArea(a.setor);
  return (
    <g data-peca={id} tabIndex={0} role="button" aria-pressed={escolhida} aria-label={`${nome}, ${pessoas.toLocaleString("pt-BR")} pessoas em pé`} onKeyDown={e => aoTeclar(e, id)} transform={`translate(${a.x} ${a.y})`} style={{ ...ESTILO_DA_PECA, cursor: noAr ? "grabbing" : "grab" }} className="peca-da-sala">
      <g className={pousou ? "peca-pousa" : undefined}>
        <rect className="peca-foco" width={a.largura} height={a.altura} rx={1} fill={cor} fillOpacity={0.12} />
        <GenteDaPista largura={a.largura} altura={a.altura} pessoas={pessoas} cor={cor} />
      </g>
    </g>
  );
}

/** Uma alça da peça escolhida: 24 px para ver, 44 px para o dedo. */
function Alca({ tipo, x, y, u, dica }: { tipo: Puxada; x: number; y: number; u: number; dica: string }) {
  return (
    <g data-alca={tipo} transform={`translate(${x} ${y}) scale(${u})`} className="alca-da-peca" style={{ cursor: tipo === "largura" ? "ew-resize" : tipo === "altura" ? "ns-resize" : "grab" }}>
      <title>{dica}</title>
      <circle r={22} fill="transparent" />
      <circle className="alca-bolinha" r={11} fill="#fff" stroke={ROXO} strokeWidth={1.5} />
      <path d={tipo === "giro" ? "M4.2 -1.8A4.6 4.6 0 1 0 4.6 1.2M4.6 -4.8V-1.6H1.4" : "M-5 0H5M-2.6 -2.6L-5.2 0L-2.6 2.6M2.6 -2.6L5.2 0L2.6 2.6"} transform={tipo === "altura" ? "rotate(90)" : undefined} fill="none" stroke={ROXO} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" pointerEvents="none" />
    </g>
  );
}

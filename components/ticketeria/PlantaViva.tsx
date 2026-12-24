"use client";

import { useMemo } from "react";
import type { LugarDesenhado } from "@/lib/ticketeria/lugar-novo";
import { calcularLayout } from "@/lib/ticketeria/mapa-layout";

/** Acima disto os lugares viram um traço só: o desenho continua leve e ninguém contaria os pontos. */
const PONTOS_SOLTOS = 700, GENTE_NA_AREA = 260;
/** Espalha sem parecer sorteio nem grade (sequência de Halton): a pessoa que já estava ali não muda de vizinhança quando chega mais gente. */
const halton = (i: number, base: number) => { let f = 1, r = 0; for (let n = i; n > 0; n = Math.floor(n / base)) { f /= base; r += f * (n % base); } return r; };

type Caixa = { x0: number; x1: number; y0: number; y1: number };
/** Junta as caixas vizinhas (um corredor não separa); as que estão longe ficam cada uma na sua. */
function juntar(caixas: Caixa[]): Caixa[] {
  const r = [...caixas];
  for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
    const a = r[i], b = r[j], perto = 1.6;
    if (a.x0 - perto > b.x1 || b.x0 - perto > a.x1 || a.y0 - perto > b.y1 || b.y0 - perto > a.y1) continue;
    r[i] = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) };
    r.splice(j, 1);
    j = i;
  }
  return r;
}

/**
 * O lugar tomando forma enquanto a pessoa conta como ele é: cada cadeira é um ponto que nasce, e a área livre se enche de gente. Tocar numa parte a escolhe.
 * Cinza quente em tudo e roxo só na parte escolhida.
 */
export function PlantaViva({ desenhado, escolhida, aoEscolher, className }: { desenhado: LugarDesenhado; escolhida: string | null; aoEscolher: (nome: string) => void; className?: string }) {
  const { desenho, setores } = desenhado;
  const { grupos, caixa, total } = useMemo(() => {
    const calculado = calcularLayout({ versao: 1, blocos: desenho.blocos, palco: null });
    const lista = setores.map(s => {
      const lugares = calculado.lugares.filter(l => l.setor === s.id), area = desenho.areas.find(a => a.setor === s.id) ?? null;
      // Os camarotes dos dois lados são uma parte em dois pedaços: cada pedaço tem a sua moldura, e o nome vai embaixo do último da esquerda.
      const pedacos = area ? [{ x0: area.x, x1: area.x + area.largura, y0: area.y, y1: area.y + area.altura }] : juntar([...new Set(lugares.map(l => l.bloco))].map(bloco => lugares.filter(l => l.bloco === bloco)).map(ls => ({ x0: Math.min(...ls.map(l => l.x)) - 0.9, x1: Math.max(...ls.map(l => l.x)) + 0.9, y0: Math.min(...ls.map(l => l.y)) - 0.9, y1: Math.max(...ls.map(l => l.y)) + 0.9 })));
      return { nome: s.nome, quantos: s.lugares, lugares, area, pedacos };
    }).filter(g => g.pedacos.length > 0);
    const p = desenho.palco, xs = [...lista.flatMap(g => g.pedacos.flatMap(q => [q.x0, q.x1])), ...(p ? [p.x - p.largura / 2, p.x + p.largura / 2] : [])], ys = [...lista.flatMap(g => g.pedacos.flatMap(q => [q.y0, q.y1])), ...(p ? [p.y - p.altura / 2, p.y + p.altura / 2] : [])];
    return { grupos: lista, total: calculado.lugares.length, caixa: { x: Math.min(...xs), y: Math.min(...ys), largura: Math.max(...xs) - Math.min(...xs), altura: Math.max(...ys) - Math.min(...ys) } };
  }, [desenho, setores]);
  if (!grupos.length) return null;
  // A letra acompanha o tamanho do desenho, para ter sempre o mesmo tamanho na tela.
  const letra = Math.max(caixa.largura, caixa.altura * 1.5) * 0.042, folga = letra * 1.9, palco = desenho.palco;
  return (
    <svg viewBox={`${caixa.x - folga} ${caixa.y - folga} ${caixa.largura + 2 * folga} ${caixa.altura + 2 * folga}`} role="img" aria-label={`O desenho do lugar: ${grupos.map(g => `${g.nome}, ${g.quantos.toLocaleString("pt-BR")}`).join("; ")}`} preserveAspectRatio="xMidYMid meet" className={className}>
      {palco && (
        <g aria-hidden="true">
          <rect x={palco.x - palco.largura / 2} y={palco.y - palco.altura / 2} width={palco.largura} height={palco.altura} rx={palco.altura / 3} fill="#E7E4DE" />
          {palco.altura > letra * 0.9 && <text x={palco.x} y={palco.y} textAnchor="middle" dominantBaseline="central" fontSize={letra * 0.8} fill="rgba(0,0,0,.6)">palco</text>}
        </g>
      )}
      {grupos.map(g => {
        const la = escolhida === g.nome, tinta = la ? "#7259B5" : "#57504A", gente = Math.min(GENTE_NA_AREA, g.quantos);
        const embaixo = g.pedacos.reduce((a, q) => (q.y1 > a.y1 + 0.5 || (Math.abs(q.y1 - a.y1) <= 0.5 && q.x0 < a.x0) ? q : a));
        const raio = g.area ? Math.min(0.42, Math.sqrt((g.area.largura * g.area.altura) / gente) * 0.28) : 0.36;
        return (
          <g key={g.nome} data-parte-do-lugar={g.nome} onClick={() => aoEscolher(g.nome)} className="cursor-pointer">
            {g.pedacos.map((q, i) => <rect key={i} x={q.x0 - 0.5} y={q.y0 - 0.5} width={q.x1 - q.x0 + 1} height={q.y1 - q.y0 + 1} rx={1.4} fill={la ? "#fff" : "rgba(0,0,0,.022)"} stroke={la ? "#7259B5" : "transparent"} strokeWidth={letra * 0.09} />)}
            {g.area ? Array.from({ length: gente }, (_, i) => <circle key={i} className="lugar-nasce" style={{ animationDelay: `${Math.min(i, 160) * 3}ms` }} cx={g.area!.x + raio + halton(i + 1, 2) * (g.area!.largura - 2 * raio)} cy={g.area!.y + raio + halton(i + 1, 3) * (g.area!.altura - 2 * raio)} r={raio} fill={tinta} opacity={0.62} />)
              : total > PONTOS_SOLTOS ? <path className="painel-entra" d={g.lugares.map(l => `M${l.x.toFixed(2)} ${l.y.toFixed(2)}h.001`).join("")} stroke={tinta} strokeWidth={raio * 2} strokeLinecap="round" opacity={0.8} />
              : g.lugares.map((l, i) => <circle key={`${l.bloco}|${l.fileira}|${l.numero}`} className="lugar-nasce" style={{ animationDelay: `${Math.min(i, 160) * 3}ms` }} cx={l.x} cy={l.y} r={raio} fill={tinta} opacity={0.8} />)}
            <text x={(embaixo.x0 + embaixo.x1) / 2} y={embaixo.y1 + 0.5 + letra * 0.72} textAnchor="middle" dominantBaseline="central" fontSize={letra} fill="#282525" stroke="#F7F7F5" strokeWidth={letra * 0.32} paintOrder="stroke" strokeLinejoin="round">{g.nome}</text>
          </g>
        );
      })}
    </svg>
  );
}

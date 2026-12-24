// O carregamento da Ticketeria (Luan, 18/12/2026; refeito em 23/12/2026): tentáculos de polvo que se curvam em onda, da base para a ponta, como os do polvo
// da foto do Início. As formas saem de lib/ticketeria/polvo.ts; o SVG passa de uma para a outra sozinho (animate), sem JavaScript rodando e sem imagem
// animada (ver o fantasma do WebP no Safari). Para quem pede menos movimento, aparecem parados.

import { useId } from "react";
import { QUADROS, quadrosDoTentaculo, TENTACULOS, TENTACULOS_PEQUENOS } from "@/lib/ticketeria/polvo";

const GRANDES = TENTACULOS.map(quadrosDoTentaculo);
const PEQUENOS = TENTACULOS_PEQUENOS.map(quadrosDoTentaculo);
/** Até este tamanho, três tentáculos grossos e sem ventosas: cinco virariam um borrão. */
const PEQUENO_ATE = 40;
const DURACAO = "2.4s";
const TEMPOS = Array.from({ length: QUADROS + 1 }, (_, i) => +(i / QUADROS).toFixed(4)).join(";");

function Forma({ quadros, movendo, ...resto }: { quadros: string[]; movendo: boolean } & React.SVGProps<SVGPathElement>) {
  return <path d={quadros[0]} {...resto}>{movendo && <animate attributeName="d" values={quadros.join(";")} keyTimes={TEMPOS} dur={DURACAO} repeatCount="indefinite" />}</path>;
}

/**
 * Os tentáculos animados. `claro` é para fundo escuro (o botão do chat); `rotulo` é o que o leitor de tela anuncia.
 * `enfeite` tira o anúncio (quando o botão em volta já diz que está ocupado).
 */
export function PolvoCarregando({ tamanho = 72, claro = false, rotulo = "Carregando", enfeite = false, className = "" }: {
  tamanho?: number; claro?: boolean; rotulo?: string; enfeite?: boolean; className?: string;
}) {
  // Um nome por desenho: com o mesmo nome em todos, o degradê some quando o primeiro da página está escondido.
  const id = `polvo-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const pequeno = tamanho <= PEQUENO_ATE;
  const tentaculos = pequeno ? PEQUENOS : GRANDES;
  const grupo = (movendo: boolean) => (
    <g className={movendo ? "polvo-movendo" : "polvo-parado"}>
      {tentaculos.map((t, i) => (
        <g key={i}>
          <Forma quadros={t.contorno} movendo={movendo} fill={claro ? "#FFFFFF" : `url(#${id})`} />
          {!pequeno && <Forma quadros={t.ventosas} movendo={movendo} fill={claro ? "#1C0E33" : "#EBD9F4"} />}
        </g>
      ))}
    </g>
  );
  return (
    <span role={enfeite ? undefined : "status"} aria-label={enfeite ? undefined : rotulo} aria-hidden={enfeite || undefined} className={`inline-flex ${className}`}>
      <svg viewBox="0 0 120 80" width={tamanho} height={(tamanho * 80) / 120} fill="none" aria-hidden="true" className="overflow-visible">
        <defs>
          <clipPath id={`${id}-corte`}><rect x="-20" y="-20" width="160" height="100" /></clipPath>
          {!claro && (
            <linearGradient id={id} x1="0" y1="80" x2="0" y2="0" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#5B3F9E" />
              <stop offset="1" stopColor="#B47ACB" />
            </linearGradient>
          )}
        </defs>
        <g clipPath={`url(#${id}-corte)`}>
          {grupo(true)}
          {grupo(false)}
        </g>
      </svg>
    </span>
  );
}

/** O lugar do conteúdo enquanto a tela da Ticketeria abre: o polvo sempre no mesmo ponto, o centro da área ao lado do menu, para não pular de uma etapa do carregamento para a outra. */
export function TelaCarregando({ rotulo = "Carregando" }: { rotulo?: string }) {
  return (
    <div aria-busy="true" className="pointer-events-none visible fixed inset-0 grid place-items-center md:left-[var(--menu-ticketeria,0px)]">
      <PolvoCarregando tamanho={72} rotulo={rotulo} />
    </div>
  );
}

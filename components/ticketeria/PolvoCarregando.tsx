// O carregamento da Ticketeria (Luan, 18/12/2026): cinco tentáculos de polvo que balançam em onda, como os do polvo da foto do Início.
// Cada tentáculo gira em torno da própria base; o atraso de um para o outro faz a onda. Sem movimento para quem pede menos movimento
// (os tentáculos ficam parados, levemente abertos). SVG e CSS puros: nada de imagem animada (ver o fantasma do WebP no Safari).

const TENTACULOS = [
  { d: "M20 78C14 60 30 48 22 32C18 24 8 26 11 34", base: "20px 78px", atraso: "0s" },
  { d: "M42 78C38 58 50 44 46 22C44 12 32 14 35 22", base: "42px 78px", atraso: "-.18s" },
  { d: "M60 78C60 56 70 40 64 16C61 6 49 10 53 18", base: "60px 78px", atraso: "-.36s" },
  { d: "M78 78C82 58 70 44 74 22C76 12 88 14 85 22", base: "78px 78px", atraso: "-.54s" },
  { d: "M100 78C106 60 90 48 98 32C102 24 112 26 109 34", base: "100px 78px", atraso: "-.72s" },
];

/**
 * Os tentáculos animados. `claro` é para fundo escuro (o botão do chat); `rotulo` é o que o leitor de tela anuncia.
 * `enfeite` tira o anúncio (quando o botão em volta já diz que está ocupado).
 */
export function PolvoCarregando({ tamanho = 72, claro = false, rotulo = "Carregando", enfeite = false, className = "" }: {
  tamanho?: number; claro?: boolean; rotulo?: string; enfeite?: boolean; className?: string;
}) {
  const id = claro ? "polvo-claro" : "polvo-roxo";
  return (
    <span role={enfeite ? undefined : "status"} aria-label={enfeite ? undefined : rotulo} aria-hidden={enfeite || undefined} className={`inline-flex ${className}`}>
      <svg viewBox="0 0 120 80" width={tamanho} height={(tamanho * 80) / 120} fill="none" aria-hidden="true" className="overflow-visible">
        <defs>
          <linearGradient id={id} x1="0" y1="80" x2="0" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={claro ? "#FFFFFF" : "#5B3F9E"} />
            <stop offset="1" stopColor={claro ? "#FFFFFF" : "#B47ACB"} stopOpacity={claro ? 0.75 : 1} />
          </linearGradient>
        </defs>
        {TENTACULOS.map(t => (
          <path key={t.d} d={t.d} stroke={`url(#${id})`} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round"
            className="tentaculo-do-polvo" style={{ transformOrigin: t.base, animationDelay: t.atraso }} />
        ))}
      </svg>
    </span>
  );
}

/** O lugar do conteúdo enquanto a tela da Ticketeria abre: o polvo no centro da área visível. */
export function TelaCarregando({ rotulo = "Carregando" }: { rotulo?: string }) {
  return (
    <div aria-busy="true" className="grid min-h-[60vh] place-items-center">
      <PolvoCarregando tamanho={84} rotulo={rotulo} />
    </div>
  );
}

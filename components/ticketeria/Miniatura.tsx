import type { Montagem } from "@/lib/ticketeria/montagem";
import type { Bloco } from "@/lib/ticketeria/paineis";

// A tela em miniatura: cada bloco vira um desenho pequeno do que ele é (números, lista, barras, linha), na ordem em que está. Serve para escolher entre propostas e entre versões
// sem ler: a forma já diz qual é qual. Só enfeite para quem ouve a tela, que recebe o texto ao lado.

const TINTA = "bg-[#1C0E33]/[.16]", FORTE = "bg-[#7259B5]/55";
const Numeros = ({ n = 3 }: { n?: number }) => <span className="flex gap-1">{Array.from({ length: Math.min(n, 4) }, (_, i) => <span key={i} className="flex flex-1 flex-col gap-0.5"><span className={`h-0.5 w-2/3 rounded-full ${TINTA}`} /><span className={`h-1.5 w-full rounded-[1px] ${FORTE}`} /></span>)}</span>;
const Lista = () => <span className="flex flex-col gap-1">{[90, 70, 80].map(w => <span key={w} className="flex items-center gap-1"><span className={`size-1 flex-none rounded-full ${FORTE}`} /><span className={`h-0.5 rounded-full ${TINTA}`} style={{ width: `${w}%` }} /></span>)}</span>;
const Barras = () => <span className="flex flex-col gap-0.5">{[95, 62, 40].map(w => <span key={w} className={`h-1 rounded-[1px] ${FORTE}`} style={{ width: `${w}%` }} />)}</span>;
const Linha = () => <svg viewBox="0 0 60 14" preserveAspectRatio="none" className="h-3.5 w-full" aria-hidden="true"><path d="M1 12 L12 8 L22 10 L34 4 L46 6 L59 2" fill="none" stroke="#7259B5" strokeOpacity=".7" strokeWidth="1.4" vectorEffect="non-scaling-stroke" /></svg>;

function DoBloco({ b }: { b: Bloco }) {
  if (b.tipo === "linha" || (b.tipo === "grafico" && b.visual === "linha")) return <Linha />;
  if (b.tipo === "sessoes" || b.tipo === "pedidos" || (b.tipo === "grafico" && b.visual === "tabela")) return <Lista />;
  return <Barras />;
}
const NUMERICAS = new Set(["resumo", "publico", "numeros"]);

export function Miniatura({ montagem, className = "" }: { montagem: Montagem; className?: string }) {
  return (
    <span aria-hidden="true" className={`flex flex-col gap-1.5 overflow-hidden rounded-lg bg-[#F7F6FA] p-2 ${className}`}>
      {montagem.slice(0, 5).map((i, n) => {
        const numeros = "dado" in i ? i.dado.blocos.filter(b => b.tipo === "numero").length : 0;
        const outro = "dado" in i ? i.dado.blocos.find(b => b.tipo !== "numero") : undefined;
        return (
          <span key={n} className="flex flex-none flex-col gap-1 rounded-[4px] bg-white p-1.5">
            {"peca" in i ? NUMERICAS.has(i.peca) ? <Numeros n={4} /> : <Lista /> : <>{numeros > 0 && <Numeros n={numeros} />}{outro && <DoBloco b={outro} />}</>}
          </span>
        );
      })}
    </span>
  );
}

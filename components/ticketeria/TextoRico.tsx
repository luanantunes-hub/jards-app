import { Fragment } from "react";
import { lerTextoRico, type Trecho } from "@/lib/ticketeria/texto-rico";

const trechos = (lista: readonly Trecho[]) => lista.map((t, i) => {
  let peca = <>{t.texto}</>;
  if (t.italico) peca = <em>{peca}</em>;
  if (t.negrito) peca = <strong className="font-semibold">{peca}</strong>;
  if (t.link) peca = <a href={t.link} {...(t.link.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">{peca}</a>;
  return <Fragment key={i}>{peca}</Fragment>;
});

/** Um texto da casa com a forma dele: parágrafos, subtítulos, listas, negrito, itálico e links (lib/ticketeria/texto-rico.ts). Nunca passa por HTML. */
export function TextoRico({ texto, className = "space-y-3" }: { texto: string; className?: string }) {
  return (
    <div className={`leading-relaxed [overflow-wrap:anywhere] ${className}`}>
      {lerTextoRico(texto).map((p, i) => (p.tipo === "lista" ? <ul key={i} className="list-disc space-y-1 pl-5">{p.itens.map((t, j) => <li key={j}>{trechos(t)}</li>)}</ul>
        : p.tipo === "subtitulo" ? <h3 key={i} className="pt-2 text-[1.125em] font-medium leading-snug first:pt-0">{trechos(p.trechos)}</h3>
          : <p key={i} className="whitespace-pre-line">{trechos(p.trechos)}</p>))}
    </div>
  );
}

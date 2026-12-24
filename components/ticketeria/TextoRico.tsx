import { Fragment } from "react";
import { lerTextoRico, type Trecho } from "@/lib/ticketeria/texto-rico";

/** Uma página do próprio site leva o caminho de onde o site está (na prévia, o dela). */
const ir = (link: string, base: string) => (link.startsWith("/") ? (link === "/" ? base || "/" : `${base}${link}`) : link);
const trechos = (lista: readonly Trecho[], base: string | null, semLinks: boolean) => lista.map((t, i) => {
  let peca = <>{t.texto}</>;
  if (t.italico) peca = <em>{peca}</em>;
  if (t.negrito) peca = <strong className="font-semibold">{peca}</strong>;
  if (t.link && (base !== null || !t.link.startsWith("/"))) peca = semLinks ? <span className="underline underline-offset-4">{peca}</span> : <a href={ir(t.link, base ?? "")} {...(t.link.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">{peca}</a>;
  return <Fragment key={i}>{peca}</Fragment>;
});

/** Um texto da casa com a forma dele: parágrafos, subtítulos, listas, negrito, itálico e links (lib/ticketeria/texto-rico.ts). Nunca passa por HTML. */
export function TextoRico({ texto, className = "space-y-3", base = "", semLinks = false }: { texto: string; className?: string; /** Onde o site está; null: fora dele (na compra), e as páginas da casa não viram link. */ base?: string | null; /** Dentro de um botão, o link só se mostra. */ semLinks?: boolean }) {
  return (
    <div className={`leading-relaxed [overflow-wrap:anywhere] ${className}`}>
      {lerTextoRico(texto).map((p, i) => (p.tipo === "lista" ? <ul key={i} className="list-disc space-y-1 pl-5">{p.itens.map((t, j) => <li key={j}>{trechos(t, base, semLinks)}</li>)}</ul>
        : p.tipo === "subtitulo" ? <h3 key={i} className="pt-2 text-[1.125em] font-medium leading-snug first:pt-0">{trechos(p.trechos, base, semLinks)}</h3>
          : <p key={i} className="whitespace-pre-line">{trechos(p.trechos, base, semLinks)}</p>))}
    </div>
  );
}

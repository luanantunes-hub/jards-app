import { enderecoDoMapa, enderecoDoVideo } from "@/lib/ticketeria/site";
import type { BlocoDaCompra } from "@/lib/ticketeria/pagina-de-compra";

// Os blocos da página de compra (lib/ticketeria/pagina-de-compra.ts), no desenho da compra (CompraView): fundo branco, texto
// #282525, cantos de 12px. Desenha tudo menos o bloco "ingressos", que é a lista de verdade e fica com a tela de escolher.

const SANDBOX = "allow-scripts allow-same-origin allow-popups allow-presentation";
const SUBTITULO = "mb-2 text-[0.6875rem] font-normal uppercase tracking-[.08em] text-black/50";

export function BlocoDaCompraView({ bloco }: { bloco: BlocoDaCompra }) {
  switch (bloco.tipo) {
    case "ingressos":
      return null;
    case "aviso":
      return <p className="rounded-xl border border-[#282525]/15 bg-[#F6F5F3] px-4 py-3 text-[0.9375rem] leading-snug text-[#282525]">{bloco.texto}</p>;
    case "texto":
      return (
        <section aria-label={bloco.titulo || undefined}>
          {bloco.titulo && <h2 className={SUBTITULO}>{bloco.titulo}</h2>}
          <p className="whitespace-pre-line text-[0.9375rem] leading-relaxed text-black/70">{bloco.texto}</p>
        </section>
      );
    case "imagem":
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={bloco.url} alt={bloco.alt} loading="lazy" referrerPolicy="no-referrer" className="h-auto w-full rounded-xl" />;
    case "video":
      return <iframe src={enderecoDoVideo(bloco)} title="Vídeo" loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" sandbox={SANDBOX} className="aspect-video w-full rounded-xl border-0 bg-black/5" />;
    case "mapa":
      return (
        <section aria-label="Como chegar">
          <h2 className={SUBTITULO}>Como chegar</h2>
          <iframe src={enderecoDoMapa(bloco.endereco)} title={`Mapa: ${bloco.endereco}`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" sandbox={SANDBOX} className="h-56 w-full rounded-xl border-0 bg-black/5" />
          <p className="mt-1.5 text-[0.8125rem] text-black/55">{bloco.endereco}</p>
        </section>
      );
    case "faq":
      return (
        <section aria-label={bloco.titulo || "Perguntas frequentes"}>
          <h2 className={SUBTITULO}>{bloco.titulo || "Perguntas frequentes"}</h2>
          <div className="divide-y divide-black/10 overflow-hidden rounded-xl border border-black/10">
            {bloco.itens.map((item, i) => (
              <details key={i} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[0.9375rem] text-[#282525] [&::-webkit-details-marker]:hidden">
                  {item.pergunta}
                  <span aria-hidden="true" className="text-black/40 transition-transform group-open:rotate-45">+</span>
                </summary>
                <p className="whitespace-pre-line px-4 pb-4 text-[0.875rem] leading-relaxed text-black/65">{item.resposta}</p>
              </details>
            ))}
          </div>
        </section>
      );
  }
}

/** Uma sequência de blocos com o espaço entre eles. */
export function BlocosDaCompra({ blocos, className = "" }: { blocos: readonly BlocoDaCompra[]; className?: string }) {
  const visiveis = blocos.filter(b => b.tipo !== "ingressos");
  if (visiveis.length === 0) return null;
  return <div className={`flex flex-col gap-5 ${className}`}>{visiveis.map((b, i) => <BlocoDaCompraView key={i} bloco={b} />)}</div>;
}

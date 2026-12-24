import { ListaDeConteudo, PaginaDoItem } from "@/components/ticketeria/ConteudosDoSite";
import { QuadroDoSite, type SiteParaDesenhar } from "@/components/ticketeria/SiteView";
import type { EventoEmCartaz } from "@/lib/ticketeria/site-publico";
import type { ConteudoPublico, ItemPublico } from "@/lib/ticketeria/conteudos";

/** As páginas que se montam sozinhas no site: a lista de um conteúdo da casa (/noticias) e cada item dele (/noticias/reforma). */
export function ConteudoDoSiteView({ site, conteudo, item, base, previa, emCartaz }: { site: Pick<SiteParaDesenhar, "titulo" | "cor" | "tema" | "menu" | "aparencia" | "caminhoDoPrimeiroEvento">; conteudo: ConteudoPublico; item: ItemPublico | null; base: string; previa?: boolean; emCartaz?: EventoEmCartaz[] }) {
  return (
    <QuadroDoSite site={site} base={base} previa={previa} paginaAtual={conteudo.slug}>
      {item ? <PaginaDoItem conteudo={conteudo} item={item} base={base} emCartaz={emCartaz} semLinks={previa} /> : (
        <div className="space-y-7">
          <h1 className="text-[1.875rem] font-medium leading-tight tracking-[-.02em] [overflow-wrap:anywhere] sm:text-[2.375rem]">{conteudo.nome}</h1>
          {conteudo.itens.length ? <ListaDeConteudo conteudo={conteudo} titulo="" layout={conteudo.jeito} base={base} /> : <p className="text-[0.9375rem] opacity-60">Nada por aqui ainda.</p>}
        </div>
      )}
    </QuadroDoSite>
  );
}

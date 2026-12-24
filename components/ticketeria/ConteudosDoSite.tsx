import { dataPorExtenso, destinoDoItem, resumoDoItem, type Campo, type ConteudoPublico, type Imagem, type ItemPublico } from "@/lib/ticketeria/conteudos";
import type { EventoEmCartaz } from "@/lib/ticketeria/site-publico";
import type { JeitoDosConteudos } from "@/lib/ticketeria/site";

// Os conteúdos da casa no site: a lista (cartões, retratos ou linhas) de um bloco ou da página do conteúdo, e a página de cada item, que se montam sozinhas com o que está no
// ar. Usa o tema do site (variáveis --site-*). Só desenho.

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-4";
const BORDA = "border border-[color:var(--site-borda)]";
/** Uma marca aparece inteira; uma foto preenche o quadro. */
const inteira = (campos: readonly Campo[]) => /\b(?:logo|marca|logotipo)/i.test(campos.find(c => c.tipo === "imagem")?.nome ?? "");

function Foto({ imagem, titulo, formato, inteiraNoQuadro }: { imagem: Imagem | null; titulo: string; formato: string; inteiraNoQuadro: boolean }) {
  if (!imagem) return <span aria-hidden="true" className={`grid w-full place-items-center rounded-[var(--site-raio)] bg-[color:var(--site-borda)] text-[1.75rem] opacity-60 ${formato}`}>{titulo.trim().charAt(0).toLocaleUpperCase("pt-BR")}</span>;
  // eslint-disable-next-line @next/next/no-img-element -- imagem de endereço externo (https), sem otimização do Next
  return <img src={imagem.url} alt={imagem.alt} loading="lazy" referrerPolicy="no-referrer" className={`w-full rounded-[var(--site-raio)] ${formato} ${inteiraNoQuadro ? "object-contain" : "object-cover object-top"}`} />;
}

export function ListaDeConteudo({ conteudo, titulo, layout, limite = 0, base, semLinks = false }: { conteudo: ConteudoPublico; titulo: string; layout: JeitoDosConteudos; /** 0 = todos. */ limite?: number; base: string; semLinks?: boolean }) {
  const itens = limite ? conteudo.itens.slice(0, limite) : conteudo.itens, temFoto = conteudo.campos.some(c => c.tipo === "imagem"), contem = inteira(conteudo.campos);
  if (!itens.length) return null;
  const Titulo = titulo ? "h3" : "h2";
  const cartao = (item: ItemPublico) => {
    const r = resumoDoItem(conteudo.campos, item.valores), destino = semLinks ? null : destinoDoItem(conteudo, item, base);
    const nome = destino ? <a href={destino.href} {...(destino.fora ? { target: "_blank", rel: "noopener noreferrer" } : {})} className={`underline-offset-4 after:absolute after:inset-0 hover:underline ${FOCO}`}>{item.titulo}</a> : item.titulo;
    const data = r.data && <p className="text-[0.8125rem] opacity-60"><time dateTime={r.data}>{dataPorExtenso(r.data)}</time></p>;
    if (layout === "lista") return (
      <li key={item.slug} className="relative flex flex-wrap items-baseline gap-x-6 gap-y-1 px-4 py-4">
        {data && <div className="w-full flex-none sm:w-44">{data}</div>}
        <div className="min-w-0 flex-1 basis-60"><Titulo className="text-[1.0625rem] font-medium leading-snug [overflow-wrap:anywhere]">{nome}</Titulo>{r.texto && <p className="mt-0.5 text-[0.9375rem] leading-relaxed opacity-75 [overflow-wrap:anywhere]">{r.texto}</p>}</div>
      </li>
    );
    return (
      <li key={item.slug} className="relative min-w-0">
        {temFoto && <div className="mb-3"><Foto imagem={r.imagem} titulo={item.titulo} inteiraNoQuadro={contem} formato={layout === "retratos" ? "aspect-[4/5]" : "aspect-[3/2]"} /></div>}
        {layout === "cartoes" && data}
        <Titulo className={`font-medium leading-snug [overflow-wrap:anywhere] ${layout === "retratos" ? "text-[1rem]" : "text-[1.125rem]"}`}>{nome}</Titulo>
        {r.texto && <p className={`mt-1 leading-relaxed opacity-75 [overflow-wrap:anywhere] ${layout === "retratos" ? "text-[0.875rem]" : "text-[0.9375rem]"}`}>{r.texto}</p>}
      </li>
    );
  };
  return (
    <section aria-label={titulo || conteudo.nome}>
      {titulo && <h2 className="mb-4 text-[1.25rem] font-medium tracking-[-.01em]">{titulo}</h2>}
      <ul className={layout === "lista" ? `divide-y divide-[color:var(--site-borda)] overflow-hidden rounded-[var(--site-raio)] ${BORDA}` : layout === "retratos" ? "grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 md:grid-cols-4" : "grid gap-x-6 gap-y-9 sm:grid-cols-2 md:grid-cols-3"}>
        {itens.map(cartao)}
      </ul>
      {!semLinks && itens.length < conteudo.itens.length && <p className="mt-5"><a href={`${base}/${conteudo.slug}`} className={`inline-flex min-h-11 items-center text-[0.9375rem] underline underline-offset-4 ${FOCO}`}>Ver tudo em {conteudo.nome}</a></p>}
    </section>
  );
}

const paragrafos = (t: string) => t.split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-line [overflow-wrap:anywhere]">{p}</p>);

/** Os eventos do item que ainda têm sessão, com o caminho para o ingresso. */
function EmCartaz({ eventos, base, semLinks }: { eventos: readonly EventoEmCartaz[]; base: string; semLinks?: boolean }) {
  return (
    <section aria-label="Em cartaz">
      <h2 className="mb-3 text-[1.25rem] font-medium tracking-[-.01em]">Em cartaz</h2>
      <ul className="space-y-2.5">
        {eventos.map(e => (
          <li key={e.slug} className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[var(--site-raio)] px-4 py-3.5 ${BORDA}`}>
            <span className="min-w-0 flex-1 basis-56">
              <span className="block text-[1rem] font-medium [overflow-wrap:anywhere]">{e.titulo}</span>
              <span className="block text-[0.8125rem] opacity-70 [overflow-wrap:anywhere]">{[e.quando, e.local, e.mais ? `e mais ${e.mais} ${e.mais === 1 ? "sessão" : "sessões"}` : ""].filter(Boolean).join(" · ")}</span>
            </span>
            {!semLinks && <a href={`${base}/e/${e.slug}`} aria-label={`Ver as sessões de ${e.titulo}`} className={`inline-flex min-h-11 items-center rounded-[var(--site-raio)] bg-[color:var(--site-botao)] px-5 py-2.5 text-[0.875rem] text-[color:var(--site-botao-texto)] transition hover:opacity-90 ${FOCO}`}>Ver as sessões</a>}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** A página de um item: o título, a foto e os campos, na ordem do cadastro, e onde ele está em cartaz. */
export function PaginaDoItem({ conteudo, item, base, emCartaz = [], semLinks }: { conteudo: ConteudoPublico; item: ItemPublico; base: string; emCartaz?: readonly EventoEmCartaz[]; /** Na prévia, a página do evento não existe. */ semLinks?: boolean }) {
  const cheios = conteudo.campos.flatMap(c => (item.valores[c.id] === undefined ? [] : [{ c, v: item.valores[c.id] }]));
  const fotos = cheios.filter(x => x.c.tipo === "imagem").map(x => x.v as Imagem), data = cheios.find(x => x.c.tipo === "data");
  const longos = cheios.filter(x => x.c.tipo === "longo"), curtos = cheios.filter(x => x.c.tipo === "curto"), links = cheios.filter(x => x.c.tipo === "link");
  const retrato = conteudo.jeito === "retratos" || inteira(conteudo.campos), [capa, ...outras] = fotos;
  // Uma linha só de apresentação (o resumo da notícia, o papel de quem atua) vai sob o título; duas ou mais viram uma lista com os nomes.
  const linha = curtos.length === 1 ? (curtos[0].v as string) : null;
  // eslint-disable-next-line @next/next/no-img-element -- imagem de endereço externo (https), sem otimização do Next
  const foto = capa && <img src={capa.url} alt={capa.alt} referrerPolicy="no-referrer" className={`w-full rounded-[var(--site-raio)] ${retrato ? "h-auto" : "max-h-[32rem] object-cover"}`} />;
  const texto = (
    <div className="min-w-0 space-y-6">
      {(curtos.length > 1 || (data && curtos.length === 1 && !longos.length)) && <dl className="space-y-2 text-[0.9375rem]">{curtos.map(({ c, v }) => <div key={c.id} className="flex flex-wrap gap-x-3"><dt className="opacity-60">{c.nome}</dt><dd className="min-w-0 [overflow-wrap:anywhere]">{v as string}</dd></div>)}</dl>}
      {longos.map(({ c, v }) => <section key={c.id} aria-label={c.nome} className="space-y-4 text-[1.0625rem] leading-relaxed">{longos.length > 1 && <h2 className="text-[1.125rem] font-medium">{c.nome}</h2>}{paragrafos(v as string)}</section>)}
      {links.length > 0 && <p className="flex flex-wrap gap-3">{links.map(({ c, v }) => <a key={c.id} href={v as string} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center rounded-[var(--site-raio)] bg-[color:var(--site-botao)] px-5 py-2.5 text-[0.9375rem] text-[color:var(--site-botao-texto)] transition hover:opacity-90 ${FOCO}`}>{c.nome}</a>)}</p>}
    </div>
  );
  return (
    <article className="space-y-7">
      <header className="space-y-3">
        <p className="text-[0.875rem]"><a href={`${base}/${conteudo.slug}`} className={`inline-flex min-h-6 items-center underline-offset-4 opacity-70 hover:underline hover:opacity-100 ${FOCO}`}>{conteudo.nome}</a></p>
        <h1 className="text-[1.875rem] font-medium leading-tight tracking-[-.02em] [overflow-wrap:anywhere] sm:text-[2.375rem]">{item.titulo}</h1>
        {linha && <p className="max-w-[44rem] text-[1.125rem] leading-relaxed opacity-80 [overflow-wrap:anywhere]">{linha}</p>}
        {data && <p className="text-[0.875rem] opacity-60"><time dateTime={data.v as string}>{dataPorExtenso(data.v as string)}</time></p>}
      </header>
      {retrato && foto ? <div className="grid items-start gap-7 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">{foto}{texto}</div> : <>{foto}<div className="max-w-[44rem]">{texto}</div></>}
      {outras.length > 0 && <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">{outras.map((f, i) => (
        // eslint-disable-next-line @next/next/no-img-element -- imagem de endereço externo (https), sem otimização do Next
        <li key={i}><img src={f.url} alt={f.alt} loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full rounded-[var(--site-raio)] object-cover" /></li>
      ))}</ul>}
      {emCartaz.length > 0 && <EmCartaz eventos={emCartaz} base={base} semLinks={semLinks} />}
    </article>
  );
}

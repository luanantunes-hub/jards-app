import type { ReactNode } from "react";

// O estilo comum das telas da Ticketeria (Luan, 23/12/2026: “queria uma UX agradável nas páginas”): o estilo solto da Programação e o cinza do Início, num lugar só.
// Lista sem caixa nem divisória, cinza só ao passar o mouse; números juntos numa superfície clara, o valor antes do rótulo; situação em palavra, sem moldura.

/** A largura do conteúdo, a mesma do chat (max-w-miolo, em globals.css) já com a margem da página: tudo alinha dos dois lados. */
export const CONTEUDO = "min-w-0 w-full max-w-miolo-com-margem flex-1 px-4 pb-8 pt-6 md:px-8";

/** O que é um grupo de dados sem ser lista: números, gráficos e vazios. */
export const SUPERFICIE = "rounded-3xl bg-[#F7F7F5]";

/** A volta da tabela: ela sai da margem o mesmo tanto que a célula entra, e o texto alinha com o título da página. */
export const LISTA = "-mx-4 overflow-x-auto px-1";
// `relative`: o texto `sr-only` do cabeçalho (posicionado de forma absoluta) fica dentro da célula; solto, contava como parte da página e criava um segundo scroll, com espaço em branco, em listas compridas.
export const CABECALHO = "relative px-3 pb-2 pt-1 text-left text-[0.75rem] font-normal text-black/50";
export const CELULA = "px-3 py-2.5 text-[0.8125rem] text-[#282525] first:rounded-l-lg last:rounded-r-lg";
/** As linhas da tabela. */
export const LINHAS = "[&>tr]:transition-colors [&>tr:hover]:bg-black/[.03]";

/** O título de uma parte da página. */
export const TITULO_DA_PARTE = "text-[0.9375rem] font-medium tracking-[-.01em] text-[#282525]";
/** O nome de um dado, junto do valor dele. */
export const ROTULO = "text-[0.75rem] font-normal text-black/55";

/** A situação, em palavra: a cor diz o que pede atenção, sem moldura nem caixa alta. */
export function Etiqueta({ texto, cor }: { texto: string; cor: string }) {
  return <span className="inline-block shrink-0 text-[0.75rem] font-normal" style={{ color: cor }}>{texto}</span>;
}

/** As partes de uma tela e os filtros de uma lista: só a escolhida tem fundo, como "Eventos" e "Espaços" na Programação. */
export function Escolhas<T extends string>({ rotulo, itens, ativo, aoEscolher }: { rotulo: string; itens: readonly { id: T; rotulo: string }[]; ativo: T; aoEscolher?: (id: T) => void }) {
  return (
    <div role="group" aria-label={rotulo} className="-ml-3 flex flex-wrap gap-1">
      {itens.map(i => (
        <button key={i.id} type="button" aria-pressed={ativo === i.id} onClick={() => aoEscolher?.(i.id)}
          className={`min-h-9 rounded-full px-3 text-[0.8125rem] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] ${ativo === i.id ? "bg-black/[.06] text-[#282525]" : "text-black/55 hover:bg-black/[.03] hover:text-[#282525]"}`}>{i.rotulo}</button>
      ))}
    </div>
  );
}

/** Os números de uma tela numa superfície só: todos em linha quando cabem, dois a dois quando não. */
export function Numeros({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <section aria-label={rotulo} className={`@container ${SUPERFICIE}`}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 px-5 py-6 @[40rem]:auto-cols-fr @[40rem]:grid-flow-col @[40rem]:grid-cols-none @[40rem]:gap-x-6 @[40rem]:px-6">{children}</div>
    </section>
  );
}

/** Um número: o valor primeiro, o nome embaixo. Zero fica apagado. A letra acompanha a largura da coluna, para o valor caber inteiro no celular. */
export function Indicador({ rotulo, valor, apoio, zerado = false }: { rotulo: string; valor: string; apoio?: string; zerado?: boolean }) {
  return (
    <div className="@container min-w-0">
      <p className={`whitespace-nowrap text-[clamp(.875rem,12.5cqi,1.625rem)] font-medium leading-none tabular-nums tracking-[-.03em] ${zerado ? "text-black/30" : "text-[#282525]"}`}>{valor}</p>
      <p className="mt-2.5 text-[0.75rem] text-black/65">{rotulo}</p>
      {apoio && <p className="mt-0.5 text-[0.75rem] leading-snug text-black/50">{apoio}</p>}
    </div>
  );
}

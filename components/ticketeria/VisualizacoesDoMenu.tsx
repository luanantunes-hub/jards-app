"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useId } from "react";
import { Archive, ChevronDown } from "lucide-react";
import { arquivarVisualizacao, estaArquivada, idDoSeu, irAoPainel, PRONTAS, useListaAberta, useVisualizacoes } from "@/lib/ticketeria/visualizacoes";

/**
 * As visualizações do Início no menu lateral da Ticketeria, alinhadas como subitens de "Início" (pedido do dono, 18/12/2026),
 * como o histórico de um assistente: as que a pessoa criou
 * perguntando (mais novas em cima) e as prontas. Cada uma abre o Início nela (`/ingressos?v=…`) e pode ser arquivada: a arquivada
 * some da lista (pedido do dono, 18/12/2026), sem grupo de arquivadas; fica no banco, e fazer de novo a mesma pergunta a traz de volta. A seta na linha de "Início" abre e recolhe a lista; o clique numa
 * visualização rola a página até o painel.
 */
export function VisualizacoesDoMenu({ orgId }: { orgId: string | null }) {
  const v = useVisualizacoes(orgId);
  const caminho = usePathname();
  const params = useSearchParams();
  const atual = caminho === "/ingressos" ? params.get("v") : null;
  const [listaAberta, alternarLista] = useListaAberta();
  const idDaLista = useId();
  // Já no Início, o clique rola até o painel na hora (o painel novo chega logo depois); vindo de outra página, o Início rola ao abrir.
  const aoAbrir = () => { if (caminho === "/ingressos") irAoPainel(); };

  const todas = [...v.criadas.map(c => ({ id: idDoSeu(c.id), titulo: c.titulo })), ...PRONTAS];
  const ativas = todas.filter(i => !estaArquivada(v, i.id));
  const arquivar = (id: string) => void arquivarVisualizacao(id, true);

  return (
    <>
      {/* A seta fica sobre a linha de "Início" (o item do menu, desenhado em app/(dashboard)/layout.tsx, logo acima). */}
      <button type="button" onClick={alternarLista} aria-expanded={listaAberta} aria-controls={idDaLista}
        aria-label={listaAberta ? "Recolher visualizações" : "Mostrar visualizações"} title={listaAberta ? "Recolher" : "Mostrar visualizações"}
        className="absolute right-1 top-[0.25rem] grid size-[1.625rem] place-items-center rounded-md text-black/35 transition-colors hover:bg-black/[.06] hover:text-[#282525]">
        <ChevronDown size={14} aria-hidden="true" className={`transition-transform duration-200 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none ${listaAberta ? "" : "-rotate-90"}`} />
      </button>
    <div id={idDaLista} inert={!listaAberta} className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none ${listaAberta ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
    <section aria-label="Visualizações do Início" className="mb-1.5 ml-[1.125rem] mt-0.5 min-h-0 overflow-hidden border-l border-black/[.08] pl-1.5">
      <ul className="m-0 list-none space-y-px p-0">
        {ativas.map(i => (
          <Item key={i.id} id={i.id} titulo={i.titulo} ativo={atual === i.id} aoAbrir={aoAbrir} acao={{ rotulo: `Arquivar ${i.titulo}`, Icone: Archive, fazer: () => arquivar(i.id) }} />
        ))}
      </ul>
    </section>
    </div>
    </>
  );
}

function Item({ id, titulo, ativo, aoAbrir, acao }: { id: string; titulo: string; ativo: boolean; aoAbrir: () => void; acao: { rotulo: string; Icone: typeof Archive; fazer: () => void } }) {
  return (
    <li className="group/visualizacao relative">
      <Link href={`/ingressos?v=${encodeURIComponent(id)}`} prefetch={false} scroll={false} onClick={aoAbrir} aria-current={ativo ? "page" : undefined} title={titulo}
        className={`block truncate rounded-lg py-[0.4375rem] pl-2.5 pr-9 text-[0.8125rem] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#282525]/40 ${
          ativo ? "bg-black/[.06] text-[#282525]" : "text-black/55 hover:bg-black/[.04] hover:text-[#282525]"
        }`}>
        {titulo}
      </Link>
      <button type="button" aria-label={acao.rotulo} title={acao.rotulo} onClick={acao.fazer}
        className="absolute right-1 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-black/40 opacity-0 transition hover:bg-black/[.06] hover:text-[#282525] focus-visible:opacity-100 group-hover/visualizacao:opacity-100 max-md:opacity-100">
        <acao.Icone size={14} aria-hidden="true" />
      </button>
    </li>
  );
}

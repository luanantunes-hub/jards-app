"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { Archive, ArchiveRestore, ChevronDown } from "lucide-react";
import { arquivarVisualizacao, estaArquivada, idDoSeu, irAoPainel, PRONTAS, useListaAberta, useVisualizacoes } from "@/lib/ticketeria/visualizacoes";

/**
 * As visualizações do Início no menu lateral da Ticketeria, alinhadas como subitens de "Início" (pedido do dono, 18/12/2026),
 * como o histórico de um assistente: as que a pessoa criou
 * perguntando (mais novas em cima) e as prontas. Cada uma abre o Início nela (`/ingressos?v=…`) e pode ser arquivada;
 * as arquivadas ficam num grupo recolhido no fim, de onde voltam. A seta na linha de "Início" abre e recolhe a lista; o clique numa
 * visualização rola a página até o painel.
 */
export function VisualizacoesDoMenu({ orgId }: { orgId: string | null }) {
  const v = useVisualizacoes(orgId);
  const caminho = usePathname();
  const params = useSearchParams();
  const atual = caminho === "/ingressos" ? params.get("v") : null;
  const [verArquivadas, setVerArquivadas] = useState(false);
  const [listaAberta, alternarLista] = useListaAberta();
  const idLista = useId();
  const idDaLista = useId();
  // Já no Início, o clique rola até o painel na hora (o painel novo chega logo depois); vindo de outra página, o Início rola ao abrir.
  const aoAbrir = () => { if (caminho === "/ingressos") irAoPainel(); };

  const todas = [...v.criadas.map(c => ({ id: idDoSeu(c.id), titulo: c.titulo })), ...PRONTAS];
  const ativas = todas.filter(i => !estaArquivada(v, i.id));
  const guardadas = todas.filter(i => estaArquivada(v, i.id));
  const arquivar = (id: string) => void arquivarVisualizacao(id, true);
  const desarquivar = (id: string) => void arquivarVisualizacao(id, false);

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
      {guardadas.length > 0 && (
        <div className="mt-1">
          <button type="button" aria-expanded={verArquivadas} aria-controls={idLista} onClick={() => setVerArquivadas(a => !a)}
            className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[0.75rem] text-black/40 transition-colors hover:bg-black/[.04] hover:text-[#282525]">
            <span>Arquivadas</span>
            <span className="tabular-nums">{guardadas.length}</span>
            <ChevronDown size={13} aria-hidden="true" className={`ml-auto transition-transform duration-200 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none ${verArquivadas ? "rotate-180" : ""}`} />
          </button>
          <div id={idLista} inert={!verArquivadas} className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none ${verArquivadas ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
            <ul className="m-0 list-none space-y-px overflow-hidden p-0">
              {guardadas.map(i => (
                <Item key={i.id} id={i.id} titulo={i.titulo} ativo={atual === i.id} apagado aoAbrir={aoAbrir} acao={{ rotulo: `Desarquivar ${i.titulo}`, Icone: ArchiveRestore, fazer: () => desarquivar(i.id) }} />
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
    </div>
    </>
  );
}

function Item({ id, titulo, ativo, apagado, aoAbrir, acao }: { id: string; titulo: string; ativo: boolean; apagado?: boolean; aoAbrir: () => void; acao: { rotulo: string; Icone: typeof Archive; fazer: () => void } }) {
  return (
    <li className="group/visualizacao relative">
      <Link href={`/ingressos?v=${encodeURIComponent(id)}`} prefetch={false} scroll={false} onClick={aoAbrir} aria-current={ativo ? "page" : undefined} title={titulo}
        className={`block truncate rounded-lg py-[0.4375rem] pl-2.5 pr-9 text-[0.8125rem] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#282525]/40 ${
          ativo ? "bg-black/[.06] text-[#282525]" : apagado ? "text-black/35 hover:bg-black/[.04] hover:text-[#282525]" : "text-black/55 hover:bg-black/[.04] hover:text-[#282525]"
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

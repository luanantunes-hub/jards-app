"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useId, useState } from "react";
import { Archive, ArchiveRestore, ChevronDown } from "lucide-react";
import { idDoSeu, PRONTAS, useVisualizacoes } from "@/lib/ticketeria/visualizacoes";

/**
 * A lista de visualizações no menu lateral da Ticketeria, como o histórico de um assistente: as que a pessoa criou
 * perguntando (mais novas em cima) e as prontas. Cada uma abre o Início nela (`/ingressos?v=…`) e pode ser arquivada;
 * as arquivadas ficam num grupo recolhido no fim, de onde voltam.
 */
export function VisualizacoesDoMenu({ orgId }: { orgId: string | null }) {
  const [v, mudar] = useVisualizacoes(orgId);
  const caminho = usePathname();
  const params = useSearchParams();
  const atual = caminho === "/ingressos" ? params.get("v") : null;
  const [verArquivadas, setVerArquivadas] = useState(false);
  const idLista = useId();

  const todas = [...v.seus.map(s => ({ id: idDoSeu(s.chave), titulo: s.receita.titulo })), ...PRONTAS];
  const arquivadas = new Set(v.arquivadas);
  const ativas = todas.filter(i => !arquivadas.has(i.id));
  const guardadas = todas.filter(i => arquivadas.has(i.id));
  const arquivar = (id: string) => mudar(g => ({ ...g, arquivadas: [...g.arquivadas.filter(x => x !== id), id] }));
  const desarquivar = (id: string) => mudar(g => ({ ...g, arquivadas: g.arquivadas.filter(x => x !== id) }));

  return (
    <section aria-label="Visualizações" className="mt-6">
      <p className="mb-1 px-2.5 text-[0.6875rem] text-black/40">Visualizações</p>
      <ul className="m-0 list-none space-y-px p-0">
        {ativas.map(i => (
          <Item key={i.id} id={i.id} titulo={i.titulo} ativo={atual === i.id} acao={{ rotulo: `Arquivar ${i.titulo}`, Icone: Archive, fazer: () => arquivar(i.id) }} />
        ))}
      </ul>
      {guardadas.length > 0 && (
        <div className="mt-3">
          <button type="button" aria-expanded={verArquivadas} aria-controls={idLista} onClick={() => setVerArquivadas(a => !a)}
            className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-left text-[0.75rem] text-black/40 transition-colors hover:bg-black/[.04] hover:text-[#282525]">
            <span>Arquivadas</span>
            <span className="tabular-nums">{guardadas.length}</span>
            <ChevronDown size={13} aria-hidden="true" className={`ml-auto transition-transform duration-200 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none ${verArquivadas ? "rotate-180" : ""}`} />
          </button>
          <div id={idLista} inert={!verArquivadas} className={`grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(.22,1,.36,1)] motion-reduce:transition-none ${verArquivadas ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
            <ul className="m-0 list-none space-y-px overflow-hidden p-0">
              {guardadas.map(i => (
                <Item key={i.id} id={i.id} titulo={i.titulo} ativo={atual === i.id} apagado acao={{ rotulo: `Desarquivar ${i.titulo}`, Icone: ArchiveRestore, fazer: () => desarquivar(i.id) }} />
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function Item({ id, titulo, ativo, apagado, acao }: { id: string; titulo: string; ativo: boolean; apagado?: boolean; acao: { rotulo: string; Icone: typeof Archive; fazer: () => void } }) {
  return (
    <li className="group/visualizacao relative">
      <Link href={`/ingressos?v=${encodeURIComponent(id)}`} prefetch={false} scroll={false} aria-current={ativo ? "page" : undefined} title={titulo}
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

"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Pencil, Plus, X } from "lucide-react";
import { IconeDoMenu } from "@/components/ticketeria/icones-do-menu";
import { MAX_DO_NOME, MAX_TELAS, guardarMenu, lerMenu, menuDeFabrica, montarMenu, nomeDeTela, nomeLivre, nomearNoMenu, type ItemDoMenu } from "@/lib/ticketeria/meu-espaco";
import { arrumarOMenu, useMeuEspaco } from "@/lib/ticketeria/meu-espaco-guardado";
import { trocarNoEspaco } from "@/lib/ticketeria/pedir-ao-app";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#7259B5]";
const BOTAO = `grid size-8 flex-none place-items-center rounded-lg text-black/40 transition hover:bg-black/[.06] hover:text-[#282525] ${FOCO}`;

/**
 * O menu lateral aberto para arrumar, ali mesmo no lugar dele: a alça arrasta, o × tira, o + de baixo traz de volta e o lápis troca o nome. Cada gesto já vale e dá para
 * desfazer no chat. Início e Financeiro mudam de lugar, mas não saem.
 */
export function ArrumarMenu({ orgId, aoSair }: { orgId: string | null; /** Vai para outra página: fecha a gaveta do celular. */ aoSair: () => void }) {
  const { espaco } = useMeuEspaco(orgId), router = useRouter(), idFixo = useId();
  const [nomeando, setNomeando] = useState<string | null>(null);
  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const { dentro, fora } = montarMenu(espaco), hrefs = dentro.map(i => i.href);
  const guardar = (novos: string[], texto: string) => void trocarNoEspaco("menu", guardarMenu(espaco, novos), texto);
  function soltar({ active, over }: DragEndEvent) {
    const de = hrefs.indexOf(String(active.id)), para = hrefs.indexOf(String(over?.id));
    if (de >= 0 && para >= 0 && de !== para) guardar(arrayMove(hrefs, de, para), `${dentro[de].rotulo} mudou de lugar no menu`);
  }
  function nomear(i: ItemDoMenu, escrito: string) {
    setNomeando(null);
    const nome = nomeDeTela(escrito);
    if (!nome || nome === i.rotulo) return;
    if (i.propria) { const id = i.href.split("/").pop()!, livre = nomeLivre(nome, espaco.telas, id); void trocarNoEspaco("telas", espaco.telas.map(t => (t.id === id ? { ...t, nome: livre } : t)), `A tela agora se chama ${livre}`); }
    else void trocarNoEspaco("menu", nomearNoMenu(lerMenu(espaco.menu, espaco.telas), espaco, i.href, nome), `${i.rotulo} agora se chama ${nome} no menu`);
  }
  // Depois de Configurações não entra nada sozinho: ela fecha o menu.
  const trazer = (i: ItemDoMenu) => { const fim = hrefs.indexOf("/ingressos/integracoes"), onde = fim < 0 ? hrefs.length : fim; guardar([...hrefs.slice(0, onde), i.href, ...hrefs.slice(onde)], `${i.rotulo} entrou no menu`); };
  return (
    <section aria-label="Arrumar o menu" className="painel-entra min-w-0" onKeyDown={e => { if (e.key === "Escape" && !nomeando) { e.stopPropagation(); arrumarOMenu(false); } }}>
      <div className="mb-2 flex items-center justify-between gap-2 pl-2">
        <p className="m-0 text-[0.75rem] text-black/50">Arraste, tire ou renomeie</p>
        <button type="button" onClick={() => arrumarOMenu(false)} className={`min-h-8 rounded-lg bg-[#1C0E33] px-3 text-[0.75rem] text-white transition hover:bg-[#2D1A53] ${FOCO}`}>Pronto</button>
      </div>
      <DndContext id={idFixo} sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar}>
        <SortableContext items={hrefs} strategy={verticalListSortingStrategy}>
          <ul className="m-0 list-none space-y-0.5 p-0">
            {dentro.map(i => <Linha key={i.href} item={i} nomeando={nomeando === i.href} aoNomear={() => setNomeando(i.href)} aoGravarNome={v => nomear(i, v)} aoTirar={i.fixa ? undefined : () => guardar(hrefs.filter(h => h !== i.href), `${i.rotulo} saiu do menu`)} />)}
          </ul>
        </SortableContext>
      </DndContext>
      {fora.length > 0 && (
        <>
          <p className="m-0 mb-1 mt-5 pl-2 text-[0.75rem] text-black/50">Fora do menu</p>
          <ul className="m-0 list-none space-y-0.5 p-0">
            {fora.map(i => {
              return (
                <li key={i.href}>
                  <button type="button" onClick={() => trazer(i)} aria-label={`Pôr ${i.rotulo} no menu`} className={`flex min-h-9 w-full items-center gap-2.5 rounded-lg pl-2.5 pr-1 text-left text-[0.8125rem] text-black/50 transition hover:bg-black/[.04] hover:text-[#282525] ${FOCO}`}>
                    <IconeDoMenu href={i.href} className="flex-none" /><span className="min-w-0 flex-1 truncate">{i.rotulo}</span><Plus size={15} className="mr-1.5 flex-none text-black/40" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <div className="mt-4 flex flex-col items-start gap-0.5 border-t border-black/[.08] pt-3">
        {espaco.telas.length < MAX_TELAS && <button type="button" onClick={() => { arrumarOMenu(false); aoSair(); router.push("/ingressos/minhas/nova"); }} className={`min-h-9 rounded-lg px-2.5 text-[0.8125rem] text-black/55 transition hover:bg-black/[.04] hover:text-[#282525] ${FOCO}`}>Criar uma tela</button>}
        {!menuDeFabrica(espaco) && <button type="button" onClick={() => void trocarNoEspaco("menu", [], "O menu voltou ao original")} className={`min-h-9 rounded-lg px-2.5 text-[0.8125rem] text-black/55 transition hover:bg-black/[.04] hover:text-[#282525] ${FOCO}`}>Voltar ao original</button>}
      </div>
    </section>
  );
}

function Linha({ item, nomeando, aoNomear, aoGravarNome, aoTirar }: { item: ItemDoMenu; nomeando: boolean; aoNomear: () => void; aoGravarNome: (v: string) => void; aoTirar?: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: item.href });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={`group/linha flex min-h-9 items-center rounded-lg bg-white ${isDragging ? "relative z-10 shadow-[0_8px_24px_-8px_rgba(20,10,45,.35)]" : ""}`}>
      <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Arrastar ${item.rotulo}`} className={`${BOTAO} w-6 cursor-grab touch-none active:cursor-grabbing`}><GripVertical size={14} aria-hidden="true" /></button>
      {nomeando ? <CampoDoNome rotulo={item.rotulo} aoGravar={aoGravarNome} /> : (
        <span title={item.fixa} className="flex min-w-0 flex-1 items-center gap-2.5 text-[0.8125rem] text-[#282525]"><IconeDoMenu href={item.href} className="flex-none text-black/55" /><span className="min-w-0 truncate">{item.rotulo}</span></span>
      )}
      {!nomeando && <button type="button" onClick={aoNomear} aria-label={`Renomear ${item.rotulo}`} className={BOTAO}><Pencil size={13} aria-hidden="true" /></button>}
      {!nomeando && (aoTirar ? <button type="button" onClick={aoTirar} aria-label={`Tirar ${item.rotulo} do menu`} className={BOTAO}><X size={15} aria-hidden="true" /></button> : <span className="size-8 flex-none" />)}
    </li>
  );
}

function CampoDoNome({ rotulo, aoGravar }: { rotulo: string; aoGravar: (v: string) => void }) {
  const [texto, setTexto] = useState(rotulo);
  return <input autoFocus aria-label={`Nome novo de ${rotulo}`} value={texto} maxLength={MAX_DO_NOME} onChange={e => setTexto(e.target.value)} onBlur={() => aoGravar(texto)}
    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } if (e.key === "Escape") { e.stopPropagation(); aoGravar(rotulo); } }}
    className="h-8 min-w-0 flex-1 rounded-lg border border-[#7259B5]/40 bg-white px-2 text-[0.8125rem] text-[#282525] outline-none focus:ring-2 focus:ring-[#7259B5]/10" />;
}

"use client";

import { useId, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Arrastavel, Bloco, Numero, blocoLargo } from "@/components/ticketeria/BlocosDoPainel";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import { VersoesDaTela, type VersoesAbertas } from "@/components/ticketeria/VersoesDaTela";
import { idDoItem, nomeDoDado, nomeDoItem, type Montagem, type Tela } from "@/lib/ticketeria/montagem";
import type { BlocoCalculado, PainelCalculado } from "@/lib/ticketeria/paineis-calculo";
import type { Receita } from "@/lib/ticketeria/paineis";

const SUPERFICIE = "rounded-xl border border-black/[.08] bg-white";
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
export const idNaTela = (tela: Tela, id: string) => `${tela.id}-${id}`;
export const chaveDoDado = (r: Receita) => JSON.stringify(r);

/**
 * Uma tela que se monta e desmonta (as regras: lib/ticketeria/montagem.ts): as peças da tela e os dados trazidos do Início, na ordem da pessoa. O chat é o jeito
 * principal; no espaço entre as peças, a alça arrasta e o × tira. A peça fixa se arrasta, mas não tem ×. `partes`: o desenho de cada peça; null = não há o que mostrar.
 */
export function TelaMontavel({ tela, montagem, partes, dados, onTrocar, versoes = null, classeDaPeca = "" }: {
  /** Como a tela já esteve, com a linha do tempo aberta. */ versoes?: VersoesAbertas | null;
  /** Só nas peças com alça: a largura delas, quando o conteúdo da tela cuida da própria. */ classeDaPeca?: string;
  tela: Tela; montagem: Montagem; partes: Record<string, ReactNode>; /** Os painéis calculados, pela receita; null = não carregou. */ dados: Record<string, PainelCalculado | null>;
  onTrocar: (m: Montagem, texto: string) => void;
}) {
  const idFixo = useId();
  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const visiveis = montagem.filter(i => "dado" in i || partes[i.peca]);
  function soltar({ active, over }: DragEndEvent) {
    const de = montagem.findIndex(i => idDoItem(i) === active.id), para = montagem.findIndex(i => idDoItem(i) === over?.id);
    if (de < 0 || para < 0 || de === para) return;
    const nome = nomeDoItem(tela, montagem[de]);
    onTrocar(arrayMove(montagem, de, para), `${maiuscula(nome)} ${/^[ao]s /.test(nome) ? "mudaram" : "mudou"} de lugar`);
  }
  const corpo = (
    <DndContext id={idFixo} sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar}>
      <SortableContext items={visiveis.map(idDoItem)} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-8">
          {visiveis.map(i => {
            const id = idDoItem(i), nome = nomeDoItem(tela, i), peca = "peca" in i ? tela.pecas.find(p => p.id === i.peca) : undefined;
            if ("peca" in i && peca?.semAlca) return <div key={id} id={idNaTela(tela, id)} className="min-w-0 scroll-mt-8">{partes[i.peca]}</div>;
            return (
              <div key={id} id={idNaTela(tela, id)} className={`min-w-0 scroll-mt-10 ${classeDaPeca}`}>
                <Arrastavel id={id} rotulo={nome} de="da tela" className="min-w-0 rounded-xl bg-white" canto="right-0 -top-8"
                  tirar={peca?.fixa ? undefined : () => onTrocar(montagem.filter(x => x !== i), `${maiuscula(nome)} ${/^[ao]s /.test(nome) ? "saíram" : "saiu"} da tela`)}>
                  {"peca" in i ? partes[i.peca] : <DadoDaTela receita={i.dado} painel={dados[chaveDoDado(i.dado)]} />}
                </Arrastavel>
              </div>
            );
          })}
        </div>
      </SortableContext>
    </DndContext>
  );
  if (!versoes) return corpo;
  // Uma versão antiga só se olha: mexer nela é ficar com ela primeiro.
  return <><VersoesDaTela tela={tela} versoes={versoes} className={classeDaPeca} /><div inert={versoes.vendo !== null}>{corpo}</div></>;
}

const ehNumero = (b: BlocoCalculado) => b.tipo === "numero" || (b.tipo === "grafico" && b.visual === "numero" && !b.conectar?.length);
const comoNumero = (b: BlocoCalculado) => (b.tipo === "grafico" ? { tipo: "numero" as const, rotulo: [b.rotulo, ...b.filtros].join(" · "), formato: b.formato, valor: b.total, anterior: b.anterior, sobre: b.sobre } : (b as Extract<BlocoCalculado, { tipo: "numero" }>));

/** Um dado do Início dentro de outra tela: o título e o período juntos, e os blocos dele. */
function DadoDaTela({ receita, painel }: { receita: Receita; painel: PainelCalculado | null | undefined }) {
  const titulo = [nomeDoDado(receita), painel?.evento?.titulo].filter(Boolean).join(" · ");
  if (!painel) {
    return (
      <section aria-label={titulo} aria-busy={painel === undefined} className={`grid min-h-[12rem] place-items-center px-6 py-6 ${SUPERFICIE}`}>
        {painel === undefined ? <PolvoCarregando tamanho={48} rotulo={`Carregando ${titulo}`} /> : <p className="text-center text-[0.8125rem] text-black/55">{titulo}: não foi possível carregar</p>}
      </section>
    );
  }
  const numeros = painel.blocos.filter(ehNumero), outros = painel.blocos.filter(b => !ehNumero(b));
  if (outros.length === 1 && numeros.length === 0) return <Bloco b={outros[0]} titulo={titulo} superficie={SUPERFICIE} />;
  return (
    <section aria-label={titulo} className="min-w-0">
      <h2 className="mb-2 text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">{titulo}</h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {numeros.length > 0 && <div className={`col-span-full grid grid-cols-[repeat(auto-fit,minmax(min(10rem,100%),1fr))] gap-x-6 gap-y-5 px-6 py-6 ${SUPERFICIE}`}>{numeros.map((b, i) => <Numero key={i} b={comoNumero(b)} />)}</div>}
        {outros.map((b, i) => <div key={i} className={`min-w-0 ${blocoLargo(b) || outros.length === 1 ? "col-span-full" : ""}`}><Bloco b={b} superficie={SUPERFICIE} /></div>)}
      </div>
    </section>
  );
}

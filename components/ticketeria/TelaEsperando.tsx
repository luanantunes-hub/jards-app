import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";

/** A tela da Ticketeria antes de ter o que mostrar: carregando, com o motivo de não abrir, ou com o que falta fazer primeiro. */
export function TelaEsperando({ titulo, aviso, carregando }: { titulo: string; aviso: { texto: string; erro?: boolean } | null; carregando: string }) {
  return (
    <div className="flex min-h-full flex-col">
      <ListPageHeader title={titulo} />
      {!aviso ? <div aria-busy="true" className="grid flex-1 place-items-center py-16"><PolvoCarregando tamanho={72} rotulo={carregando} /></div>
        : aviso.erro ? <p role="alert" className="mx-4 mt-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B] md:mx-8" style={{ borderColor: "#B23B3B47" }}>{aviso.texto}</p>
          : <p className="mx-4 mt-5 rounded-xl border border-black/[.08] bg-white px-4 py-16 text-center text-[0.875rem] text-black/55 md:mx-8">{aviso.texto}</p>}
    </div>
  );
}

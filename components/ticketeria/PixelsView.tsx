"use client";

import { useState } from "react";
import { RightSheet } from "@/components/ui/RightSheet";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { Aviso, CAMPO, Rodape } from "@/components/ticketeria/FolhasDosEventos";
import { REDES_DO_PIXEL, frasesDosPixels, pixelsDoFormulario, type Pixels, type RedeDoPixel } from "@/lib/ticketeria/pixels";

// Os pixels de anúncio, em Integrações: o cartão diz quais redes estão ligadas; "Mudar" abre a folha com um campo por rede (edição sempre por folha).

const LINK = "rounded-xl text-[0.8125rem] text-black/55 underline-offset-2 transition hover:text-black/75 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";

export function CartaoDosPixels({ pixels, podeEditar = false, onMudar }: { pixels: Pixels; podeEditar?: boolean; onMudar?: () => void }) {
  return (
    <section aria-label="Pixels de anúncio" className="mt-4 rounded-xl border border-black/[.1] bg-white px-5 py-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[0.9375rem] font-normal text-[#282525]">Pixels de anúncio</h2>
          <p className="mt-1 max-w-xl text-[0.8125rem] text-black/60">{frasesDosPixels(pixels)}</p>
        </div>
        {podeEditar && onMudar && <button type="button" onClick={onMudar} className={`shrink-0 ${LINK}`}>Mudar</button>}
      </div>
    </section>
  );
}

export function PixelsSheet({ lojaId, pixels, onClose, onSaved }: { lojaId: string; pixels: Pixels; onClose: () => void; onSaved: (p: Pixels) => void }) {
  const [campos, setCampos] = useState<Partial<Record<RedeDoPixel, string>>>({ ...pixels });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(fechar: () => void) {
    const lido = pixelsDoFormulario(campos);
    if (!lido.ok) { setErro(lido.erro); return; }
    setSalvando(true);
    setErro(null);
    const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_lojas").update({ pixels: lido.pixels }).eq("id", lojaId).select("id");
    setSalvando(false);
    if (error) { setErro("Não foi possível salvar os pixels. Tente de novo."); return; }
    if (!data || data.length === 0) { setErro("Só quem edita a Ticketeria pode mudar os pixels."); return; }
    onSaved(lido.pixels);
    fechar();
  }

  return (
    <RightSheet titulo="Pixels de anúncio" onClose={onClose} footer={fechar => <Rodape fechar={fechar} salvando={salvando} rotulo="Salvar" onSalvar={() => void salvar(fechar)} />}>
      <div className="space-y-5">
        {erro && <Aviso texto={erro} />}
        <p className="text-[0.8125rem] leading-relaxed text-black/60">Cole o código de cada rede, ou o trecho inteiro que ela entrega. A página de compra avisa quando alguém vê o evento, começa a compra e paga, com o valor da venda.</p>
        {REDES_DO_PIXEL.map(({ rede, nome, ajuda, exemplo }) => (
          <label key={rede} className="block">
            <span className="text-[0.8125rem] text-[#282525]">{nome}</span>
            <input type="text" className={`${CAMPO} mt-1.5 font-mono`} value={campos[rede] ?? ""} placeholder={exemplo} spellCheck={false} autoComplete="off" disabled={salvando}
              onChange={e => setCampos(c => ({ ...c, [rede]: e.target.value }))} />
            <span className="mt-1 block text-[0.75rem] text-black/45">{ajuda}</span>
          </label>
        ))}
        <p className="text-[0.75rem] leading-relaxed text-black/45">Quem compra escolhe se aceita os cookies de anúncio. Os pixels só ligam para quem aceita.</p>
      </div>
    </RightSheet>
  );
}

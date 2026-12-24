"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";
import { REDES_DO_PIXEL, frasesDosPixels, nomeDaRede, reconhecerPixels, temPixels, type Pixels, type RedeDoPixel } from "@/lib/ticketeria/pixels";

// Os pixels de anúncio, em Integrações. Em vez de um campo por rede, um lugar só para colar (Luan, 23/12/2026: sem janelas, cada tarefa com o jeito que combina):
// o Jards vê de que rede é o código e liga na hora, com Desfazer.

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const LINK = `rounded-xl text-[0.75rem] text-black/55 underline-offset-2 transition hover:text-black/75 hover:underline disabled:opacity-50 ${FOCO}`;

export function CartaoDosPixels({ pixels, podeEditar = false, trabalhando = false, colando = null, onColar, onLigar, onTirar }: {
  pixels: Pixels; podeEditar?: boolean; trabalhando?: boolean; /** O lugar de colar está aberto: a rede pedida, ou "qualquer". */ colando?: RedeDoPixel | "qualquer" | null;
  onColar?: (rede: RedeDoPixel | "qualquer" | null) => void; onLigar?: (achados: Pixels) => void; onTirar?: (rede: RedeDoPixel) => void;
}) {
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const faltam = REDES_DO_PIXEL.filter(({ rede }) => !pixels[rede]), pedida = REDES_DO_PIXEL.find(r => r.rede === colando);
  /** Colou ou apertou Enter: reconhece e liga; `calado` = ainda digitando. */
  function ler(t: string) {
    const achados = reconhecerPixels(pedida && !/[(<]/.test(t) ? `${nomeDaRede(pedida.rede)} ${t}` : t);
    if (!temPixels(achados)) { setErro("Não reconheci esse código. Cole de novo, inteiro: o do Meta é só número, o do Google começa com G-, AW- ou GTM-, o do TikTok tem 20 letras e números."); return; }
    setTexto("");
    setErro(null);
    onLigar?.(achados);
  }
  return (
    <section aria-label="Pixels de anúncio" className="mt-4 rounded-xl border border-black/[.1] bg-white px-5 py-4">
      <h2 className="text-[0.9375rem] font-normal text-[#282525]">Pixels de anúncio</h2>
      <p className="mt-1 max-w-xl text-[0.8125rem] text-black/60">{frasesDosPixels(pixels)}</p>
      {temPixels(pixels) && (
        <ul className="mt-3 space-y-1.5">
          {REDES_DO_PIXEL.filter(({ rede }) => pixels[rede]).map(({ rede }) => (
            <li key={rede} className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.8125rem] text-[#282525]">
              <span>{nomeDaRede(rede)}</span><span className="min-w-0 break-all font-mono text-[0.75rem] text-black/50">{pixels[rede]}</span>
              {podeEditar && <button type="button" disabled={trabalhando} onClick={() => onTirar?.(rede)} aria-label={`Tirar o pixel do ${nomeDaRede(rede)}`} className={LINK}>Tirar</button>}
            </li>
          ))}
        </ul>
      )}
      {podeEditar && !colando && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {faltam.map(({ rede }) => <button key={rede} type="button" disabled={trabalhando} onClick={() => { setErro(null); onColar?.(rede); }} className={`min-h-9 rounded-full border border-black/[.12] bg-white px-3 py-1 text-[0.8125rem] text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] disabled:opacity-50 ${FOCO}`}>Ligar {nomeDaRede(rede)}</button>)}
        </div>
      )}
      {podeEditar && colando && (
        <div className="painel-entra mt-3 rounded-xl border border-[#7259B5]/25 bg-[#FBFAFD] p-3">
          <div className="flex items-start gap-2">
            <label htmlFor="colar-pixel" className="min-w-0 flex-1 text-[0.8125rem] text-[#282525]">Cole o código ou o trecho inteiro que a rede entrega<span className="mt-0.5 block text-[0.75rem] text-black/50">{pedida ? pedida.ajuda : "O Jards vê de que rede ele é."}</span></label>
            <button type="button" onClick={() => { setTexto(""); setErro(null); onColar?.(null); }} aria-label="Fechar" title="Fechar" className={`grid size-8 flex-none place-items-center rounded-full text-black/40 transition hover:bg-black/[.05] hover:text-[#282525] ${FOCO}`}><X size={15} aria-hidden="true" /></button>
          </div>
          <textarea id="colar-pixel" autoFocus rows={2} value={texto} spellCheck={false} autoComplete="off" disabled={trabalhando} placeholder={pedida?.exemplo ?? "G-ABC123XYZ"}
            onChange={e => { setTexto(e.target.value); setErro(null); }} onPaste={e => { const t = e.clipboardData.getData("text"); if (!texto.trim() && t.trim()) { e.preventDefault(); setTexto(t); ler(t); } }}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (texto.trim()) ler(texto); } else if (e.key === "Escape") { e.stopPropagation(); setTexto(""); onColar?.(null); } }}
            className="mt-2 block max-h-40 w-full resize-y rounded-xl border border-black/[.12] bg-white px-3 py-2 font-mono text-[0.8125rem] text-[#282525] outline-none transition placeholder:text-black/30 focus:border-[#7259B5]/40 focus:ring-2 focus:ring-[#7259B5]/10 disabled:opacity-60" />
          {erro && <div className="mt-2"><Aviso texto={erro} /></div>}
          {texto.trim() && !erro && <div className="mt-2 flex justify-end"><button type="button" disabled={trabalhando} onClick={() => ler(texto)} className={`min-h-9 rounded-xl bg-[#1C0E33] px-3.5 text-[0.8125rem] text-white transition hover:bg-[#2a1748] disabled:opacity-50 ${FOCO}`}>{trabalhando ? "Ligando…" : "Ligar"}</button></div>}
        </div>
      )}
      {(temPixels(pixels) || colando) && <p className="mt-3 text-[0.75rem] leading-relaxed text-black/45">Quem compra escolhe se aceita os cookies de anúncio. Os pixels só ligam para quem aceita.</p>}
    </section>
  );
}

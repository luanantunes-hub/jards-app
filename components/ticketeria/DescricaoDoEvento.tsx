"use client";

import { useRef, useState } from "react";
import { CampoRico } from "@/components/ticketeria/CampoRico";
import { LojaDoSite, MelhorarTexto } from "@/components/ticketeria/MelhorarTexto";
import { DESISTIR, FAZER } from "@/components/ticketeria/NaPagina";
import { TextoRico } from "@/components/ticketeria/TextoRico";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";

const MAX = 5000;

/** A descrição do evento, como o público a lê; um toque nela abre o lugar de escrever, ali mesmo. */
export function DescricaoDoEvento({ eventoId, lojaId, descricao, editavel, aoMudar }: { eventoId: string; lojaId: string; descricao: string | null; editavel: boolean; aoMudar: () => void }) {
  const [texto, setTexto] = useState<string | null>(null), [salvando, setSalvando] = useState(false), [erro, setErro] = useState<string | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const fechar = () => { setTexto(null); setErro(null); requestAnimationFrame(() => botao.current?.focus({ preventScroll: true })); };
  async function salvar() {
    const novo = (texto ?? "").trim();
    if (novo.length > MAX) { setErro("A descrição pode ter até 5.000 letras."); return; }
    setSalvando(true);
    const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_eventos").update({ descricao: novo || null }).eq("id", eventoId).select("id");
    setSalvando(false);
    if (error || !data?.length) { setErro(error ? mensagemDoErroDoEvento(error) : "Você não pode mudar este evento."); return; }
    aoMudar();
    fechar();
  }
  if (texto !== null) return (
    <LojaDoSite.Provider value={lojaId}>
      <div className="painel-entra mt-3 w-full max-w-2xl">
        <CampoRico rotulo="Descrição do evento" valor={texto} onChange={setTexto} max={MAX} linhas={6} focar desabilitado={salvando} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); fechar(); } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void salvar(); } }} />
        <MelhorarTexto texto={texto} max={MAX} aoUsar={setTexto} desabilitado={salvando} />
        {erro && <p role="alert" className="mt-1.5 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => void salvar()} disabled={salvando} className={FAZER}>{salvando ? "Salvando…" : "Salvar"}</button>
          <button type="button" onClick={fechar} disabled={salvando} className={DESISTIR}>Cancelar</button>
        </div>
      </div>
    </LojaDoSite.Provider>
  );
  const lida = descricao && <TextoRico texto={descricao} semLinks={editavel} className="max-h-[7.5rem] space-y-2 overflow-hidden text-[0.8125rem] text-black/65" />;
  if (!editavel) return lida ? <div className="mt-3 max-w-2xl">{lida}</div> : null;
  return (
    <button ref={botao} id="descricao-do-evento" type="button" onClick={() => setTexto(descricao ?? "")} aria-label={descricao ? "Mudar a descrição" : undefined} className="-mx-2 mt-2 block w-[calc(100%+1rem)] max-w-2xl rounded-lg px-2 py-1 text-left transition hover:bg-[#7259B5]/[.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">
      {lida || <span className="text-[0.8125rem] text-black/45">Escrever a descrição</span>}
    </button>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";

/**
 * Confirmar no próprio lugar, em vez de uma janela do navegador: o botão vira a pergunta com as duas saídas, ali onde estava. Serve ao que não volta atrás
 * (apagar, desconectar). O foco vai para a saída que não muda nada.
 */
export function ConfirmarAqui({ rotulo, pergunta, sim, nao = "Manter", ocupado, rotuloOcupado, onSim, className }: {
  rotulo: string; pergunta: string; sim: string; nao?: string; ocupado?: boolean; rotuloOcupado?: string; onSim?: () => void; className: string;
}) {
  const [perguntando, setPerguntando] = useState(false);
  const manter = useRef<HTMLButtonElement>(null), botao = useRef<HTMLButtonElement>(null), voltou = useRef(false);
  useEffect(() => {
    if (perguntando) manter.current?.focus({ preventScroll: true });
    else if (voltou.current) { voltou.current = false; botao.current?.focus({ preventScroll: true }); }
  }, [perguntando]);
  const desistir = () => { voltou.current = true; setPerguntando(false); };
  if (!perguntando || ocupado) return <button ref={botao} type="button" onClick={() => setPerguntando(true)} disabled={ocupado} className={className}>{ocupado && rotuloOcupado ? rotuloOcupado : rotulo}</button>;
  return (
    <span role="group" aria-label={pergunta} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); desistir(); } }} className="painel-entra inline-flex max-w-full flex-wrap items-center justify-end gap-x-2 gap-y-1.5 whitespace-normal text-left text-[0.75rem] text-black/60">
      <span className="min-w-0 max-w-[26rem]">{pergunta}</span>
      <span className="inline-flex flex-none gap-1.5">
        <button ref={manter} type="button" onClick={desistir} className={`min-h-9 rounded-xl px-3 py-1.5 text-black/60 transition hover:bg-black/[.04] hover:text-[#282525] ${FOCO}`}>{nao}</button>
        <button type="button" onClick={() => { setPerguntando(false); onSim?.(); }} className={`min-h-9 rounded-xl border border-[#B23B3B]/35 bg-white px-3 py-1.5 text-[#B23B3B] transition hover:bg-[#B23B3B]/[.06] ${FOCO}`}>{sim}</button>
      </span>
    </span>
  );
}

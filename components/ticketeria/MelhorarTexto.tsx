"use client";

import { TextoRico } from "@/components/ticketeria/TextoRico";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { JEITOS_DO_TEXTO, MIN_PARA_REESCREVER, ROTULO_DO_JEITO, type JeitoDoTexto } from "@/lib/ticketeria/texto-do-site";

/** A loja do site que está sendo editado: a IA dos textos é da conta dela. */
export const LojaDoSite = createContext<string | null>(null);

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const JEITO = `min-h-8 rounded-full border border-black/[.12] bg-white px-2.5 py-1 text-[0.75rem] text-black/60 transition hover:border-[#7259B5]/50 hover:text-[#282525] disabled:opacity-50 ${FOCO}`;

/**
 * Embaixo de um texto do site: a IA o reescreve do jeito escolhido, e a sugestão aparece logo abaixo do texto da pessoa, para comparar. Nada troca sozinho, e depois de usar
 * dá para voltar ao texto de antes.
 */
export function MelhorarTexto({ texto, max, aoUsar, desabilitado = false, jaPedido }: { texto: string; max: number; aoUsar: (t: string) => void; desabilitado?: boolean; /** O chat já pediu este jeito ao abrir o bloco. */ jaPedido?: JeitoDoTexto }) {
  const loja = useContext(LojaDoSite);
  const [pedindo, setPedindo] = useState<JeitoDoTexto | null>(jaPedido ?? null);
  const [sugestao, setSugestao] = useState<{ texto: string; jeito: JeitoDoTexto } | null>(null);
  const [antes, setAntes] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const vez = useRef(0), feito = useRef(false);

  async function buscar(jeito: JeitoDoTexto) {
    const minha = ++vez.current;
    let r: { texto?: string; teto?: boolean; desligada?: boolean; aviso?: string };
    try {
      const resposta = await fetch(`/api/ticketeria/lojas/${loja}/site/texto`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texto: texto.trim(), jeito, max }) });
      r = resposta.ok ? await resposta.json() : { aviso: "Não deu agora. Tente de novo." };
    } catch { r = { aviso: "Sem conexão. Tente de novo." }; }
    if (minha !== vez.current) return;
    setPedindo(null);
    if (avisouTeto(r, ROTULO_DO_JEITO[jeito])) return;
    if (r.texto) setSugestao({ texto: r.texto, jeito });
    else setAviso(r.desligada ? "A escrita com IA está desligada agora." : r.aviso ?? "Não deu agora. Tente de novo.");
  }
  const pedir = (jeito: JeitoDoTexto) => { setSugestao(null); setAviso(null); setPedindo(jeito); void buscar(jeito); };
  useEffect(() => {
    if (jaPedido && !feito.current) { feito.current = true; void buscar(jaPedido); }
    // Só na abertura: depois, quem pede é a pessoa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!loja || (texto.trim().length < MIN_PARA_REESCREVER && antes === null)) return null;
  return (
    <div className="mt-2" aria-busy={pedindo !== null || undefined}>
      <div role="group" aria-label="Reescrever com a IA" className="flex flex-wrap items-center gap-1.5">
        {JEITOS_DO_TEXTO.map(j => <button key={j} type="button" disabled={desabilitado || pedindo !== null} onClick={() => pedir(j)} className={JEITO}>{pedindo === j ? "Escrevendo…" : ROTULO_DO_JEITO[j]}</button>)}
        {antes !== null && <button type="button" disabled={desabilitado} onClick={() => { aoUsar(antes); setAntes(null); }} className={`min-h-8 rounded-full px-2 text-[0.75rem] text-black/50 transition hover:text-[#282525] ${FOCO}`}>Voltar ao meu texto</button>}
      </div>
      {aviso && <p role="status" className="mt-1.5 text-[0.75rem] text-black/55">{aviso}</p>}
      {sugestao && (
        <div role="group" aria-label="Sugestão da IA" className="painel-entra mt-2 rounded-xl border border-[#7259B5]/25 bg-white p-3">
          <p className="text-[0.6875rem] text-[#5B4596]">Sugestão, {ROTULO_DO_JEITO[sugestao.jeito].toLowerCase()}</p>
          <TextoRico texto={sugestao.texto} semLinks className="mt-1 max-h-60 space-y-2 overflow-y-auto text-[0.8125rem] text-[#282525]" />
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <button type="button" disabled={desabilitado} onClick={() => { setAntes(texto); aoUsar(sugestao.texto); setSugestao(null); }} className={`min-h-8 rounded-xl bg-[#1C0E33] px-3 text-[0.75rem] text-white transition hover:bg-[#2a1748] disabled:opacity-50 ${FOCO}`}>Usar a sugestão</button>
            <button type="button" disabled={desabilitado || pedindo !== null} onClick={() => pedir(sugestao.jeito)} className={JEITO}>Outra</button>
            <button type="button" onClick={() => setSugestao(null)} className={`min-h-8 rounded-xl px-2 text-[0.75rem] text-black/50 transition hover:text-[#282525] ${FOCO}`}>Manter o meu</button>
          </div>
        </div>
      )}
    </div>
  );
}

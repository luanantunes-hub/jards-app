"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { X } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import type { CampoDoCartao, PerguntaDoCartao } from "@/lib/ticketeria/cartao";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]";
const PRONTA = `min-h-7 rounded-full border border-black/12 bg-white px-3 py-1 text-left text-[0.75rem] leading-tight text-[#282525] transition hover:border-black/30 ${FOCO}`;
/** Até aqui as opções de um campo aparecem todas, para um toque só; acima, viram lista. */
const OPCOES_A_VISTA = 6;

/**
 * O cartão de conferência da Ticketeria (Luan, 23/12/2026), em cima do chat, no lugar das janelas de formulário: mostra o que foi entendido, campo por
 * campo, e a pessoa toca no que quiser corrigir. Os campos vêm prontos de cada tela (lib/ticketeria/cartao.ts); aqui não há regra de cupom nem de nada.
 * Com `confirmar`, é algo novo, que só vale depois do botão; sem ele, cada campo grava ao ser corrigido.
 */
export function CartaoDeConferencia({ titulo, situacao, campos, pergunta, nota, erro, ocupado, confirmar, acao, onMudar = () => null, onResponder, onFechar, rotuloDeFechar = "Fechar", children }: {
  titulo: string; situacao?: ReactNode; campos: readonly CampoDoCartao[]; pergunta?: PerguntaDoCartao | null; /** O que a pessoa pediu e não entrou. */ nota?: string | null; erro?: string | null; ocupado?: boolean;
  confirmar?: { rotulo: string; pronto: boolean; fazer: () => void }; acao?: { rotulo: string; fazer: () => void };
  /** Devolve o erro do campo, ou null se valeu. Sem ele, os campos só se leem. */ onMudar?: (chave: string, texto: string) => string | null | Promise<string | null>;
  onResponder: (frase: string) => void; onFechar: () => void; rotuloDeFechar?: string; /** O que a tela mostra entre os campos e a pergunta (os ingressos de uma compra). */ children?: ReactNode;
}) {
  const [aberto, setAberto] = useState<string | null>(null);
  const campo = campos.find(c => c.chave === aberto && c.editor);
  return (
    <section aria-label={titulo} className="painel-entra mb-2 max-h-[min(70dvh,32rem)] overflow-y-auto rounded-2xl border border-black/[.08] bg-[#F7F7F5] px-4 pb-3 pt-3">
      <div className="flex items-start gap-3 max-[26rem]:flex-wrap max-[26rem]:justify-end max-[26rem]:gap-y-1">
        <div className="min-w-0 flex-1 max-[26rem]:basis-full">
          <p className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1 text-[0.9375rem] text-[#282525] [overflow-wrap:anywhere]">{titulo}{situacao}</p>
        </div>
        <div className="flex flex-none items-center gap-1">
          {ocupado ? <PolvoCarregando tamanho={24} rotulo="Gravando" /> : (
            <>
              {acao && <button type="button" onClick={acao.fazer} className={`h-7 rounded px-2.5 text-[0.75rem] text-black/55 transition hover:bg-black/[.05] hover:text-[#282525] ${FOCO}`}>{acao.rotulo}</button>}
              <button type="button" onClick={onFechar} aria-label={rotuloDeFechar} title={rotuloDeFechar} className={`grid size-7 place-items-center rounded text-black/35 transition hover:bg-black/[.05] hover:text-black/65 ${FOCO}`}><X size={14} aria-hidden="true" /></button>
              {confirmar && <button type="button" onClick={confirmar.fazer} disabled={!confirmar.pronto} className={`h-7 rounded bg-[#1C0E33] px-3 text-[0.75rem] text-white transition hover:bg-[#2a1748] disabled:bg-transparent disabled:text-black/35 ${FOCO}`}>{confirmar.rotulo}</button>}
            </>
          )}
        </div>
      </div>

      <dl className="-mx-2 mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1 sm:grid-cols-3 lg:grid-cols-6">
        {campos.map(c => {
          const texto = <span className={`block text-[0.8125rem] leading-snug tabular-nums [overflow-wrap:anywhere] ${c.texto ? "text-[#282525]" : "text-black/40"}`}>{c.texto ?? c.vazio}{c.sugerido && <span className="block text-[0.6875rem] text-black/45">sugestão</span>}</span>;
          return (
            <div key={c.chave} className="min-w-0">
              <dt className="px-2 text-[0.6875rem] text-black/50">{c.rotulo}</dt>
              <dd>
                {c.editor ? (
                  <button type="button" disabled={ocupado} aria-expanded={aberto === c.chave} aria-label={`${c.rotulo}: ${c.texto ?? "falta"}. Mudar`} onClick={() => setAberto(a => (a === c.chave ? null : c.chave))}
                    className={`w-full rounded px-2 py-1 text-left transition ${aberto === c.chave ? "bg-white ring-2 ring-inset ring-[#7259B5]" : c.texto ? "hover:bg-black/[.05]" : "bg-black/[.04] hover:bg-black/[.07]"} ${FOCO}`}>{texto}</button>
                ) : <div className="px-2 py-1">{texto}</div>}
              </dd>
            </div>
          );
        })}
      </dl>
      {children}

      {campo ? <EditorDoCampo key={campo.chave} campo={campo} onMudar={onMudar} onFechar={() => setAberto(null)} /> : (nota || erro || pergunta) && (
        <div className="mt-2.5 space-y-2">
          {nota && <p role="status" className="text-[0.8125rem] text-[#8A5A00] [overflow-wrap:anywhere]">{nota}</p>}
          {(erro || pergunta) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {(erro || pergunta?.pergunta) && <p role={erro ? "alert" : "status"} aria-live="polite" className={`mr-1 text-[0.8125rem] leading-snug ${erro ? "text-[#B23B3B]" : "text-[#282525]"}`}>{erro ?? pergunta?.pergunta}</p>}
              {!erro && !ocupado && pergunta?.opcoes.map(o => <button key={o.frase} type="button" onClick={() => onResponder(o.frase)} className={PRONTA}>{o.rotulo}</button>)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** O campo tocado, aberto ali mesmo: Enter ou “Pronto” vale, Esc desiste. */
function EditorDoCampo({ campo, onMudar, onFechar }: { campo: CampoDoCartao; onMudar: (chave: string, texto: string) => string | null | Promise<string | null>; onFechar: () => void }) {
  const editor = campo.editor!;
  const [texto, setTexto] = useState(editor.valor);
  const [erro, setErro] = useState<string | null>(null);
  const [gravando, setGravando] = useState(false);
  const entrada = useRef<HTMLInputElement>(null);
  useEffect(() => { entrada.current?.focus(); entrada.current?.select(); }, []);
  const id = `cartao-${campo.chave}`;

  async function valer(novo: string) {
    if (gravando) return;
    if (novo === editor.valor && campo.texto && !campo.sugerido) { onFechar(); return; }
    setGravando(true);
    const problema = await onMudar(campo.chave, novo);
    setGravando(false);
    if (problema) setErro(problema); else onFechar();
  }

  return (
    <div className="painel-entra mt-2.5" onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); onFechar(); } }}>
      {editor.tipo === "opcoes" ? (
        editor.opcoes.length <= OPCOES_A_VISTA ? (
          <div role="group" aria-label={campo.rotulo} className="flex flex-wrap gap-1.5">
            {editor.opcoes.map(o => <button key={o.value} type="button" disabled={gravando} aria-pressed={o.value === editor.valor} onClick={() => void valer(o.value)} className={`${PRONTA} ${o.value === editor.valor ? "border-[#7259B5] ring-1 ring-inset ring-[#7259B5]" : ""}`}>{o.label}</button>)}
          </div>
        ) : <div className="max-w-md"><Dropdown ariaLabel={campo.rotulo} value={editor.valor} onChange={v => void valer(v)} options={[...editor.opcoes]} disabled={gravando} /></div>
      ) : (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); void valer(texto); }} className="flex flex-wrap items-center gap-2">
          <label htmlFor={id} className="sr-only">{campo.rotulo}</label>
          <input ref={entrada} id={id} type={editor.tipo === "data" ? "date" : "text"} inputMode={editor.tipo === "numero" ? "numeric" : undefined} value={texto} placeholder={editor.exemplo} autoComplete="off" maxLength={40}
            onChange={e => { setTexto(e.target.value); setErro(null); }} aria-invalid={erro ? true : undefined} aria-describedby={erro ? `${id}-erro` : undefined}
            className="h-9 w-44 min-w-0 flex-1 rounded border border-black/[.14] bg-white px-3 text-[1rem] text-[#282525] outline-none transition placeholder:text-black/35 focus:border-[#7259B5]/50 focus:ring-2 focus:ring-[#7259B5]/10 sm:max-w-56 sm:text-[0.8125rem]" />
          <button type="submit" disabled={gravando} className={`h-9 rounded px-3 text-[0.75rem] text-[#282525] transition hover:bg-black/[.05] disabled:opacity-50 ${FOCO}`}>Pronto</button>
          {editor.tipo === "data" && editor.valor && <button type="button" disabled={gravando} onClick={() => void valer("")} className={`h-9 rounded px-2 text-[0.75rem] text-black/50 transition hover:text-[#282525] ${FOCO}`}>Sem prazo</button>}
        </form>
      )}
      {erro && <p id={`${id}-erro`} role="alert" className="mt-1.5 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
    </div>
  );
}

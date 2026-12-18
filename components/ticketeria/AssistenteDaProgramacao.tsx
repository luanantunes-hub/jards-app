"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Loader2, Mic, Square } from "lucide-react";
import { useDitado } from "@/lib/ticketeria/ditado";
import type { SituacaoDoEvento } from "@/lib/ticketeria/estados";

type Resposta = { texto: string; proposta?: object; rotulo?: string; abrir?: string; filtro?: SituacaoDoEvento; recarregar?: boolean };

/**
 * O assistente pequeno da Programação (pedido do dono, 18/12/2026): um campo curto no cabeçalho, ao lado de "Novo evento", que cria
 * e edita evento e conta como ele está. Responde numa linha logo abaixo do campo, no fluxo da página (sem janela por cima), com no
 * máximo duas opções. O que muda dados só acontece no clique da opção. A rota é /api/ticketeria/lojas/{id}/assistente.
 */
export function AssistenteDaProgramacao({ lojaId, aoFiltrar, aoMudar }: { lojaId: string; aoFiltrar: (situacao: SituacaoDoEvento | null) => void; aoMudar: () => void }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [resposta, setResposta] = useState<Resposta | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const ditado = useDitado(setTexto, aviso => setResposta({ texto: aviso }));

  async function pedir(corpo: object) {
    setOcupado(true);
    try {
      const r = await fetch(`/api/ticketeria/lojas/${lojaId}/assistente`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
      const j = (await r.json()) as Resposta & { error?: string };
      if (!r.ok || !j.texto) { setResposta({ texto: "Não deu agora. Tente de novo." }); return; }
      setResposta(j);
      if (j.filtro) aoFiltrar(j.filtro);
      if (j.recarregar) aoMudar();
      // Evento novo abre direto na página dele; a sessão criada fica com o atalho "Abrir".
      if (j.recarregar && j.abrir && "confirmar" in corpo && (corpo.confirmar as { acao?: string }).acao === "criar") router.push(j.abrir);
    } catch {
      setResposta({ texto: "Sem conexão. Tente de novo." });
    } finally {
      setOcupado(false);
    }
  }

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    if (!texto.trim() || ocupado) return;
    if (ditado.ouvindo) ditado.parar();
    aoFiltrar(null);
    void pedir({ pergunta: texto });
    setTexto("");
  };
  const fechar = () => { setResposta(null); aoFiltrar(null); };

  return (
    <div className="w-full sm:w-[19rem]">
      <form onSubmit={enviar} className="flex h-9 items-center gap-0.5 rounded-full border border-black/12 bg-white pl-3.5 pr-1 transition-colors focus-within:border-[#282525]/40">
        <label htmlFor="assistente-programacao" className="sr-only">Pedir ao assistente</label>
        <input id="assistente-programacao" value={texto} onChange={e => setTexto(e.target.value)} placeholder={ditado.ouvindo ? "Ouvindo…" : "Pergunte ou peça"} autoComplete="off" maxLength={300}
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[0.8125rem] text-[#282525] outline-none placeholder:text-black/40" />
        {ditado.suportado && (
          <button type="button" onClick={ditado.ouvindo ? ditado.parar : ditado.comecar} aria-label={ditado.ouvindo ? "Parar de ouvir" : "Falar"} aria-pressed={ditado.ouvindo}
            className={`grid size-7 flex-none place-items-center rounded-full transition-colors ${ditado.ouvindo ? "bg-[#7259B5]/10 text-[#7259B5]" : "text-black/40 hover:bg-black/5 hover:text-[#282525]"}`}>
            {ditado.ouvindo ? <Square size={10} fill="currentColor" aria-hidden="true" /> : <Mic size={14} aria-hidden="true" />}
          </button>
        )}
        <button type="submit" aria-label="Enviar" disabled={ocupado}
          className={`grid size-7 flex-none place-items-center rounded-full transition-colors ${texto.trim() || ocupado ? "bg-[#1C0E33] text-white" : "text-black/30"}`}>
          {ocupado ? <Loader2 size={13} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <CornerDownLeft size={13} aria-hidden="true" />}
        </button>
      </form>
      {resposta && (
        <div role="status" aria-live="polite" className="painel-entra px-1 pt-2">
          <p className="m-0 text-[0.75rem] leading-snug text-black/60">{resposta.texto}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {resposta.proposta && (
              <button type="button" disabled={ocupado} onClick={() => void pedir({ confirmar: resposta.proposta })}
                className="h-7 rounded-full bg-[#1C0E33] px-3 text-[0.75rem] text-white transition-transform active:scale-95 disabled:opacity-60">{resposta.rotulo ?? "Confirmar"}</button>
            )}
            {resposta.abrir && !resposta.proposta && (
              <button type="button" onClick={() => router.push(resposta.abrir!)} className="h-7 rounded-full border border-black/12 bg-white px-3 text-[0.75rem] text-[#282525] hover:bg-black/[.04]">Abrir</button>
            )}
            <button type="button" onClick={fechar} className="h-7 rounded-full px-2.5 text-[0.75rem] text-black/45 hover:text-[#282525]">{resposta.proposta ? "Descartar" : resposta.filtro ? "Limpar" : "Fechar"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

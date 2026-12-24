"use client";

import { TetoDaIA, fecharTeto } from "@/components/ticketeria/TetoDaIA";
import { useState, type ReactNode } from "react";
import { AssistentePequeno } from "@/components/ticketeria/AssistenteDaProgramacao";
import { ConversaDoChat } from "@/components/ticketeria/ConversaDoChat";
import { useConversa } from "@/components/ticketeria/useConversa";
import { tentarNoApp } from "@/lib/ticketeria/pedir-ao-app";
import { pedePainel } from "@/lib/ticketeria/conversa";
import { DuvidaDoChat } from "@/components/ticketeria/DuvidaDoChat";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";

/** O que o chat acabou de fazer, com a saída: “Desfazer”, ou outra palavra quando voltar atrás não é o mesmo que desfazer. */
export type Marca = { texto: string; volta?: { rotulo: string; fazer: () => Promise<string | null> } };

export const focarChat = () => requestAnimationFrame(() => document.getElementById("assistente-programacao")?.focus());

/**
 * A barra do chat de uma tela da Ticketeria, presa ao pé (Luan, 23/12/2026: um chat só, igual em todas). De cima para baixo: o cartão de conferência
 * (`children`), a dúvida com respostas prontas, o que acabou de mudar com “Desfazer”, e o campo. A tela só diz o que fazer com a frase (`pedir`).
 * Pergunta de conversa (dúvida técnica, mercado, “por que caiu?”) não chega à tela: a resposta abre aqui mesmo, em cima do campo.
 */
export function ChatDaTela({ pedir, dica, etiqueta = null, aoLimpar, acao, duvida, aoFecharDuvida, marca, aoMudarMarca, conversa: sobre, aoColar, children }: {
  /** Uma lista ou tabela colada no campo, que ele não saberia mostrar: true = a tela ficou com ela. */ aoColar?: (texto: string) => boolean;
  pedir: (frase: string) => Promise<{ aviso?: string; /** A tela não atende, mas é uma pergunta: vai para a conversa. */ conversar?: boolean }>; dica: string | readonly string[]; etiqueta?: string | null; aoLimpar: () => void; acao?: ReactNode;
  duvida: Duvida | null; aoFecharDuvida: () => void; marca: Marca | null; aoMudarMarca: (m: Marca | null) => void; children?: ReactNode;
  conversa: { lojaId: string | null; tela: string; /** Os eventos da casa: um título com “mercado” não é pergunta de mercado. */ titulos?: readonly string[]; /** Pedido que a própria tela faz, mesmo com cara de conversa (“simule R$ 500 por semana”). */ daTela?: (frase: string) => boolean; /** Há um cartão esperando resposta: “e às 21h” é para ele. */ respondendo?: boolean; /** Frase que não pode ir para a IA (número de conta, código): só a tela a lê. */ guardar?: (frase: string) => boolean };
}) {
  const conversa = useConversa(sobre.lojaId, sobre.tela);
  async function falar(frase: string): Promise<{ aviso?: string }> {
    fecharTeto();
    if (!sobre.guardar?.(frase) && !sobre.daTela?.(frase) && conversa.tentar(frase, sobre.titulos, sobre.respondendo)) { aoFecharDuvida(); aoMudarMarca(null); return {}; }
    conversa.fechar();
    const { conversar, ...r } = await pedir(frase);
    if (conversar && !sobre.guardar?.(frase)) conversa.perguntar(frase);
    return r;
  }
  /** Uma resposta pronta pode ser do menu, de uma tela ou da memória: “Apagar a tela”. */
  const responder = async (frase: string) => { if (await tentarNoApp(frase)) aoFecharDuvida(); else await falar(frase); };
  const [voltando, setVoltando] = useState(false);
  async function voltar() {
    if (!marca?.volta || voltando) return;
    setVoltando(true);
    const erro = await marca.volta.fazer();
    setVoltando(false);
    aoMudarMarca(erro ? { texto: erro } : null);
  }
  return (
    <div className="sticky bottom-0 z-20 mt-auto bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:px-8">
      <div className="w-full max-w-[68rem]">
        {children}
        <ConversaDoChat conversa={conversa} aoSeguir={q => { if (pedePainel(q)) void falar(q); else conversa.perguntar(q); focarChat(); }} apertada={Boolean(children)} />
        <TetoDaIA aoRepetir={frase => { void falar(frase); focarChat(); }} />
        {duvida && <DuvidaDoChat duvida={duvida} aoFechar={aoFecharDuvida} aoResponder={frase => { void responder(frase); focarChat(); }} />}
        {marca && (
          <p role="status" aria-live="polite" className="painel-entra mb-2 flex items-center gap-1 text-[0.75rem]">
            <span className="min-w-0 text-[#5B4596] [overflow-wrap:anywhere]">{marca.texto}</span>
            {marca.volta && <button type="button" onClick={() => void voltar()} disabled={voltando} className="h-6 flex-none rounded-full px-2 text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-50">{marca.volta.rotulo}</button>}
          </p>
        )}
        <AssistentePequeno pedir={falar} dica={dica} etiqueta={etiqueta} aoLimpar={aoLimpar} aoResponder={() => undefined} aoAtender={() => { aoFecharDuvida(); aoMudarMarca(null); conversa.fechar(); }} className="w-full" acao={acao} aoColar={aoColar} />
      </div>
    </div>
  );
}

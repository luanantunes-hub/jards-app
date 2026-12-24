"use client";

import { TetoDaIA, fecharTeto } from "@/components/ticketeria/TetoDaIA";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { AssistentePequeno } from "@/components/ticketeria/AssistenteDaProgramacao";
import { ConversaDoChat } from "@/components/ticketeria/ConversaDoChat";
import { useConversa } from "@/components/ticketeria/useConversa";
import { tentarNoApp } from "@/lib/ticketeria/pedir-ao-app";
import { pedePainel } from "@/lib/ticketeria/conversa";
import { DuvidaDoChat } from "@/components/ticketeria/DuvidaDoChat";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { PeDoChat, acoesNoCampo, type AcaoDoPe } from "@/components/ticketeria/PeDoChat";
import { abrirConversa, conversaAberta, focarChat, ouvirConversa } from "@/lib/ticketeria/conversa-aberta";

/** O que o chat acabou de fazer, com a saída: “Desfazer”, ou outra palavra quando voltar atrás não é o mesmo que desfazer. */
export type Marca = { texto: string; volta?: { rotulo: string; fazer: () => Promise<string | null> } };

export { focarChat };

/**
 * O chat de uma tela da Ticketeria, igual em todas (Luan, 23/12/2026) e recolhido num botão pequeno (24/12/2026, PeDoChat). Aberto, de cima para baixo: o cartão de conferência
 * (`children`), a dúvida com respostas prontas, o que acabou de mudar com “Desfazer”, e o campo. A tela só diz o que fazer com a frase (`pedir`).
 * Pergunta de conversa (dúvida técnica, mercado, “por que caiu?”) não chega à tela: a resposta abre aqui mesmo, em cima do campo.
 */
export function ChatDaTela({ pedir, dica, etiqueta = null, aoLimpar, acoes = [], fixa = false, duvida, aoFecharDuvida, marca, aoMudarMarca, conversa: sobre, aoColar, children }: {
  /** Uma lista ou tabela colada no campo, que ele não saberia mostrar: true = a tela ficou com ela. */ aoColar?: (texto: string) => boolean;
  pedir: (frase: string) => Promise<{ aviso?: string; /** A tela não atende, mas é uma pergunta: vai para a conversa. */ conversar?: boolean }>; dica: string | readonly string[]; etiqueta?: string | null; aoLimpar: () => void; acoes?: readonly AcaoDoPe[]; /** A tela é feita de escrever (a tela nova): o campo fica sempre à vista. */ fixa?: boolean;
  duvida: Duvida | null; aoFecharDuvida: () => void; marca: Marca | null; aoMudarMarca: (m: Marca | null) => void; children?: ReactNode;
  conversa: { lojaId: string | null; tela: string; /** Os eventos da casa: um título com “mercado” não é pergunta de mercado. */ titulos?: readonly string[]; /** Pedido que a própria tela faz, mesmo com cara de conversa (“simule R$ 500 por semana”). */ daTela?: (frase: string) => boolean; /** Há um cartão esperando resposta: “e às 21h” é para ele. */ respondendo?: boolean; /** Frase que não pode ir para a IA (número de conta, código): só a tela a lê. */ guardar?: (frase: string) => boolean };
}) {
  const conversa = useConversa(sobre.lojaId, sobre.tela);
  const aberta = useSyncExternalStore(ouvirConversa, conversaAberta, () => false);
  async function falar(frase: string): Promise<{ aviso?: string }> {
    fecharTeto();
    if (!sobre.guardar?.(frase) && !sobre.daTela?.(frase) && conversa.tentar(frase, sobre.titulos, sobre.respondendo)) { abrirConversa(); aoFecharDuvida(); aoMudarMarca(null); return {}; }
    conversa.fechar();
    const { conversar, ...r } = await pedir(frase);
    if (conversar && !sobre.guardar?.(frase)) { abrirConversa(); conversa.perguntar(frase); }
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
  const marcaNaTela = marca && (
    <p role="status" aria-live="polite" className={`painel-entra flex items-center gap-1 text-[0.75rem] ${aberta || children || duvida || fixa ? "mb-2" : "m-0"}`}>
      <span className="min-w-0 text-[#5B4596] [overflow-wrap:anywhere]">{marca.texto}</span>
      {marca.volta && <button type="button" onClick={() => void voltar()} disabled={voltando} className="min-h-8 flex-none rounded-full px-2.5 text-black/60 transition-colors hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-50">{marca.volta.rotulo}</button>}
    </p>
  );
  return (
    <PeDoChat preso={fixa || Boolean(children)} acoes={acoes} etiqueta={etiqueta} aoLimpar={aoLimpar} temConversa={conversa.turnos.length > 0} marca={marcaNaTela} aoFecharDuvida={duvida ? aoFecharDuvida : undefined}
      conversa={<ConversaDoChat conversa={conversa} aoSeguir={q => { if (pedePainel(q)) void falar(q); else conversa.perguntar(q); focarChat(); }} apertada={Boolean(children)} />}
      teto={<TetoDaIA aoRepetir={frase => { void falar(frase); focarChat(); }} />}
      duvida={duvida && <DuvidaDoChat duvida={duvida} aoFechar={aoFecharDuvida} aoResponder={frase => { void responder(frase); if (conversaAberta()) focarChat(); }} />}
      campo={visivel => <AssistentePequeno pedir={falar} dica={dica} etiqueta={etiqueta} aoLimpar={aoLimpar} aoResponder={() => undefined} aoAtender={() => { aoFecharDuvida(); aoMudarMarca(null); conversa.fechar(); }} className="w-full" acao={acoes.length ? acoesNoCampo(acoes) : undefined} aoColar={aoColar} visivel={visivel} />}>
      {children}
    </PeDoChat>
  );
}

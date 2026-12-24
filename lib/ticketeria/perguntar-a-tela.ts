import type { RespostaDaTela } from "@/lib/ticketeria/chat-de-tela";
import type { Montagem } from "@/lib/ticketeria/montagem";

/** Manda à IA a frase que o leitor da tela não entendeu; ela volta reescrita numa forma conhecida (lib/ticketeria/chat-de-tela.ts). */
export type PerguntarATela = (frase: string, nomes: readonly string[], montagem: Montagem | null) => Promise<RespostaDaTela>;
export const perguntarATela = (lojaId: string, tela: string): PerguntarATela => async (frase, nomes, montagem) => {
  try {
    const r = await fetch(`/api/ticketeria/lojas/${lojaId}/telas/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ tela, frase, nomes, montagem }) });
    return r.ok ? ((await r.json()) as RespostaDaTela) : { aviso: "Não deu agora. Tente de novo." };
  } catch { return { aviso: "Sem conexão. Tente de novo." }; }
};

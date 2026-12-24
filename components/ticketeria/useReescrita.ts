"use client";

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import type { OpcaoDoChat, RespostaDaTela } from "@/lib/ticketeria/chat-de-tela";
import { conversarSobre, ehPergunta } from "@/lib/ticketeria/conversa";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import type { Montagem } from "@/lib/ticketeria/montagem";
import { tentarNoApp } from "@/lib/ticketeria/pedir-ao-app";
import type { PerguntarATela } from "@/lib/ticketeria/perguntar-a-tela";

export { perguntarATela, type PerguntarATela } from "@/lib/ticketeria/perguntar-a-tela";

/** A frase que o leitor da tela não entendeu: a IA a reescreve numa forma conhecida e a tela a lê de novo (`tentar`). O que sobrar vira pergunta com saídas prontas ou conversa. */
export function useReescrita({ perguntar, avisarDuvida, saidas }: { perguntar: PerguntarATela; avisarDuvida: Dispatch<SetStateAction<Duvida | null>>; /** O que a tela mais faz, quando nada foi entendido. */ saidas: readonly OpcaoDoChat[] }) {
  const semIA = useRef(false), vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  return async (frase: string, { nomes = [], montagem = null, montarPelaIA, tentar }: { nomes?: readonly string[]; montagem?: Montagem | null; montarPelaIA?: (r: NonNullable<RespostaDaTela["montar"]>, frase: string) => Promise<boolean>; /** Lê a forma que veio da IA; diz se fez algo. */ tentar: (comando: string) => Promise<boolean> }): Promise<{ conversar?: boolean }> => {
    const curta = frase.length > 60 ? `${frase.slice(0, 57).trimEnd()}…` : frase;
    const r: RespostaDaTela = semIA.current ? { desligada: true } : await perguntar(frase, nomes, montagem);
    if (!vivo.current || avisouTeto(r, frase)) return {};
    if (r.desligada) semIA.current = true;
    if (r.montar && montarPelaIA && await montarPelaIA(r.montar, frase)) return {};
    const naoDa = r.nao_da ? `Não dá para “${r.nao_da}” nesta tela.` : "";
    // A forma pode ser do menu, de uma tela nova ou da memória, que valem em qualquer página.
    if (r.comando && (await tentarNoApp(r.comando, true) || await tentar(r.comando))) {
      if (naoDa && vivo.current) avisarDuvida(d => (d ? { ...d, pergunta: `${d.pergunta} ${naoDa}` } : { frase, pergunta: naoDa, opcoes: [] }));
      return {};
    }
    if (r.aviso) { avisarDuvida({ frase, pergunta: r.aviso, opcoes: [{ rotulo: "Tentar de novo", frase }] }); return {}; }
    if (ehPergunta(frase)) return { conversar: true };
    avisarDuvida({ frase, pergunta: naoDa ? `${naoDa} Dá para:` : `Não entendi “${curta}”. Era para:`, opcoes: naoDa ? [...saidas, conversarSobre(frase)] : [...saidas] });
    return {};
  };
}

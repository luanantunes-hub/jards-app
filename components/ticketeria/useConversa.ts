"use client";

import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_PERGUNTA, MAX_TURNOS, continuaConversa, pareceConversa, separarSeguir, type EventoDaConversa, type Fonte } from "@/lib/ticketeria/conversa";

export type TurnoNaTela = { id: number; pergunta: string; texto: string; fontes: Fonte[]; /** O que está sendo pesquisado agora. */ procura: string | null; estado: "pensando" | "pronta" | "parada" | "erro"; erro?: string };
export type Conversa = { turnos: TurnoNaTela[]; ocupada: boolean; perguntar: (q: string) => void; /** Responde se a frase for conversa; diz se foi. */ tentar: (q: string, titulos?: readonly string[], respondendo?: boolean) => boolean; parar: () => void; fechar: () => void };

const ERROS: Record<string, string> = {
  desligada: "A conversa ainda não está ligada nesta conta. Os painéis e os pedidos do chat funcionam.",
  ocupada: "Muita gente perguntando agora. Tente de novo em um minuto.",
  limite: "Você chegou ao limite de perguntas por enquanto. Tente de novo mais tarde.",
  falha: "Não deu para responder agora. Tente de novo.",
  rede: "Sem conexão. Tente de novo.",
};

/** A conversa do chat da Ticketeria: guarda as perguntas e respostas enquanto a tela está aberta e lê a resposta conforme ela chega. */
export function useConversa(lojaId: string | null, tela: string): Conversa {
  const [turnos, setTurnos] = useState<TurnoNaTela[]>([]);
  const atuais = useRef<TurnoNaTela[]>([]);
  const pedido = useRef<AbortController | null>(null);
  const vez = useRef(0);
  const gravar = useCallback((l: TurnoNaTela[]) => { atuais.current = l; setTurnos(l); }, []);
  const mudar = useCallback((id: number, m: Partial<TurnoNaTela>) => gravar(atuais.current.map(t => (t.id === id ? { ...t, ...m } : t))), [gravar]);
  useEffect(() => () => pedido.current?.abort(), []);

  const parar = useCallback(() => {
    pedido.current?.abort();
    gravar(atuais.current.map(t => (t.estado === "pensando" ? { ...t, estado: "parada", procura: null } : t)));
  }, [gravar]);
  const fechar = useCallback(() => { pedido.current?.abort(); if (atuais.current.length) gravar([]); }, [gravar]);

  const perguntar = useCallback((frase: string) => {
    const pergunta = frase.trim().slice(0, MAX_PERGUNTA);
    if (!lojaId || !pergunta) return;
    pedido.current?.abort();
    const controle = new AbortController();
    pedido.current = controle;
    const id = ++vez.current;
    const anteriores = atuais.current.filter(t => t.estado === "pronta" && t.texto).slice(-MAX_TURNOS).map(t => ({ pergunta: t.pergunta, resposta: separarSeguir(t.texto).corpo.replace(/\[\[\d+\]\]/g, "") }));
    // A que ficou pela metade, sem texto nenhum, sai; as outras continuam na lista.
    gravar([...atuais.current.filter(t => t.texto && t.estado !== "erro").map(t => (t.estado === "pensando" ? { ...t, estado: "parada" as const, procura: null } : t)), { id, pergunta, texto: "", fontes: [], procura: null, estado: "pensando" }]);
    const falhar = (motivo: string) => { if (!controle.signal.aborted) mudar(id, { estado: "erro", procura: null, erro: ERROS[motivo] ?? ERROS.falha }); };
    void (async () => {
      try {
        const r = await fetch(`/api/ticketeria/lojas/${lojaId}/conversa`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pergunta, turnos: anteriores, tela }), signal: controle.signal });
        if (!r.ok || !r.body) return falhar(r.status === 429 ? "limite" : "falha");
        const leitor = r.body.pipeThrough(new TextDecoderStream()).getReader();
        let resto = "", texto = "", acabou = false;
        const fontes: Fonte[] = [];
        for (;;) {
          const { value, done } = await leitor.read();
          if (done) break;
          const linhas = (resto + value).split("\n");
          resto = linhas.pop() ?? "";
          let procura: string | null | undefined;
          for (const linha of linhas) {
            if (!linha) continue;
            const e = JSON.parse(linha) as EventoDaConversa;
            if (e.t === "texto") { texto += e.v; procura = null; }
            else if (e.t === "limpa") texto = "";
            else if (e.t === "procura") procura = e.q;
            else if (e.t === "fonte") fontes.push(e.fonte);
            else if (e.t === "erro") {
              // Sem tokens: a pergunta sai da conversa e vai para o cartão do teto, que a refaz depois da troca de plano.
              if (e.motivo === "teto") { if (!controle.signal.aborted) { gravar(atuais.current.filter(t => t.id !== id)); avisouTeto({ teto: true }, pergunta); } return; }
              acabou = true; falhar(e.motivo);
            }
            else acabou = true;
          }
          if (controle.signal.aborted) return;
          mudar(id, { texto, fontes: [...fontes], ...(procura !== undefined ? { procura } : {}) });
        }
        if (!acabou) falhar("falha");
        else if (atuais.current.find(t => t.id === id)?.estado === "pensando") mudar(id, { estado: "pronta", procura: null });
      } catch { falhar("rede"); }
    })();
  }, [gravar, lojaId, mudar, tela]);

  const tentar = useCallback((q: string, titulos: readonly string[] = [], respondendo = false) => {
    if (!lojaId || !(pareceConversa(q, titulos) || (!respondendo && atuais.current.length > 0 && continuaConversa(q)))) return false;
    perguntar(q);
    return true;
  }, [lojaId, perguntar]);

  return { turnos, ocupada: turnos.some(t => t.estado === "pensando"), perguntar, tentar, parar, fechar };
}

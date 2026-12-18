"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// Ditado por voz nos campos de pergunta do Início da Ticketeria (pedido do dono, 18/12/2026), com o reconhecimento de fala do próprio
// navegador (Web Speech API, em português): sem custo nem chave. O Chrome e o Edge mandam o áudio ao serviço de fala deles para
// transcrever; o Safari usa o do sistema. No Firefox não existe: o botão de microfone não aparece e o campo segue só com teclado.
// O texto entra no campo enquanto a pessoa fala; enviar continua sendo um toque, para ela conferir antes.

type Resultado = { 0: { transcript: string }; isFinal: boolean };
type Reconhecedor = {
  lang: string; interimResults: boolean; continuous: boolean;
  onresult: ((e: { results: ArrayLike<Resultado> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
};
type Construtor = new () => Reconhecedor;

const construtor = (): Construtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: Construtor; webkitSpeechRecognition?: Construtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const semAviso = () => () => {};

const ERROS: Record<string, string> = {
  "not-allowed": "Libere o microfone no navegador para falar.",
  "service-not-allowed": "Libere o microfone no navegador para falar.",
  "audio-capture": "Não achei um microfone.",
  "no-speech": "Não ouvi nada. Fale de novo.",
  network: "Sem conexão para ouvir. Digite a pergunta.",
};

/** Liga o microfone, escreve no campo o que a pessoa fala (`aoOuvir`) e para sozinho quando ela termina. */
export function useDitado(aoOuvir: (texto: string) => void, aoErrar: (mensagem: string) => void) {
  const suportado = useSyncExternalStore(semAviso, () => construtor() !== null, () => false);
  const [ouvindo, setOuvindo] = useState(false);
  const atual = useRef<Reconhecedor | null>(null);
  // Os retornos mais novos, sem recriar o reconhecedor a cada letra digitada.
  const retornos = useRef({ aoOuvir, aoErrar });
  useEffect(() => { retornos.current = { aoOuvir, aoErrar }; });
  useEffect(() => () => atual.current?.abort(), []);

  const comecar = useCallback(() => {
    const C = construtor();
    if (!C || atual.current) return;
    const r = new C();
    r.lang = "pt-BR";
    r.interimResults = true;
    r.continuous = false;
    r.onresult = e => {
      let texto = "";
      for (let i = 0; i < e.results.length; i++) texto += e.results[i][0].transcript;
      retornos.current.aoOuvir(texto.replace(/\s+/g, " ").trimStart());
    };
    r.onerror = e => { if (e.error !== "aborted") retornos.current.aoErrar(ERROS[e.error] ?? "Não deu para ouvir. Tente de novo."); };
    r.onend = () => { atual.current = null; setOuvindo(false); };
    atual.current = r;
    setOuvindo(true);
    try { r.start(); } catch { atual.current = null; setOuvindo(false); }
  }, []);
  const parar = useCallback(() => atual.current?.stop(), []);

  return { suportado, ouvindo, comecar, parar };
}

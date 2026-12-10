"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import localFont from "next/font/local";
import { ilustracaoDoDia, type SecaoComFrase } from "@/lib/frases-das-secoes";
import { PACOTE_ATIVO, caminhoDaIlustracao } from "@/lib/pacotes-de-ilustracoes";

// A voz das frases editoriais do CRM (saudação do painel e título da reunião): Gambetta itálica, a mesma
// serifa dos destaques da página da Ticketeria (Fontshare, ITF Free Font License), hospedada no
// próprio projeto. O arquivo só tem o itálico 400: a frase não usa outro peso nem estilo.
const gambetta = localFont({
  src: "../../public/assets/fontes/gambetta-italic-400.woff2",
  weight: "400",
  style: "italic",
  variable: "--font-frase",
  display: "swap",
});
export const VARIAVEIS_DA_FRASE = gambetta.variable;
export const FAMILIA_DA_FRASE = "var(--font-frase), Georgia, 'Times New Roman', serif";
export const CLASSE_DA_FRASE = "text-[1.75rem] font-normal italic leading-[1.1] tracking-[-.02em] sm:text-[2rem]";

/** O tamanduá da linha de Cultura na landing (seção de leis de incentivo): o mesmo arquivo, sem cópia. */
export const TAMANDUA_DA_SAUDACAO = "/illustrations/leis/cultura.png";

/**
 * A ilustração que acompanha a frase. A saudação do painel mostra sempre o tamanduá da landing; as outras seções
 * mostram a ilustração do dia, do pacote ativo (lib/pacotes-de-ilustracoes.ts, fundo transparente). Decorativa: sem texto alternativo.
 */
export function IlustracaoDaSecao({ arquivo }: { arquivo: SecaoComFrase | "painel" }) {
  // A data é a do navegador; escolher depois de montar evita diferença entre servidor e navegador.
  const [numero, setNumero] = useState<number | null>(null);
  useEffect(() => {
    if (arquivo === "painel") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNumero(ilustracaoDoDia(arquivo, new Date()));
  }, [arquivo]);
  const tamanho = "h-[4.25rem] w-[4.25rem] shrink-0 sm:h-[5rem] sm:w-[5rem]";
  if (arquivo !== "painel" && numero === null) return <span aria-hidden="true" className={tamanho} />;
  return (
    <Image
      src={arquivo === "painel" ? TAMANDUA_DA_SAUDACAO : caminhoDaIlustracao(PACOTE_ATIVO, numero ?? 1)}
      alt=""
      aria-hidden="true"
      width={160}
      height={160}
      className={`${tamanho} select-none`}
    />
  );
}

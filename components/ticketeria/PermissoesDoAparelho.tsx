"use client";

import { useEffect } from "react";
import { permissoesBarradas } from "@/lib/ticketeria/leitor-de-qr";

const CHAVE = "jards:ticketeria:permissoes";

/**
 * A câmera (Controle de entrada) e o microfone (ditado no chat) só são liberados nas páginas de /ingressos (next.config.ts). Quem chega
 * de outro módulo sem recarregar traz a regra da página anterior, que barra os dois: aqui a página se recarrega uma vez, logo na chegada,
 * antes de a pessoa escrever qualquer coisa. A marca evita recarregar em laço se a regra continuar barrando.
 */
export function PermissoesDoAparelho() {
  useEffect(() => {
    try {
      if (!permissoesBarradas(document)) { sessionStorage.removeItem(CHAVE); return; }
      if (sessionStorage.getItem(CHAVE)) return;
      sessionStorage.setItem(CHAVE, "1");
    } catch { return; } // sem onde guardar a marca, não recarrega: melhor sem câmera do que em laço
    window.location.reload();
  }, []);
  return null;
}

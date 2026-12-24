"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { lerQuadro, motivoDaCamera, recorteDoQuadro } from "@/lib/ticketeria/leitor-de-qr";

// A câmera do Controle de entrada e da porta da equipe: abre a de trás, lê o QR Code e se desliga.
// Funciona igual no iPhone, no Android e no computador (lib/ticketeria/leitor-de-qr.ts). Sem câmera nenhuma, só o código digitado.

type LerVideo = (video: HTMLVideoElement) => string | null;
const semLeitor = () => Object.assign(new Error("O leitor de QR Code não carregou."), { name: "LeitorIndisponivel" });

async function criarLeitor(): Promise<LerVideo> {
  const { default: decodificar } = await import("qr/decode.js");
  const tela = document.createElement("canvas");
  const pincel = tela.getContext("2d", { willReadFrequently: true });
  if (!pincel) throw semLeitor();
  return video => {
    const r = recorteDoQuadro(video.videoWidth, video.videoHeight);
    if (!r) return null;
    if (tela.width !== r.destino) { tela.width = r.destino; tela.height = r.destino; }
    pincel.drawImage(video, r.x, r.y, r.lado, r.lado, 0, 0, r.destino, r.destino);
    return lerQuadro(decodificar, pincel.getImageData(0, 0, r.destino, r.destino));
  };
}

/** O leitor é baixado ao abrir a tela, enquanto há internet; se não vier, a próxima tentativa baixa de novo. */
let guardado: Promise<LerVideo> | null = null;
const leitor = () => (guardado ??= criarLeitor().catch(() => { guardado = null; throw semLeitor(); }));

/** Lê um QR Code pela câmera e chama `aoLer` com o texto lido (a câmera se desliga sozinha). `video` vai no elemento <video> da prévia. */
export function useLeitorDeQr(aoLer: (valor: string) => void) {
  const video = useRef<HTMLVideoElement>(null);
  const fluxo = useRef<MediaStream | null>(null);
  /** Cada abertura da câmera tem um número: o que chega de uma abertura antiga é jogado fora. */
  const vez = useRef(0);
  const [lendo, setLendo] = useState(false);
  const [semCamera, setSemCamera] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const avisar = useRef(aoLer);
  useEffect(() => { avisar.current = aoLer; }, [aoLer]);

  useEffect(() => {
    const tem = typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
    queueMicrotask(() => setSemCamera(!tem));
    if (tem) leitor().catch(() => undefined);
  }, []);

  const parar = useCallback(() => {
    vez.current += 1;
    fluxo.current?.getTracks().forEach(t => t.stop());
    fluxo.current = null;
    setLendo(false);
  }, []);
  useEffect(() => parar, [parar]);

  const alternar = useCallback(async () => {
    if (lendo) { parar(); return; }
    const minha = ++vez.current;
    const valendo = () => vez.current === minha;
    setErro(null);
    setLendo(true);
    try {
      // A câmera primeiro: o iPhone só pede a permissão se ela vier logo depois do toque.
      const f = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (!valendo()) { f.getTracks().forEach(t => t.stop()); return; }
      fluxo.current = f;
      f.getTracks()[0]?.addEventListener("ended", () => { if (valendo()) parar(); });
      const ler = await leitor();
      while (valendo()) {
        await new Promise(resolver => setTimeout(resolver, 120));
        const v = video.current;
        if (!valendo()) return;
        if (!v) continue;
        if (v.srcObject !== f) { v.srcObject = f; void v.play().catch(() => undefined); }
        if (v.readyState < 2) continue;
        const lido = ler(v);
        if (lido !== null) { parar(); avisar.current(lido); return; }
      }
    } catch (e) {
      if (!valendo()) return;
      parar();
      setErro(motivoDaCamera(e instanceof Error || (typeof DOMException !== "undefined" && e instanceof DOMException) ? e.name : ""));
    }
  }, [lendo, parar]);

  return { video, lendo, semCamera, erro, alternar };
}

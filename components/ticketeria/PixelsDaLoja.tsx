"use client";

import { useEffect, useState } from "react";
import { chamadasDoEvento, chaveDaCompraAvisada, chaveDoConsentimento, temPixels, type ChamadaDoPixel, type EventoDoPixel, type Pixels } from "@/lib/ticketeria/pixels";

// Os pixels de anúncio da loja nas páginas públicas (compra e ingressos). Nada carrega antes de o comprador aceitar os cookies de anúncio (LGPD): até lá,
// a barra pergunta e os eventos esperam numa fila; recusou, a fila some e nenhum script entra. A escolha vale por loja e fica guardada no navegador.
// Os códigos já chegam conferidos (lib/ticketeria/pixels.ts e a trava do banco): só eles entram nos endereços dos scripts.

type Janela = Window & Record<string, unknown> & { fbq?: (...a: unknown[]) => void; ttq?: { load: (id: string) => void; page: () => void; track: (...a: unknown[]) => void }; gtag?: (...a: unknown[]) => void; dataLayer?: unknown[] };
type Estado = { lojaId: string; pixels: Pixels; escolha: "sim" | "nao" | null; fila: EventoDoPixel[]; ligados: boolean; abertos: Set<string> };

let atual: Estado | null = null;

/** Avisa as redes de um momento da compra. Sem pixels, não faz nada; antes da escolha do comprador, guarda na fila. */
export function avisarPixels(evento: EventoDoPixel) {
  if (!atual || atual.escolha === "nao") return;
  if (atual.escolha === null || !atual.ligados) { atual.fila.push(evento); return; }
  enviar(atual.pixels, evento);
}

function carregar(src: string) {
  if (document.querySelector(`script[src="${src}"]`)) return;
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

function ligarMeta(w: Janela, id: string) {
  if (!w.fbq) {
    const n = function (...a: unknown[]) { const f = n as unknown as { callMethod?: (...x: unknown[]) => void; queue: unknown[] }; if (f.callMethod) f.callMethod(...a); else f.queue.push(a); } as unknown as Record<string, unknown>;
    Object.assign(n, { push: n, loaded: true, version: "2.0", queue: [] });
    w.fbq = n as unknown as Janela["fbq"];
    if (!w._fbq) w._fbq = n;
    carregar("https://connect.facebook.net/en_US/fbevents.js");
  }
  w.fbq!("init", id);
  w.fbq!("track", "PageView");
}

function ligarTikTok(w: Janela, id: string) {
  if (!w.ttq) {
    w.TiktokAnalyticsObject = "ttq";
    const ttq = [] as unknown as Record<string, unknown> & unknown[];
    const metodos = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie", "holdConsent", "revokeConsent", "grantConsent"];
    const adiar = (alvo: Record<string, unknown> & unknown[], nome: string) => { alvo[nome] = (...a: unknown[]) => { alvo.push([nome, ...a]); }; };
    for (const m of metodos) adiar(ttq, m);
    ttq.load = (sdk: string) => {
      const base = "https://analytics.tiktok.com/i18n/pixel/events.js";
      const i = ((ttq._i as Record<string, unknown> | undefined) ?? (ttq._i = {})) as Record<string, unknown>;
      i[sdk] = Object.assign([], { _u: base });
      ((ttq._t as Record<string, number> | undefined) ?? (ttq._t = {}) as Record<string, number>)[sdk] = Date.now();
      ((ttq._o as Record<string, unknown> | undefined) ?? (ttq._o = {}) as Record<string, unknown>)[sdk] = {};
      carregar(`${base}?sdkid=${sdk}&lib=ttq`);
    };
    w.ttq = ttq as unknown as Janela["ttq"];
  }
  w.ttq!.load(id);
  w.ttq!.page();
}

function ligarGoogle(w: Janela, id: string) {
  w.dataLayer = w.dataLayer ?? [];
  if (id.startsWith("GTM-")) {
    w.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    carregar(`https://www.googletagmanager.com/gtm.js?id=${id}`);
    return;
  }
  if (!w.gtag) {
    // O gtag.js só entende o objeto `arguments`, não uma lista comum.
    // eslint-disable-next-line prefer-rest-params
    w.gtag = function () { w.dataLayer!.push(arguments); } as Janela["gtag"];
    w.gtag!("js", new Date());
  }
  carregar(`https://www.googletagmanager.com/gtag/js?id=${id}`);
  w.gtag!("config", id);
}

function chamar(w: Janela, pixels: Pixels, c: ChamadaDoPixel) {
  if (c.rede === "meta") w.fbq?.("track", c.nome, c.dados, ...(c.id ? [{ eventID: c.id }] : []));
  else if (c.rede === "tiktok") w.ttq?.track(c.nome, c.dados, ...(c.id ? [{ event_id: c.id }] : []));
  else if (pixels.google?.startsWith("GTM-")) w.dataLayer?.push({ event: c.nome, ecommerce: c.dados });
  else w.gtag?.("event", c.nome, c.dados);
}

function enviar(pixels: Pixels, evento: EventoDoPixel) {
  const w = window as unknown as Janela;
  if (evento.tipo === "compra") {
    try { if (localStorage.getItem(chaveDaCompraAvisada(evento.pedido))) return; localStorage.setItem(chaveDaCompraAvisada(evento.pedido), "1"); } catch { /* sem armazenamento: avisa mesmo assim; a rede desconta pelo id do pedido */ }
  }
  for (const c of chamadasDoEvento(pixels, evento)) {
    try { chamar(w, pixels, c); } catch { /* um pixel com defeito não atrapalha a compra */ }
  }
}

function ligar(estado: Estado) {
  if (estado.ligados) return;
  const w = window as unknown as Janela;
  try {
    if (estado.pixels.meta) ligarMeta(w, estado.pixels.meta);
    if (estado.pixels.tiktok) ligarTikTok(w, estado.pixels.tiktok);
    if (estado.pixels.google) ligarGoogle(w, estado.pixels.google);
  } catch { /* idem */ }
  estado.ligados = true;
  for (const e of estado.fila.splice(0)) enviar(estado.pixels, e);
}

/** Põe os pixels da loja na página e avisa `evento` ao abrir (visto o evento, ou a compra paga). Sem pixels, não mostra nada. */
export function PixelsDaLoja({ lojaId, pixels, evento }: { lojaId: string; pixels: Pixels; evento?: EventoDoPixel }) {
  const [perguntar, setPerguntar] = useState(false);
  const chaveDoEvento = evento ? JSON.stringify(evento) : "";

  useEffect(() => {
    if (!temPixels(pixels)) return;
    let escolha: Estado["escolha"] = null;
    try { const v = localStorage.getItem(chaveDoConsentimento(lojaId)); escolha = v === "sim" || v === "nao" ? v : null; } catch { /* sem armazenamento: pergunta */ }
    if (!atual || atual.lojaId !== lojaId) atual = { lojaId, pixels, escolha, fila: [], ligados: false, abertos: new Set() };
    // O evento da abertura sai uma vez por visita, mesmo que a página monte de novo.
    if (chaveDoEvento && !atual.abertos.has(chaveDoEvento)) { atual.abertos.add(chaveDoEvento); avisarPixels(JSON.parse(chaveDoEvento) as EventoDoPixel); }
    if (escolha === "sim") ligar(atual);
    // A escolha mora no navegador: só dá para ler depois de a página abrir (no servidor não há localStorage).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    else if (escolha === null) setPerguntar(true);
  }, [lojaId, pixels, chaveDoEvento]);

  function escolher(sim: boolean) {
    try { localStorage.setItem(chaveDoConsentimento(lojaId), sim ? "sim" : "nao"); } catch { /* vale só nesta visita */ }
    setPerguntar(false);
    if (!atual) return;
    atual.escolha = sim ? "sim" : "nao";
    if (sim) ligar(atual);
    else atual.fila = [];
  }

  if (!perguntar) return null;
  return (
    <div role="region" aria-label="Cookies de anúncio" className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-md rounded border border-black/[.1] bg-white px-4 py-3.5 shadow-[0_8px_24px_-12px_rgba(13,13,13,.25)] sm:bottom-5">
      <p className="text-[0.8125rem] leading-relaxed text-black/70">Este site usa cookies de anúncio para saber quais anúncios trazem as vendas. Você aceita?</p>
      <div className="mt-2.5 flex items-center justify-end gap-4">
        <button type="button" onClick={() => escolher(false)} className="text-[0.8125rem] text-black/45 transition hover:text-black/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#282525]/40">Recusar</button>
        <button type="button" onClick={() => escolher(true)} className="rounded bg-[#1C0E33] px-3.5 py-1.5 text-[0.8125rem] text-white transition hover:bg-[#2D1A53] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#282525]/40">Aceitar</button>
      </div>
    </div>
  );
}

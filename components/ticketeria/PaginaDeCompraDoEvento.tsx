"use client";

import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { ehPaginaPadrao, lerPaginaDeCompra, type BlocoDaCompra } from "@/lib/ticketeria/pagina-de-compra";
import { BlocoDaCompraView } from "@/components/ticketeria/BlocosDaCompra";

// A aba "Página de compra" do evento: o que o comprador vê em /comprar/{sessao}, bloco a bloco, como ele vai ver. A IA monta
// ("Montar com a IA") e o chat do evento ajusta ("põe um aviso de que não entra comida"); cada mudança grava na hora com Desfazer.

const MENSAGEM_DE_FALHA = "Não consegui falar com o servidor. Tente de novo";

type Ajuste = { blocos: unknown[]; antes: unknown[]; resposta: string } | { aviso: string; fora?: boolean };

/** Pede à IA da página de compra (ou da porta, com `caminho`) o ajuste descrito na frase; grava e devolve os blocos novos e os de antes. */
export async function ajustarPagina(lojaId: string, eventoId: string, frase: string, caminho: "pagina-de-compra" | "porta-blocos" = "pagina-de-compra"): Promise<Ajuste> {
  try {
    const r = await fetch(`/api/ticketeria/lojas/${lojaId}/${caminho}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ evento_id: eventoId, frase }) });
    const corpo = (await r.json().catch(() => ({}))) as { blocos?: unknown; antes?: unknown; resposta?: string; aviso?: string; fora?: boolean; teto?: boolean };
    if (avisouTeto(corpo, frase)) return { aviso: "Os tokens de IA do mês acabaram" };
    if (corpo.aviso) return { aviso: corpo.aviso, fora: corpo.fora };
    if (!r.ok || !Array.isArray(corpo.blocos)) return { aviso: MENSAGEM_DE_FALHA };
    return { blocos: corpo.blocos, antes: Array.isArray(corpo.antes) ? corpo.antes : [], resposta: corpo.resposta ?? "Página ajustada" };
  } catch {
    return { aviso: MENSAGEM_DE_FALHA };
  }
}

/** Volta a página para os blocos de antes; devolve a frase do erro, ou null. */
export async function desfazerPagina(lojaId: string, eventoId: string, antes: readonly unknown[], caminho: "pagina-de-compra" | "porta-blocos" = "pagina-de-compra"): Promise<string | null> {
  try {
    const r = await fetch(`/api/ticketeria/lojas/${lojaId}/${caminho}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ evento_id: eventoId, blocos: antes }) });
    return r.ok ? null : "Não consegui desfazer";
  } catch {
    return "Não consegui desfazer";
  }
}

export function PaginaDeCompraDoEvento({ lojaId, eventoId, versao, editavel, aoMudar }: { lojaId: string; eventoId: string; versao: number; editavel: boolean; aoMudar: () => void }) {
  const [blocos, setBlocos] = useState<BlocoDaCompra[] | null>(null);
  const [erro, setErro] = useState(false);
  const [montando, setMontando] = useState(false);
  const [marca, setMarca] = useState<{ texto: string; antes?: BlocoDaCompra[] } | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/ticketeria/lojas/${lojaId}/pagina-de-compra?evento=${eventoId}`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then((c: { blocos?: unknown }) => { if (vivo) { setBlocos(lerPaginaDeCompra(c.blocos)); setErro(false); } })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [lojaId, eventoId, versao]);

  async function montar() {
    setMontando(true);
    const r = await ajustarPagina(lojaId, eventoId, "Monte a página de compra");
    setMontando(false);
    if ("aviso" in r) { setMarca({ texto: r.aviso }); return; }
    setBlocos(lerPaginaDeCompra(r.blocos));
    setMarca({ texto: r.resposta, antes: lerPaginaDeCompra(r.antes) });
    aoMudar();
  }

  async function desfazer() {
    if (!marca?.antes) return;
    const antes = marca.antes;
    setMarca(null);
    const falha = await desfazerPagina(lojaId, eventoId, antes);
    if (falha) setMarca({ texto: falha }); else setBlocos(antes);
    aoMudar();
  }

  if (erro) return <p className="text-[0.8125rem] text-black/55">Não consegui abrir a página de compra agora.</p>;
  if (!blocos) return <div aria-busy="true" className="h-40 max-w-[34rem] animate-pulse rounded-xl bg-black/[.04]" />;
  const padrao = ehPaginaPadrao(blocos);

  return (
    <section aria-labelledby="pagina-de-compra" className="max-w-[34rem]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="pagina-de-compra" className="text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">O que o comprador vê</h2>
        {editavel && padrao && (
          <button type="button" onClick={() => void montar()} disabled={montando} className="inline-flex h-8 items-center gap-1.5 rounded bg-[#1C0E33] px-3 text-[0.75rem] text-white shadow-[inset_0_1px_0_rgba(255,255,255,.12),0_1px_2px_rgba(28,14,51,.25)] transition hover:bg-[#2a1748] disabled:opacity-60">
            <Sparkles size={13} aria-hidden="true" />{montando ? "Montando…" : "Montar com a IA"}
          </button>
        )}
      </div>
      {marca && (
        <p role="status" aria-live="polite" className="mb-3 flex items-center gap-1 text-[0.75rem]">
          <span className="min-w-0 truncate text-[#5B4596]">{marca.texto}</span>
          {marca.antes && <button type="button" onClick={() => void desfazer()} className="h-6 flex-none rounded-full px-2 text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525]">Desfazer</button>}
        </p>
      )}
      <div className="flex flex-col gap-5 rounded-xl border bg-white p-5 text-[#282525]" style={{ borderColor: "rgba(13,13,13,.08)" }}>
        <p className="text-[0.6875rem] text-black/40">Título, data, local e descrição do evento</p>
        {blocos.map((b, i) => b.tipo === "ingressos"
          ? <div key={i} className="rounded-xl border border-dashed border-black/15 px-4 py-5 text-center text-[0.8125rem] text-black/45">Ingressos e preços</div>
          : <BlocoDaCompraView key={i} bloco={b} />)}
      </div>
      {editavel && <p className="mt-3 text-[0.75rem] text-black/45">{padrao ? "Hoje a página mostra só os ingressos." : "Peça ajustes no chat: mudar a ordem, tirar um bloco, trocar um texto."}</p>}
    </section>
  );
}

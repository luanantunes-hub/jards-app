"use client";

import { useEffect, useState } from "react";
import { Info, ScanLine, Sparkles } from "lucide-react";
import { ehPortaPadrao, lerPortaBlocos, type BlocoDaPorta } from "@/lib/ticketeria/porta-blocos";
import { ajustarPagina, desfazerPagina } from "@/components/ticketeria/PaginaDeCompraDoEvento";

// A aba "Porta" do evento: o que a equipe da entrada vê no celular (em /ingressos/porta e no link da equipe), bloco a bloco. A IA
// monta ("Montar com a IA") e o chat do evento ajusta ("lembra a equipe de pedir o documento da meia"); grava na hora com Desfazer.

const ROTULO = "text-[0.75rem] font-normal text-black/55";
const MOLDE = "rounded-xl border border-dashed border-black/15 px-4 py-4 text-[0.8125rem] text-black/45";

function BlocoNaPrevia({ bloco }: { bloco: BlocoDaPorta }) {
  switch (bloco.tipo) {
    case "conferir":
      return <div className={`${MOLDE} flex items-center justify-center gap-2`}><ScanLine size={16} aria-hidden="true" />Leitor do QR Code e resultado</div>;
    case "recentes":
      return <div className={MOLDE}>Últimas entradas, com Desfazer</div>;
    case "aviso":
      return <p className="rounded-xl border border-[#282525]/15 bg-[#F6F5F3] px-4 py-3 text-[0.9375rem] leading-snug text-[#282525]">{bloco.texto}</p>;
    case "lembrete":
      return (
        <div className="rounded-xl border px-4 py-3" style={{ borderColor: "#2E893247", backgroundColor: "#2E89320A" }}>
          <p className={ROTULO}>Quando entrar {bloco.ingresso}</p>
          <p className="mt-1 flex items-start gap-2 text-[0.9375rem] font-medium text-[#282525]"><Info size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-[#7259B5]" />{bloco.texto}</p>
        </div>
      );
    case "checklist":
      return (
        <div className="rounded-xl border px-4 py-3" style={{ borderColor: "rgba(13,13,13,.08)" }}>
          <p className={`mb-1.5 ${ROTULO}`}>{bloco.titulo || "Antes de abrir"}</p>
          <ul className="space-y-1">{bloco.itens.map((item, i) => <li key={i} className="flex items-center gap-2.5 text-[0.875rem] text-[#282525]"><span aria-hidden="true" className="size-4 shrink-0 rounded border border-black/25" />{item}</li>)}</ul>
        </div>
      );
  }
}

export function PortaDoEvento({ lojaId, eventoId, versao, editavel, aoMudar }: { lojaId: string; eventoId: string; versao: number; editavel: boolean; aoMudar: () => void }) {
  const [blocos, setBlocos] = useState<BlocoDaPorta[] | null>(null);
  const [erro, setErro] = useState(false);
  const [montando, setMontando] = useState(false);
  const [marca, setMarca] = useState<{ texto: string; antes?: BlocoDaPorta[] } | null>(null);

  useEffect(() => {
    let vivo = true;
    fetch(`/api/ticketeria/lojas/${lojaId}/porta-blocos?evento=${eventoId}`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then((c: { blocos?: unknown }) => { if (vivo) { setBlocos(lerPortaBlocos(c.blocos)); setErro(false); } })
      .catch(() => { if (vivo) setErro(true); });
    return () => { vivo = false; };
  }, [lojaId, eventoId, versao]);

  async function montar() {
    setMontando(true);
    const r = await ajustarPagina(lojaId, eventoId, "Monte a porta", "porta-blocos");
    setMontando(false);
    if ("aviso" in r) { setMarca({ texto: r.aviso }); return; }
    setBlocos(lerPortaBlocos(r.blocos));
    setMarca({ texto: r.resposta, antes: lerPortaBlocos(r.antes) });
    aoMudar();
  }

  async function desfazer() {
    if (!marca?.antes) return;
    const antes = marca.antes;
    setMarca(null);
    const falha = await desfazerPagina(lojaId, eventoId, antes, "porta-blocos");
    if (falha) setMarca({ texto: falha }); else setBlocos(antes);
    aoMudar();
  }

  if (erro) return <p className="text-[0.8125rem] text-black/55">Não consegui abrir a porta agora.</p>;
  if (!blocos) return <div aria-busy="true" className="h-40 max-w-[34rem] animate-pulse rounded-xl bg-black/[.04]" />;
  const padrao = ehPortaPadrao(blocos);

  return (
    <section aria-labelledby="porta-do-evento" className="max-w-[34rem]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="porta-do-evento" className="text-[0.9375rem] font-medium tracking-[-.01em] text-[#282525]">O que a equipe da entrada vê</h2>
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
      <div className="flex flex-col gap-3 rounded-xl border bg-white p-5" style={{ borderColor: "rgba(13,13,13,.08)" }}>
        <p className="text-[0.6875rem] text-black/40">Sessão e quantos já entraram</p>
        {blocos.map((b, i) => <BlocoNaPrevia key={i} bloco={b} />)}
      </div>
      {editavel && <p className="mt-3 text-[0.75rem] text-black/45">{padrao ? "Hoje a porta mostra o leitor e as últimas entradas." : "Os lembretes aparecem junto do “Pode entrar” quando esse ingresso é lido. Para ajustar, toque em Pedir."}</p>}
    </section>
  );
}

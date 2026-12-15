"use client";

// Do Starter para o Pro em Meu plano (15/12/2026): o botão abre a confirmação com o valor cobrado agora
// (o Pro menos o que sobra do Starter). Confirmado, o Stripe cobra na hora e o webhook grava o Pro.

import { useEffect, useId, useState } from "react";
import { X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useModalDismiss } from "@/hooks/useModalDismiss";

const reais = (valor: number) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function MudarParaPro({ escuro, desabilitado, precoPro }: { escuro: boolean; desabilitado: boolean; precoPro: string }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        disabled={desabilitado}
        className="w-full rounded py-3 text-[0.8125rem] font-semibold transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] active:scale-[.98] disabled:opacity-50 motion-reduce:transition-none"
        style={escuro ? { background: "#fff", color: "#282525" } : { background: "#1C0E33", color: "#fff" }}
      >
        Mudar para o Pro
      </button>
      {aberto && <Confirmacao precoPro={precoPro} onClose={() => setAberto(false)} />}
    </>
  );
}

function Confirmacao({ precoPro, onClose }: { precoPro: string; onClose: () => void }) {
  const tituloId = useId();
  const [valor, setValor] = useState<number | null>(null);
  const [erro, setErro] = useState("");
  const [etapa, setEtapa] = useState<"conferindo" | "pagando" | "pago">("conferindo");
  useModalDismiss(onClose, { enabled: etapa !== "pagando" });

  useEffect(() => {
    let ativo = true;
    fetch("/api/stripe/trocar-plano")
      .then(async resposta => ({ ok: resposta.ok, json: await resposta.json().catch(() => ({})) as { valorAgora?: number; error?: string } }))
      .then(({ ok, json }) => {
        if (!ativo) return;
        if (ok && typeof json.valorAgora === "number") setValor(json.valorAgora);
        else setErro(json.error ?? "Não foi possível calcular o valor agora. Tente de novo.");
      })
      .catch(() => { if (ativo) setErro("Não foi possível calcular o valor agora. Tente de novo."); });
    return () => { ativo = false; };
  }, []);

  async function confirmar() {
    setErro("");
    setEtapa("pagando");
    const resposta = await fetch("/api/stripe/trocar-plano", { method: "POST" }).catch(() => null);
    const json = await resposta?.json().catch(() => ({})) as { error?: string } | undefined;
    if (!resposta?.ok) {
      setErro(json?.error ?? "Não foi possível trocar de plano agora. Tente de novo em alguns minutos.");
      setEtapa("conferindo");
      return;
    }
    setEtapa("pago");
    // O webhook grava o Pro em segundos; a página recarrega quando ele chegar (ou depois de 20 s).
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    for (let tentativa = 0; tentativa < 10 && user; tentativa++) {
      await new Promise(pronto => setTimeout(pronto, 2000));
      const { data } = await supabase.from("profiles").select("plano").eq("id", user.id).maybeSingle();
      if ((data as { plano?: string } | null)?.plano === "profissional") break;
    }
    window.location.reload();
  }

  const pagando = etapa === "pagando";
  return (
    <div className="veu fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]" onClick={() => { if (!pagando) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby={tituloId} onClick={evento => evento.stopPropagation()}
        className="w-full max-w-md rounded bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <h2 id={tituloId} className="text-[1.125rem] font-bold tracking-tight text-[#282525]">Mudar para o Pro</h2>
          {!pagando && etapa !== "pago" && (
            <button type="button" onClick={onClose} aria-label="Fechar" className="rounded p-1 text-black/35 transition hover:text-black/60 focus-visible:outline-2 focus-visible:outline-[#7259B5]">
              <X size={16} aria-hidden />
            </button>
          )}
        </div>

        {etapa === "pago" ? (
          <p role="status" className="mt-4 text-[0.875rem] leading-6 text-black/70">
            Pagamento feito. Você está no Pro; os 200 créditos entram em alguns segundos.
          </p>
        ) : (
          <>
            <div className="mt-4 space-y-3 text-[0.8125rem] leading-6 text-black/65">
              <p>O Pro custa {precoPro} por mês e traz 200 créditos a cada mês pago, em vez de 100.</p>
              <p>O que sobra do mês do Starter é descontado, e a assinatura recomeça hoje: a próxima cobrança é daqui a um mês.</p>
            </div>
            <div className="mt-5 flex items-baseline justify-between rounded border border-black/[.08] px-4 py-3">
              <span className="text-[0.8125rem] text-black/55">Cobrado agora no seu cartão</span>
              {valor === null && !erro
                ? <span className="h-5 w-20 animate-pulse rounded bg-black/[.06] motion-reduce:animate-none" aria-label="Calculando" />
                : <span className="text-[1.125rem] font-semibold tabular-nums text-[#282525]">{valor === null ? "—" : reais(valor)}</span>}
            </div>
            {erro && <p role="alert" className="mt-3 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
            <div className="mt-6 flex items-center justify-end gap-4">
              <button type="button" onClick={onClose} disabled={pagando}
                className="text-[0.8125rem] text-black/35 transition hover:text-black/55 focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-50">
                Cancelar
              </button>
              <button type="button" onClick={confirmar} disabled={valor === null || pagando}
                className="rounded bg-[#7259B5] px-4 py-2.5 text-[0.8125rem] font-semibold text-white transition hover:brightness-110 active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50 motion-reduce:transition-none">
                {pagando ? "Cobrando…" : valor === null ? "Confirmar" : `Confirmar e pagar ${reais(valor)}`}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

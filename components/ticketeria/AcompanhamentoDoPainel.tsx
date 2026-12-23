"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, RefreshCw, X } from "lucide-react";
import { conversarSobre } from "@/lib/ticketeria/conversa";

// O acompanhamento do campo do Início quando o pedido esbarra num dado que os painéis não têm (padrão "Follow up" do shapeof.ai):
// o porquê primeiro, depois no máximo três saídas — a que resolve (conectar o Meta ou o Google Ads; ou pedir à equipe), e perguntas
// que os dados de hoje já respondem, perto do que a pessoa queria — e um botão que troca as sugestões, sem gastar a IA.
// Dado que o Jards não tem nunca é o fim da linha: a primeira saída é conversar sobre a pergunta (Luan, 23/12/2026).
// "Pedir à equipe" abre o chamado na hora, sem formulário: vai para o suporte (suporte_mensagens, /admin/suporte e o e-mail da equipe)
// com a frase da pessoa e o que faltou.

export type Acompanhamento = { motivo: string; oQue: string; conectar: ("meta" | "google_ads" | "ga4")[]; pedir: boolean; alternativas: string[] };

const NOME = { meta: "Meta", google_ads: "Google Ads", ga4: "Google Analytics" } as const;
const CHIP = "inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-[0.8125rem] transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const PRINCIPAL = `${CHIP} bg-[#1C0E33] text-white hover:bg-[#28164B]`;
const SUGESTAO = `${CHIP} border border-black/10 bg-white text-[#282525] hover:border-[#7259B5]/45 hover:bg-[#7259B5]/[.05]`;
/** Quantas sugestões aparecem de cada vez, ao lado da saída que resolve: as três opções do padrão. */
const POR_VEZ = 2;

export function AcompanhamentoDoPainel({ pergunta, a, perguntar, fechar }: { pergunta: string; a: Acompanhamento; perguntar: (q: string) => void; fechar: () => void }) {
  const [vez, setVez] = useState(0);
  const [pedido, setPedido] = useState<{ estado: "parado" | "enviando" | "enviado" } | { estado: "erro"; texto: string }>({ estado: "parado" });
  const resolve = a.conectar.length > 0 || a.pedir;
  const quantas = a.pedir ? POR_VEZ - 1 : resolve ? POR_VEZ : POR_VEZ + 1;
  const conversar = conversarSobre(pergunta);
  const vistas = a.alternativas.length > quantas ? Array.from({ length: quantas }, (_, i) => a.alternativas[(vez * quantas + i) % a.alternativas.length]) : a.alternativas;

  const pedirAEquipe = async () => {
    setPedido({ estado: "enviando" });
    try {
      const r = await fetch("/api/suporte/mensagem", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mensagem: `Pedido de dado nos painéis da Ticketeria.\nPergunta: "${pergunta}"\nFaltou: ${a.oQue}.`,
          pagina: "/ingressos",
          conversa: [{ pergunta, resposta: a.motivo }],
        }),
      });
      if (r.ok) { setPedido({ estado: "enviado" }); return; }
      const j = (await r.json().catch(() => null)) as { error?: string } | null;
      setPedido({ estado: "erro", texto: j?.error ?? "Não deu para enviar. Tente de novo." });
    } catch {
      setPedido({ estado: "erro", texto: "Não deu para enviar. Tente de novo." });
    }
  };

  return (
    <section aria-label="Acompanhamento do pedido" className="painel-entra mx-auto w-full max-w-[52rem] rounded-[1.75rem] bg-white px-6 py-4 text-left shadow-[0_2px_6px_rgba(20,10,45,.1),0_18px_44px_-14px_rgba(20,10,45,.4)] ring-1 ring-black/5 max-sm:px-4">
      <div className="flex items-start justify-between gap-3">
        <p role="status" aria-live="polite" className="m-0 pt-1.5 text-[0.9375rem] text-[#282525]">
          {pedido.estado === "enviado" ? "Pedido enviado. Avisamos quando entrar." : a.motivo}
        </p>
        <button type="button" onClick={fechar} aria-label="Fechar" className="grid size-8 flex-none place-items-center rounded-full text-black/40 transition hover:bg-black/5 hover:text-[#282525]">
          <X size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {a.conectar.map(p => <Link key={p} href="/ingressos/divulgacao?aba=conexoes" className={PRINCIPAL}>Conectar o {NOME[p]}</Link>)}
        {a.pedir && <button type="button" onClick={() => perguntar(conversar.frase)} className={PRINCIPAL}>{conversar.rotulo}</button>}
        {a.pedir && (
          pedido.estado === "enviado"
            ? <span className={`${CHIP} bg-[#2E8932]/10 text-[#2E8932]`}><Check size={14} aria-hidden="true" />Pedido enviado</span>
            : <button type="button" onClick={() => void pedirAEquipe()} disabled={pedido.estado === "enviando"} className={`${SUGESTAO} disabled:opacity-60`}>{pedido.estado === "enviando" ? "Enviando…" : "Pedir à equipe"}</button>
        )}
        {vistas.map(q => <button key={q} type="button" onClick={() => perguntar(q)} className={SUGESTAO}>{q}</button>)}
        {a.alternativas.length > quantas && (
          <button type="button" onClick={() => setVez(v => v + 1)} className={`${CHIP} text-black/50 hover:text-[#282525]`}>
            <RefreshCw size={13} aria-hidden="true" />Outras sugestões
          </button>
        )}
      </div>
      {pedido.estado === "erro" && <p role="alert" className="m-0 mt-2 text-[0.8125rem] text-[#B42318]">{pedido.texto}</p>}
    </section>
  );
}

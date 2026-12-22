"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BOTAO } from "@/components/ticketeria/CompraView";
import { MAX_EMAIL_DE_QUEM_RECEBE, MAX_NOME_DE_QUEM_RECEBE } from "@/lib/ticketeria/transferencia";

// Passar o ingresso para outra pessoa, na página do pedido (sem login). Abre uma janela com o nome e o e-mail de quem vai usar; o servidor troca o código e manda
// o ingresso por e-mail. Não se desfaz: a janela diz isso antes.

const DIALOGO = "m-auto w-[calc(100%-2rem)] max-w-[28rem] rounded-xl border-0 bg-white p-0 text-[#282525] shadow-xl backdrop:bg-black/40";
const ROTULO = "mb-1.5 block text-[0.6875rem] font-normal uppercase tracking-[.08em] text-black/50";
const CAMPO = "h-12 w-full rounded-xl border border-black/15 bg-white px-3.5 text-[1rem] text-[#282525] placeholder:text-black/30 focus:border-[#282525] focus:outline-none";

export function PassarIngresso({ pedido, codigo, ingresso }: { pedido: string; codigo: string; ingresso: string }) {
  const janela = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [estado, setEstado] = useState<"pergunta" | "enviando" | "feito">("pergunta");
  const [erro, setErro] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ nome: string; emailEnviado: boolean } | null>(null);

  async function passar(e: React.FormEvent) {
    e.preventDefault();
    setEstado("enviando"); setErro(null);
    try {
      const r = await fetch(`/api/ticketeria/pedido/${pedido}/transferir`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ codigo, nome, email }), cache: "no-store" });
      const d = (await r.json().catch(() => ({}))) as { titular_nome?: string; email_enviado?: boolean; mensagem?: string };
      if (r.ok) { setResultado({ nome: d.titular_nome ?? nome, emailEnviado: d.email_enviado !== false }); setEstado("feito"); return; }
      setErro(d.mensagem ?? "Não foi possível passar o ingresso agora. Tente de novo em instantes.");
    } catch { setErro("Sem conexão. Tente de novo."); }
    setEstado("pergunta");
  }
  function abrir() { setEstado("pergunta"); setErro(null); janela.current?.showModal(); }
  function fechar() {
    if (estado === "enviando") return;
    janela.current?.close();
    if (estado === "feito") router.refresh();
  }

  return (
    <>
      <button type="button" className="mt-3 min-h-11 text-[0.875rem] text-black/55 underline-offset-4 hover:text-[#282525] hover:underline" onClick={abrir}>Passar para outra pessoa</button>
      <dialog ref={janela} className={DIALOGO} aria-labelledby={`passar-${codigo}`} onClick={e => { if (e.target === janela.current) fechar(); }} onCancel={e => { if (estado === "enviando") e.preventDefault(); else if (estado === "feito") router.refresh(); }}>
        <div className="px-5 py-5">
          {estado !== "feito" ? (
            <form onSubmit={passar}>
              <h2 id={`passar-${codigo}`} className="text-[1.25rem] font-medium tracking-[-.02em]">Passar o ingresso {ingresso}</h2>
              <p className="mt-2 text-[0.9375rem] leading-relaxed text-black/70">Quem receber ganha um código novo por e-mail, e o código atual deixa de valer na entrada. Depois de passar, não dá para desfazer.</p>
              <div className="mt-4 space-y-3">
                <div><label className={ROTULO} htmlFor={`passar-nome-${codigo}`}>Nome de quem vai usar</label><input id={`passar-nome-${codigo}`} className={CAMPO} value={nome} onChange={e => setNome(e.target.value)} autoComplete="off" maxLength={MAX_NOME_DE_QUEM_RECEBE} disabled={estado === "enviando"} required /></div>
                <div><label className={ROTULO} htmlFor={`passar-email-${codigo}`}>E-mail de quem vai usar</label><input id={`passar-email-${codigo}`} type="email" inputMode="email" className={CAMPO} value={email} onChange={e => setEmail(e.target.value)} autoComplete="off" maxLength={MAX_EMAIL_DE_QUEM_RECEBE} placeholder="o ingresso chega aqui" disabled={estado === "enviando"} required /></div>
              </div>
              {erro && <p role="alert" className="mt-3 text-[0.8125rem] text-[#B23B3B]">{erro}</p>}
              <div className="mt-5 flex flex-col gap-2">
                <button type="submit" className={BOTAO} disabled={estado === "enviando"}>{estado === "enviando" ? "Passando…" : "Passar o ingresso"}</button>
                <button type="button" className="min-h-11 rounded-xl text-[0.875rem] text-black/55 hover:text-black/75" onClick={fechar} disabled={estado === "enviando"}>Voltar</button>
              </div>
            </form>
          ) : (
            <>
              <h2 id={`passar-${codigo}`} className="text-[1.25rem] font-medium tracking-[-.02em]">Ingresso passado para {resultado?.nome}</h2>
              <p className="mt-3 text-[0.9375rem] leading-relaxed text-black/70">{resultado?.emailEnviado ? `Enviamos o ingresso com o código novo para ${email.trim().toLowerCase()}.` : `O ingresso já é de ${resultado?.nome}, mas o e-mail não saiu agora. Peça a quem organiza o evento para reenviar.`}</p>
              <div className="mt-5"><button type="button" className={BOTAO} onClick={fechar}>Fechar</button></div>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}

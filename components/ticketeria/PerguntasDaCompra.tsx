"use client";

import { useEffect, useState } from "react";
import { Check, Plus } from "lucide-react";
import { RightSheet } from "@/components/ui/RightSheet";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { AREA, Aviso, CAMPO, ROTULO, Rodape } from "@/components/ticketeria/FolhasDosEventos";
import { MAX_PERGUNTAS, MAX_TEXTO_DA_PERGUNTA, TIPOS_DA_PERGUNTA, conferirPerguntaDigitada, idDaPergunta, lerPerguntas, opcoesDaPergunta, type Pergunta, type TipoDaPergunta } from "@/lib/ticketeria/perguntas";

// As perguntas na compra, na aba "Página de compra" do evento: a lista do que o comprador responde e a folha para criar, mudar ou apagar uma pergunta.
// As respostas aparecem no detalhe de cada compra, em Vendas.

const LINK = "rounded-xl text-[0.8125rem] text-black/55 underline-offset-2 transition hover:text-black/75 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";

async function gravar(eventoId: string, perguntas: Pergunta[]): Promise<string | null> {
  const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_eventos").update({ perguntas }).eq("id", eventoId).select("id");
  if (error) return "Não foi possível salvar a pergunta. Tente de novo.";
  if (!data || data.length === 0) return "Só quem edita a Ticketeria pode mudar as perguntas.";
  return null;
}

export function PerguntasDaCompra({ eventoId, editavel }: { eventoId: string; editavel: boolean }) {
  const [perguntas, setPerguntas] = useState<Pergunta[] | null>(null);
  const [folha, setFolha] = useState<{ pergunta: Pergunta | null } | null>(null);

  useEffect(() => {
    let vivo = true;
    void clienteDaTicketeria(createClient()).from("ticketeria_eventos").select("perguntas").eq("id", eventoId).maybeSingle()
      .then(({ data }) => { if (vivo) setPerguntas(lerPerguntas(data?.perguntas)); });
    return () => { vivo = false; };
  }, [eventoId]);

  if (!perguntas) return null;
  const cheia = perguntas.length >= MAX_PERGUNTAS;

  return (
    <section aria-labelledby="perguntas-da-compra" className="mt-8 max-w-[34rem]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="perguntas-da-compra" className="text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">Perguntas na compra</h2>
        {editavel && !cheia && <button type="button" onClick={() => setFolha({ pergunta: null })} className={`inline-flex items-center gap-1 ${LINK}`}><Plus size={13} aria-hidden="true" />Nova pergunta</button>}
      </div>
      {perguntas.length === 0 ? (
        <p className="rounded-xl border px-4 py-3.5 text-[0.8125rem] leading-relaxed text-black/55" style={{ borderColor: "rgba(13,13,13,.08)" }}>
          Pergunte o que você precisa saber de quem compra: tamanho da camiseta, restrição alimentar, como soube do evento. As respostas aparecem em cada compra, em Vendas.
        </p>
      ) : (
        <ul className="divide-y divide-black/[.08] rounded-xl border" style={{ borderColor: "rgba(13,13,13,.08)" }}>
          {perguntas.map(p => (
            <li key={p.id}>
              <button type="button" disabled={!editavel} onClick={() => setFolha({ pergunta: p })} className="flex w-full items-start justify-between gap-4 px-4 py-3 text-left transition enabled:hover:bg-black/[.02] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#7259B5]">
                <span className="min-w-0">
                  <span className="block text-[0.8125rem] text-[#282525]">{p.texto}</span>
                  <span className="mt-0.5 block text-[0.75rem] text-black/45">{p.tipo === "texto" ? "Resposta escrita" : opcoesDaPergunta(p).join(" · ")}</span>
                </span>
                <span className="shrink-0 text-[0.6875rem] text-black/40">{p.obrigatoria ? "obrigatória" : "opcional"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {folha && (
        <PerguntaSheet pergunta={folha.pergunta} onClose={() => setFolha(null)}
          onSalvar={async p => {
            const novas = folha.pergunta ? perguntas.map(x => (x.id === p.id ? p : x)) : [...perguntas, p];
            const falha = await gravar(eventoId, novas);
            if (!falha) setPerguntas(novas);
            return falha;
          }}
          onApagar={folha.pergunta ? async () => {
            const novas = perguntas.filter(x => x.id !== folha.pergunta!.id);
            const falha = await gravar(eventoId, novas);
            if (!falha) setPerguntas(novas);
            return falha;
          } : undefined}
          novoId={() => idDaPergunta(perguntas)} />
      )}
    </section>
  );
}

function PerguntaSheet({ pergunta, onClose, onSalvar, onApagar, novoId }: {
  pergunta: Pergunta | null; onClose: () => void; onSalvar: (p: Pergunta) => Promise<string | null>; onApagar?: () => Promise<string | null>; novoId: () => string;
}) {
  const [texto, setTexto] = useState(pergunta?.texto ?? "");
  const [tipo, setTipo] = useState<TipoDaPergunta>(pergunta?.tipo ?? "texto");
  const [opcoes, setOpcoes] = useState((pergunta?.opcoes ?? []).join("\n"));
  const [obrigatoria, setObrigatoria] = useState(pergunta?.obrigatoria ?? false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar(fechar: () => void) {
    const lista = opcoes.split("\n").map(o => o.trim()).filter(Boolean);
    const problema = conferirPerguntaDigitada({ texto, tipo, opcoes: lista });
    if (problema) { setErro(problema); return; }
    setSalvando(true);
    setErro(null);
    const falha = await onSalvar({ id: pergunta?.id ?? novoId(), texto: texto.trim().replace(/\s+/g, " "), tipo, opcoes: tipo === "escolha" ? [...new Map(lista.map(o => [o.toLowerCase(), o])).values()] : [], obrigatoria });
    setSalvando(false);
    if (falha) { setErro(falha); return; }
    fechar();
  }

  async function apagar(fechar: () => void) {
    if (!onApagar) return;
    setSalvando(true);
    const falha = await onApagar();
    setSalvando(false);
    if (falha) { setErro(falha); return; }
    fechar();
  }

  return (
    <RightSheet titulo={pergunta ? "Mudar a pergunta" : "Nova pergunta"} etiqueta="Perguntas na compra" onClose={onClose}
      footer={fechar => <Rodape fechar={fechar} salvando={salvando} rotulo="Salvar" onSalvar={() => void salvar(fechar)} onApagar={onApagar ? () => void apagar(fechar) : undefined} rotuloApagar="Apagar a pergunta" />}>
      <div className="space-y-5">
        {erro && <Aviso texto={erro} />}
        <div>
          <label className={ROTULO} htmlFor="pergunta-texto">Pergunta</label>
          <input id="pergunta-texto" className={CAMPO} value={texto} onChange={e => setTexto(e.target.value)} maxLength={MAX_TEXTO_DA_PERGUNTA} placeholder="Qual o tamanho da sua camiseta?" disabled={salvando} autoFocus />
        </div>
        <div role="radiogroup" aria-label="Como responder" className="space-y-1.5">
          <span className={ROTULO}>Como responder</span>
          {TIPOS_DA_PERGUNTA.map(t => (
            <button key={t.tipo} type="button" role="radio" aria-checked={tipo === t.tipo} disabled={salvando} onClick={() => setTipo(t.tipo)}
              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-[0.8125rem] text-[#282525] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50 ${tipo === t.tipo ? "border-[#1C0E33]" : "border-black/[.1] hover:border-black/25"}`}>
              <span>{t.rotulo}</span>
              {tipo === t.tipo && <Check size={14} aria-hidden="true" />}
            </button>
          ))}
        </div>
        {tipo === "escolha" && (
          <div>
            <label className={ROTULO} htmlFor="pergunta-opcoes">Opções, uma por linha</label>
            <textarea id="pergunta-opcoes" rows={5} className={AREA} value={opcoes} onChange={e => setOpcoes(e.target.value)} placeholder={"P\nM\nG\nGG"} disabled={salvando} />
          </div>
        )}
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <span className="text-[0.8125rem] text-[#282525]">Resposta obrigatória</span>
          <button type="button" role="switch" aria-checked={obrigatoria} aria-label="Resposta obrigatória" disabled={salvando} onClick={() => setObrigatoria(v => !v)}
            className={`relative h-6 w-11 shrink-0 rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] ${obrigatoria ? "bg-[#6450D2]" : "bg-black/20"}`}>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${obrigatoria ? "left-[1.375rem]" : "left-0.5"}`} />
          </button>
        </label>
        <p className="text-[0.75rem] leading-relaxed text-black/45">Quem compra responde uma vez por compra, no passo dos dados.</p>
      </div>
    </RightSheet>
  );
}

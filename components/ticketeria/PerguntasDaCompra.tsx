"use client";

import { Fragment, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { Aviso, ROTULO } from "@/components/ticketeria/FolhasDosEventos";
import { FraseComLacunas, type Lacuna } from "@/components/ticketeria/FraseComLacunas";
import { AJUDAR, DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { MAX_PERGUNTAS, MAX_TEXTO_DA_PERGUNTA, SIM_NAO, conferirPerguntaDigitada, idDaPergunta, lerPerguntas, opcoesDaPergunta, type Pergunta, type TipoDaPergunta } from "@/lib/ticketeria/perguntas";

// As perguntas na compra, na aba "Página de compra" do evento: a lista do que o comprador responde; criar e mudar abrem ali mesmo, numa frase, com a amostra de como quem compra vê.
// As respostas aparecem no detalhe de cada compra, em Vendas.

const LINK = "rounded-xl text-[0.8125rem] text-black/55 underline-offset-2 transition hover:text-black/75 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";

async function gravar(eventoId: string, perguntas: Pergunta[]): Promise<string | null> {
  const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_eventos").update({ perguntas }).eq("id", eventoId).select("id");
  if (error) return "Não foi possível salvar a pergunta. Tente de novo.";
  if (!data || data.length === 0) return "Só quem edita a Ticketeria pode mudar as perguntas.";
  return null;
}

export function PerguntasDaCompra({ eventoId, editavel, pedido = null }: { eventoId: string; editavel: boolean; /** O chat pediu uma pergunta nova: abre já com o texto. */ pedido?: { texto: string } | null }) {
  const [perguntas, setPerguntas] = useState<Pergunta[] | null>(null);
  /** A pergunta aberta na própria lista: o id dela, ou "nova". */
  const [aberta, setAberta] = useState<string | null>(pedido ? "nova" : null);
  const [visto, setVisto] = useState(pedido);
  if (pedido !== visto) { setVisto(pedido); if (pedido) setAberta("nova"); }

  useEffect(() => {
    let vivo = true;
    void clienteDaTicketeria(createClient()).from("ticketeria_eventos").select("perguntas").eq("id", eventoId).maybeSingle()
      .then(({ data }) => { if (vivo) setPerguntas(lerPerguntas(data?.perguntas)); });
    return () => { vivo = false; };
  }, [eventoId]);

  if (!perguntas) return null;
  async function trocar(novas: Pergunta[]): Promise<string | null> {
    const falha = await gravar(eventoId, novas);
    if (!falha) setPerguntas(novas);
    return falha;
  }
  const salvar = (p: Pergunta) => trocar(perguntas.some(x => x.id === p.id) ? perguntas.map(x => (x.id === p.id ? p : x)) : [...perguntas, p]);
  const cheia = perguntas.length >= MAX_PERGUNTAS;

  return (
    <section aria-labelledby="perguntas-da-compra" className="mt-8 max-w-[34rem]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="perguntas-da-compra" className="text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">Perguntas na compra</h2>
        {editavel && !cheia && aberta !== "nova" && <button type="button" onClick={() => setAberta("nova")} className={`inline-flex items-center gap-1 ${LINK}`}><Plus size={13} aria-hidden="true" />Nova pergunta</button>}
      </div>
      {perguntas.length === 0 && aberta !== "nova" && (
        <p className="rounded-xl border px-4 py-3.5 text-[0.8125rem] leading-relaxed text-black/55" style={{ borderColor: "rgba(13,13,13,.08)" }}>
          Pergunte o que você precisa saber de quem compra: tamanho da camiseta, restrição alimentar, como soube do evento. As respostas aparecem em cada compra, em Vendas.
        </p>
      )}
      {perguntas.length > 0 && (
        <ul className="divide-y divide-black/[.08] rounded-xl border" style={{ borderColor: "rgba(13,13,13,.08)" }}>
          {perguntas.map(p => (
            <Fragment key={p.id}>
              {aberta === p.id ? (
                <li className="p-2"><PerguntaNaFrase pergunta={p} onClose={() => setAberta(null)} onSalvar={salvar} onApagar={async () => { const falha = await trocar(perguntas.filter(x => x.id !== p.id)); if (!falha) setAberta(null); return falha; }} novoId={() => p.id} /></li>
              ) : (
                <li>
                  <button type="button" disabled={!editavel} onClick={() => setAberta(p.id)} className="flex w-full items-start justify-between gap-4 px-4 py-3 text-left transition enabled:hover:bg-black/[.02] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#7259B5]">
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="block text-[0.8125rem] text-[#282525]">{p.texto}</span>
                      <span className="mt-0.5 block text-[0.75rem] text-black/45">{p.tipo === "texto" ? "Resposta escrita" : opcoesDaPergunta(p).join(" · ")}</span>
                    </span>
                    <span className="shrink-0 text-[0.6875rem] text-black/45">{p.obrigatoria ? "obrigatória" : "opcional"}</span>
                  </button>
                </li>
              )}
            </Fragment>
          ))}
        </ul>
      )}
      {aberta === "nova" && cheia && <p role="status" className="mt-2 text-[0.75rem] text-black/55">São até {MAX_PERGUNTAS} perguntas por evento. Apague uma para pôr outra.</p>}
      {aberta === "nova" && !cheia && <div className={perguntas.length ? "mt-2" : ""}><PerguntaNaFrase key={pedido?.texto ?? ""} pergunta={null} textoInicial={pedido?.texto} onClose={() => setAberta(null)} onSalvar={salvar} novoId={() => idDaPergunta(perguntas)} /></div>}
    </section>
  );
}

const SUGESTOES: readonly { texto: string; tipo: TipoDaPergunta; opcoes: string[] }[] = [
  { texto: "Qual o tamanho da sua camiseta?", tipo: "escolha", opcoes: ["P", "M", "G", "GG"] },
  { texto: "Você tem alguma restrição alimentar?", tipo: "texto", opcoes: [] },
  { texto: "Como você soube do evento?", tipo: "escolha", opcoes: ["Instagram", "Amigos", "Jornal ou rádio", "Outro"] },
  { texto: "Precisa de lugar acessível?", tipo: "sim_nao", opcoes: [] },
];
const separarOpcoes = (t: string) => t.split(t.includes(";") ? ";" : ",").map(o => o.trim()).filter(Boolean);
const juntarOpcoes = (o: readonly string[]) => o.join(o.some(x => x.includes(",")) ? "; " : ", ");
type Rascunho = { texto: string; tipo: TipoDaPergunta; opcoes: string[]; obrigatoria: boolean };

/** Uma pergunta em uma frase, com a amostra de como quem compra vê. A nova entra com o botão; na que já existe, cada troca grava na hora e dá para desfazer. */
export function PerguntaNaFrase({ pergunta, textoInicial = "", onClose, onSalvar, onApagar, novoId }: {
  pergunta: Pergunta | null; textoInicial?: string; onClose: () => void; onSalvar: (p: Pergunta) => Promise<string | null>; onApagar?: () => Promise<string | null>; novoId: () => string;
}) {
  const [r, setR] = useState<Rascunho>({ texto: pergunta?.texto ?? textoInicial, tipo: pergunta?.tipo ?? "texto", opcoes: pergunta?.opcoes ?? [], obrigatoria: pergunta?.obrigatoria ?? false });
  const [antes, setAntes] = useState<Pergunta | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function gravarEsta(x: Rascunho, fechar: boolean) {
    const problema = conferirPerguntaDigitada(x);
    if (problema) { setErro(problema); return; }
    setSalvando(true); setErro(null);
    const falha = await onSalvar({ id: pergunta?.id ?? novoId(), texto: x.texto.trim().replace(/\s+/g, " "), tipo: x.tipo, opcoes: x.tipo === "escolha" ? [...new Map(x.opcoes.map(o => [o.toLowerCase(), o])).values()] : [], obrigatoria: x.obrigatoria });
    setSalvando(false);
    if (falha) { setErro(falha); return; }
    if (fechar) return onClose();
    setAntes(pergunta);
  }
  function mudar(chave: string, v: string) {
    const pronta = chave === "texto" && !pergunta ? SUGESTOES.find(x => x.texto === v) : undefined;
    const novo: Rascunho = pronta ? { ...r, ...pronta } : { ...r, ...(chave === "texto" ? { texto: v } : chave === "tipo" ? { tipo: v as TipoDaPergunta } : chave === "opcoes" ? { opcoes: separarOpcoes(v) } : { obrigatoria: v === "sim" }) };
    setR(novo); setErro(null);
    // Escolha sem opções ainda não dá para gravar: espera a próxima lacuna.
    if (pergunta && !(novo.tipo === "escolha" && chave === "tipo" && novo.opcoes.length < 2)) void gravarEsta(novo, false);
  }
  async function desfazer() {
    if (!antes) return;
    setSalvando(true);
    const falha = await onSalvar(antes);
    setSalvando(false);
    if (falha) return setErro(falha);
    setR({ texto: antes.texto, tipo: antes.tipo, opcoes: antes.opcoes, obrigatoria: antes.obrigatoria }); setAntes(null); setErro(null);
  }
  async function apagar() {
    if (!onApagar) return;
    setSalvando(true);
    const falha = await onApagar();
    if (falha) { setSalvando(false); setErro(falha); }
  }

  const partes: (string | Lacuna)[] = [
    "Pergunte “", { chave: "texto", rotulo: "Pergunta", valor: r.texto, vazio: "o que você quer saber", opcoes: pergunta || r.texto ? [] : SUGESTOES.map(x => ({ value: x.texto, label: x.texto })), campo: { tipo: "texto", exemplo: "Qual o tamanho da sua camiseta?", max: MAX_TEXTO_DA_PERGUNTA } },
    "”. Quem compra responde ", { chave: "tipo", rotulo: "Como responder", valor: r.tipo, vazio: "como", opcoes: [{ value: "texto", label: "por escrito" }, { value: "escolha", label: "escolhendo uma opção" }, { value: "sim_nao", label: "sim ou não" }] },
    ...(r.tipo === "escolha" ? [": ", { chave: "opcoes", rotulo: "Opções, separadas por vírgula", valor: juntarOpcoes(r.opcoes), vazio: "quais opções", opcoes: [], campo: { tipo: "texto", exemplo: "P, M, G, GG", max: 700 } } satisfies Lacuna] : []),
    ". A resposta é ", { chave: "obrigatoria", rotulo: "Precisa responder", valor: r.obrigatoria ? "sim" : "nao", vazio: "opcional", opcoes: [{ value: "nao", label: "opcional" }, { value: "sim", label: "obrigatória" }] }, ".",
  ];
  const amostra = r.tipo === "escolha" ? r.opcoes : r.tipo === "sim_nao" ? SIM_NAO : [];
  return (
    <NaPagina titulo={pergunta ? "Mudar a pergunta" : "Nova pergunta"} aoFechar={onClose} ocupado={salvando && !pergunta} pe={pergunta ? (
      <>
        <ConfirmarAqui rotulo="Apagar a pergunta" pergunta="As respostas já dadas continuam nas compras." sim="Apagar" onSim={() => void apagar()} ocupado={salvando} className={DESISTIR} />
        <button type="button" onClick={onClose} className={AJUDAR}>Pronto</button>
      </>
    ) : (
      <>
        <button type="button" onClick={onClose} disabled={salvando} className={DESISTIR}>Cancelar</button>
        <button type="button" onClick={() => void gravarEsta(r, true)} disabled={salvando} className={FAZER}>{salvando ? "Criando…" : "Criar pergunta"}</button>
      </>
    )}>
      <div className="space-y-4">
        <FraseComLacunas travada={salvando && !pergunta} partes={partes} aoMudar={mudar} />
        {erro && <Aviso texto={erro} />}
        {antes && !erro && <p role="status" className="text-[0.75rem] text-[#5B4596]">Salvo <button type="button" onClick={() => void desfazer()} disabled={salvando} className="ml-1 h-7 rounded-full px-2 text-black/55 transition hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-50">Desfazer</button></p>}
        {r.texto.trim() && (
          <div aria-label="Como quem compra vê">
            <span className={ROTULO}>Quem compra vê assim</span>
            <div className="rounded-xl bg-white px-4 py-3 ring-1 ring-black/[.08]">
              <p className="text-[0.8125rem] text-[#282525] [overflow-wrap:anywhere]">{r.texto.trim()}{!r.obrigatoria && <span className="text-black/45"> (opcional)</span>}</p>
              {amostra.length ? <p className="mt-2 flex flex-wrap gap-1.5">{amostra.map((o, i) => <span key={`${o}${i}`} className="rounded-full border border-black/[.12] px-3 py-1 text-[0.75rem] text-black/60 [overflow-wrap:anywhere]">{o}</span>)}</p> : r.tipo === "texto" ? <span className="mt-2 block h-9 rounded-xl border border-black/[.12]" /> : null}
            </div>
            <p className="mt-1.5 text-[0.75rem] text-black/50">Quem compra responde uma vez por compra, no passo dos dados.</p>
          </div>
        )}
      </div>
    </NaPagina>
  );
}

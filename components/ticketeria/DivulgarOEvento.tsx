"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { JeitoDaCasa } from "@/components/ticketeria/JeitoDaCasa";
import { DESISTIR, FAZER } from "@/components/ticketeria/NaPagina";
import { FAZER_TOQUE, OPCAO, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { TITULO_DA_PARTE } from "@/components/ticketeria/EstiloDaTela";
import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import {
  AJUSTES, CHAVE_DO_ENVIO_TRAZIDO, MAX_DO_PEDIDO, MAX_DO_TEXTO, NOME_DA_PECA, NOME_DO_AJUSTE, NOME_DO_TITULO, envioDaPeca, fichaDaPeca, hashtags, linkDaPeca, pecaInteira, temDoQueFalar,
  type Ajuste, type FatosDoEvento, type Peca, type QualPeca,
} from "@/lib/ticketeria/divulgar";
import { MAX_ASSUNTO } from "@/lib/ticketeria/envios";
import type { Jeito } from "@/lib/ticketeria/jeito-da-casa";

type Dados = { fatos: FatosDoEvento; pecas: Peca[]; guardadas: boolean; mudou: boolean; jeito: Jeito };
type Escrita = { pecas?: Peca[]; recusadas?: QualPeca[]; semGuardar?: boolean; teto?: boolean; desligada?: boolean; aviso?: string };
export type PedidoDeDivulgacao = { peca?: QualPeca; ajuste?: Ajuste; pedido?: string };
const FALHOU = "Não deu agora. Tente de novo.", SEM_CONEXAO = "Sem conexão. Tente de novo.";
const CAMPO = "w-full rounded-xl border-0 bg-white px-3 py-2 text-[0.8125rem] leading-relaxed text-[#282525] outline-none ring-1 ring-inset ring-black/[.12] placeholder:text-black/45 focus:ring-2 focus:ring-[#7259B5]/50 max-sm:text-[1rem]";

function BotaoCopiar({ texto, rotulo, forte }: { texto: string; rotulo: string; forte?: boolean }) {
  const [estado, setEstado] = useState<"parado" | "copiado" | "erro">("parado");
  async function copiar() {
    try { await navigator.clipboard.writeText(texto); setEstado("copiado"); setTimeout(() => setEstado("parado"), 2500); } catch { setEstado("erro"); }
  }
  return (
    <button type="button" onClick={() => void copiar()} aria-live="polite" className={`inline-flex items-center gap-1.5 ${forte ? FAZER_TOQUE : SOLTO}`}>
      {estado === "copiado" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}{estado === "copiado" ? "Copiado" : estado === "erro" ? "Não foi possível copiar" : rotulo}
    </button>
  );
}

function CartaoDaPeca({ peca, fatos, jeito, escrevendo, travada, aviso, destaque, aoAjustar, aoEditar, aoDesfazer }: {
  peca: Peca; fatos: FatosDoEvento; jeito: Jeito; escrevendo: boolean; /** Outra peça está sendo escrita. */ travada: boolean; aviso?: string; destaque: boolean;
  aoAjustar: (p: { ajuste?: Ajuste; pedido?: string }) => void; aoEditar: (p: Peca) => Promise<string | null>; aoDesfazer?: () => void;
}) {
  const router = useRouter();
  const [rascunho, setRascunho] = useState<{ titulo: string; texto: string } | null>(null), [salvando, setSalvando] = useState(false), [erro, setErro] = useState<string | null>(null);
  const [pedido, setPedido] = useState<string | null>(null);
  const id = `peca-${peca.peca}`, nome = NOME_DA_PECA[peca.peca], comTitulo = NOME_DO_TITULO[peca.peca], link = linkDaPeca(fatos, peca.peca), inteira = pecaInteira(peca, fatos, jeito), envio = envioDaPeca(peca, fatos);
  const parado = escrevendo || travada || salvando;
  async function salvar() {
    if (!rascunho?.texto.trim()) return setErro("Escreva o texto antes de salvar.");
    setSalvando(true);
    const e = await aoEditar({ ...peca, titulo: rascunho.titulo.trim(), texto: rascunho.texto.trim(), de: "mao" });
    setSalvando(false);
    if (e) setErro(e); else { setErro(null); setRascunho(null); }
  }
  function pedir() { const p = pedido?.trim(); if (!p) return; setPedido(null); aoAjustar({ pedido: p }); }
  function levar() {
    if (!envio) return;
    try { sessionStorage.setItem(CHAVE_DO_ENVIO_TRAZIDO, JSON.stringify(envio)); } catch { setErro("Este navegador não deixou levar o texto. Copie e cole no envio."); return; }
    router.push("/ingressos/publico?envio=1");
  }
  return (
    <article id={id} tabIndex={-1} aria-labelledby={`${id}-nome`} aria-busy={escrevendo || undefined} className={`flex min-w-0 scroll-mt-6 flex-col rounded-3xl bg-[#F7F7F5] p-4 outline-none transition-shadow sm:p-5 ${destaque ? "ring-2 ring-[#7259B5]/50" : ""}`}>
      <div className="flex min-h-9 items-center justify-between gap-2">
        <h3 id={`${id}-nome`} className={TITULO_DA_PARTE}>{nome}</h3>
        <span role="status" className="text-[0.75rem] text-black/50">{escrevendo ? "Escrevendo…" : peca.de === "cadastro" ? "Tirado da descrição" : ""}</span>
      </div>
      {rascunho ? (
        <div className="mt-2 space-y-2">
          {comTitulo && <input value={rascunho.titulo} maxLength={MAX_ASSUNTO} disabled={salvando} aria-label={`${comTitulo}: ${nome}`} onChange={e => setRascunho({ ...rascunho, titulo: e.target.value })} className={`${CAMPO} font-medium`} />}
          <textarea autoFocus rows={Math.min(16, Math.max(6, Math.ceil(rascunho.texto.length / 42)))} value={rascunho.texto} maxLength={MAX_DO_TEXTO[peca.peca]} disabled={salvando} aria-label={`Texto: ${nome}`} onChange={e => setRascunho({ ...rascunho, texto: e.target.value })}
            onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setRascunho(null); setErro(null); } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void salvar(); } }} className={`${CAMPO} resize-y`} />
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => void salvar()} disabled={salvando} className={FAZER}>{salvando ? "Salvando…" : "Salvar"}</button>
            <button type="button" onClick={() => { setRascunho(null); setErro(null); }} disabled={salvando} className={DESISTIR}>Cancelar</button>
          </div>
        </div>
      ) : (
        <button type="button" disabled={parado} onClick={() => setRascunho({ titulo: peca.titulo, texto: peca.texto })} title="Mudar o texto" aria-label={`Mudar o texto: ${nome}`}
          className={`-mx-2 mt-1 rounded-xl px-2 py-1.5 text-left transition hover:bg-white focus-visible:outline-2 focus-visible:outline-[#7259B5] ${escrevendo ? "motion-safe:animate-pulse opacity-50" : ""}`}>
          {comTitulo && <span className="mb-2 block text-[0.875rem] font-medium text-[#282525] [overflow-wrap:anywhere]">{peca.titulo}</span>}
          <span className="block whitespace-pre-wrap text-[0.8125rem] leading-relaxed text-[#282525] [overflow-wrap:anywhere]">{peca.texto}</span>
        </button>
      )}
      <div role="group" aria-label="Do cadastro do evento" className="mt-3 border-t border-black/[.08] pt-3 text-[0.8125rem] leading-relaxed text-black/60 [overflow-wrap:anywhere]">
        {fichaDaPeca(fatos, peca.peca).map((l, i) => <p key={i} className={/^\*.+\*$/.test(l) ? "font-medium" : undefined}>{l.replace(/^\*(.+)\*$/, "$1")}</p>)}
        {peca.peca === "instagram" && jeito.hashtags && <p className="mt-2 text-[#5B4596]">{hashtags(fatos)}</p>}
      </div>
      {(erro ?? aviso) && <p role="alert" className="mt-3 text-[0.75rem] text-[#B23B3B]">{erro ?? aviso}</p>}
      {!rascunho && (
        <div className="mt-auto pt-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <BotaoCopiar forte texto={inteira} rotulo="Copiar" />
            {peca.peca === "instagram" && link && <BotaoCopiar texto={link.url} rotulo="Copiar o link da bio" />}
            {peca.peca === "email" && <BotaoCopiar texto={peca.titulo} rotulo="Copiar o assunto" />}
            {envio && <button type="button" disabled={parado} onClick={levar} className={SOLTO}>Enviar para o meu público</button>}
          </div>
          <div role="group" aria-label={`Pedir à IA: ${nome}`} className="mt-3 flex flex-wrap items-center gap-1.5">
            {AJUSTES.map(a => <button key={a} type="button" disabled={parado} onClick={() => aoAjustar({ ajuste: a })} className={`${OPCAO} !min-h-9 !px-3 !text-[0.75rem]`}>{NOME_DO_AJUSTE[a]}</button>)}
            {pedido === null && <button type="button" disabled={parado} onClick={() => setPedido("")} className={`${OPCAO} !min-h-9 !px-3 !text-[0.75rem]`}>Pedir uma mudança</button>}
            {aoDesfazer && <button type="button" disabled={parado} onClick={aoDesfazer} className={SOLTO}>Desfazer</button>}
          </div>
          {pedido !== null && (
            <div className="painel-entra mt-2 flex flex-wrap items-center gap-1.5">
              <input autoFocus value={pedido} maxLength={MAX_DO_PEDIDO} aria-label={`O que mudar: ${nome}`} placeholder="Diga que tem bar no local" onChange={e => setPedido(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); pedir(); } else if (e.key === "Escape") { e.stopPropagation(); setPedido(null); } }} className={`${CAMPO} min-w-40 flex-1`} />
              <button type="button" onClick={pedir} disabled={parado || !pedido.trim()} className={FAZER}>Pedir</button>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

/**
 * “Divulgar”: o evento vira as peças de divulgação, lado a lado. Na primeira vez a IA escreve sozinha; depois, só quando a pessoa pede. Data, preço, lugar e link vêm do cadastro e
 * ninguém os escreve. Nada é publicado daqui: a pessoa copia, ou leva ao Público, onde confere para quem vai.
 */
export function DivulgarOEvento({ lojaId, eventoId, versao, pedido }: { lojaId: string; eventoId: string; /** Muda quando o evento muda: lê o cadastro de novo. */ versao: number; /** O que o chat pediu. */ pedido: PedidoDeDivulgacao | null }) {
  const [dados, setDados] = useState<Dados | null>(null), [falhou, setFalhou] = useState(false), [tentativa, setTentativa] = useState(0);
  const [escrevendo, setEscrevendo] = useState<QualPeca | "todas" | null>(null);
  const [antes, setAntes] = useState<Partial<Record<QualPeca, Peca>>>({}), [avisos, setAvisos] = useState<Partial<Record<QualPeca, string>>>({}), [aviso, setAviso] = useState<string | null>(null);
  const [jeitoNovo, setJeitoNovo] = useState(false), [guardandoJeito, setGuardandoJeito] = useState(false);
  const comecou = useRef(false), atendido = useRef<PedidoDeDivulgacao | null>(null), vivo = useRef(true);
  const base = `/api/ticketeria/lojas/${lojaId}`;
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const escrever = useCallback(async (p: PedidoDeDivulgacao, sozinha = false) => {
    setEscrevendo(p.peca ?? "todas"); setAviso(null); setAvisos({});
    let r: Escrita;
    try {
      const x = await fetch(`${base}/divulgar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ evento: eventoId, ...p }) });
      r = x.ok ? ((await x.json()) as Escrita) : { aviso: FALHOU };
    } catch { r = { aviso: SEM_CONEXAO }; }
    if (!vivo.current) return;
    setEscrevendo(null);
    if (r.pecas) {
      const novas = r.pecas, quais = novas.filter(n => (!p.peca || n.peca === p.peca) && !r.recusadas?.includes(n.peca)).map(n => n.peca);
      setDados(d => {
        if (!d) return d;
        // Na primeira escrita não há o que desfazer: o texto de antes era só a descrição.
        if (d.guardadas) setAntes(a => ({ ...a, ...Object.fromEntries(d.pecas.filter(x => quais.includes(x.peca)).map(x => [x.peca, x])) }));
        return { ...d, pecas: novas, guardadas: true, mudou: p.peca ? d.mudou : false };
      });
      if (!p.peca) setJeitoNovo(false);
      setAvisos(Object.fromEntries((r.recusadas ?? []).map(q => [q, "A IA trouxe algo que não está no cadastro, e este texto ficou como estava."])));
      if (r.semGuardar) setAviso("Os textos estão aqui, mas não deu para guardá-los. Copie antes de sair.");
      return;
    }
    if (sozinha) return setAviso("A IA não respondeu agora. Estes textos saíram da descrição do evento.");
    if (avisouTeto(r, "Escrever a divulgação")) return setAviso("O limite de IA foi atingido. Os textos ficaram como estavam.");
    setAviso(r.desligada ? "A escrita com IA está desligada agora. Dá para mudar os textos tocando neles." : r.aviso ?? FALHOU);
  }, [base, eventoId]);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      let d: Dados | null = null;
      try { const r = await fetch(`${base}/divulgar?evento=${eventoId}`, { cache: "no-store" }); d = r.ok ? ((await r.json()) as Dados) : null; } catch { d = null; }
      if (!ativo) return;
      setFalhou(!d);
      if (!d) return;
      setDados(d);
      if (!d.guardadas && !comecou.current && temDoQueFalar(d.fatos) && !pedido) { comecou.current = true; void escrever({}, true); }
    })();
    return () => { ativo = false; };
    // O pedido do chat tem a vez dele, logo abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, eventoId, versao, tentativa, escrever]);

  // O chat pediu uma peça: ela vem à vista; com uma mudança dita, a IA já faz.
  const pronta = dados !== null;
  useEffect(() => {
    if (!pronta || !pedido || atendido.current === pedido) return;
    atendido.current = pedido;
    if (pedido.peca) { const el = document.getElementById(`peca-${pedido.peca}`); el?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); }
    comecou.current = true;
    const nada = !dados?.guardadas && temDoQueFalar(dados!.fatos);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (pedido.ajuste || pedido.pedido) void escrever(pedido); else if (nada) void escrever({}, true);
  }, [pronta, pedido, dados, escrever]);

  async function guardar(pecas: Peca[]): Promise<string | null> {
    try { const r = await fetch(`${base}/divulgar`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ evento: eventoId, pecas }) }); return r.ok ? null : "Não deu para salvar. Tente de novo."; } catch { return SEM_CONEXAO; }
  }
  async function trocar(nova: Peca, comVolta: boolean): Promise<string | null> {
    if (!dados) return FALHOU;
    const velha = dados.pecas.find(p => p.peca === nova.peca)!, pecas = dados.pecas.map(p => (p.peca === nova.peca ? nova : p)), erro = await guardar(pecas);
    if (erro) return erro;
    setDados(d => d && { ...d, pecas, guardadas: true });
    setAntes(a => { const n = { ...a }; if (comVolta) n[nova.peca] = velha; else delete n[nova.peca]; return n; });
    setAvisos({});
    return null;
  }
  async function mudarJeito(jeito: Jeito) {
    if (!dados) return;
    const antigo = dados.jeito;
    setDados(d => d && { ...d, jeito }); setGuardandoJeito(true); setAviso(null);
    let ok = false;
    try { ok = (await fetch(`${base}/jeito`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ jeito }) })).ok; } catch { ok = false; }
    setGuardandoJeito(false);
    if (ok) setJeitoNovo(true); else { setDados(d => d && { ...d, jeito: antigo }); setAviso("Não deu para guardar o jeito da casa. Tente de novo."); }
  }
  async function aprender(textos: string[]): Promise<string | null> {
    try {
      const r = await fetch(`${base}/jeito`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ textos }) });
      const j = r.ok ? ((await r.json()) as { jeito?: Jeito; aviso?: string; soContado?: boolean }) : {};
      if (!j.jeito) return j.aviso ?? FALHOU;
      setDados(d => d && { ...d, jeito: j.jeito! }); setJeitoNovo(true);
      setAviso(j.soContado ? "A IA não respondeu agora. Contei o que dava nos textos; confira o tom." : null);
      return null;
    } catch { return SEM_CONEXAO; }
  }

  if (!dados) return falhou
    ? <p role="alert" className="text-[0.8125rem] text-black/60">Não deu para abrir a divulgação. <button type="button" onClick={() => { setFalhou(false); setTentativa(t => t + 1); }} className={SOLTO}>Tentar de novo</button></p>
    : <div role="status" aria-label="Abrindo a divulgação" className="grid gap-4 lg:grid-cols-2">{[0, 1, 2, 3].map(i => <div key={i} className="h-72 rounded-3xl bg-[#F7F7F5] motion-safe:animate-pulse" />)}</div>;

  const { fatos, pecas, jeito, mudou } = dados, comAssunto = temDoQueFalar(fatos), vende = fatos.sessoes.some(s => s.aVenda);
  const recado = !comAssunto ? "Sem a descrição do evento, a IA não tem o que contar" : mudou ? "O nome ou a descrição do evento mudou depois destes textos" : jeitoNovo ? "O jeito novo vale para os próximos textos" : null;
  return (
    <div className="space-y-6">
      <JeitoDaCasa jeito={jeito} ocupado={escrevendo !== null || guardandoJeito} aoMudar={j => void mudarJeito(j)} aoAprender={aprender} />
      <section aria-labelledby="pecas-do-evento">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <h2 id="pecas-do-evento" className={TITULO_DA_PARTE}>Textos de divulgação</h2>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {recado && <span role="status" className="text-[0.75rem] text-[#5B4596]">{recado}</span>}
            {comAssunto
              ? <button type="button" disabled={escrevendo !== null} onClick={() => void escrever({})} className={recado ? FAZER_TOQUE : `${SOLTO} -mr-2.5`}>{escrevendo === "todas" ? "Escrevendo…" : "Escrever todos de novo"}</button>
              : <button type="button" onClick={() => document.getElementById("descricao-do-evento")?.click()} className={FAZER_TOQUE}>Escrever a descrição</button>}
          </div>
        </div>
        {!vende && <p className="mb-3 text-[0.75rem] text-black/55">O preço e o link entram sozinhos quando as vendas abrirem</p>}
        {aviso && <p role="status" className="mb-3 text-[0.75rem] text-[#5B4596]">{aviso}</p>}
        <div className="grid gap-4 lg:grid-cols-2">
          {pecas.map(p => (
            <CartaoDaPeca key={p.peca} peca={p} fatos={fatos} jeito={jeito} escrevendo={escrevendo === "todas" || escrevendo === p.peca} travada={escrevendo !== null} aviso={avisos[p.peca]} destaque={pedido?.peca === p.peca}
              aoAjustar={x => void escrever({ peca: p.peca, ...x })} aoEditar={nova => trocar(nova, true)} aoDesfazer={antes[p.peca] ? () => void trocar(antes[p.peca]!, false).then(e => e && setAvisos({ [p.peca]: e })) : undefined} />
          ))}
        </div>
      </section>
    </div>
  );
}

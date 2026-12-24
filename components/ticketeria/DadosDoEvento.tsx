"use client";

import { useRef, useState } from "react";
import { CampoDeImagem } from "@/components/ticketeria/CampoDeImagem";
import { FAZER_TOQUE, Grupo, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { executarNoEvento, type ContextoDoEvento, type Marca } from "@/components/ticketeria/acoes-do-evento";
import type { AcaoDoEvento } from "@/lib/ticketeria/chat-do-evento";
import { ROTULO_DA_CLASSIFICACAO, ROTULO_DA_SITUACAO_DO_EVENTO } from "@/lib/ticketeria/eventos";
import type { ClassificacaoIndicativa } from "@/lib/ticketeria/estados";

const TITULO = "leading-tight text-[1.75rem] font-medium tracking-[-.03em] text-[#282525] [text-wrap:balance]";
const TOCAVEL = "rounded-lg text-left transition hover:bg-[#7259B5]/[.06] focus-visible:outline-2 focus-visible:outline-[#7259B5]";
const PALAVRA = "min-h-8 rounded-lg px-2 text-[0.75rem] text-black/55 transition hover:bg-[#7259B5]/[.08] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5] aria-expanded:bg-[#7259B5]/[.1] aria-expanded:text-[#282525]";
/** Livre primeiro: as idades são números e o objeto as poria na frente. */
const IDADES: readonly ClassificacaoIndicativa[] = ["livre", "10", "12", "14", "16", "18"];
type Parte = "titulo" | "artista" | "classificacao" | "cartaz";

/** O nome, o artista, a classificação e o cartaz do evento: cada um se troca tocando nele, ali mesmo. Vale na hora, com Desfazer. */
export function DadosDoEvento({ contexto, editavel, aoFazer }: { contexto: ContextoDoEvento; editavel: boolean; aoFazer: (m: Marca) => void }) {
  const { evento } = contexto;
  const [aberta, setAberta] = useState<Parte | null>(null), [erro, setErro] = useState<string | null>(null), [ocupado, setOcupado] = useState(false), [imagem, setImagem] = useState("");
  const abrir = (p: Parte | null) => { setErro(null); setImagem(evento.imagem_url ?? ""); setAberta(a => (a === p ? null : p)); };
  const fechar = (p: Parte) => { setAberta(null); setErro(null); requestAnimationFrame(() => document.getElementById(`evento-${p}`)?.focus({ preventScroll: true })); };
  async function gravar(a: AcaoDoEvento, p: Parte) {
    setOcupado(true);
    const r = await executarNoEvento(a, contexto);
    setOcupado(false);
    if ("aviso" in r) { setErro(r.aviso); return; }
    if ("texto" in r) aoFazer(r);
    fechar(p);
  }
  const resumo = [ROTULO_DA_SITUACAO_DO_EVENTO[evento.situacao], evento.artista, evento.classificacao ? ROTULO_DA_CLASSIFICACAO[evento.classificacao as ClassificacaoIndicativa] : null];
  if (!editavel) return <><h1 className={TITULO}>{evento.titulo}</h1><p className="mt-1 text-[0.75rem] text-black/50">{resumo.filter(Boolean).join(" · ")}</p></>;

  const campo = (p: "titulo" | "artista", rotulo: string, max: number, classe: string) => {
    const antes = (p === "titulo" ? evento.titulo : evento.artista) ?? "";
    return <CampoNoLugar rotulo={rotulo} antes={antes} max={max} ocupado={ocupado} classe={classe} aoFechar={() => fechar(p)}
      aoGravar={novo => { if (novo === antes || (p === "titulo" && !novo)) fechar(p); else void gravar(p === "titulo" ? { tipo: "renomear", titulo: novo } : { tipo: "artista", artista: novo || null }, p); }} />;
  };
  return (
    <div>
      <h1 className={TITULO}>
        {aberta === "titulo" ? campo("titulo", "Nome do evento", 200, "-mx-2 px-2 py-0.5 text-[1.75rem] font-medium tracking-[-.03em]")
          : <button type="button" id="evento-titulo" onClick={() => abrir("titulo")} title="Trocar o nome" className={`-mx-2 px-2 py-0.5 ${TOCAVEL}`}>{evento.titulo}</button>}
      </h1>
      <div className="-ml-2 mt-1 flex flex-wrap items-center">
        <span className="px-2 text-[0.75rem] text-black/50">{ROTULO_DA_SITUACAO_DO_EVENTO[evento.situacao]}</span>
        <button type="button" id="evento-artista" aria-expanded={aberta === "artista"} onClick={() => abrir("artista")} className={PALAVRA}>{evento.artista || "Artista"}</button>
        <button type="button" id="evento-classificacao" aria-expanded={aberta === "classificacao"} onClick={() => abrir("classificacao")} className={PALAVRA}>{evento.classificacao ? ROTULO_DA_CLASSIFICACAO[evento.classificacao as ClassificacaoIndicativa] : "Classificação"}</button>
        <button type="button" id="evento-cartaz" aria-expanded={aberta === "cartaz"} onClick={() => abrir("cartaz")} className={PALAVRA}>{evento.imagem_url ? "Trocar o cartaz" : "Pôr o cartaz"}</button>
      </div>
      {aberta && aberta !== "titulo" && (
        <div key={aberta} onKeyDown={e => { if (e.key === "Escape" && !e.defaultPrevented) { e.stopPropagation(); fechar(aberta); } }} className="painel-entra mt-2 max-w-2xl">
          {aberta === "artista" && campo("artista", "Artista ou companhia", 120, "h-10 px-3 text-[0.875rem] text-[#282525]")}
          {aberta === "classificacao" && <Grupo rotulo="Idade" desabilitado={ocupado} opcoes={[...IDADES.map(c => ({ v: c as string | null, r: ROTULO_DA_CLASSIFICACAO[c] })), { v: null, r: "Sem classificação" }]} valor={evento.classificacao ?? null} aoEscolher={v => void gravar({ tipo: "classificacao", classificacao: v }, "classificacao")} />}
          {aberta === "cartaz" && (
            <>
              <CampoDeImagem id="cartaz-do-evento" ariaLabel="Endereço da imagem do cartaz" valor={imagem} onChange={setImagem} organizationId={contexto.organizationId} desabilitado={ocupado} />
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button type="button" disabled={ocupado || !imagem.trim() || imagem.trim() === (evento.imagem_url ?? "")} onClick={() => void gravar({ tipo: "imagem", imagem: imagem.trim() }, "cartaz")} className={FAZER_TOQUE}>Usar esta imagem</button>
                {evento.imagem_url && <button type="button" disabled={ocupado} onClick={() => void gravar({ tipo: "imagem", imagem: null }, "cartaz")} className={SOLTO}>Tirar o cartaz</button>}
                <button type="button" onClick={() => fechar("cartaz")} className={SOLTO}>Cancelar</button>
              </div>
            </>
          )}
        </div>
      )}
      {erro && <p role="alert" className="mt-1.5 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
    </div>
  );
}

/** Escrever no lugar do que se lia: grava com Enter ou ao sair; Esc desiste. */
export function CampoNoLugar({ rotulo, antes, max, ocupado, classe, aoGravar, aoFechar }: { rotulo: string; antes: string; max: number; ocupado: boolean; classe: string; aoGravar: (v: string) => void; aoFechar: () => void }) {
  const desistiu = useRef(false);
  return (
    <input autoFocus aria-label={rotulo} defaultValue={antes} maxLength={max} readOnly={ocupado} onFocus={e => e.currentTarget.select()} onBlur={e => { if (!desistiu.current && !ocupado) aoGravar(e.currentTarget.value.trim()); }}
      onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); if (!ocupado) aoGravar(e.currentTarget.value.trim()); desistiu.current = true; } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); desistiu.current = true; aoFechar(); } else desistiu.current = false; }}
      className={`w-full min-w-0 rounded-lg border-0 bg-white outline-none ring-2 ring-[#7259B5]/40 ${classe}`} />
  );
}

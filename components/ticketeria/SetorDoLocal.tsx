"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/types";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { lerSetor, mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";
import { adicionarFileira, alternarBloqueio, comCorredor, comTipoNoLugar, lerMapa, maisLugares, mapaNovo, menosLugares, mensagemDoErroDoMapa, paraSalvar, resumoDoMapa, resumoEmTexto, type FileiraDoMapa } from "@/lib/ticketeria/mapa";
import { conferirLayout, lerLayout, type Layout } from "@/lib/ticketeria/mapa-layout";
import { ERRO_DO_LAYOUT_EM_TEXTO } from "@/lib/ticketeria/mapa-layout-editor";
import { EditorDoMapa } from "@/components/ticketeria/AssentosView";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { AJUDAR, DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";

export type SetorEditavel = { id: string; nome: string; lugares: number; arquivado: boolean; numerado: boolean; corredor_no_meio: boolean };
type Campos = Pick<SetorEditavel, "nome" | "lugares" | "arquivado" | "numerado">;

const lugaresEscritos = (n: number) => n.toLocaleString("pt-BR");
const FRASE = "text-[1rem] sm:text-[1.0625rem]";

/**
 * O setor aberto no próprio espaço: uma frase com lacunas (nome, lugares, se é com lugar marcado). Cada troca grava na hora e dá para desfazer. Os lugares
 * marcados abrem aqui mesmo, para bloquear e marcar os de acessibilidade; o desenho da sala inteira é o “Mapa de lugares”.
 */
export function SetorAqui({ setor, onde, aoFechar, aoSalvar }: { setor: SetorEditavel; onde: string; aoFechar: () => void; aoSalvar: () => void }) {
  const [valor, setValor] = useState<Campos>({ nome: setor.nome, lugares: setor.lugares, arquivado: setor.arquivado, numerado: setor.numerado });
  const [antes, setAntes] = useState<{ texto: string; campos: Campos } | null>(null);
  const [corredor, setCorredor] = useState(setor.corredor_no_meio);
  // O mapa guardado no banco (null: ainda lendo) e o rascunho do editor (null: editor fechado).
  const [mapa, setMapa] = useState<FileiraDoMapa[] | null>(null);
  const [rascunho, setRascunho] = useState<FileiraDoMapa[] | null>(null);
  // O desenho do setor (o layout que a sala distribuiu para ele), sem mexer: aqui só se bloqueiam lugares e se marca o tipo.
  const [layout, setLayout] = useState<Layout | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const ticketeria = clienteDaTicketeria(createClient());
      const [{ data }, { data: linha }] = await Promise.all([
        ticketeria.rpc("fn_ticketeria_mapa_do_setor", { p_setor: setor.id }),
        ticketeria.from("ticketeria_setores").select("layout").eq("id", setor.id).maybeSingle(),
      ]);
      if (!ativo) return;
      setMapa(lerMapa(data));
      setLayout(lerLayout(linha?.layout));
    })();
    return () => { ativo = false; };
  }, [setor.id]);

  const temMapa = (mapa?.length ?? 0) > 0;
  const abrirMapa = () => { setErro(null); setRascunho(temMapa && mapa ? mapa : mapaNovo()); };

  async function gravar(novo: Campos, marca: string | null) {
    const leitura = lerSetor({ nome: novo.nome, lugares: String(novo.lugares) });
    if (!leitura.ok) { setErro(leitura.erro); return; }
    setSalvando(true);
    setErro(null);
    const campos = { nome: leitura.valor.nome, numerado: novo.numerado, arquivado: novo.arquivado, ...(novo.numerado ? {} : { lugares: leitura.valor.lugares }) };
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_setores").update(campos).eq("id", setor.id);
    setSalvando(false);
    if (error) { setErro(error.message?.includes("mapa_") ? mensagemDoErroDoMapa(error) : mensagemDoErroDoEvento(error)); return; }
    setAntes(marca ? { texto: marca, campos: valor } : null);
    setValor({ ...novo, nome: leitura.valor.nome });
    aoSalvar();
  }

  function mudar(chave: string, texto: string) {
    if (chave === "nome") void gravar({ ...valor, nome: texto }, `Antes: ${valor.nome}`);
    if (chave === "lugares") {
      const n = Number(texto.replace(/[.\s]/g, ""));
      if (!Number.isInteger(n) || n < 1) { setErro("Escreva quantos lugares o setor tem, só com números."); return; }
      if (n !== valor.lugares) void gravar({ ...valor, lugares: n }, `Antes: ${lugaresEscritos(valor.lugares)} lugares`);
    }
    if (chave === "venda") {
      if ((texto === "marcado") === valor.numerado) return;
      // Com lugar marcado precisa haver lugares: sem mapa ainda, ele se monta primeiro, e salvar o mapa liga a venda por lugar.
      if (texto === "marcado" && !temMapa) abrirMapa();
      else void gravar({ ...valor, numerado: texto === "marcado" }, texto === "marcado" ? "Antes: por quantidade" : "Antes: com lugar marcado");
    }
  }

  async function salvarMapa() {
    if (!rascunho) return;
    const problemas = layout ? conferirLayout(layout) : [];
    if (problemas.length > 0) { setErro(ERRO_DO_LAYOUT_EM_TEXTO[problemas[0]]); return; }
    setSalvando(true);
    setErro(null);
    // Sempre pela função com layout: sem layout (null), ela tira o desenho que estiver guardado e o setor volta a ser a lista de fileiras.
    const { error } = await clienteDaTicketeria(createClient()).rpc("fn_ticketeria_salvar_mapa_com_layout", { p_setor: setor.id, p_fileiras: paraSalvar(rascunho), p_corredor: corredor, p_layout: layout as unknown as Json | null });
    setSalvando(false);
    if (error) { setErro(mensagemDoErroDoMapa(error)); return; }
    setMapa(rascunho);
    setValor(v => ({ ...v, numerado: true, lugares: resumoDoMapa(rascunho).aVenda }));
    setAntes(null);
    setRascunho(null);
    aoSalvar();
  }

  if (rascunho) {
    const r = resumoDoMapa(rascunho);
    const mexer = (f: (m: FileiraDoMapa[]) => FileiraDoMapa[]) => setRascunho(m => (m ? f(m) : m));
    return (
      <NaPagina key="mapa" titulo={`Lugares de ${valor.nome}`} etiqueta={onde} ocupado={salvando} aoFechar={() => { setRascunho(null); setErro(null); }} rotuloDeFechar="Voltar sem salvar"
        pe={<><button type="button" className={DESISTIR} disabled={salvando} onClick={() => { setRascunho(null); setErro(null); }}>Voltar sem salvar</button><button type="button" className={FAZER} disabled={salvando} onClick={() => void salvarMapa()}>{salvando ? "Salvando…" : "Salvar os lugares"}</button></>}>
        <EditorDoMapa fileiras={comCorredor(rascunho, corredor)} lugares={r.aVenda} bloqueados={r.bloqueados} vendidos={r.vendidos} corredor={corredor} erro={erro} layout={layout}
          onCorredor={setCorredor} onAlternar={(f, n) => mexer(m => alternarBloqueio(m, f, n))} onMarcarTipo={(f, n, t) => mexer(m => comTipoNoLugar(m, f, n, t))} onAdicionarFileira={() => mexer(adicionarFileira)}
          onMaisLugares={f => mexer(m => maisLugares(m, f))} onMenosLugares={f => mexer(m => menosLugares(m, f))} />
      </NaPagina>
    );
  }

  return (
    <NaPagina key="setor" titulo={valor.nome} etiqueta={valor.arquivado ? "Arquivado" : undefined} ocupado={salvando} aoFechar={aoFechar}>
      <FraseComLacunas travada={salvando} aoMudar={mudar} className={FRASE} partes={[
        "O setor ", { chave: "nome", rotulo: "Nome do setor", valor: valor.nome, opcoes: [], vazio: "nome", campo: { tipo: "texto", exemplo: "Plateia", max: 120 } },
        ...(valor.numerado ? [` tem ${lugaresEscritos(valor.lugares)} lugares, vendidos `] : [" tem ", { chave: "lugares", rotulo: "Quantos lugares", valor: String(valor.lugares), opcoes: [], vazio: "quantos", campo: { tipo: "numero" as const, exemplo: "300", max: 7 } }, " lugares, vendidos "]),
        { chave: "venda", rotulo: "Como se vende", valor: valor.numerado ? "marcado" : "quantidade", opcoes: [{ value: "quantidade", label: "por quantidade" }, { value: "marcado", label: "com lugar marcado" }], vazio: "como" },
      ]} />
      {erro && <div className="mt-3"><Aviso texto={erro} /></div>}
      {valor.numerado && <p className="mt-1 text-[0.8125rem] text-black/55">{mapa === null ? "Lendo os lugares…" : temMapa ? resumoEmTexto(resumoDoMapa(mapa)) : "Ainda sem lugares desenhados."}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {valor.numerado && !valor.arquivado && <button type="button" className={AJUDAR} disabled={salvando || mapa === null} onClick={abrirMapa}>{temMapa ? "Bloquear ou marcar lugares" : "Montar as fileiras"}</button>}
        <button type="button" className={DESISTIR} disabled={salvando} onClick={() => void gravar({ ...valor, arquivado: !valor.arquivado }, valor.arquivado ? "De volta ao uso" : "Arquivado")}>{valor.arquivado ? "Voltar a usar" : "Arquivar"}</button>
        {antes && (
          <span role="status" className="painel-entra flex min-w-0 items-center gap-1 text-[0.75rem]">
            <span className="min-w-0 text-[#5B4596] [overflow-wrap:anywhere]">{antes.texto}</span>
            <button type="button" disabled={salvando} onClick={() => void gravar(antes.campos, null)} className="h-7 flex-none rounded-full px-2 text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-50">Desfazer</button>
          </span>
        )}
      </div>
    </NaPagina>
  );
}

/** Um setor novo: a mesma frase, com as lacunas vazias. Nasce vendido por quantidade; os lugares marcados vêm do desenho. */
export function SetorNovoAqui({ organizationId, localId, salaId, onde, aoFechar, aoCriar, aoDesenhar }: {
  organizationId: string; localId: string; /** A sala do setor; sem ela, vale a primeira em uso do espaço. */ salaId?: string; onde?: string; aoFechar: () => void; aoCriar: (setor: { id: string; nome: string; lugares: number }) => void; aoDesenhar?: () => void;
}) {
  const [nome, setNome] = useState("");
  const [lugares, setLugares] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function criar() {
    const leitura = lerSetor({ nome, lugares: lugares.replace(/[.\s]/g, "") });
    if (!leitura.ok) { setErro(leitura.erro); return; }
    setSalvando(true);
    setErro(null);
    const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_setores").insert({ organization_id: organizationId, local_id: localId, ...(salaId ? { sala_id: salaId } : {}), ...leitura.valor }).select("id").single();
    setSalvando(false);
    if (error || !data) { setErro(mensagemDoErroDoEvento(error ?? {})); return; }
    aoCriar({ id: data.id, ...leitura.valor });
  }
  const sugestoes = ["Plateia", "Balcão", "Pista", "Camarote"].map(x => ({ value: x, label: x }));
  return (
    <NaPagina titulo="Setor novo" etiqueta={onde} ocupado={salvando} aoFechar={aoFechar}
      pe={<>{aoDesenhar && <button type="button" className={`${DESISTIR} mr-auto`} disabled={salvando} onClick={aoDesenhar}>Prefiro desenhar os lugares</button>}<button type="button" className={FAZER} disabled={salvando || !nome.trim() || !lugares.trim()} onClick={() => void criar()}>{salvando ? "Criando…" : "Criar o setor"}</button></>}>
      <FraseComLacunas travada={salvando} aoMudar={(chave, v) => { setErro(null); if (chave === "nome") setNome(v); else setLugares(v); }} className={FRASE} partes={[
        "O setor ", { chave: "nome", rotulo: "Nome do setor", valor: nome, opcoes: sugestoes, vazio: "nome", campo: { tipo: "texto", exemplo: "Plateia", max: 120 } },
        " tem ", { chave: "lugares", rotulo: "Quantos lugares", valor: lugares, opcoes: [], vazio: "quantos", campo: { tipo: "numero", exemplo: "300", max: 7 } }, " lugares",
      ]} />
      {erro && <div className="mt-3"><Aviso texto={erro} /></div>}
    </NaPagina>
  );
}

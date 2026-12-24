"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { ouvirLugares } from "@/components/ticketeria/lugares-mudaram";
import { ChevronDown, MapPin, Pencil } from "lucide-react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { FUSOS_DO_BRASIL, capacidadeDoLocal } from "@/lib/ticketeria/eventos";
import { ListEmptyState } from "@/components/list/ListPagePrimitives";
import { Peca } from "@/components/ticketeria/EventosDaProgramacao";
import { useColunasGuardadas } from "@/components/ticketeria/colunas-guardadas";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";
import { COLUNAS_DO_ESPACO, COLUNAS_DO_ESPACO_PADRAO, type ColunaDoEspaco } from "@/lib/ticketeria/assistente-espacos";
import { type LocalEditavel } from "@/components/ticketeria/FolhasDosEventos";
import { SetorAqui, SetorNovoAqui, type SetorEditavel } from "@/components/ticketeria/SetorDoLocal";
import { ComecarASala, SalaAqui } from "@/components/ticketeria/SalaDoEspaco";
import { falaDoDesenho } from "@/lib/ticketeria/montar-sala";
import { DesenhoDaSala, type AlcaDoDesenho } from "@/components/ticketeria/DesenhoDaSala";
import { acharEvento, aplicarColunas, normalizar } from "@/lib/ticketeria/assistente";
import { escaparTexto } from "@/lib/ticketeria/chat-de-tela";
import { comandoDoDesenho, lerDescricaoDaSala } from "@/lib/ticketeria/descrever-sala";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { salasDoEspaco, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import { pedirAProgramacao, type AlcaDaTela, type FocoDoEspaco, type MudancaDoEspaco, type RespostaDosEspacos } from "@/components/ticketeria/AssistenteDaProgramacao";

/** A marca do espaço que o assistente mudou, em poucas palavras. */
function textoDaMarca(m: MudancaDoEspaco): string {
  if (m.tipo === "criar") return "Novo";
  if (m.tipo === "renomear") return `Antes: ${m.antes}`;
  if (m.tipo === "lugares") return `${m.nome}: antes ${m.antes.toLocaleString("pt-BR")} lugares`;
  if (m.tipo === "editar") {
    const a = m.antes, d = m.depois;
    if (a.fuso !== d.fuso) return `Fuso: antes ${FUSOS_DO_BRASIL.find(f => f.id === a.fuso)?.curto ?? a.fuso}`;
    if (a.endereco !== d.endereco) return a.endereco ? `Antes: ${a.endereco}` : "Endereço novo";
    return a.cidade || a.uf ? `Antes: ${[a.cidade, a.uf].filter(Boolean).join("/")}` : "Cidade nova";
  }
  if (m.tipo === "arquivar") return m.arquivado ? "Arquivado" : "De volta ao uso";
  if (m.tipo === "sala") return `Sala nova: ${m.nome}`;
  return `Setor novo: ${m.nome} · ${m.lugares.toLocaleString("pt-BR")} lugares`;
}

type Setor = SetorEditavel & { local_id: string; sala_id: string; ordem: number };
/** O que está aberto dentro de um espaço, no lugar das janelas de antes (Luan, 23/12/2026): um setor, um setor novo, a sala ou o desenho dela. Um de cada vez. */
type Aqui = { espaco: string; sala: string } & ({ tipo: "setor"; setor: string } | { tipo: "setor-novo" } | { tipo: "sala" } | { tipo: "mapa"; comecar: string | null });
/** A tela de Espaços também desenha a sala que o chat descreve: verdadeiro se atendeu, uma dúvida se faltou saber a sala. */
export type AlcaDosEspacos = AlcaDaTela<RespostaDosEspacos> & { desenhar: (frase: string, foco: string | null) => boolean | Duvida };

/** Leva a linha que o chat mudou para a vista (a lista pode ser longa e a tela pode ter acabado de trocar). */
const rolarAteAMarca = () => setTimeout(() => document.querySelector("[data-marcado]")?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 200);

const numero = (n: number) => n.toLocaleString("pt-BR");
const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`;

/** As colunas, como na lista de eventos: o título, a largura (rem, no computador) e se o número fica à direita. */
const DA_COLUNA: Record<ColunaDoEspaco, { titulo: string; largura: number; direita?: boolean }> = {
  cidade: { titulo: "Cidade", largura: 12 },
  salas: { titulo: "Salas", largura: 5, direita: true },
  setores: { titulo: "Setores", largura: 6, direita: true },
  lugares: { titulo: "Lugares", largura: 7, direita: true },
  sessoes: { titulo: "Sessões por vir", largura: 8, direita: true },
  fuso: { titulo: "Fuso", largura: 7 },
};
type SessaoDoEspaco = { local_id: string; inicio: string; fim: string | null; cancelada_em: string | null };

/**
 * A tela Espaços da Programação, como a de eventos (Luan, 18/12/2026): uma lista solta, o nome e, em colunas alinhadas, o que a
 * pessoa pediu ao chat (cidade, salas, setores, lugares, sessões por vir, fuso). Tocar no espaço abre as salas e os setores dele;
 * daqui se desenha o mapa de cada sala. O chat (na página) responde aqui: põe e tira colunas, foca um espaço (e o abre), mostra os
 * arquivados (uma peça em cima, que se tira) ou muda um dado e marca o espaço que mudou, com "Desfazer".
 */
export function EspacosDaProgramacao({ ref, lojaId, podeEditar, novo, aoEditar, aoAbrirMapa }: {
  ref?: Ref<AlcaDosEspacos>; lojaId: string | null; podeEditar: boolean; novo: ReactNode;
  /** O lápis e "+ Sala" põem o espaço em foco no chat, com um exemplo do que dizer; setor, sala e mapa abrem no próprio espaço. */
  aoEditar: (espaco: { id: string; nome: string }, dica: string) => void;
  /** O mapa de lugares abriu ou fechou: a barra passa a dar exemplos de desenho. */ aoAbrirMapa?: (aberto: boolean) => void;
}) {
  const organizationId = useOrganizationId();
  const [locais, setLocais] = useState<LocalEditavel[] | null>(null);
  const [setores, setSetores] = useState<Setor[]>([]);
  const [salas, setSalas] = useState<SalaDoEspaco[]>([]);
  const [arquivados, setArquivados] = useState(false);
  const [aqui, setAqui] = useState<Aqui | null>(null);
  // O desenho por salvar segura a saída: o que a pessoa pediu para abrir (null: só fechar) espera a resposta dela.
  const desenho = useRef<AlcaDoDesenho>(null);
  const sujo = useRef(false);
  const [saida, setSaida] = useState<{ para: Aqui | null } | null>(null);
  const mapaAberto = aqui?.tipo === "mapa";
  useEffect(() => { aoAbrirMapa?.(mapaAberto); }, [mapaAberto, aoAbrirMapa]);
  const aoSujar = useCallback((v: boolean) => { sujo.current = v; }, []);
  const abrir = (novo: Aqui | null) => {
    if (sujo.current && aqui?.tipo === "mapa") { setSaida({ para: novo }); requestAnimationFrame(() => document.querySelector("[data-mapa-da-sala] [role=alertdialog]")?.scrollIntoView({ block: "center", behavior: "smooth" })); return; }
    setSaida(null);
    setAqui(novo);
    if (novo) setAbertos(atual => new Set(atual).add(novo.espaco));
  };
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [salva, setSalva] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const recarregar = () => setVersao(atual => atual + 1);
  useEffect(() => ouvirLugares(() => setVersao(atual => atual + 1)), []);
  const [foco, setFoco] = useState<FocoDoEspaco | null>(null);
  const [marca, setMarca] = useState<MudancaDoEspaco | null>(null);
  const [desfazendo, setDesfazendo] = useState(false);
  const [sessoes, setSessoes] = useState<SessaoDoEspaco[]>([]);
  // "Por vir" é contado a partir de quando a tela abriu (a lista é lida de novo a cada mudança).
  const [agora] = useState(() => Date.now());
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  const alternar = (id: string) => { if (aqui?.espaco === id && abertos.has(id)) { if (sujo.current) { abrir(null); return; } setAqui(null); } setAbertos(atual => { const novo = new Set(atual); if (novo.has(id)) novo.delete(id); else novo.add(id); return novo; }); };
  // "-2" desde 18/12/2026: as colunas padrão trocaram "Salas" por "Setores", e a escolha guardada antes ainda trazia "Salas".
  const { colunas, mudar: mudarColunas } = useColunasGuardadas("jards:programacao-colunas-espacos-2", COLUNAS_DO_ESPACO, COLUNAS_DO_ESPACO_PADRAO);
  useImperativeHandle(ref, () => ({
    responder(r) {
      // Pôr ou tirar coluna não mexe no resto da tela.
      if (r.colunas) {
        const pedido = r.colunas;
        mudarColunas(atuais => aplicarColunas(atuais, pedido));
        return null;
      }
      setFoco(r.foco ?? null);
      if (r.foco) { const id = r.foco.espaco; setAbertos(atual => new Set(atual).add(id)); }
      setMarca(r.mudanca ?? null);
      setArquivados(Boolean(r.arquivados || r.foco?.arquivado));
      const m = r.mudanca;
      if (m) {
        // A lista muda na hora; a leitura de novo confirma com o banco.
        if (m.tipo === "criar") setLocais(lista => [{ id: m.espaco, nome: m.nome, endereco: null, cidade: null, uf: null, fuso: "America/Sao_Paulo", arquivado: false } as LocalEditavel, ...(lista ?? [])]);
        if (m.tipo === "renomear") setLocais(lista => (lista ?? []).map(l => (l.id === m.espaco ? { ...l, nome: m.depois } : l)));
        if (m.tipo === "editar") setLocais(lista => (lista ?? []).map(l => (l.id === m.espaco ? { ...l, ...m.depois } : l)));
        if (m.tipo === "arquivar") { setLocais(lista => (lista ?? []).map(l => (l.id === m.espaco ? { ...l, arquivado: m.arquivado } : l))); setArquivados(m.arquivado); }
        if (m.tipo === "lugares") setSetores(lista => lista.map(x => (x.id === m.setor ? { ...x, lugares: m.depois } : x)));
        if (m.tipo !== "criar") { const id = m.espaco; setAbertos(atual => new Set(atual).add(id)); }
        setVersao(v => v + 1);
        rolarAteAMarca();
      }
      // Os arquivados aparecem na peça em cima da lista; no campo do chat fica só o espaço em foco.
      return r.foco ? (locais ?? []).find(l => l.id === r.foco!.espaco)?.nome ?? null : null;
    },
    limpar() { setFoco(null); setArquivados(false); },
    // "Novo espaço" não abre janela: a página põe o foco no chat, com o exemplo de como criar.
    novo() { setFoco(null); },
    // "10 fileiras de 20 e 8 mesas de 6": a sala descrita no chat abre desenhada, em rascunho. Uma pista sozinha segue como sempre: é um setor por quantidade.
    desenhar(frase, focoDoChat) {
      if (aqui?.tipo === "mapa") {
        if (!lerDescricaoDaSala(frase) && !comandoDoDesenho(frase) && !falaDoDesenho(frase)) return false;
        desenho.current?.descrever(frase);
        return true;
      }
      const pedido = lerDescricaoDaSala(frase);
      if (!podeEditar || pedido?.tipo !== "desenhar" || pedido.partes.every(p => p.forma === "pista")) return false;
      const emUso = (locais ?? []).filter(l => !l.arquivado).map(l => ({ id: l.id, titulo: l.nome }));
      const espaco = acharEvento(normalizar(frase), emUso) ?? emUso.find(l => l.id === (aqui?.espaco ?? focoDoChat ?? foco?.espaco)) ?? (emUso.length === 1 ? emUso[0] : null);
      const semNome = (texto: string, nome: string) => { const n = normalizar(texto), m = new RegExp(`,?\\s*(?:n[oa]|em|d[oa]|para [oa])\\s+(?:[oa]\\s+)?${escaparTexto(normalizar(nome))}`).exec(n); return m && n.length === texto.length ? texto.slice(0, m.index) + texto.slice(m.index + m[0].length) : texto; };
      if (!espaco) return emUso.length === 0 ? false : { frase, pergunta: "Em qual espaço eu desenho?", opcoes: emUso.slice(0, 6).map(l => ({ rotulo: l.titulo, frase: `${frase} no ${l.titulo}` })) };
      const salasDele = salasDoEspaco(salas, espaco.id).map(x => ({ id: x.id, titulo: x.nome }));
      const sala = salasDele.length < 2 ? salasDele[0] : acharEvento(normalizar(semNome(frase, espaco.titulo)), salasDele) ?? salasDele.find(x => x.id === (aqui?.espaco === espaco.id ? aqui.sala : null));
      if (!sala) return salasDele.length < 2 ? false : { frase, pergunta: `Em qual sala de ${espaco.titulo}?`, opcoes: salasDele.map(x => ({ rotulo: x.titulo, frase: `${frase} na ${x.titulo}` })) };
      const limpa = semNome(semNome(frase, espaco.titulo), sala.titulo).trim();
      abrir({ espaco: espaco.id, sala: sala.id, tipo: "mapa", comecar: lerDescricaoDaSala(limpa) ? limpa : frase });
      return true;
    },
  }));
  // O lápis e "+ Sala": o espaço fica em foco (aberto e marcado) e o chat passa a falar dele.
  const editar = (local: LocalEditavel, dica: string) => {
    setFoco({ espaco: local.id, arquivado: local.arquivado, sessoesPorVir: sessoes.filter(x => x.local_id === local.id && !x.cancelada_em && Date.parse(x.inicio) >= agora).length });
    setAbertos(atual => new Set(atual).add(local.id));
    aoEditar({ id: local.id, nome: local.nome }, dica);
  };
  const desfazer = async () => {
    if (!marca || !lojaId) return;
    const m = marca;
    setDesfazendo(true);
    const r = await pedirAProgramacao(lojaId, { desfazer: m, alvo: "espacos" });
    setDesfazendo(false);
    if (!r.desfeito) { if (r.aviso) setAviso(r.aviso); return; }
    setMarca(null);
    if (m.tipo === "criar") setLocais(lista => (lista ?? []).filter(l => l.id !== m.espaco));
    if (m.tipo === "renomear") setLocais(lista => (lista ?? []).map(l => (l.id === m.espaco ? { ...l, nome: m.antes } : l)));
    if (m.tipo === "setor") setSetores(lista => lista.filter(s => s.id !== m.setor));
    if (m.tipo === "lugares") setSetores(lista => lista.map(x => (x.id === m.setor ? { ...x, lugares: m.antes } : x)));
    if (m.tipo === "editar") setLocais(lista => (lista ?? []).map(l => (l.id === m.espaco ? { ...l, ...m.antes } : l)));
    if (m.tipo === "arquivar") setLocais(lista => (lista ?? []).map(l => (l.id === m.espaco ? { ...l, arquivado: !m.arquivado } : l)));
    if (m.tipo === "sala") setSalas(lista => lista.filter(x => x.id !== m.sala));
    recarregar();
  };

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const ticketeria = clienteDaTicketeria(createClient());
      const [lo, se, sa, ss] = await Promise.all([
        ticketeria.from("ticketeria_locais").select("id, nome, endereco, cidade, uf, fuso, arquivado").eq("organization_id", organizationId).order("nome"),
        ticketeria.from("ticketeria_setores").select("id, local_id, sala_id, nome, lugares, numerado, corredor_no_meio, ordem, arquivado").eq("organization_id", organizationId).order("ordem").order("nome"),
        ticketeria.from("ticketeria_salas").select("id, local_id, nome, ordem, arquivado").eq("organization_id", organizationId),
        ticketeria.from("ticketeria_sessoes").select("local_id, inicio, fim, cancelada_em").eq("organization_id", organizationId).gte("inicio", new Date(Date.now() - 864e5).toISOString()),
      ]);
      if (!ativo) return;
      setLocais((lo.data ?? []) as LocalEditavel[]);
      setSetores((se.data ?? []) as Setor[]);
      setSalas((sa.data ?? []) as SalaDoEspaco[]);
      setSessoes((ss.data ?? []) as SessaoDoEspaco[]);
      setErro(lo.error || se.error || sa.error ? "Não foi possível carregar os locais. Recarregue a página." : null);
    })();
    return () => { ativo = false; };
  }, [organizationId, versao]);

  const visiveis = useMemo(() => (locais ?? []).filter(local => (foco ? local.id === foco.espaco : local.arquivado === arquivados)), [locais, arquivados, foco]);
  // Sessões por vir em cada espaço (contadas quando a lista foi lida).
  const porVir = useMemo(() => { const por: Record<string, number> = {}; for (const s of sessoes) if (!s.cancelada_em && Date.parse(s.fim ?? s.inicio) >= agora) por[s.local_id] = (por[s.local_id] ?? 0) + 1; return por; }, [sessoes, agora]);

  // Quantos setores em uso cada sala tem (a sala vazia pode começar de um modelo).
  const setoresPorSala = useMemo(() => { const por: Record<string, number> = {}; for (const setor of setores) if (!setor.arquivado) por[setor.sala_id] = (por[setor.sala_id] ?? 0) + 1; return por; }, [setores]);

  const FOCO = "focus-visible:outline-2 focus-visible:outline-[#7259B5]";
  const ACAO = `rounded-xl px-2 py-1 text-[0.75rem] font-normal text-black/55 transition hover:bg-black/[.05] hover:text-[#282525] ${FOCO}`;
  const botaoDoSetor = (setor: Setor) => {
    const aberto = aqui?.tipo === "setor" && aqui.setor === setor.id;
    return (
      <button key={setor.id} type="button" disabled={!podeEditar} aria-expanded={aberto} onClick={() => abrir(aberto ? null : { espaco: setor.local_id, sala: setor.sala_id, tipo: "setor", setor: setor.id })} className={`min-w-0 rounded-xl border px-2.5 py-1 text-left text-[0.75rem] font-normal transition [overflow-wrap:anywhere] enabled:hover:bg-black/[.04] ${FOCO} ${aberto ? "border-[#7259B5] bg-white" : "border-black/[.12] bg-white"} ${setor.arquivado ? "text-black/35 line-through" : "text-black/65"}`}>
        {setor.nome} · {numero(setor.lugares)}{setor.numerado ? " · lugar marcado" : ""}
      </button>
    );
  };
  /** O que abriu nesta sala, logo abaixo dela e na largura toda do espaço. */
  const abertoAqui = (local: LocalEditavel, sala: SalaDoEspaco, varias: boolean) => {
    if (!aqui || !organizationId || aqui.espaco !== local.id || aqui.sala !== sala.id) return null;
    const onde = varias ? `${local.nome} · ${sala.nome}` : local.nome;
    const setor = aqui.tipo === "setor" ? setores.find(s => s.id === aqui.setor) : undefined;
    return (
      <div className="mt-3">
        {aqui.tipo === "mapa" && <div data-mapa-da-sala><DesenhoDaSala key={sala.id} ref={desenho} organizationId={organizationId} lojaId={lojaId} localId={local.id} sala={sala} onde={onde} comecar={aqui.comecar} perguntandoSaida={saida !== null} aoSujar={aoSujar}
          aoFechar={() => { if (sujo.current && !saida) { setSaida({ para: null }); return; } setAqui(saida?.para ?? null); if (saida?.para) { const id = saida.para.espaco; setAbertos(atual => new Set(atual).add(id)); } setSaida(null); }} aoFicar={() => setSaida(null)}
          aoSalvar={() => { sujo.current = false; setSaida(null); setAqui(null); setAviso(null); setSalva(sala.id); recarregar(); }} /></div>}
        {setor && <SetorAqui key={setor.id} setor={setor} onde={onde} aoFechar={() => abrir(null)} aoSalvar={recarregar} />}
        {aqui.tipo === "setor-novo" && <SetorNovoAqui organizationId={organizationId} localId={local.id} salaId={sala.id} onde={onde} aoFechar={() => abrir(null)} aoDesenhar={() => abrir({ espaco: local.id, sala: sala.id, tipo: "mapa", comecar: null })}
          aoCriar={novo => { setAqui(null); setMarca({ tipo: "setor", espaco: local.id, setor: novo.id, nome: novo.nome, lugares: novo.lugares }); recarregar(); }} />}
        {aqui.tipo === "sala" && <SalaAqui sala={sala} unica={salasDoEspaco(salas, local.id).filter(x => !x.arquivado).length <= 1} aoFechar={() => abrir(null)} aoSalvar={recarregar} />}
      </div>
    );
  };
  /** Os setores de uma sala e o que se faz com ela. A sala vazia mostra por onde começar. */
  const conteudoDaSala = (local: LocalEditavel, sala: SalaDoEspaco, varias: boolean) => {
    const dela = setores.filter(setor => setor.sala_id === sala.id);
    const mexe = podeEditar && !local.arquivado && !sala.arquivado;
    const desenhando = aqui?.sala === sala.id && aqui.tipo === "mapa";
    if (dela.length === 0 && mexe && organizationId && !desenhando && !(aqui?.sala === sala.id && aqui.tipo === "setor-novo")) return (
      <>
        <ComecarASala organizationId={organizationId} localId={local.id} sala={sala} outras={salas.filter(x => x.local_id === local.id && x.id !== sala.id && !x.arquivado && (setoresPorSala[x.id] ?? 0) > 0).map(x => ({ sala: x, setores: setoresPorSala[x.id] }))}
          aoDescrever={frase => abrir({ espaco: local.id, sala: sala.id, tipo: "mapa", comecar: frase })} aoCopiar={falha => { if (falha) setAviso(falha); recarregar(); }} />
        <button type="button" onClick={() => abrir({ espaco: local.id, sala: sala.id, tipo: "setor-novo" })} className={`mt-1 ${ACAO}`}>Só um setor, sem desenhar</button>
        {abertoAqui(local, sala, varias)}
      </>
    );
    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          {dela.length === 0 && !mexe && <span className="text-[0.75rem] text-black/45">Sem setores</span>}
          {dela.map(botaoDoSetor)}
          {mexe && dela.length > 0 && <button type="button" onClick={() => abrir({ espaco: local.id, sala: sala.id, tipo: "setor-novo" })} className={ACAO}>+ Setor</button>}
          {mexe && dela.length > 0 && !desenhando && <button type="button" onClick={() => abrir({ espaco: local.id, sala: sala.id, tipo: "mapa", comecar: null })} className={ACAO}>Mapa de lugares</button>}
          {salva === sala.id && !desenhando && <span role="status" className="painel-entra text-[0.75rem] text-[#282525]">Sala salva</span>}
        </div>
        {abertoAqui(local, sala, varias)}
      </>
    );
  };

  return (
    <>
        {aviso && <p role="status" className="mb-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{aviso} <button type="button" onClick={() => setAviso(null)} className="ml-1 underline underline-offset-2">Fechar</button></p>}
        {erro && <p role="alert" className="mb-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p>}
        {/* Sem pedido, nada em cima; pedindo os arquivados, a peça fica à vista para tirar. */}
        {arquivados && !foco && (
          <div className="mb-4 flex flex-wrap items-center gap-1.5" aria-label="Recorte da lista">
            <Peca rotulo="Arquivados" aoTrocar={() => setArquivados(false)} aoTirar={() => setArquivados(false)} />
          </div>
        )}
        {/* A lista ocupa toda a largura da área (Luan, 18/12/2026): o nome cresce, as outras colunas mantêm a largura delas. */}
        <div className="-mx-3">
          {locais !== null && visiveis.length > 0 && (
            <div aria-hidden="true" className="hidden items-center gap-4 px-3 pb-1 text-[0.75rem] text-black/50 sm:flex">
              <span className="flex-1">Espaço</span>
              {colunas.map(c => <span key={c} className={`painel-entra flex-none ${DA_COLUNA[c].direita ? "text-right" : ""}`} style={{ width: `${DA_COLUNA[c].largura}rem` }}>{DA_COLUNA[c].titulo}</span>)}
              <span className={`flex-none ${podeEditar ? "w-[4.375rem]" : "w-[2.625rem]"}`} />
            </div>
          )}
        {locais === null ? (
          <TelaCarregando rotulo={"Carregando os espaços"} />
        ) : visiveis.length === 0 ? (
          <ListEmptyState icon={MapPin} title={locais.length === 0 ? "Nenhum espaço ainda" : "Nenhum espaço aqui"} action={locais.length === 0 ? novo : undefined} />
        ) : (
          <ul key={`${arquivados}`} className="painel-entra space-y-0.5">
            {visiveis.map(local => {
              const deles = setores.filter(setor => setor.local_id === local.id);
              const salasDele = salasDoEspaco(salas, local.id);
              const capacidade = capacidadeDoLocal(deles);
              const emUso = deles.filter(setor => !setor.arquivado).length;
              const marcado = marca?.espaco === local.id;
              const aberto = abertos.has(local.id);
              const cidade = local.cidade && local.uf ? `${local.cidade}, ${local.uf}` : local.cidade ?? local.uf;
              const nPorVir = porVir[local.id] ?? 0;
              const fuso = FUSOS_DO_BRASIL.find(item => item.id === local.fuso)?.curto ?? local.fuso;
              const vazio = (texto: string) => <span className="text-black/30">{texto}</span>;
              // Cada coluna, no computador (célula alinhada) e no celular (um pedaço da linha de baixo; o vazio não entra).
              const celula = (c: ColunaDoEspaco): [ReactNode, string | null] => {
                if (c === "cidade") return [cidade ?? vazio("Sem cidade"), cidade ?? null];
                if (c === "salas") return salasDele.length > 1 ? [plural(salasDele.length, "sala", "salas"), plural(salasDele.length, "sala", "salas")] : ["—", null];
                if (c === "setores") return [emUso ? plural(emUso, "setor", "setores") : vazio("Nenhum"), emUso ? plural(emUso, "setor", "setores") : null];
                if (c === "lugares") return [capacidade > 0 ? numero(capacidade) : vazio("Sem setores"), capacidade > 0 ? plural(capacidade, "lugar", "lugares") : null];
                if (c === "sessoes") return [nPorVir ? plural(nPorVir, "sessão", "sessões") : vazio("Nenhuma"), nPorVir ? `${plural(nPorVir, "sessão", "sessões")} por vir` : null];
                return [fuso, local.fuso !== "America/Sao_Paulo" ? fuso : null];
              };
              const pedacos = colunas.map(c => [c, celula(c)[1]] as const).filter(([, v]) => v);
              return (
                <li key={local.id} data-marcado={marcado || undefined} className={`rounded-lg transition-colors duration-200 ${marcado ? "bg-[#F7F7F5]" : aberto ? "bg-black/[.02]" : ""}`}>
                  <div className="group flex items-center rounded-lg transition-colors hover:bg-black/[.035]">
                    <button type="button" onClick={() => alternar(local.id)} aria-expanded={aberto} className="flex min-w-0 flex-1 items-center gap-4 rounded-lg py-2.5 pl-3 text-left focus-visible:outline-2 focus-visible:outline-[#7259B5]">
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="truncate text-[0.9375rem] font-normal text-[#282525]">{local.nome}</span>
                          {local.arquivado && <span className="flex-none text-[0.75rem] text-black/40">Arquivado</span>}
                        </span>
                        {pedacos.length > 0 && <span className="mt-0.5 block truncate text-[0.75rem] text-black/45 sm:hidden">{pedacos.map(([, v]) => v).join(" · ")}</span>}
                        {foco?.espaco === local.id && <span className="painel-entra mt-0.5 block truncate text-[0.75rem] tabular-nums text-[#282525]">{foco.sessoesPorVir === 0 ? "Nenhuma sessão por vir aqui" : `${plural(foco.sessoesPorVir, "sessão", "sessões")} por vir aqui`}</span>}
                      </span>
                      {colunas.map(c => (
                        <span key={c} className={`painel-entra hidden flex-none truncate text-[0.8125rem] text-black/60 sm:block ${DA_COLUNA[c].direita ? "text-right tabular-nums" : ""}`} style={{ width: `${DA_COLUNA[c].largura}rem` }}>{celula(c)[0]}</span>
                      ))}
                      <ChevronDown size={14} aria-hidden="true" className={`flex-none text-black/30 transition-transform duration-200 ${aberto ? "rotate-180" : ""}`} />
                    </button>
                    {podeEditar ? (
                      <button type="button" onClick={() => editar(local, local.cidade ? "Renomeie para …" : "Fica em Curitiba/PR")} aria-label={`Editar ${local.nome}`} title="Editar"
                        className="mx-1 flex size-8 flex-none items-center justify-center rounded text-black/35 transition hover:bg-black/[.05] hover:text-black/70 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#7259B5] sm:opacity-0 sm:group-hover:opacity-100">
                        <Pencil size={14} aria-hidden="true" />
                      </button>
                    ) : <span className="w-3 flex-none" />}
                  </div>
                  {/* O que mudou e o Desfazer numa linha própria, embaixo: as colunas não se mexem. */}
                  {marcado && marca && (
                    <div className="painel-entra -mt-2 flex items-center gap-1 px-3 pb-1.5 text-[0.75rem]">
                      <span className="min-w-0 truncate text-[#282525]">{textoDaMarca(marca)}</span>
                      <button type="button" onClick={() => void desfazer()} disabled={desfazendo} className="h-6 flex-none rounded-full px-2 text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-50">Desfazer</button>
                    </div>
                  )}
                  {aberto && (
                    <div className="painel-entra px-3 pb-3 pt-1">
                    {salasDele.length <= 1 ? (
                      // Uma sala só: ela é o próprio espaço e a palavra "sala" não aparece (Luan, 18/12/2026: sala e setor confundiam).
                      // Os setores aparecem direto; outra sala entra pelo chat ("esse espaço tem outra sala, o Guairinha").
                      salasDele[0] ? conteudoDaSala(local, salasDele[0], false) : <span className="text-[0.75rem] text-black/45">Sem setores</span>
                    ) : (
                      <div className="space-y-3">
                        {/* Várias salas: cada sala é um título e os setores dela ficam embaixo, recuados (a sala contém os setores). */}
                        {salasDele.map(sala => {
                          const aberta = aqui?.tipo === "sala" && aqui.sala === sala.id;
                          return (
                            <div key={sala.id}>
                              <button type="button" disabled={!podeEditar} aria-expanded={aberta} onClick={() => abrir(aberta ? null : { espaco: local.id, sala: sala.id, tipo: "sala" })} title="Trocar o nome ou arquivar" className={`rounded-xl px-1 py-0.5 text-left text-[0.8125rem] font-medium transition [overflow-wrap:anywhere] enabled:hover:bg-black/[.05] ${FOCO} ${sala.arquivado ? "text-black/35 line-through" : "text-[#282525]"}`}>{sala.nome}</button>
                              <div className="ml-1.5 mt-1 border-l border-black/[.08] pl-3">{conteudoDaSala(local, sala, true)}</div>
                            </div>
                          );
                        })}
                        {podeEditar && !local.arquivado && <button type="button" onClick={() => editar(local, "Sala Mezanino")} className={ACAO}>+ Sala</button>}
                      </div>
                    )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        </div>
    </>
  );
}

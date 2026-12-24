"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { Redo2, Undo2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/types";
import { plural } from "@/lib/ticketeria/chat-de-tela";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { EXEMPLOS_DE_SALA, comandoDoDesenho, desenharPartes, lerDescricaoDaSala, tirarDoDesenho } from "@/lib/ticketeria/descrever-sala";
import { desfazer, podeDesfazer, podeRefazer, refazer, registrar, versoesNovas, type Versoes } from "@/lib/ticketeria/desfazer-refazer";
import {
  ERRO_DO_DESENHO_EM_TEXTO, acrescentarSetorDeFileiras, comCoresCompletas, comFundoNoDesenho, comPalcoDoDesenho, conferirDesenho, desenhoDaPlanta, desenhoVazio, distribuirPorSetor, escalarFundoDoDesenho, fundoNovoDoDesenho,
  lugaresPorSetor, opacidadeDoFundoDoDesenho, plantaDoDesenho, trocarIdDoSetor, type DesenhoDaSala as Desenho, type ErroDoDesenho,
} from "@/lib/ticketeria/desenho-da-sala";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";
import { lerMapa, mensagemDoErroDoMapa, paraSalvar, type FileiraDoMapa } from "@/lib/ticketeria/mapa";
import { comEstadosDoMapa, lerLayout, type Layout } from "@/lib/ticketeria/mapa-layout";
import { ERRO_DO_LAYOUT_EM_TEXTO } from "@/lib/ticketeria/mapa-layout-editor";
import { caminhoDoFundoPelaUrl, completarPlanta, lerPlanta, urlDoFundo, type SetorDesenhado, type SetorEmPe } from "@/lib/ticketeria/mapa-sala";
import { abrirEspaco, acabar, ajeitar, alinhar, areaDaEscolha, cabeMais, deslocar, irmaosDe, porPeca, pousar, repetir, setoresTirados, setoresVivos, tirar, totalDaSala, vendidosDeFora, type Guias, type Montagem, type Peca } from "@/lib/ticketeria/montar-sala";
import type { SalaDoEspaco } from "@/lib/ticketeria/salas";
import { BibliotecaDeImagens } from "@/components/ticketeria/BibliotecaDeImagens";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { DuvidaDoChat } from "@/components/ticketeria/DuvidaDoChat";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";
import { MapaDeMontar, sentir, type AlcaDoMapa } from "@/components/ticketeria/MapaDeMontar";
import { BandejaDePecas, MiniDaPeca, PainelDaPeca, PainelDaSala } from "@/components/ticketeria/PecasDaSala";
import { EM_VOLTA, FAZER_TOQUE, FOLHA, FecharNoCanto, OPCAO, Passo, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { COMECOS, MiniDaSala } from "@/components/ticketeria/SalaDoEspaco";
import { fecharTeto } from "@/components/ticketeria/TetoDaIA";
import { perguntarATela, useReescrita } from "@/components/ticketeria/useReescrita";

// A sala se monta com as mãos (Luan, 24/12/2026: "mais fácil de usar, mais amável, um prazerzinho de montar"): as peças ficam na bandeja, tocar ou arrastar põe na sala, e na própria peça se puxa, gira e
// aumenta. A barra da página também desenha ("10 fileiras de 20 e 8 mesas"). As contas estão em lib/ticketeria/montar-sala.ts; o mapa é MapaDeMontar e a bandeja e o painel, PecasDaSala.
// Salvar distribui o desenho entre os setores e grava a planta numa transação só (fn_ticketeria_salvar_desenho_da_sala).

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const REDONDO = `grid size-10 flex-none place-items-center rounded-full text-[#282525] transition hover:bg-black/[.05] active:scale-95 disabled:opacity-30 ${FOCO}`;
const DISCRETO = `min-h-10 rounded-xl px-3 py-2 text-left text-[0.8125rem] text-black/60 transition hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-40 ${FOCO}`;

type SetorLido = { id: string; nome: string; numerado: boolean; lugares: number; layout: Layout | null };
/** O que a página pede ao desenho aberto: desenhar uma frase dita na barra. */
export type AlcaDoDesenho = { descrever: (frase: string) => void };

/** As medidas da imagem (em pixels), lidas pelo navegador a partir do endereço público; nulo se não abre. */
function medirImagem(url: string): Promise<{ largura: number; altura: number } | null> {
  return new Promise(resolve => {
    const imagem = new Image();
    imagem.onload = () => resolve({ largura: imagem.naturalWidth, altura: imagem.naturalHeight });
    imagem.onerror = () => resolve(null);
    imagem.src = url;
  });
}

const urlDoSupabase = () => process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";

export function DesenhoDaSala({ ref, organizationId, lojaId, localId, sala, onde, comecar, perguntandoSaida, aoSujar, aoFechar, aoFicar, aoSalvar }: {
  ref?: Ref<AlcaDoDesenho>; organizationId: string; lojaId: string | null; localId: string; sala: SalaDoEspaco; onde: string; /** A descrição com que o desenho já abre. */ comecar?: string | null;
  /** A pessoa pediu para sair com o desenho por salvar: a pergunta aparece no pé. */ perguntandoSaida: boolean; aoSujar: (sujo: boolean) => void; /** Sair (sem salvar, se houver o que salvar). */ aoFechar: () => void; aoFicar: () => void; aoSalvar: () => void;
}) {
  const [versoes, setVersoes] = useState<Versoes<Montagem> | null>(null);
  /** Como a sala estava ao abrir: para saber o que mudou de nome ou de tamanho e que setor saiu dela. */
  const [antes, setAntes] = useState<{ setores: readonly SetorLido[]; noDesenho: ReadonlySet<string>; mapas: ReadonlyMap<string, FileiraDoMapa[]>; tinhaPlanta: boolean } | null>(null);
  const [semHistorico, setSemHistorico] = useState(false);
  const [previa, setPrevia] = useState<{ m: Montagem; guias: Guias | null } | null>(null);
  const [marcada, setMarcada] = useState<string | null>(null);
  const [todas, setTodas] = useState(false);
  const [fantasma, setFantasma] = useState<{ peca: Peca; x: number; y: number } | null>(null);
  const [fundoAberto, setFundoAberto] = useState(false);
  const [biblioteca, setBiblioteca] = useState(false);
  const [movendoFundo, setMovendoFundo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [desenhando, setDesenhando] = useState(false);
  const [feito, setFeito] = useState<{ texto: string; avisos: string[] } | null>(null);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const comecou = useRef(comecar ?? null);
  const secao = useRef<HTMLElement>(null), titulo = useRef<HTMLHeadingElement>(null), mapa = useRef<AlcaDoMapa>(null);

  useEffect(() => {
    // Quem pediu pela barra continua escrevendo nela.
    if (document.activeElement?.id !== "assistente-programacao") titulo.current?.focus({ preventScroll: true });
    secao.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }, []);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const ticketeria = clienteDaTicketeria(createClient());
      const [lidos, daSala] = await Promise.all([
        ticketeria.from("ticketeria_setores").select("id, nome, layout, numerado, lugares").eq("sala_id", sala.id).eq("arquivado", false).order("ordem").order("nome"),
        ticketeria.from("ticketeria_salas").select("planta").eq("id", sala.id).maybeSingle(),
      ]);
      const lista: SetorLido[] = (lidos.data ?? []).map(s => ({ id: s.id, nome: s.nome, numerado: s.numerado, lugares: s.lugares, layout: lerLayout(s.layout) }));
      // O mapa de hoje dos numerados: guarda os bloqueios, os tipos de lugar e o que já foi vendido.
      const mapas = new Map<string, FileiraDoMapa[]>();
      let falhou = !!lidos.error || !!daSala.error;
      await Promise.all(lista.filter(s => s.numerado).map(async s => { const { data, error } = await ticketeria.rpc("fn_ticketeria_mapa_do_setor", { p_setor: s.id }); if (error) falhou = true; mapas.set(s.id, lerMapa(data)); }));
      if (!ativo) return;
      if (falhou) { setErro("Não foi possível carregar a sala. Feche e abra de novo."); return; }
      const desenhados: SetorDesenhado[] = lista.filter(s => s.numerado && s.layout).map(s => ({ id: s.id, nome: s.nome, layout: s.layout as Layout }));
      const emPe: SetorEmPe[] = lista.filter(s => !s.numerado && s.lugares >= 1).map(s => ({ id: s.id, nome: s.nome, capacidade: s.lugares }));
      const guardada = lerPlanta(daSala.data?.planta);
      let d = desenhoVazio();
      if (desenhados.length + emPe.length > 0) d = desenhoDaPlanta(completarPlanta(guardada, desenhados, emPe), desenhados, emPe);
      const fora = new Set<string>();
      for (const s of lista.filter(x => x.numerado && !x.layout)) {
        const era = d;
        d = acrescentarSetorDeFileiras(d, s.id, mapas.get(s.id) ?? []);
        if (d === era) fora.add(s.id);
      }
      d = comPalcoDoDesenho(comCoresCompletas(d, lista));
      const m: Montagem = { d, setores: lista.map(({ id, nome, numerado, lugares }) => ({ id, nome, numerado, lugares, ...(fora.has(id) ? { fora: true as const } : {}) })) };
      // Aberta com uma descrição ("Teatro", ou a frase da barra): o desenho dela já entra, em cima do que havia, com Desfazer.
      const pedido = comecou.current ? lerDescricaoDaSala(comecou.current) : null, inicio = pedido?.tipo === "desenhar" ? desenharPartes(d, pedido, m.setores) : null, comNovos = inicio ? [...m.setores, ...inicio.novos] : m.setores;
      setAntes({ setores: lista, noDesenho: new Set([...d.blocos.map(b => b.setor), ...d.areas.map(a => a.setor)].filter(x => x !== null)), mapas: new Map([...mapas].filter(([id]) => !fora.has(id))), tinhaPlanta: !!guardada });
      setVersoes(inicio ? registrar(versoesNovas(m), { d: comCoresCompletas(inicio.desenho, comNovos), setores: comNovos }, Date.now()) : versoesNovas(m));
      if (inicio) setFeito({ texto: inicio.feito, avisos: inicio.avisos });
    })();
    return () => { ativo = false; };
  }, [sala.id]);

  const atual = versoes?.atual ?? null, d = atual?.d ?? null;
  const sujo = semHistorico || (versoes ? podeDesfazer(versoes) : false);
  useEffect(() => { aoSujar(sujo); return () => aoSujar(false); }, [sujo, aoSujar]);
  const existe = (id: string | null) => !!d && !!id && (areaDaEscolha(id) ? d.areas.some(a => a.setor === areaDaEscolha(id)) : d.blocos.some(b => b.id === id));
  // Desfazer pode levar a peça escolhida embora.
  const naBandeja = previa !== null && fantasma !== null, escolha = !naBandeja && existe(marcada) ? marcada : null;
  const ids = useMemo(() => (!escolha || !d ? [] : todas ? irmaosDe(d, escolha) : [escolha]), [d, escolha, todas]);
  const vazia = !d || d.blocos.length + d.areas.length === 0;
  const erros: ErroDoDesenho[] = useMemo(() => (atual && !vazia ? conferirDesenho(atual.d, setoresVivos(atual)) : []), [atual, vazia]);
  const vendidosFora = useMemo(() => (d && antes ? vendidosDeFora(d, antes.mapas) : 0), [d, antes]);
  const saindo = atual && antes ? setoresTirados(atual, antes.noDesenho) : [];
  const total = atual ? totalDaSala(previa?.m ?? atual) : 0;

  const escolher = useCallback((id: string | null, comTodas = false) => { setMarcada(id); setTodas(comTodas); if (id) setFundoAberto(false); }, []);
  function mudar(m: Montagem, agrupar = false) {
    const quando = Date.now();
    setErro(null);
    setFeito(null);
    setVersoes(v => (v ? registrar(v, m, quando, agrupar) : v));
  }
  const crescer = (novo: Desenho, agrupar = false) => { if (atual) mudar({ ...atual, d: acabar(abrirEspaco(novo, ids)) }, agrupar); };
  const voltar = () => { if (versoes) { setVersoes(desfazer(versoes)); setFeito(null); setErro(null); } };
  const avancar = () => { if (versoes) { setVersoes(refazer(versoes)); setFeito(null); setErro(null); } };
  const tirarEscolhidas = (quais: readonly string[]) => { if (atual) { mudar({ ...atual, d: tirar(atual.d, quais) }); escolher(null); } };
  const maisUma = (quais: readonly string[]) => {
    const r = atual ? repetir(atual, quais) : null;
    if (!r) { setErro("Não cabe mais uma nesta sala"); return; }
    mudar(r.m);
    sentir();
    escolher(r.escolha, quais.length > 1);
  };

  // ── A bandeja ──
  function pegar(peca: Peca) {
    const r = atual ? porPeca(atual, peca) : null;
    if (!r) { setErro("Não cabe mais nenhuma peça nesta sala"); return; }
    mudar(r.m);
    sentir();
    escolher(r.escolha);
  }
  /** A peça da bandeja debaixo do dedo: em cima do mapa ela já aparece do tamanho certo, alinhando com as vizinhas. */
  const noMapa = (peca: Peca, x: number, y: number) => {
    const ponto = mapa.current?.ponto(x, y), r = atual && ponto ? porPeca(atual, peca, ponto) : null;
    if (!r) return null;
    const a = alinhar(r.m.d, [r.escolha], 0, 0, Math.min(1, mapa.current!.emLugares(8)));
    return { ...r, m: { ...r.m, d: deslocar(r.m.d, [r.escolha], a.dx, a.dy) }, guias: a.guias };
  };
  function puxarDaBandeja(peca: Peca, x: number, y: number) {
    const r = secao.current?.getBoundingClientRect(), p = noMapa(peca, x, y);
    setFantasma({ peca, x: x - (r?.left ?? 0), y: y - (r?.top ?? 0) });
    setPrevia(p ? { m: p.m, guias: p.guias } : null);
  }
  function soltarDaBandeja(peca: Peca, x: number, y: number, desistiu: boolean) {
    const p = desistiu ? null : noMapa(peca, x, y);
    setFantasma(null);
    setPrevia(null);
    if (!p) return;
    mudar({ ...p.m, d: acabar(pousar(p.m.d, [p.escolha])) });
    sentir();
    escolher(p.escolha);
  }

  // ── O teclado ──
  const teclar = useRef<(e: KeyboardEvent, id: string) => void>(() => {});
  useEffect(() => {
    teclar.current = (e, id) => {
      if (!atual) return;
      const quais = ids.includes(id) ? ids : [id], seta = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key], passo = e.shiftKey ? 2 : 0.5;
      if (e.key === "Enter" || e.key === " ") escolher(id);
      else if (seta) { if (!ids.includes(id)) escolher(id); mudar({ ...atual, d: acabar(deslocar(atual.d, quais, seta[0] * passo, seta[1] * passo)) }, true); }
      else if (e.key === "Delete" || e.key === "Backspace") tirarEscolhidas(quais);
      else if (e.key.toLowerCase() === "d" && (e.metaKey || e.ctrlKey) && !areaDaEscolha(id)) maisUma(quais);
      else if (e.key === "Escape" && escolha) escolher(null);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
  });
  const aoTeclar = useCallback((e: KeyboardEvent, id: string) => teclar.current(e, id), []);

  // ── Salvar ──
  async function tirarMapa() {
    setSalvando(true);
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_salas").update({ planta: null }).eq("id", sala.id);
    setSalvando(false);
    if (error) { setErro("Não foi possível tirar o mapa da sala."); return; }
    aoSalvar();
  }
  async function gravar() {
    if (!atual || !antes || vazia || vendidosFora > 0) return;
    if (erros.length > 0) { setErro(textoDoErro(erros[0])); return; }
    const ticketeria = clienteDaTicketeria(createClient());
    const parar = (texto: string) => { setSalvando(false); setErro(texto); };
    setErro(null);
    setSalvando(true);
    const vivos = setoresVivos(atual), lugares = lugaresPorSetor(atual.d);
    // O nome e as pessoas em pé de quem já existia.
    for (const s of vivos) {
      const era = antes.setores.find(x => x.id === s.id), pessoas = atual.d.areas.some(a => a.setor === s.id) && s.lugares !== era?.lugares;
      if (!era || (s.nome === era.nome && !pessoas)) continue;
      const { error } = await ticketeria.from("ticketeria_setores").update({ nome: s.nome, ...(pessoas ? { lugares: s.lugares } : {}) }).eq("id", s.id);
      if (error) { parar(`O setor ${s.nome} não foi salvo: ${mensagemDoErroDoEvento(error)}`); return; }
    }
    // Os setores que só existiam no rascunho nascem agora, e o desenho passa a apontar para eles.
    let m: Montagem = { ...atual, setores: vivos };
    const guardarIds = () => { if (m.d !== atual.d) { setVersoes(versoesNovas(m)); setSemHistorico(true); setMarcada(null); } };
    for (const s of vivos.filter(x => x.novo)) {
      const { data, error } = await ticketeria.from("ticketeria_setores").insert({ organization_id: organizationId, local_id: localId, sala_id: sala.id, nome: s.nome, lugares: lugares.get(s.id) ?? s.lugares, ordem: vivos.indexOf(s) }).select("id").single();
      if (error || !data) { guardarIds(); parar(`O setor ${s.nome} não foi criado: ${mensagemDoErroDoEvento(error ?? {})}`); return; }
      m = { d: trocarIdDoSetor(m.d, s.id, data.id), setores: m.setores.map(x => (x.id === s.id ? { id: data.id, nome: s.nome, numerado: s.numerado, lugares: s.lugares } : x)) };
    }
    guardarIds();
    const partes = distribuirPorSetor(m.d).map(p => ({ setor: p.setor, corredor: true, layout: p.layout, fileiras: paraSalvar(comEstadosDoMapa(p.fileiras, antes.mapas.get(p.setor) ?? [])) }));
    const { error } = await ticketeria.rpc("fn_ticketeria_salvar_desenho_da_sala", { p_sala: sala.id, p_setores: partes as unknown as Json, p_planta: plantaDoDesenho(m.d) as unknown as Json });
    if (error) { parar(mensagemDoErroDoMapa(error)); return; }
    if (saindo.length > 0) {
      const { error: falha } = await ticketeria.from("ticketeria_setores").update({ arquivado: true }).in("id", saindo.map(s => s.id));
      if (falha) { parar(`A sala foi salva, mas ${saindo.map(s => s.nome).join(", ")} não foi arquivado: ${mensagemDoErroDoEvento(falha)}`); return; }
    }
    setSalvando(false);
    aoSalvar();
  }

  // ── A frase da barra ──
  // A IA demora um pouco: ao voltar, a frase entra no desenho como ele está agora, não como estava quando a pessoa escreveu.
  const agora = useRef({ atual, versoes });
  useEffect(() => { agora.current = { atual, versoes }; }, [atual, versoes]);
  /** Lê a frase e desenha. Falso: não é sobre o desenho. */
  function desenhar(texto: string): boolean {
    const { atual, versoes } = agora.current;
    if (!atual || !versoes) return false;
    const comando = comandoDoDesenho(texto);
    if (comando === "desfazer") { setVersoes(desfazer(versoes)); return true; }
    if (comando === "salvar") { void gravar(); return true; }
    const pedido = lerDescricaoDaSala(texto);
    if (!pedido) return false;
    escolher(null);
    if (pedido.tipo !== "desenhar") {
      const novo = tirarDoDesenho(atual.d, pedido);
      if (novo !== atual.d) mudar({ ...atual, d: acabar(novo) });
      setFeito({ texto: novo === atual.d ? "Não há nada assim no desenho" : pedido.tipo === "limpar" ? "Sala vazia" : "Tirado do desenho", avisos: [] });
      return true;
    }
    // Só contam os setores que já existem ou que ainda estão no desenho (um rascunho desfeito não segura o nome).
    const vivos = setoresVivos(atual), r = desenharPartes(atual.d, pedido, vivos), setores = [...vivos, ...r.novos];
    mudar({ d: acabar(comCoresCompletas(r.desenho, setores)), setores });
    setFeito({ texto: r.feito, avisos: r.avisos });
    return true;
  }
  const reescrever = useReescrita({ perguntar: perguntarATela(lojaId ?? "", "sala"), avisarDuvida: setDuvida, saidas: EXEMPLOS_DE_SALA.slice(0, 3).map(x => ({ rotulo: x, frase: x })) });
  async function descrever(texto: string) {
    const t = texto.trim();
    if (!t || desenhando || salvando) return;
    setDuvida(null);
    setErro(null);
    fecharTeto();
    setFeito(null);
    if (desenhar(t)) return;
    if (!lojaId) { setDuvida({ frase: t, pergunta: "Diga quantas fileiras, mesas ou camarotes e quantos lugares em cada. Por exemplo:", opcoes: EXEMPLOS_DE_SALA.slice(0, 3).map(x => ({ rotulo: x, frase: x })) }); return; }
    setDesenhando(true);
    // Salvar nunca sai da IA: só o que é desenho.
    const r = await reescrever(t, { nomes: atual?.setores.map(s => s.nome) ?? [], tentar: async c => (lerDescricaoDaSala(c) ? desenhar(c) : false) });
    setDesenhando(false);
    if (r.conversar) setDuvida({ frase: t, pergunta: "Aqui eu desenho a sala. Diga quantas fileiras, mesas ou camarotes e quantos lugares em cada. Por exemplo:", opcoes: EXEMPLOS_DE_SALA.slice(0, 3).map(x => ({ rotulo: x, frase: x })) });
  }
  useImperativeHandle(ref, () => ({ descrever: texto => { void descrever(texto); } }));


  // ── A planta de fundo ──
  async function escolherFundo(url: string) {
    const caminho = caminhoDoFundoPelaUrl(url), medidas = caminho ? await medirImagem(url) : null, { atual } = agora.current;
    if (!atual) return;
    if (!caminho || !medidas) { setErro("Não foi possível usar essa imagem como planta. Escolha outra."); return; }
    mudar({ ...atual, d: comFundoNoDesenho(atual.d, fundoNovoDoDesenho(caminho, medidas.largura, medidas.altura, atual.d)) });
    setMovendoFundo(true);
  }
  const comD = (novo: Desenho) => { if (atual) mudar({ ...atual, d: novo }); };

  const m = previa?.m ?? atual, ajeitavel = !!atual && erros.length > 0 && conferirDesenho(ajeitar(atual.d), setoresVivos(atual)).length < erros.length;
  return (
    <section ref={secao} aria-label="Mapa de lugares" aria-busy={salvando || undefined} // No dedo, todo botão tem 40 px mesmo com a tela em escala menor.
      className={`painel-entra relative min-w-0 scroll-mt-4 rounded-2xl ${EM_VOLTA} p-3 sm:p-5 pointer-coarse:[&_button]:min-h-[40px] pointer-coarse:[&_button]:min-w-[40px]`}
      onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !(e.target as Element).closest("input, textarea")) { e.preventDefault(); if (e.shiftKey) avancar(); else voltar(); } }}>
      <div className="flex items-start gap-3">
        <h2 ref={titulo} tabIndex={-1} className="min-w-0 flex-1 pt-1.5 text-[1rem] font-medium text-[#282525] outline-none [overflow-wrap:anywhere]">Mapa de lugares<span className="ml-2 text-[0.8125rem] font-normal text-black/60">{onde}</span></h2>
        <FecharNoCanto aoFechar={() => { if (!salvando) aoFechar(); }} />
      </div>
      {atual === null && (erro ? <div className="mt-3"><Aviso texto={erro} /></div> : <p role="status" className="grid h-[clamp(15rem,45svh,40rem)] place-items-center text-[0.8125rem] text-black/60">Lendo a sala…</p>)}
      {atual && m && d && versoes && (
        <div className="@container mt-2">
          <div className="grid gap-3 @4xl:grid-cols-[minmax(0,1fr)_19rem] @4xl:gap-x-5">
            <div className={`relative z-10 min-w-0 ${EM_VOLTA} [@media(min-height:44rem)]:sticky [@media(min-height:44rem)]:top-0 @4xl:static!`}>
              <div className="flex min-h-10 items-center gap-1">
                <p className="mr-auto min-w-0 text-[0.8125rem] text-black/60"><span className="text-[1.0625rem] tabular-nums text-[#282525]">{total.toLocaleString("pt-BR")}</span> {total === 1 ? "lugar" : "lugares"}</p>
                <button type="button" aria-label="Desfazer" title="Desfazer" disabled={!podeDesfazer(versoes) || salvando} onClick={voltar} className={REDONDO}><Undo2 size={17} aria-hidden="true" /></button>
                <button type="button" aria-label="Refazer" title="Refazer" disabled={!podeRefazer(versoes) || salvando} onClick={avancar} className={REDONDO}><Redo2 size={17} aria-hidden="true" /></button>
              </div>
              <div className="relative overflow-hidden rounded-2xl bg-[#F1F0EC]">
                <MapaDeMontar ref={mapa} m={m} parado={previa !== null} escolha={escolha} ids={ids} guias={previa?.guias ?? null} urlDaPlanta={d.fundo ? urlDoFundo(d.fundo.caminho, urlDoSupabase()) : null} movendoPlanta={movendoFundo && !!d.fundo}
                  aoEscolher={escolher} aoPrever={(novo, guias) => setPrevia({ m: { ...atual, d: novo }, guias })} aoSoltar={novo => { setPrevia(null); if (novo) mudar({ ...atual, d: novo }); }} aoTeclar={aoTeclar} className="h-[clamp(15rem,45svh,40rem)] @4xl:h-[clamp(20rem,54svh,46rem)]" />
                {vazia && !previa && <SalasProntas aoEscolher={desenhar} />}
              </div>
            </div>
            <div className="min-w-0 @4xl:col-start-1"><BandejaDePecas cheia={!cabeMais(d)} travada={salvando} aoTocar={pegar} aoPuxar={puxarDaBandeja} aoSoltar={soltarDaBandeja} /></div>
            <div className="min-w-0 space-y-3 @4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1">
              {desenhando && <p role="status" className="text-[0.8125rem] text-black/60">Desenhando o que você pediu…</p>}
              {feito && (
                <div role="status" className="painel-entra text-[0.8125rem] text-[#282525]">
                  <p className="[overflow-wrap:anywhere]">{feito.texto || "Nada mudou"}</p>
                  {feito.avisos.map(a => <p key={a} className="text-[0.75rem] text-[#8A5A00]">{a}</p>)}
                </div>
              )}
              {duvida && <DuvidaDoChat duvida={duvida} aoFechar={() => setDuvida(null)} aoResponder={t => void descrever(t)} />}
              {erro && <Aviso texto={erro} />}
              {vendidosFora > 0 && (
                <div role="alert" className={`${FOLHA} flex flex-wrap items-center gap-2 p-3 text-[0.8125rem] text-[#8A5A00]`}>
                  <p className="min-w-40 flex-1">{vendidosFora === 1 ? "1 lugar já vendido saiu do desenho. Ele precisa continuar na sala" : `${vendidosFora} lugares já vendidos saíram do desenho. Eles precisam continuar na sala`}</p>
                  {podeDesfazer(versoes) && <button type="button" onClick={voltar} className={OPCAO}>Desfazer</button>}
                </div>
              )}
              {erros.length > 0 && !previa && (
                <div role="alert" className={`${FOLHA} flex flex-wrap items-center gap-2 p-3 text-[0.8125rem] text-[#8A5A00]`}>
                  <ul className="min-w-40 flex-1 space-y-1">{erros.map(e => <li key={e}>{textoDoErro(e)}</li>)}</ul>
                  {ajeitavel && <button type="button" onClick={() => comD(ajeitar(d))} className={OPCAO}>Ajeitar</button>}
                </div>
              )}
              {!(vazia && !d.fundo && !fundoAberto) && (
                <div className={`${FOLHA} p-4`}>
                  {escolha ? (
                    <PainelDaPeca key={escolha} m={m} escolha={escolha} todas={todas} ids={ids} cheia={!cabeMais(d)} aoTodas={setTodas} aoMudar={mudar} aoCrescer={crescer} aoRepetir={() => maisUma(ids)} aoTirar={() => tirarEscolhidas(ids)} aoFechar={() => escolher(null)} />
                  ) : fundoAberto ? (
                    <PlantaDeFundo organizationId={organizationId} d={d} biblioteca={biblioteca || !d.fundo} movendo={movendoFundo} aoAbrir={setBiblioteca} aoEscolher={url => void escolherFundo(url)} aoMover={setMovendoFundo} aoMudar={comD} aoFechar={() => { setFundoAberto(false); setMovendoFundo(false); setBiblioteca(false); }} />
                  ) : (
                    <PainelDaSala m={m} aoEscolher={escolher}>
                      <div className="flex flex-wrap gap-1">
                        <button type="button" onClick={() => setFundoAberto(true)} className={SOLTO}>{d.fundo ? "Ajustar a planta de fundo" : "Desenhar sobre a planta da sala"}</button>
                        <button type="button" onClick={() => { comD(tirarDoDesenho(d, { tipo: "limpar" })); }} className={SOLTO}>Começar de novo</button>
                      </div>
                    </PainelDaSala>
                  )}
                </div>
              )}
              {vazia && !d.fundo && !fundoAberto && <button type="button" onClick={() => setFundoAberto(true)} className={SOLTO}>Desenhar sobre a planta da sala</button>}
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {perguntandoSaida ? (
                  <div role="alertdialog" aria-label="Sair sem salvar o desenho?" className="painel-entra flex w-full flex-wrap items-center justify-end gap-2">
                    <p className="mr-auto text-[0.8125rem] text-[#282525]">O desenho ainda não foi salvo</p>
                    <button type="button" className={`${DISCRETO} text-[#B23B3B]!`} onClick={aoFechar}>Sair sem salvar</button>
                    <button type="button" autoFocus className={FAZER_TOQUE} onClick={aoFicar}>Continuar desenhando</button>
                  </div>
                ) : (
                  <>
                    {antes?.tinhaPlanta && <span className="order-last mr-auto"><ConfirmarAqui rotulo="Tirar o mapa da sala" pergunta="Quem compra volta a ver só o mapa de cada setor. Os lugares e os ingressos ficam" sim="Tirar" ocupado={salvando} onSim={() => void tirarMapa()} className={DISCRETO} /></span>}
                    {saindo.length > 0 && !vazia && <p role="status" className="w-full min-w-0 text-[0.75rem] text-[#8A5A00] [overflow-wrap:anywhere]">{saindo.map(s => s.nome).join(", ")} {saindo.length > 1 ? "saem" : "sai"} da sala ao salvar e {saindo.length > 1 ? "ficam arquivados" : "fica arquivado"}</p>}
                    {!vazia && <button type="button" className={`${FAZER_TOQUE} min-h-11 w-full`} disabled={salvando || vendidosFora > 0} onClick={() => void gravar()}>{salvando ? "Salvando…" : `Salvar a sala com ${plural(total, "lugar", "lugares")}`}</button>}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {fantasma && !previa && <span aria-hidden="true" className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-white px-3 py-2 shadow-[0_8px_24px_rgba(40,37,37,.18)]" style={{ left: fantasma.x, top: fantasma.y }}><MiniDaPeca peca={fantasma.peca} /></span>}
    </section>
  );
}

/** A sala vazia: salas prontas em miniatura, ou as peças da bandeja logo abaixo. */
function SalasProntas({ aoEscolher }: { aoEscolher: (frase: string) => void }) {
  return (
    <div className="painel-entra absolute inset-0 flex flex-col items-center justify-center gap-3 overflow-y-auto p-3 sm:p-6">
      <p className="text-center text-[0.875rem] text-[#282525]">Comece por uma sala pronta ou puxe uma peça aqui de baixo</p>
      <div className="grid w-full max-w-2xl grid-cols-2 gap-2 @2xl:grid-cols-4">
        {COMECOS.map(c => (
          <button key={c.nome} type="button" onClick={() => aoEscolher(c.frase)} className={`flex min-w-0 flex-col items-center gap-1.5 ${FOLHA} p-2.5 text-center text-[0.8125rem] text-[#282525] transition hover:-translate-y-0.5 hover:ring-black/25 motion-reduce:hover:translate-y-0 @2xl:p-3 ${FOCO}`}>
            <MiniDaSala desenho={c.desenho} className="h-10 w-full flex-none @2xl:h-20" />
            <span className="min-w-0">{c.nome}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A planta de verdade por baixo do desenho: escolher, pôr no lugar e deixar mais clara. */
function PlantaDeFundo({ organizationId, d, biblioteca, movendo, aoAbrir, aoEscolher, aoMover, aoMudar, aoFechar }: {
  organizationId: string; d: Desenho; biblioteca: boolean; movendo: boolean; aoAbrir: (v: boolean) => void; aoEscolher: (url: string) => void; aoMover: (v: boolean) => void; aoMudar: (d: Desenho) => void; aoFechar: () => void;
}) {
  const f = d.fundo;
  return (
    <section aria-label="Planta de fundo" className="painel-entra space-y-3">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 pt-1.5 text-[0.9375rem] text-[#282525]">Planta de fundo</p>
        <FecharNoCanto aoFechar={aoFechar} />
      </div>
      {!f && <p className="text-[0.8125rem] leading-relaxed text-black/60">Suba a planta da sala, em PDF ou imagem, e desenhe em cima dela. Quem compra também a vê, bem clara, para se situar</p>}
      {biblioteca && <BibliotecaDeImagens organizationId={organizationId} aceitaPdf aoEscolher={url => { aoAbrir(false); aoEscolher(url); }} onClose={() => (f ? aoAbrir(false) : aoFechar())} />}
      {f && !biblioteca && (
        <>
          <Passo largo rotulo="Tamanho" menos="Diminuir a planta" mais="Aumentar a planta" aoMenos={() => aoMudar(escalarFundoDoDesenho(d, 0.95))} aoMais={() => aoMudar(escalarFundoDoDesenho(d, 1.05))}>{Math.round(f.largura)} lugares</Passo>
          <Passo largo rotulo="Força" menos="Planta mais clara" mais="Planta mais forte" semMenos={f.opacidade <= 10} semMais={f.opacidade >= 100} aoMenos={() => aoMudar(opacidadeDoFundoDoDesenho(d, f.opacidade - 10))} aoMais={() => aoMudar(opacidadeDoFundoDoDesenho(d, f.opacidade + 10))}>{f.opacidade}%</Passo>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={movendo} onClick={() => aoMover(!movendo)} className={`${OPCAO} ${movendo ? "ring-2! ring-[#7259B5]!" : ""}`}>{movendo ? "Arraste a planta no mapa" : "Mudar de lugar"}</button>
            <button type="button" onClick={() => aoAbrir(true)} className={OPCAO}>Trocar</button>
            <button type="button" onClick={() => { aoMover(false); aoMudar(comFundoNoDesenho(d, null)); aoFechar(); }} className={OPCAO}>Tirar</button>
          </div>
        </>
      )}
    </section>
  );
}

function textoDoErro(e: ErroDoDesenho): string {
  return e in ERRO_DO_DESENHO_EM_TEXTO ? ERRO_DO_DESENHO_EM_TEXTO[e as keyof typeof ERRO_DO_DESENHO_EM_TEXTO] : ERRO_DO_LAYOUT_EM_TEXTO[e as keyof typeof ERRO_DO_LAYOUT_EM_TEXTO];
}

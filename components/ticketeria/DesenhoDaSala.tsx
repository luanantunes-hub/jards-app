"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ImageIcon, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Json } from "@/lib/supabase/types";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { desfazer, podeDesfazer, podeRefazer, refazer, registrar, versoesNovas, type Versoes } from "@/lib/ticketeria/desfazer-refazer";
import {
  ERRO_DO_DESENHO_EM_TEXTO, acrescentarModelo, acrescentarSetorDeFileiras, ajustarPista, atribuirSetor, comCoresCompletas, comCorDoSetor, comFundoNoDesenho, comPalcoDoDesenho, conferirDesenho, desenhoDaPlanta, desenhoVazio,
  distribuirPorSetor, escalarFundoDoDesenho, fundoNovoDoDesenho, lugaresPorSetor, maisUmaPista, opacidadeDoFundoDoDesenho, plantaDoDesenho, posicionarFundoDoDesenho, posicionarPista, resolverConflitos, tirarPista, trocarIdDoSetor,
  type DesenhoDaSala, type ErroDoDesenho,
} from "@/lib/ticketeria/desenho-da-sala";
import { lerMapa, mensagemDoErroDoMapa, paraSalvar, type FileiraDoMapa } from "@/lib/ticketeria/mapa";
import { comEstadosDoMapa, lerLayout, type Layout } from "@/lib/ticketeria/mapa-layout";
import { ERRO_DO_LAYOUT_EM_TEXTO, comAngulo, empurrarVizinhos, moverBloco } from "@/lib/ticketeria/mapa-layout-editor";
import { CORES_DOS_SETORES, caminhoDoFundoPelaUrl, completarPlanta, detalheDaArea, lerPlanta, urlDoFundo, type AreaNoDesenho, type SetorDesenhado, type SetorEmPe } from "@/lib/ticketeria/mapa-sala";
import type { SalaDoEspaco } from "@/lib/ticketeria/salas";
import { MapaPorLayout } from "@/components/ticketeria/MapaPorLayout";
import { EditorDoLayout, type EdicaoDaSala } from "@/components/ticketeria/EditorDoLayout";
import { BibliotecaDeImagens } from "@/components/ticketeria/BibliotecaDeImagens";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { DuvidaDoChat } from "@/components/ticketeria/DuvidaDoChat";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { perguntarATela, useReescrita } from "@/components/ticketeria/useReescrita";
import { fecharTeto } from "@/components/ticketeria/TetoDaIA";
import { limparFrase } from "@/lib/ticketeria/chat-de-tela";
import { EXEMPLOS_DE_SALA, comandoDoDesenho, desenharPartes, idDeRascunho, lerDescricaoDaSala, tirarDoDesenho } from "@/lib/ticketeria/descrever-sala";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { lerSetor, mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";

// O desenho da sala, aberto dentro do próprio espaço. A pessoa DESCREVE a sala e ela aparece desenhada (lib/ticketeria/descrever-sala.ts); depois ajusta no desenho. A sala se desenha de uma vez (blocos, mesas, camarotes, pistas e a planta de fundo) e cada bloco é ATRIBUÍDO a um setor, em vez de cada setor ter o seu desenho.
// As contas estão em lib/ticketeria/desenho-da-sala.ts; o desenho é o MapaPorLayout e os controles de bloco são os do EditorDoLayout. Salvar distribui o desenho entre os setores e grava a planta,
// tudo numa transação só (fn_ticketeria_salvar_desenho_da_sala).

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const BOTAO = `inline-flex h-8 items-center justify-center rounded-xl border border-black/[.12] bg-white px-3 text-[0.75rem] text-[#282525] transition hover:bg-black/[.04] disabled:cursor-not-allowed disabled:opacity-40 ${FOCO}`;
const BOTAO_PASSO = `flex h-7 w-7 items-center justify-center rounded-lg border border-black/[.12] bg-white text-black/60 transition hover:bg-black/[.05] disabled:cursor-not-allowed disabled:opacity-35 ${FOCO}`;
const CARTAO = { borderColor: "rgba(13,13,13,.08)" } as const;

/** `novo`: ainda em rascunho, criado só quando a sala é salva. `aMao`: a pessoa pediu este setor pelo nome (não veio de uma descrição). */
type SetorCarregado = { id: string; nome: string; numerado: boolean; lugares: number; layout: Layout | null; novo?: true; aMao?: true };
/** O que a página pede ao desenho aberto: desenhar uma frase dita no chat. */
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
  const [setores, setSetores] = useState<SetorCarregado[] | null>(null);
  const [versoes, setVersoes] = useState<Versoes<DesenhoDaSala> | null>(null);
  const [foraDoDesenho, setForaDoDesenho] = useState<string[]>([]);
  const [tinhaPlanta, setTinhaPlanta] = useState(false);
  const [escolhido, setEscolhido] = useState<string | null>(null); // o id do bloco escolhido, ou "area:<setor>"
  const [biblioteca, setBiblioteca] = useState(false);
  const [criandoSetor, setCriandoSetor] = useState<{ nome: string; lugares: string; blocos: string[] } | null>(null);
  const [ajustandoFundo, setAjustandoFundo] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [frase, setFrase] = useState("");
  const [desenhando, setDesenhando] = useState(false);
  const [feito, setFeito] = useState<{ texto: string; avisos: string[] } | null>(null);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const comecou = useRef(comecar ?? null);
  const mapas = useRef<Map<string, FileiraDoMapa[]>>(new Map());

  /** Os setores da sala e, dos numerados, o mapa de hoje (para guardar bloqueios e tipos de lugar ao salvar). */
  const lerSetores = useCallback(async (): Promise<SetorCarregado[] | null> => {
    const ticketeria = clienteDaTicketeria(createClient());
    const { data, error } = await ticketeria.from("ticketeria_setores").select("id, nome, layout, numerado, lugares").eq("sala_id", sala.id).eq("arquivado", false).order("ordem").order("nome");
    if (error) return null;
    const lista = (data ?? []).map(s => ({ id: s.id, nome: s.nome, numerado: s.numerado, lugares: s.lugares, layout: lerLayout(s.layout) }));
    await Promise.all(lista.filter(s => s.numerado).map(async s => {
      const { data: mapa } = await ticketeria.rpc("fn_ticketeria_mapa_do_setor", { p_setor: s.id });
      mapas.current.set(s.id, lerMapa(mapa));
    }));
    return lista;
  }, [sala.id]);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const lista = await lerSetores();
      const { data: linha } = await clienteDaTicketeria(createClient()).from("ticketeria_salas").select("planta").eq("id", sala.id).maybeSingle();
      if (!ativo) return;
      if (!lista) { setErro("Não foi possível carregar a sala. Feche e abra de novo."); setSetores([]); return; }
      const desenhados: SetorDesenhado[] = lista.filter(s => s.numerado && s.layout).map(s => ({ id: s.id, nome: s.nome, layout: s.layout as Layout }));
      const emPe: SetorEmPe[] = lista.filter(s => !s.numerado && s.lugares >= 1).map(s => ({ id: s.id, nome: s.nome, capacidade: s.lugares }));
      const guardada = lerPlanta(linha?.planta);
      let d = desenhoVazio();
      if (desenhados.length + emPe.length > 0) d = desenhoDaPlanta(completarPlanta(guardada, desenhados, emPe), desenhados, emPe);
      const fora: string[] = [];
      for (const s of lista.filter(x => x.numerado && !x.layout)) {
        const antes = d;
        d = acrescentarSetorDeFileiras(d, s.id, mapas.current.get(s.id) ?? []);
        if (d === antes) fora.push(s.nome);
      }
      d = comPalcoDoDesenho(comCoresCompletas(d, lista));
      // Aberta com uma descrição ("Teatro", ou a frase do chat): o desenho dela já entra, em cima do que havia, com Desfazer.
      const pedido = comecou.current ? lerDescricaoDaSala(comecou.current) : null;
      const inicio = pedido?.tipo === "desenhar" ? desenharPartes(d, pedido, lista) : null;
      const comNovos = inicio ? [...lista, ...inicio.novos.map(s => ({ ...s, layout: null }))] : lista;
      setSetores(comNovos);
      setForaDoDesenho(fora);
      setTinhaPlanta(!!guardada);
      setVersoes(inicio ? registrar(versoesNovas(d), comCoresCompletas(inicio.desenho, comNovos), Date.now()) : versoesNovas(d));
      if (inicio) setFeito({ texto: inicio.feito, avisos: inicio.avisos });
    })();
    return () => { ativo = false; };
  }, [lerSetores, sala.id]);

  const d = versoes?.atual ?? null;
  const sujo = versoes ? podeDesfazer(versoes) : false;
  useEffect(() => { aoSujar(sujo); return () => aoSujar(false); }, [sujo, aoSujar]);
  const setoresDaSala = useMemo(() => (setores ?? []).map(s => ({ id: s.id, nome: s.nome })), [setores]);
  const nomes = useMemo(() => new Map(setoresDaSala.map(s => [s.id, s.nome])), [setoresDaSala]);
  const emPe = useMemo(() => (setores ?? []).filter(s => !s.numerado && s.lugares >= 1), [setores]);
  const erros: ErroDoDesenho[] = d && setores ? conferirDesenho(d, setoresDaSala) : [];
  const lugares = useMemo(() => (d ? lugaresPorSetor(d) : new Map<string, number>()), [d]);

  function mudar(novo: DesenhoDaSala, agrupar = false) {
    const agora = Date.now();
    const final = comPalcoDoDesenho(agrupar ? novo : resolverConflitos(novo));
    setVersoes(v => (v ? registrar(v, final, agora, agrupar) : v));
  }

  async function gravar(tirar = false) {
    if (!d || !setores) return;
    const ticketeria = clienteDaTicketeria(createClient());
    setErro(null);
    if (tirar) {
      setSalvando(true);
      const { error } = await ticketeria.from("ticketeria_salas").update({ planta: null }).eq("id", sala.id);
      setSalvando(false);
      if (error) { setErro("Não foi possível tirar o mapa da sala."); return; }
      aoSalvar();
      return;
    }
    if (erros.length > 0) { setErro(textoDoErro(erros[0])); return; }
    const semLugar = setores.find(s => s.aMao && s.numerado && !d.blocos.some(b => b.setor === s.id));
    if (semLugar) { setErro(`O setor ${semLugar.nome} ainda não tem lugares no desenho. Dê a ele um bloco ou tire-o da lista.`); return; }
    setSalvando(true);
    // Primeiro nascem os setores que só existiam no rascunho; o desenho passa a apontar para eles.
    let desenho = d, lista = setores;
    for (const s of setores.filter(x => x.novo && (d.blocos.some(b => b.setor === x.id) || d.areas.some(a => a.setor === x.id) || (x.aMao && !x.numerado)))) {
      const { data, error } = await ticketeria.from("ticketeria_setores").insert({ organization_id: organizationId, local_id: localId, sala_id: sala.id, nome: s.nome, lugares: s.numerado ? lugares.get(s.id) ?? s.lugares : s.lugares, ordem: lista.indexOf(lista.find(x => x.nome === s.nome)!) }).select("id").single();
      if (error || !data) { setSetores(lista); if (desenho !== d) setVersoes(versoesNovas(desenho)); setSalvando(false); setErro(`O setor ${s.nome} não foi criado: ${mensagemDoErroDoEvento(error ?? {})}`); return; }
      desenho = trocarIdDoSetor(desenho, s.id, data.id);
      lista = lista.map(x => (x.id === s.id ? { id: data.id, nome: s.nome, numerado: s.numerado, lugares: s.lugares, layout: null } : x));
    }
    if (desenho !== d) { setSetores(lista); setVersoes(versoesNovas(desenho)); }
    const partes = distribuirPorSetor(desenho).map(p => ({ setor: p.setor, corredor: true, layout: p.layout, fileiras: paraSalvar(comEstadosDoMapa(p.fileiras, mapas.current.get(p.setor) ?? [])) }));
    const { error } = await ticketeria.rpc("fn_ticketeria_salvar_desenho_da_sala", { p_sala: sala.id, p_setores: partes as unknown as Json, p_planta: plantaDoDesenho(desenho) as unknown as Json });
    setSalvando(false);
    if (error) { setErro(mensagemDoErroDoMapa(error)); return; }
    aoSalvar();
  }

  // ── Descrever a sala ──
  // A IA demora um pouco: ao voltar, a frase entra no desenho como ele está agora, não como estava quando a pessoa escreveu.
  const agora = useRef({ d, setores, versoes });
  useEffect(() => { agora.current = { d, setores, versoes }; }, [d, setores, versoes]);
  /** Lê a frase e desenha. Falso: não é sobre o desenho. */
  function desenhar(texto: string): boolean {
    const { d, setores, versoes } = agora.current;
    if (!d || !setores) return false;
    const comando = comandoDoDesenho(texto);
    if (comando === "desfazer" && versoes) { setVersoes(desfazer(versoes)); setFeito(null); return true; }
    if (comando === "salvar") { void gravar(); return true; }
    const pedido = lerDescricaoDaSala(texto);
    if (!pedido) return false;
    if (pedido.tipo !== "desenhar") {
      const novo = tirarDoDesenho(d, pedido);
      if (novo === d) setFeito({ texto: "Não há nada assim no desenho", avisos: [] });
      else { mudar(novo); setFeito({ texto: pedido.tipo === "limpar" ? "Sala vazia" : "Tirado do desenho", avisos: [] }); setEscolhido(null); }
      return true;
    }
    // Só contam os setores que já existem ou que ainda estão no desenho (um rascunho desfeito não segura o nome).
    const usados = new Set([...d.blocos.map(b => b.setor), ...d.areas.map(a => a.setor)]);
    const vivos = setores.filter(s => !s.novo || s.aMao || usados.has(s.id));
    const r = desenharPartes(d, pedido, vivos);
    const todos = [...vivos, ...r.novos.map(s => ({ ...s, layout: null }))];
    setSetores(todos);
    mudar(comCoresCompletas(r.desenho, todos));
    setEscolhido(null);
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
    if (desenhar(t)) { setFrase(""); return; }
    if (!lojaId) { setDuvida({ frase: t, pergunta: "Diga quantas fileiras, mesas ou camarotes e quantos lugares em cada. Por exemplo:", opcoes: EXEMPLOS_DE_SALA.slice(0, 3).map(x => ({ rotulo: x, frase: x })) }); return; }
    setDesenhando(true);
    // Salvar nunca sai da IA: só o que é desenho.
    const r = await reescrever(t, { nomes: setores?.map(s => s.nome) ?? [], tentar: async c => (lerDescricaoDaSala(c) ? desenhar(c) : false) });
    setDesenhando(false);
    if (r.conversar) setDuvida({ frase: t, pergunta: "Aqui eu desenho a sala. Diga quantas fileiras, mesas ou camarotes e quantos lugares em cada. Por exemplo:", opcoes: EXEMPLOS_DE_SALA.slice(0, 3).map(x => ({ rotulo: x, frase: x })) });
    else setFrase("");
  }
  useImperativeHandle(ref, () => ({ descrever: texto => { void descrever(texto); } }));

  function criarSetor() {
    if (!d || !setores || !criandoSetor) return;
    const leitura = lerSetor({ nome: criandoSetor.nome, lugares: criandoSetor.lugares.replace(/[.\s]/g, "") || "1" });
    if (!leitura.ok) { setErro(leitura.erro); return; }
    if (setores.some(s => limparFrase(s.nome) === limparFrase(leitura.valor.nome))) { setErro(`Já existe um setor chamado ${leitura.valor.nome} nesta sala.`); return; }
    const emPeNovo = criandoSetor.lugares.trim() !== "";
    const novo: SetorCarregado = { id: idDeRascunho(leitura.valor.nome, setores.map(s => s.id)), nome: leitura.valor.nome, numerado: !emPeNovo, lugares: leitura.valor.lugares, layout: null, novo: true, aMao: true };
    const todos = [...setores, novo];
    setErro(null);
    setSetores(todos);
    let desenho = comCoresCompletas(d, todos);
    if (criandoSetor.blocos.length) desenho = atribuirSetor(desenho, criandoSetor.blocos, novo.id);
    else if (emPeNovo) { desenho = maisUmaPista(desenho, novo.id, novo.lugares); setEscolhido(`area:${novo.id}`); }
    mudar(desenho);
    setCriandoSetor(null);
  }

  async function escolherFundo(url: string) {
    if (!d) return;
    const caminho = caminhoDoFundoPelaUrl(url);
    const medidas = caminho ? await medirImagem(url) : null;
    if (!caminho || !medidas) { setErro("Não foi possível usar essa imagem como planta. Escolha outra."); return; }
    setErro(null);
    mudar(comFundoNoDesenho(d, fundoNovoDoDesenho(caminho, medidas.largura, medidas.altura, d)));
    setAjustandoFundo(true);
  }

  const cores = useMemo(() => new Map(Object.entries(d?.cores ?? {})), [d]);
  const areas: AreaNoDesenho[] = useMemo(() => (d ? d.areas.flatMap(a => { const pe = emPe.find(x => x.id === a.setor); return pe ? [{ setor: a.setor, nome: pe.nome, detalhe: detalheDaArea(pe.lugares), cor: d.cores[a.setor] ?? CORES_DOS_SETORES[0], x: a.x, y: a.y, largura: a.largura, altura: a.altura }] : []; }) : []), [d, emPe]);
  const rotulos = useMemo(() => new Map([...nomes].filter(([id]) => d?.blocos.some(b => b.setor === id))), [nomes, d]);

  const edicao: EdicaoDaSala | undefined = d && setores ? {
    setores: setores.map(s => ({ id: s.id, nome: s.nome, cor: d.cores[s.id] ?? CORES_DOS_SETORES[0] })),
    onAtribuir: (blocos, setor) => mudar(atribuirSetor(d, blocos, setor)),
    onNovoSetor: () => setCriandoSetor({ nome: "", lugares: "", blocos: escolhido && d.blocos.some(b => b.id === escolhido) ? [escolhido] : [] }),
    onModelo: modelo => { const novo = acrescentarModelo(d, modelo); mudar(novo); setEscolhido(novo.blocos[d.blocos.length]?.id ?? null); },
  } : undefined;

  const setorDaPista = escolhido?.startsWith("area:") ? escolhido.slice(5) : null;
  const passoDaPista = (dx: number, dy: number) => { if (d && setorDaPista) { const a = d.areas.find(x => x.setor === setorDaPista); if (a) mudar(posicionarPista(d, setorDaPista, a.x + dx, a.y + dy)); } };

  const visiveis = d && setores ? setores.filter(s => !s.novo || s.aMao || d.blocos.some(b => b.setor === s.id) || d.areas.some(a => a.setor === s.id)) : [];
  const vazia = !d || d.blocos.length + d.areas.length === 0;
  const total = [...lugares.values()].reduce((a, b) => a + b, 0) + (d ? d.areas.reduce((soma, a) => soma + (setores?.find(s => s.id === a.setor)?.lugares ?? 0), 0) : 0);

  return (
    <NaPagina titulo="Mapa de lugares" etiqueta={onde} aoFechar={aoFechar} ocupado={salvando}
      pe={perguntandoSaida ? (
        <div role="alertdialog" aria-label="Sair sem salvar o desenho?" className="painel-entra flex w-full flex-wrap items-center justify-end gap-2">
          <p className="mr-auto text-[0.8125rem] text-[#282525]">O desenho ainda não foi salvo</p>
          <button type="button" className="min-h-10 rounded-xl px-3 py-2 text-[0.8125rem] text-[#B23B3B] transition hover:bg-[#B23B3B]/[.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]" onClick={aoFechar}>Sair sem salvar</button>
          <button type="button" autoFocus className={FAZER} onClick={aoFicar}>Continuar desenhando</button>
        </div>
      ) : (
        <>
          {tinhaPlanta && <span className="mr-auto"><ConfirmarAqui rotulo="Tirar o mapa da sala" pergunta="Quem compra volta a ver só o mapa de cada setor. Os lugares e os ingressos ficam" sim="Tirar" ocupado={salvando} onSim={() => void gravar(true)} className={DESISTIR} /></span>}
          <button type="button" className={FAZER} disabled={salvando || vazia} onClick={() => void gravar()}>{salvando ? "Salvando…" : total > 0 ? `Salvar a sala com ${total.toLocaleString("pt-BR")} lugares` : "Salvar a sala"}</button>
        </>
      )}>
      <div className="@container">
        {setores === null && <p role="status" className="text-[0.8125rem] text-black/55">Lendo a sala…</p>}
        {d && versoes && setores && (
          <div className="space-y-4">
          <form onSubmit={e => { e.preventDefault(); void descrever(frase); }} className="space-y-2">
            <label htmlFor="descrever-sala" className="block text-[0.8125rem] text-black/60">Descreva a sala e ela aparece desenhada</label>
            <div className="flex items-center gap-2">
              <input id="descrever-sala" value={frase} onChange={e => setFrase(e.target.value)} disabled={desenhando || salvando} maxLength={300} autoComplete="off" placeholder="10 fileiras de 20 com corredor e 8 mesas de 6 na frente" className="h-11 min-w-0 flex-1 rounded-xl border border-black/[.12] bg-white px-3 text-[0.875rem] text-[#282525] outline-none transition placeholder:text-black/30 focus:border-[#7259B5]/40 focus:ring-2 focus:ring-[#7259B5]/10 disabled:opacity-60" />
              <button type="submit" disabled={!frase.trim() || desenhando || salvando} className={`h-11 flex-none ${FAZER}`}>{desenhando ? "Lendo…" : "Desenhar"}</button>
            </div>
            {vazia && !feito && <div className="flex flex-wrap gap-1.5">{EXEMPLOS_DE_SALA.map(x => <button key={x} type="button" disabled={desenhando} onClick={() => void descrever(x)} className={`min-h-8 rounded-full border border-black/[.12] bg-white px-3 py-1 text-left text-[0.75rem] leading-tight text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] ${FOCO}`}>{x}</button>)}</div>}
            {feito && (
              <div role="status" className="painel-entra text-[0.75rem]">
                <p className="flex flex-wrap items-center gap-1 text-[#5B4596]"><span className="min-w-0 [overflow-wrap:anywhere]">{feito.texto || "Nada mudou"}</span>{podeDesfazer(versoes) && <button type="button" onClick={() => { setVersoes(desfazer(versoes)); setFeito(null); }} className={`h-7 rounded-full px-2 text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525] ${FOCO}`}>Desfazer</button>}</p>
                {feito.avisos.map(a => <p key={a} className="text-[#8A5A00]">{a}</p>)}
              </div>
            )}
          </form>
          {duvida && <DuvidaDoChat duvida={duvida} aoFechar={() => setDuvida(null)} aoResponder={t => void descrever(t)} />}
          {erro && <Aviso texto={erro} />}
          <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1.35fr)_minmax(20rem,1fr)] @4xl:items-start">
            <div className="sticky top-0 z-10 max-h-[45vh] min-w-0 overflow-auto rounded-xl border bg-white px-3 py-4 @4xl:top-4 @4xl:max-h-[80vh] @4xl:px-4 @4xl:py-5" style={CARTAO}>
              {d.blocos.length === 0 && d.areas.length === 0 ? (
                <p className="py-10 text-center text-[0.8125rem] text-black/50">A sala está vazia. Descreva-a acima ou acrescente um modelo.</p>
              ) : (
                <MapaPorLayout layout={d} modo="produtor" rotuloDoMapa="Desenho da sala" cores={cores} rotulos={rotulos} areas={areas}
                  fundo={d.fundo ? { ...d.fundo, url: urlDoFundo(d.fundo.caminho, urlDoSupabase()) } : undefined}
                  desenho={{
                    blocoEscolhido: escolhido, onEscolher: setEscolhido,
                    onMover: (id, x, y) => mudar({ ...d, ...moverBloco(d, id, x, y) } as DesenhoDaSala, true),
                    onGirar: (id, angulo, fim) => { const girado = comAngulo(d, id, angulo); mudar({ ...d, ...(fim ? empurrarVizinhos(girado, id) : girado) } as DesenhoDaSala, true); },
                    onMoverArea: (setor, x, y) => mudar(posicionarPista(d, setor, x, y), true),
                    fundoAtivo: ajustandoFundo && !!d.fundo, onMoverFundo: (x, y) => mudar(posicionarFundoDoDesenho(d, x, y), true),
                  }} />
              )}
            </div>
            <div className="min-w-0 space-y-4">
            <EditorDoLayout layout={d} onLayout={(l, agrupar) => { if (l) mudar({ ...d, ...l } as DesenhoDaSala, agrupar); }} blocoEscolhido={escolhido} onEscolherBloco={setEscolhido} sala={edicao}
              historico={{ podeDesfazer: podeDesfazer(versoes), podeRefazer: podeRefazer(versoes), onDesfazer: () => setVersoes(desfazer(versoes)), onRefazer: () => setVersoes(refazer(versoes)) }} />

            <div className="space-y-2 rounded-xl border bg-white px-4 py-3" style={CARTAO}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[0.8125rem] text-[#282525]">Setores</span>
                <button type="button" className={BOTAO} aria-expanded={criandoSetor !== null} onClick={() => setCriandoSetor(c => (c ? null : { nome: "", lugares: "", blocos: [] }))}><Plus size={14} aria-hidden="true" className="mr-1" />Novo setor</button>
              </div>
              {criandoSetor && (
                <div className="painel-entra rounded-xl bg-[#FBFAFD] p-3 ring-1 ring-[#7259B5]/25">
                  <FraseComLacunas className="text-[0.9375rem]" aoMudar={(chave, v) => setCriandoSetor(c => (c ? { ...c, [chave]: v } : c))} partes={[
                    "O setor ", { chave: "nome", rotulo: "Nome do setor", valor: criandoSetor.nome, opcoes: ["Plateia", "Balcão", "Pista", "Camarotes"].filter(x => !setores.some(s => s.nome === x)).map(x => ({ value: x, label: x })), vazio: "nome", campo: { tipo: "texto", exemplo: "Plateia", max: 120 } },
                    ...(criandoSetor.blocos.length ? [" fica com o bloco escolhido"] : [" é ", { chave: "lugares", rotulo: "Quantas pessoas em pé", valor: criandoSetor.lugares, opcoes: criandoSetor.lugares ? [{ value: "", label: "com lugares, dos blocos do desenho" }] : [], vazio: "com lugares, dos blocos do desenho", opcional: true as const, campo: { tipo: "numero" as const, exemplo: "Em pé, para quantas pessoas?", max: 7, depois: " pessoas em pé" } }]),
                  ]} />
                  <div className="mt-2 flex justify-end gap-2">
                    <button type="button" className={DESISTIR} onClick={() => setCriandoSetor(null)}>Desistir</button>
                    <button type="button" className={FAZER} disabled={!criandoSetor.nome.trim()} onClick={criarSetor}>Pôr na sala</button>
                  </div>
                </div>
              )}
              {visiveis.length === 0 && !criandoSetor && <p className="text-[0.75rem] text-black/50">Esta sala ainda não tem setores. Crie o primeiro (Plateia, Balcão, Pista...).</p>}
              <ul className="space-y-2" aria-label="Setores da sala">
                {visiveis.map(s => {
                  const pista = d.areas.find(a => a.setor === s.id);
                  const comLugares = lugares.get(s.id) ?? 0;
                  return (
                    <li key={s.id} className={`rounded-xl border px-3.5 py-3 ${setorDaPista === s.id ? "border-[#6450D2]" : ""}`} style={setorDaPista === s.id ? undefined : CARTAO}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="min-w-0 text-[0.8125rem] text-[#282525]">
                          <span aria-hidden="true" className="mr-2 inline-block h-3 w-3 rounded-md align-middle" style={{ background: d.cores[s.id] ?? CORES_DOS_SETORES[0] }} />
                          {s.nome}
                          <span className="ml-2 text-[0.6875rem] text-black/45">{s.novo ? "novo · " : ""}{comLugares > 0 ? `${comLugares} lugares` : pista ? `pista · ${s.lugares} pessoas` : !s.numerado ? `em pé · ${s.lugares} pessoas` : "sem blocos"}</span>
                        </span>
                        <div role="radiogroup" aria-label={`Cor de ${s.nome}`} className="flex items-center gap-1.5">
                          {CORES_DOS_SETORES.map(cor => (
                            <button key={cor} type="button" role="radio" aria-checked={d.cores[s.id] === cor} aria-label={`Cor ${cor}`} onClick={() => mudar(comCorDoSetor(d, s.id, cor))}
                              className={`h-5 w-5 rounded-full border-2 transition ${FOCO} ${d.cores[s.id] === cor ? "border-[#282525]" : "border-white shadow-[0_0_0_1px_rgba(0,0,0,.15)]"}`} style={{ background: cor }} />
                          ))}
                        </div>
                      </div>
                      {s.aMao && comLugares === 0 && !pista && <button type="button" className="mt-2 text-[0.75rem] text-black/55 underline underline-offset-2 hover:text-black/75" onClick={() => setSetores(l => (l ?? []).filter(x => x.id !== s.id))}>Tirar da lista</button>}
                      {!s.numerado && comLugares === 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-2.5" style={{ borderColor: "rgba(13,13,13,.06)" }}>
                          {!pista ? (
                            <button type="button" className={BOTAO} onClick={() => { mudar(maisUmaPista(d, s.id, s.lugares)); setEscolhido(`area:${s.id}`); }}>Pôr na sala como pista</button>
                          ) : (
                            <>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[0.75rem] text-black/55">Largura</span>
                                <button type="button" className={BOTAO_PASSO} aria-label={`Menos largura em ${s.nome}`} onClick={() => mudar(ajustarPista(d, s.id, -2, 0))}>−</button>
                                <span className="min-w-8 text-center text-[0.8125rem] tabular-nums text-[#282525]" aria-live="polite">{pista.largura}</span>
                                <button type="button" className={BOTAO_PASSO} aria-label={`Mais largura em ${s.nome}`} onClick={() => mudar(ajustarPista(d, s.id, 2, 0))}>+</button>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-[0.75rem] text-black/55">Altura</span>
                                <button type="button" className={BOTAO_PASSO} aria-label={`Menos altura em ${s.nome}`} onClick={() => mudar(ajustarPista(d, s.id, 0, -1))}>−</button>
                                <span className="min-w-8 text-center text-[0.8125rem] tabular-nums text-[#282525]" aria-live="polite">{pista.altura}</span>
                                <button type="button" className={BOTAO_PASSO} aria-label={`Mais altura em ${s.nome}`} onClick={() => mudar(ajustarPista(d, s.id, 0, 1))}>+</button>
                              </div>
                              <button type="button" className="text-[0.75rem] text-[#B23B3B] underline underline-offset-2 hover:text-[#8f2e2e]" onClick={() => { mudar(tirarPista(d, s.id)); if (setorDaPista === s.id) setEscolhido(null); }}>Tirar da sala</button>
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
              {setorDaPista && (
                <div className="flex items-center justify-between gap-3 border-t pt-2.5" style={{ borderColor: "rgba(13,13,13,.06)" }}>
                  <span className="text-[0.8125rem] text-black/65">Mover {nomes.get(setorDaPista)}</span>
                  <div className="flex items-center gap-1.5">
                    <button type="button" className={BOTAO_PASSO} aria-label="Mover a pista para a esquerda" onClick={() => passoDaPista(-1, 0)}><ArrowLeft size={14} aria-hidden="true" /></button>
                    <button type="button" className={BOTAO_PASSO} aria-label="Mover a pista para cima" onClick={() => passoDaPista(0, -1)}><ArrowUp size={14} aria-hidden="true" /></button>
                    <button type="button" className={BOTAO_PASSO} aria-label="Mover a pista para baixo" onClick={() => passoDaPista(0, 1)}><ArrowDown size={14} aria-hidden="true" /></button>
                    <button type="button" className={BOTAO_PASSO} aria-label="Mover a pista para a direita" onClick={() => passoDaPista(1, 0)}><ArrowRight size={14} aria-hidden="true" /></button>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-3 rounded-xl border bg-white px-4 py-3" style={CARTAO}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[0.8125rem] text-[#282525]">Planta de fundo</span>
                <button type="button" className={BOTAO} aria-expanded={biblioteca} onClick={() => setBiblioteca(b => !b)}><ImageIcon size={14} aria-hidden="true" className="mr-1.5" />{d.fundo ? "Trocar a planta" : "Escolher a planta"}</button>
              </div>
              {biblioteca && <BibliotecaDeImagens organizationId={organizationId} aceitaPdf aoEscolher={url => void escolherFundo(url)} onClose={() => setBiblioteca(false)} />}
              {!d.fundo && <p className="text-[0.75rem] leading-relaxed text-black/50">Suba a planta da sala (um PDF ou uma imagem) para desenhar em cima dela. Ela só ajuda você e quem compra a se situar: não muda nenhum lugar.</p>}
              {d.fundo && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[0.8125rem] text-black/65">Arrastar a planta no desenho</span>
                    <button type="button" role="switch" aria-checked={ajustandoFundo} aria-label="Arrastar a planta no desenho" onClick={() => setAjustandoFundo(v => !v)} className={`relative h-6 w-11 shrink-0 rounded-full transition ${FOCO} ${ajustandoFundo ? "bg-[#6450D2]" : "bg-black/20"}`}>
                      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${ajustandoFundo ? "left-[1.375rem]" : "left-0.5"}`} />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[0.8125rem] text-black/65">Tamanho</span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" className={BOTAO_PASSO} aria-label="Diminuir a planta" onClick={() => mudar(escalarFundoDoDesenho(d, 0.9))}>−</button>
                      <span className="min-w-[4.5rem] text-center text-[0.8125rem] tabular-nums text-[#282525]" aria-live="polite">{Math.round(d.fundo.largura)} lugares</span>
                      <button type="button" className={BOTAO_PASSO} aria-label="Aumentar a planta" onClick={() => mudar(escalarFundoDoDesenho(d, 1.1))}>+</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[0.8125rem] text-black/65">Transparência</span>
                    <div className="flex items-center gap-1.5">
                      <button type="button" className={BOTAO_PASSO} aria-label="Planta mais transparente" disabled={d.fundo.opacidade <= 10} onClick={() => mudar(opacidadeDoFundoDoDesenho(d, d.fundo!.opacidade - 10))}>−</button>
                      <span className="min-w-[4.5rem] text-center text-[0.8125rem] tabular-nums text-[#282525]" aria-live="polite">{d.fundo.opacidade}%</span>
                      <button type="button" className={BOTAO_PASSO} aria-label="Planta mais visível" disabled={d.fundo.opacidade >= 100} onClick={() => mudar(opacidadeDoFundoDoDesenho(d, d.fundo!.opacidade + 10))}>+</button>
                    </div>
                  </div>
                  <button type="button" className="text-[0.75rem] text-[#B23B3B] underline underline-offset-2 hover:text-[#8f2e2e]" onClick={() => { mudar(comFundoNoDesenho(d, null)); setAjustandoFundo(false); }}>Tirar a planta</button>
                </div>
              )}
            </div>

            {erros.length > 0 && d.blocos.length + d.areas.length > 0 && (
              <ul role="alert" className="space-y-1 rounded-xl border border-[#B23B3B]/25 bg-[#B23B3B]/[.04] px-4 py-3 text-[0.8125rem] text-[#B23B3B]">
                {erros.map(e => <li key={e}>{textoDoErro(e)}</li>)}
              </ul>
            )}
            {foraDoDesenho.length > 0 && (
              <p className="text-[0.75rem] leading-relaxed text-black/50">Ficam fora do desenho, por serem listas de fileiras que não cabem num bloco: {foraDoDesenho.join(", ")}. Seguem à venda com o mapa de fileiras de sempre.</p>
            )}
            </div>
          </div>
          </div>
        )}
      </div>
    </NaPagina>
  );
}

function textoDoErro(e: ErroDoDesenho): string {
  return e in ERRO_DO_DESENHO_EM_TEXTO ? ERRO_DO_DESENHO_EM_TEXTO[e as keyof typeof ERRO_DO_DESENHO_EM_TEXTO] : ERRO_DO_LAYOUT_EM_TEXTO[e as keyof typeof ERRO_DO_LAYOUT_EM_TEXTO];
}

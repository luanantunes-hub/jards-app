"use client";

import { CampoRico } from "@/components/ticketeria/CampoRico";
import { ExemploDoChat } from "@/components/ticketeria/PeDoChat";
import { TextoRico } from "@/components/ticketeria/TextoRico";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { AlignLeft, ArrowLeft, Calendar, ExternalLink, ImageIcon, Link2, MoveLeft, MoveRight, Plus, Type, X, type LucideIcon } from "lucide-react";
import { BibliotecaDeImagens } from "@/components/ticketeria/BibliotecaDeImagens";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { ListaDeConteudo } from "@/components/ticketeria/ConteudosDoSite";
import { AREA, Aviso, CAMPO } from "@/components/ticketeria/FolhasDosEventos";
import { FraseComLacunas, type Lacuna } from "@/components/ticketeria/FraseComLacunas";
import { lerTextoDoArquivo } from "@/components/ticketeria/HistoricoView";
import { MelhorarTexto } from "@/components/ticketeria/MelhorarTexto";
import { AJUDAR, DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { plural } from "@/lib/ticketeria/chat-de-tela";
import { adivinharPlanilha, campoNovo, dataCurta, dataPorExtenso, lerLinhas, lerPlanilha, lerTabelaColada, MAX_CAMPOS, MAX_DO_CAMPO, MAX_ITENS_COLADOS, MAX_TITULO, MODELOS, resumoDoItem, ROTULO_DA_SITUACAO_DO_ITEM, ROTULO_DO_TIPO_DE_CAMPO, semAcento, situacaoDoItem, TIPOS_DE_CAMPO, type Campo, type Conteudo, type ConteudoPublico, type Ficha, type Imagem, type Item, type ItemLido, type ListaLida, type MapaDaPlanilha, type TipoDeCampo } from "@/lib/ticketeria/conteudos";
import { nomesDosEventos, type EventoDaCasa } from "@/lib/ticketeria/eventos-dos-conteudos";
import { lerCsv, MAX_BYTES_DO_ARQUIVO } from "@/lib/ticketeria/historico";
import { lerPlanilhaDoExcel } from "@/lib/ticketeria/historico-xlsx";
import { variaveisDoTema } from "@/lib/ticketeria/temas";

// As peças da tela Conteúdos, todas na própria página: começar um cadastro, conferir a ficha, colar uma lista e escrever num item. Quem grava é ConteudosPeloChat.

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const PILULA = `inline-flex min-h-8 items-center gap-1.5 rounded-full border border-black/[.12] bg-white px-3 py-1 text-left text-[0.8125rem] leading-tight text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] disabled:opacity-40 ${FOCO}`;
export const ICONE_DO_CAMPO: Record<TipoDeCampo, LucideIcon> = { curto: Type, longo: AlignLeft, imagem: ImageIcon, data: Calendar, link: Link2 };

// ─── Os campos ──────────────────────────────────────────────────────────────

/** “Cada notícia tem”: um toque num campo abre os tipos dele; o × tira; o + põe mais um. */
export function CamposDoCadastro({ campos, onMudar, travado }: { campos: readonly Campo[]; onMudar: (campos: Campo[], oQue: string) => void; travado?: boolean }) {
  const [aberto, setAberto] = useState<string | null>(null), [novo, setNovo] = useState<string | null>(null);
  const campo = campos.find(c => c.id === aberto);
  function por(e: FormEvent) {
    e.preventDefault();
    const nome = novo?.trim() ?? "";
    if (nome && !campos.some(c => semAcento(c.nome) === semAcento(nome))) { const c = campoNovo(nome, campos.map(x => x.id)); onMudar([...campos, c], `${c.nome} entrou no cadastro`); }
    setNovo(null);
  }
  return (
    <div>
      <ul className="flex flex-wrap gap-1.5">
        {campos.map(c => {
          const Icone = ICONE_DO_CAMPO[c.tipo];
          return (
            <li key={c.id} className="inline-flex items-center rounded-full border border-black/[.12] bg-white">
              <button type="button" disabled={travado} onClick={() => setAberto(a => (a === c.id ? null : c.id))} aria-expanded={aberto === c.id} title={ROTULO_DO_TIPO_DE_CAMPO[c.tipo]} className={`inline-flex min-h-8 items-center gap-1.5 rounded-full py-1 pl-3 pr-1.5 text-[0.8125rem] text-[#282525] ${FOCO}`}><Icone size={13} aria-hidden="true" className="flex-none text-black/45" />{c.nome}</button>
              {!travado && <button type="button" onClick={() => onMudar(campos.filter(x => x.id !== c.id), `${c.nome} saiu do cadastro`)} aria-label={`Tirar ${c.nome}`} className={`mr-1 grid size-6 place-items-center rounded-full text-black/40 transition hover:bg-black/[.06] hover:text-[#282525] ${FOCO}`}><X size={12} aria-hidden="true" /></button>}
            </li>
          );
        })}
        {!travado && campos.length < MAX_CAMPOS && (
          <li>{novo === null
            ? <button type="button" onClick={() => setNovo("")} className={`${PILULA} border-dashed`}><Plus size={13} aria-hidden="true" />Mais uma informação</button>
            : <form onSubmit={por} className="inline-flex items-center gap-1"><input autoFocus value={novo} maxLength={40} aria-label="Nome da informação" placeholder="Instagram" onChange={e => setNovo(e.target.value)} onBlur={() => { if (!novo.trim()) setNovo(null); }} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setNovo(null); } }} className={`h-8 w-40 rounded-full border border-[#7259B5]/50 bg-white px-3 text-[0.8125rem] outline-none ${FOCO}`} /><button type="submit" className={PILULA}>Pôr</button></form>}</li>
        )}
      </ul>
      {campo && !travado && (
        <div role="group" aria-label={`O que é ${campo.nome}`} className="painel-entra mt-2 flex flex-wrap items-center gap-1.5 text-[0.75rem] text-black/55">
          <span className="mr-0.5">{campo.nome} é</span>
          {TIPOS_DE_CAMPO.map(t => <button key={t} type="button" aria-pressed={campo.tipo === t} onClick={() => { setAberto(null); if (campo.tipo !== t) onMudar(campos.map(c => (c.id === campo.id ? { ...c, tipo: t } : c)), `${campo.nome} agora é ${ROTULO_DO_TIPO_DE_CAMPO[t].toLowerCase()}`); }}
            className={`min-h-7 rounded-full border px-2.5 transition ${FOCO} ${campo.tipo === t ? "border-[#7259B5] bg-[#F5F2FB] text-[#1C0E33]" : "border-black/[.12] bg-white hover:border-[#7259B5]/50"}`}>{ROTULO_DO_TIPO_DE_CAMPO[t].toLowerCase()}</button>)}
        </div>
      )}
    </div>
  );
}

// ─── Começar um cadastro ────────────────────────────────────────────────────

export function NovoCadastro({ jaTem, primeiro, pensando, onEscolher, onFechar }: { jaTem: readonly string[]; primeiro: boolean; pensando: boolean; onEscolher: (f: Ficha) => void; onFechar: () => void }) {
  const modelos = MODELOS.filter(m => !jaTem.some(n => semAcento(n) === semAcento(m.ficha.nome)));
  const corpo = (
    <div className="space-y-6">
      {modelos.length > 0 && (
        <div>
          <p className="mb-2.5 text-[0.75rem] text-black/50">Escolha um para começar, ou <ExemploDoChat>diga o que quer guardar</ExemploDoChat></p>
          <ul className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))]">
            {modelos.map(m => (
              <li key={m.id}><button type="button" disabled={pensando} onClick={() => onEscolher(m.ficha)} className={`flex h-full w-full flex-col items-start rounded-xl border border-black/[.1] bg-white px-4 py-3.5 text-left transition hover:border-[#7259B5]/50 disabled:opacity-50 ${FOCO}`}>
                <span className="text-[0.9375rem] text-[#282525]">{m.ficha.nome}</span>
                <span className="mt-0.5 text-[0.75rem] leading-snug text-black/55">{m.frase}</span>
                <span className="mt-2.5 flex items-center gap-2 text-black/40">{m.ficha.campos.map(c => { const Icone = ICONE_DO_CAMPO[c.tipo]; return <Icone key={c.id} size={14} aria-label={c.nome} />; })}</span>
              </button></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
  if (!primeiro) return <NaPagina titulo="Novo cadastro" aoFechar={onFechar} ocupado={pensando}>{corpo}</NaPagina>;
  return (
    <section aria-label="Novo cadastro" className="max-w-[52rem] py-2 sm:py-6">
      <h2 className="text-[1.5rem] font-medium leading-tight tracking-[-.02em] text-[#282525] sm:text-[1.75rem]">O que a casa quer mostrar?</h2>
      <p className="mb-6 mt-2 max-w-[36rem] text-[0.9375rem] leading-relaxed text-black/60">Escreva uma vez aqui e o site mostra onde for preciso, com uma página para cada notícia ou pessoa. Ao corrigir, tudo muda junto.</p>
      {corpo}
    </section>
  );
}

/** O cadastro com três itens de mentira, desenhado como no site. */
function amostra(f: Ficha): ConteudoPublico {
  const itens = ["um", "dois", "tres"].map((slug, ordem) => ({
    slug, ordem, eventos: [], quando: "2026-01-01", titulo: f.jeito === "retratos" ? "Nome da pessoa" : f.singular.charAt(0).toLocaleUpperCase("pt-BR") + f.singular.slice(1),
    valores: Object.fromEntries(f.campos.flatMap((c): [string, string][] => (c.tipo === "curto" || c.tipo === "longo" ? [[c.id, c.nome]] : c.tipo === "data" ? [[c.id, "2027-03-05"]] : []))),
  }));
  return { id: "amostra", nome: f.nome, singular: f.singular, slug: "amostra", campos: f.campos, jeito: f.jeito, itens };
}

export function FichaDoCadastro({ ficha, nota, erro, criando, onMudar, onCriar, onFechar }: { ficha: Ficha; nota: string | null; erro: string | null; criando: boolean; onMudar: (f: Ficha) => void; onCriar: () => void; onFechar: () => void }) {
  const texto = (chave: "nome" | "singular", rotulo: string): Lacuna => ({ chave, rotulo, valor: ficha[chave], opcoes: [], vazio: rotulo.toLowerCase(), campo: { tipo: "texto", max: 60 } });
  const exemplo = amostra(ficha);
  return (
    <NaPagina titulo={ficha.nome || "Novo cadastro"} etiqueta="ainda não foi criado" aoFechar={onFechar} rotuloDeFechar="Desistir" ocupado={criando} pe={(
      <>
        <button type="button" onClick={onFechar} disabled={criando} className={DESISTIR}>Desistir</button>
        <button type="button" onClick={onCriar} disabled={criando || !ficha.nome.trim() || !ficha.singular.trim()} className={FAZER}>{criando ? "Criando…" : `Criar ${ficha.nome}`}</button>
      </>
    )}>
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="min-w-0 space-y-5">
          {erro && <Aviso texto={erro} />}
          <FraseComLacunas travada={criando} aoMudar={(k, v) => onMudar({ ...ficha, [k]: v.trim().slice(0, 60) })} partes={["Um cadastro chamado ", texto("nome", "Nome do cadastro"), ", em que cada item é ", texto("singular", "Nome de um item"), "."]} />
          <div>
            <p className="mb-2 text-[0.75rem] text-black/50">Além do {ficha.jeito === "retratos" ? "nome" : "título"}, cada um tem</p>
            <CamposDoCadastro campos={ficha.campos} travado={criando} onMudar={campos => onMudar({ ...ficha, campos })} />
          </div>
          {nota && <p className="text-[0.75rem] text-black/55">{nota}</p>}
        </div>
        <div className="min-w-0">
          <p className="mb-2 text-[0.75rem] text-black/50">No site fica assim</p>
          <div aria-hidden="true" className="overflow-hidden rounded-xl border border-black/[.08] bg-white p-4 [zoom:.72]" style={{ ...variaveisDoTema("classico", "#1C0E33"), color: "var(--site-texto)" }}>
            <ListaDeConteudo conteudo={{ ...exemplo, itens: exemplo.itens.slice(0, ficha.jeito === "lista" ? 3 : 2) }} titulo={ficha.nome} layout={ficha.jeito} base="" semLinks />
          </div>
        </div>
      </div>
    </NaPagina>
  );
}

// ─── Os eventos em que aparece ──────────────────────────────────────────────

/** “Aparece na página de Hamlet e Macbeth”: um toque abre os eventos da casa, e cada um liga ou desliga. */
export function NosEventos({ eventos, ligados, travado, aoMudar, antes = "Aparece na página de" }: { eventos: readonly EventoDaCasa[]; ligados: readonly string[]; travado?: boolean; aoMudar: (evento: string, liga: boolean) => void; antes?: string }) {
  return <FraseComLacunas travada={travado} className="text-[0.9375rem]" aoMudar={(_, v) => aoMudar(v, !ligados.includes(v))}
    partes={[`${antes} `, { chave: "eventos", rotulo: "Eventos", valor: "", opcoes: eventos.map(e => ({ value: e.id, label: e.nome })), marcadas: ligados, vazio: "nenhum evento", opcional: true }, "."]} />;
}
const trocar = (ids: readonly string[], id: string, liga: boolean) => (liga ? [...ids, id] : ids.filter(i => i !== id));

// ─── A lista ────────────────────────────────────────────────────────────────

const COR_DA_SITUACAO = { rascunho: "bg-black/[.05] text-black/60", no_ar: "bg-[#E9F4EA] text-[#256B29]", mudou: "bg-[#FBF1DC] text-[#7A5510]" } as const;
export function MarcaDaSituacao({ item, campos }: { item: Item; campos: readonly Campo[] }) {
  const s = situacaoDoItem(item, campos);
  return <span className={`inline-flex flex-none items-center rounded-full px-2 py-0.5 text-[0.6875rem] ${COR_DA_SITUACAO[s]}`} title={s === "mudou" ? "O site ainda mostra a versão anterior" : undefined}>{s === "mudou" ? "Mudou depois de ir ao ar" : ROTULO_DA_SITUACAO_DO_ITEM[s]}</span>;
}

export function CartaoDoItem({ item, conteudo, eventos, onAbrir, onMover, primeiro, ultimo }: { item: Item; conteudo: Conteudo; eventos: readonly EventoDaCasa[]; onAbrir: () => void; /** Só quando a ordem é a da pessoa. */ onMover?: (passo: -1 | 1) => void; primeiro: boolean; ultimo: boolean }) {
  const r = resumoDoItem(conteudo.campos, item.valores), temFoto = conteudo.campos.some(c => c.tipo === "imagem"), retrato = conteudo.jeito === "retratos", onde = nomesDosEventos(item.eventos, eventos);
  const MOVER = `grid size-8 place-items-center rounded-full bg-white/90 text-black/55 shadow-[0_0_0_1px_rgba(0,0,0,.08)] transition hover:text-[#282525] disabled:opacity-30 ${FOCO}`;
  return (
    <li className="group relative flex min-w-0 flex-col overflow-hidden rounded-xl border border-black/[.08] bg-white transition hover:border-[#7259B5]/40">
      <button type="button" onClick={onAbrir} className={`flex flex-1 flex-col text-left ${FOCO} focus-visible:!outline-offset-[-2px]`}>
        {temFoto && (r.imagem
          // eslint-disable-next-line @next/next/no-img-element -- imagem da biblioteca da casa ou de endereço externo (https)
          ? <img src={r.imagem.url} alt={r.imagem.alt} loading="lazy" referrerPolicy="no-referrer" className={`w-full object-cover object-top ${retrato ? "aspect-[4/5]" : "aspect-[16/9]"}`} />
          : <span aria-hidden="true" className={`grid w-full place-items-center bg-[#F5F2FB] text-[#7259B5]/60 ${retrato ? "aspect-[4/5]" : "aspect-[16/9]"}`}><ImageIcon size={20} /></span>)}
        <span className="flex flex-1 flex-col items-start gap-1 px-3.5 pb-3.5 pt-3">
          <span className="text-[0.9375rem] leading-snug text-[#282525] [overflow-wrap:anywhere]">{item.titulo}</span>
          {(r.data || r.texto) && <span className="line-clamp-2 text-[0.8125rem] leading-snug text-black/55 [overflow-wrap:anywhere]">{[r.data && dataCurta(r.data), r.texto].filter(Boolean).join(" · ")}</span>}
          {onde.length > 0 && <span className="line-clamp-1 text-[0.75rem] text-[#5B4596] [overflow-wrap:anywhere]">em {onde.join(", ")}</span>}
          <span className="mt-auto pt-1.5"><MarcaDaSituacao item={item} campos={conteudo.campos} /></span>
        </span>
      </button>
      {onMover && (
        <span className="absolute right-2 top-2 flex gap-1 transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100">
          <button type="button" disabled={primeiro} onClick={() => onMover(-1)} aria-label={`Levar ${item.titulo} para antes`} className={MOVER}><MoveLeft size={14} aria-hidden="true" /></button>
          <button type="button" disabled={ultimo} onClick={() => onMover(1)} aria-label={`Levar ${item.titulo} para depois`} className={MOVER}><MoveRight size={14} aria-hidden="true" /></button>
        </span>
      )}
    </li>
  );
}

/** Um item novo: só o título. O resto se escreve com ele já aberto. */
export function ItemNovo({ conteudo, eventos, inicial, criando, erro, onCriar, onFechar }: { conteudo: Conteudo; eventos: readonly EventoDaCasa[]; inicial: ItemLido; criando: boolean; erro: string | null; onCriar: (i: ItemLido) => void; onFechar: () => void }) {
  const [titulo, setTitulo] = useState(inicial.titulo), [ligados, setLigados] = useState<string[]>(inicial.eventos ?? []);
  const veio = conteudo.campos.filter(c => typeof inicial.valores[c.id] === "string");
  return (
    <NaPagina titulo={`${conteudo.singular.charAt(0).toLocaleUpperCase("pt-BR")}${conteudo.singular.slice(1)}`} etiqueta="entra em rascunho" aoFechar={onFechar} rotuloDeFechar="Desistir" ocupado={criando}>
      <form onSubmit={e => { e.preventDefault(); if (titulo.trim() && !criando) onCriar({ ...inicial, titulo: titulo.trim(), eventos: ligados }); }} className="space-y-3">
        {erro && <Aviso texto={erro} />}
        <div className="flex flex-wrap gap-2">
          <input autoFocus value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={MAX_TITULO} disabled={criando} aria-label={conteudo.jeito === "retratos" ? "Nome" : "Título"} placeholder={conteudo.jeito === "retratos" ? "Nome" : "Título"} className={`${CAMPO} h-12 min-w-0 flex-1 basis-60 text-[1rem]`} />
          <button type="submit" disabled={!titulo.trim() || criando} className={`${FAZER} min-h-12`}>{criando ? "Criando…" : "Criar em rascunho"}</button>
        </div>
        {veio.length > 0 && <p className="text-[0.8125rem] text-black/60">{veio.map(c => `${c.nome}: ${inicial.valores[c.id] as string}`).join(" · ")}</p>}
      </form>
      {eventos.length > 0 && <div className="mt-3"><NosEventos eventos={eventos} ligados={ligados} travado={criando} aoMudar={(e, liga) => setLigados(l => trocar(l, e, liga))} /></div>}
    </NaPagina>
  );
}

// ─── Colar uma lista ────────────────────────────────────────────────────────

type Planilha = { cabecalho: string[]; linhas: string[][]; mapa: MapaDaPlanilha };
const EXCEL = /\.(xlsx|xls)$/i, NENHUM = "-";
export function ListaColada({ conteudo, eventos, inicial, criando, erro, lerTexto, onCriar, onFechar }: {
  conteudo: Conteudo; eventos: readonly EventoDaCasa[]; inicial: { texto: string; itens: ItemLido[] | null; eventos: string[] }; criando: boolean; erro: string | null;
  lerTexto: (texto: string) => Promise<{ itens?: ItemLido[]; teto?: true; desligada?: true; aviso?: string }>; onCriar: (itens: ItemLido[]) => void; onFechar: () => void;
}) {
  const { campos } = conteudo;
  const [texto, setTexto] = useState(inicial.texto), [planilha, setPlanilha] = useState<Planilha | null>(null), [itens, setItens] = useState<ItemLido[] | null>(inicial.itens);
  const [aviso, setAviso] = useState<string | null>(null), [lendo, setLendo] = useState(false), [sobre, setSobre] = useState(false), [todos, setTodos] = useState(false);
  const [fora, setFora] = useState<ReadonlySet<number>>(new Set()), [ligados, setLigados] = useState(inicial.eventos);
  const vivo = useRef(true), jaLeu = useRef(false);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const lida: ListaLida | null = planilha ? lerPlanilha(planilha.linhas, planilha.mapa, campos) : null;
  const vistos = lida?.itens ?? itens, ficam = vistos?.filter((_, i) => !fora.has(i)) ?? [];
  const usarPlanilha = (cabecalho: string[], linhas: string[][]) => { setFora(new Set()); setItens(null); setPlanilha({ cabecalho, linhas, mapa: adivinharPlanilha(cabecalho, campos) }); };

  async function ler(t: string) {
    if (!t.trim() || lendo) return;
    setAviso(null); setFora(new Set()); setPlanilha(null); setItens(null);
    const tabela = lerTabelaColada(t, campos);
    if (tabela) { usarPlanilha(tabela.cabecalho, tabela.linhas); return; }
    const linhas = lerLinhas(t, campos);
    if (linhas) { setItens(linhas); return; }
    setLendo(true);
    const r = await lerTexto(t.slice(0, 12000));
    if (!vivo.current) return;
    setLendo(false);
    if (avisouTeto(r, "ler a lista")) return;
    if (r.itens?.length) { setItens(r.itens); if (t.length > 12000) setAviso("Li o começo do texto. Cole o resto em seguida."); return; }
    setAviso(r.desligada ? "Para ler um texto corrido, a IA precisa estar ligada. Uma linha para cada nome funciona sem ela." : r.aviso ?? `Não achei nenhum nome nesse texto. Tente uma linha para cada ${conteudo.singular}.`);
  }
  useEffect(() => {
    if (jaLeu.current || inicial.itens || !inicial.texto.trim()) return;
    jaLeu.current = true;
    void ler(inicial.texto);
    // Só na abertura: depois, quem pede é a pessoa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function abrir(f: File | undefined) {
    if (!f) return;
    setAviso(null);
    if (f.size > MAX_BYTES_DO_ARQUIVO) { setAviso("O arquivo passa de 5 MB. Divida em partes menores."); return; }
    if (EXCEL.test(f.name)) {
      try {
        const abas = lerPlanilhaDoExcel(await import("xlsx"), await f.arrayBuffer()), aba = abas.find(a => a.linhas.length);
        if (aba) usarPlanilha(aba.cabecalho, aba.linhas); else setAviso("Não encontrei linhas nesse arquivo.");
      } catch { setAviso("Não consegui abrir esse arquivo do Excel. Salve de novo como .xlsx ou como CSV."); }
      return;
    }
    if (!/\.(csv|txt)$/i.test(f.name) && !/csv|text\/plain/.test(f.type)) { setAviso("Use um arquivo do Excel (.xlsx), CSV ou texto."); return; }
    const t = await lerTextoDoArquivo(f), csv = lerCsv(t);
    if (csv.cabecalho.length > 1 && csv.linhas.length) usarPlanilha(csv.cabecalho, csv.linhas); else { setTexto(t); await ler(t); }
  }

  const nomeDoTitulo = conteudo.jeito === "retratos" ? "o nome" : "o título";
  const opcoes = [{ value: "titulo", label: nomeDoTitulo }, ...campos.map(c => ({ value: c.id, label: c.nome })), { value: NENHUM, label: "não usar" }];
  const trocarColuna = (i: number, v: string) => setPlanilha(p => (p ? { ...p, mapa: p.mapa.map((m, x) => (x === i ? (v === NENHUM ? null : v) : m === v ? null : m)) } : p));
  const colunas = vistos ? campos.filter(c => vistos.some(i => i.valores[c.id] !== undefined)) : [];
  const mostrar = (v: string | Imagem | undefined, c: Campo) => (v === undefined ? "" : typeof v !== "string" ? "imagem" : c.tipo === "data" ? dataCurta(v) : v);
  return (
    <NaPagina titulo="Vários de uma vez" etiqueta={conteudo.nome} aoFechar={onFechar} rotuloDeFechar="Desistir" ocupado={criando} pe={vistos && ficam.length > 0 && (
      <>
        <button type="button" onClick={onFechar} disabled={criando} className={DESISTIR}>Desistir</button>
        <button type="button" onClick={() => onCriar(ficam.map(i => ({ ...i, eventos: ligados })))} disabled={criando} className={FAZER}>{criando ? "Criando…" : `Criar ${ficam.length} em rascunho`}</button>
      </>
    )}>
      <div className="space-y-4" onDragOver={e => { e.preventDefault(); setSobre(true); }} onDragLeave={() => setSobre(false)} onDrop={e => { e.preventDefault(); setSobre(false); if (!criando) void abrir(e.dataTransfer.files[0]); }}>
        {erro && <Aviso texto={erro} />}
        {aviso && <Aviso texto={aviso} />}
        {!vistos && (
          <>
            <label htmlFor="lista-colada" className="block text-[0.8125rem] leading-relaxed text-black/60">Cole os nomes, uma linha para cada, ou o texto inteiro do programa. Uma planilha copiada também serve.</label>
            <textarea id="lista-colada" value={texto} onChange={e => setTexto(e.target.value)} rows={7} disabled={lendo} placeholder={conteudo.jeito === "retratos" ? "Ana Lima - Ofélia\nJoão Reis - Hamlet" : "Um título por linha"} className={`${AREA} resize-y ${sobre ? "!border-[#7259B5] !bg-[#7259B5]/[.05]" : ""}`} />
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void ler(texto)} disabled={!texto.trim() || lendo} className={FAZER}>{lendo ? "Lendo…" : "Ler"}</button>
              <label className={`inline-flex cursor-pointer items-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#7259B5] ${AJUDAR}`}>Escolher um arquivo<input type="file" accept=".csv,.txt,.xlsx,.xls" className="sr-only" disabled={lendo} onChange={e => { void abrir(e.target.files?.[0]); e.target.value = ""; }} /></label>
            </div>
          </>
        )}
        {planilha && <FraseComLacunas travada={criando} className="text-[0.9375rem] sm:text-[1rem]" aoMudar={(k, v) => { setFora(new Set()); trocarColuna(Number(k), v); }}
          partes={planilha.cabecalho.slice(0, 14).flatMap((h, i, l) => [`${i === 0 ? "" : i === l.length - 1 ? " e " : ", "}${h || `coluna ${i + 1}`} é `, { chave: String(i), rotulo: `O que é ${h || `a coluna ${i + 1}`}`, valor: planilha.mapa[i] ?? NENHUM, opcoes, vazio: "não usar" } satisfies Lacuna])} />}
        {vistos && (vistos.length === 0 ? <p className="text-[0.8125rem] text-black/60">Diga qual coluna traz {nomeDoTitulo}.</p> : (
          <div>
            <div className="overflow-x-auto rounded-xl border border-black/[.08] bg-white">
              <table className="w-full border-collapse text-left text-[0.8125rem]" style={{ minWidth: `${14 + colunas.length * 9}rem` }}>
                <thead><tr className="border-b border-black/[.06]">{[conteudo.jeito === "retratos" ? "Nome" : "Título", ...colunas.map(c => c.nome)].map(h => <th key={h} scope="col" className="px-4 py-2 text-[0.6875rem] font-normal text-black/45">{h}</th>)}<th className="w-12"><span className="sr-only">Tirar</span></th></tr></thead>
                <tbody className="divide-y divide-black/[.06]">
                  {vistos.map((item, i) => ((todos || i < 8) && (
                    <tr key={i} className={fora.has(i) ? "text-black/35 line-through" : "text-[#282525]"}>
                      <td className="px-4 py-2 align-top [overflow-wrap:anywhere]">{item.titulo}</td>
                      {colunas.map(c => <td key={c.id} className="px-4 py-2 align-top"><span className="line-clamp-2 [overflow-wrap:anywhere]">{mostrar(item.valores[c.id], c)}</span></td>)}
                      <td className="px-2 py-1 align-top"><button type="button" disabled={criando} onClick={() => setFora(f => { const n = new Set(f); if (n.has(i)) n.delete(i); else n.add(i); return n; })} aria-label={fora.has(i) ? `Pôr ${item.titulo} de volta` : `Tirar ${item.titulo}`} className={`grid size-8 place-items-center rounded-full text-black/40 hover:bg-black/[.05] hover:text-[#282525] ${FOCO}`}>{fora.has(i) ? <Plus size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}</button></td>
                    </tr>
                  )))}
                </tbody>
              </table>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.75rem] text-black/55">
              {!todos && vistos.length > 8 && <button type="button" onClick={() => setTodos(true)} className={`min-h-8 rounded underline underline-offset-2 ${FOCO}`}>Ver os {vistos.length}</button>}
              <button type="button" onClick={() => { setItens(null); setPlanilha(null); setAviso(null); }} disabled={criando} className={`min-h-8 rounded underline underline-offset-2 ${FOCO}`}>Colar de novo</button>
              {lida && lida.sem_titulo > 0 && <span>{plural(lida.sem_titulo, "linha ficou de fora por estar", "linhas ficaram de fora por estarem")} sem {nomeDoTitulo.slice(2)}</span>}
              {lida?.truncada && <span>Entram {MAX_ITENS_COLADOS} por vez</span>}
              {lida?.avisos.map(a => <span key={a}>{a}</span>)}
            </div>
            {eventos.length > 0 && ficam.length > 0 && <div className="mt-3"><NosEventos eventos={eventos} ligados={ligados} travado={criando} antes={ficam.length > 1 ? "Aparecem na página de" : undefined} aoMudar={(e, liga) => setLigados(l => trocar(l, e, liga))} /></div>}
          </div>
        ))}
      </div>
    </NaPagina>
  );
}

// ─── Um item aberto ─────────────────────────────────────────────────────────

/** O texto se lê como no site; um toque nele abre o lugar de escrever, ali mesmo. */
function Escrita({ campo, valor, jeito, abrirJa, travado, organizationId, onSalvar }: {
  campo: Campo | null; valor: string | Imagem | undefined; jeito: "titulo" | "campo"; /** O chat pediu este campo. */ abrirJa: boolean; travado: boolean; organizationId: string; onSalvar: (v: string | Imagem | null) => Promise<string | null>;
}) {
  const [aberta, setAberta] = useState(abrirJa), [salvando, setSalvando] = useState(false), [erro, setErro] = useState<string | null>(null);
  const tipo = campo?.tipo ?? "curto", nome = campo?.nome ?? "Título", imagem = valor && typeof valor !== "string" ? valor : null;
  const escrito = typeof valor === "string" ? (tipo === "data" ? dataCurta(valor) : valor) : "";
  const [texto, setTexto] = useState(escrito);
  const botao = useRef<HTMLButtonElement>(null);
  const abrir = () => { setTexto(escrito); setErro(null); setAberta(true); };
  const fechar = () => { setAberta(false); requestAnimationFrame(() => botao.current?.focus({ preventScroll: true })); };
  async function salvar(v: string | Imagem | null) {
    setSalvando(true);
    const falha = await onSalvar(v);
    setSalvando(false);
    if (falha) setErro(falha); else fechar();
  }
  const teclas = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fechar(); } else if (e.key === "Enter" && (tipo !== "longo" || e.metaKey || e.ctrlKey)) { e.preventDefault(); void salvar(texto); } };
  const LER = `-mx-2 block w-[calc(100%+1rem)] rounded-lg px-2 py-1 text-left transition enabled:hover:bg-[#7259B5]/[.06] ${FOCO}`;

  if (tipo === "imagem") return (
    <div>
      {imagem && (
        // eslint-disable-next-line @next/next/no-img-element -- imagem da biblioteca da casa ou de endereço externo (https)
        <img src={imagem.url} alt={imagem.alt} referrerPolicy="no-referrer" className="max-h-80 w-auto max-w-full rounded-xl object-contain" />
      )}
      {!travado && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button ref={botao} type="button" onClick={() => (aberta ? fechar() : abrir())} aria-expanded={aberta} disabled={salvando} className={AJUDAR}>{imagem ? `Trocar ${nome.toLowerCase()}` : `Escolher ${nome.toLowerCase()}`}</button>
          {imagem && <button type="button" disabled={salvando} onClick={() => void salvar(null)} className={DESISTIR}>Tirar</button>}
          {imagem && !aberta && <DescreverImagem imagem={imagem} ocupado={salvando} onSalvar={alt => salvar({ ...imagem, alt })} />}
        </div>
      )}
      {erro && <p role="alert" className="mt-1.5 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
      {aberta && !travado && <BibliotecaDeImagens organizationId={organizationId} aoEscolher={url => void salvar({ url, alt: imagem?.alt ?? "" })} onClose={fechar} />}
    </div>
  );
  if (!aberta) return (
    <button ref={botao} type="button" onClick={abrir} disabled={travado} aria-label={escrito ? `Mudar ${nome.toLowerCase()}` : undefined} className={LER}>
      {!escrito ? <span className="text-[0.9375rem] text-black/40">{travado ? "Em branco" : `Escrever ${nome.toLowerCase()}`}</span>
        : jeito === "titulo" ? <span className="block text-[1.625rem] font-medium leading-tight tracking-[-.02em] text-[#282525] [overflow-wrap:anywhere] sm:text-[1.875rem]">{escrito}</span>
          : tipo === "longo" ? <TextoRico texto={escrito} semLinks className="space-y-3 text-[0.9375rem] text-[#282525]" />
            : <span className={`block text-[0.9375rem] leading-relaxed [overflow-wrap:anywhere] ${tipo === "link" ? "text-[#5B4596]" : "text-[#282525]"}`}>{tipo === "data" ? dataPorExtenso(valor as string) : escrito}</span>}
    </button>
  );
  const comum = { autoFocus: true, value: texto, disabled: salvando, "aria-label": nome, onKeyDown: teclas, maxLength: jeito === "titulo" ? MAX_TITULO : MAX_DO_CAMPO[tipo] };
  return (
    <div className="painel-entra">
      {tipo === "longo" ? <CampoRico rotulo={nome} valor={texto} onChange={setTexto} max={MAX_DO_CAMPO.longo} linhas={10} desabilitado={salvando} focar onKeyDown={teclas} className="text-[0.9375rem]" />
        : <input {...comum} onChange={e => setTexto(e.target.value)} inputMode={tipo === "link" ? "url" : undefined} placeholder={tipo === "data" ? "24/12/2026" : tipo === "link" ? "https://" : undefined} className={`${CAMPO} ${jeito === "titulo" ? "!h-12 !text-[1.125rem]" : "!text-[0.9375rem]"} ${tipo === "data" ? "max-w-44" : ""}`} />}
      {tipo === "longo" && <MelhorarTexto texto={texto} max={MAX_DO_CAMPO.longo} aoUsar={setTexto} desabilitado={salvando} />}
      {erro && <p role="alert" className="mt-1.5 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={() => void salvar(texto)} disabled={salvando || (jeito === "titulo" && !texto.trim())} className={FAZER}>{salvando ? "Salvando…" : "Salvar"}</button>
        <button type="button" onClick={fechar} disabled={salvando} className={DESISTIR}>Cancelar</button>
      </div>
    </div>
  );
}

function DescreverImagem({ imagem, ocupado, onSalvar }: { imagem: Imagem; ocupado: boolean; onSalvar: (alt: string) => Promise<void> }) {
  const [texto, setTexto] = useState<string | null>(null);
  if (texto === null) return <button type="button" disabled={ocupado} onClick={() => setTexto(imagem.alt)} className={`min-h-10 rounded-xl px-2 text-left text-[0.8125rem] text-black/55 underline-offset-2 transition hover:text-[#282525] hover:underline ${FOCO}`}>{imagem.alt || "Dizer o que a imagem mostra, para quem não vê"}</button>;
  return (
    <form onSubmit={e => { e.preventDefault(); void onSalvar(texto.trim()).then(() => setTexto(null)); }} className="flex min-w-0 flex-1 basis-64 items-center gap-1.5">
      <input autoFocus value={texto} maxLength={200} disabled={ocupado} onChange={e => setTexto(e.target.value)} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setTexto(null); } }} aria-label="O que a imagem mostra" placeholder="Maria em cena, de vestido branco" className={`${CAMPO} min-w-0 flex-1`} />
      <button type="submit" disabled={ocupado} className={FAZER}>Salvar</button>
    </form>
  );
}

export function ItemAberto({ conteudo, item, eventos, onLigar, abrirCampo, previa, ocupado, podeEditar, organizationId, onTitulo, onValor, onPublicar, onApagar, onFechar }: {
  conteudo: Conteudo; item: Item; eventos: readonly EventoDaCasa[]; onLigar: (evento: string, liga: boolean) => void; /** O campo que o chat pediu, e a vez: pedir de novo abre de novo. */ abrirCampo: { campo: string; n: number } | null; previa: string | null; ocupado: boolean; podeEditar: boolean; organizationId: string;
  onTitulo: (t: string) => Promise<string | null>; onValor: (campo: Campo, v: string | Imagem | null) => Promise<string | null>; onPublicar: (noAr: boolean) => void; onApagar: () => void; onFechar: () => void;
}) {
  const s = situacaoDoItem(item, conteudo.campos), alto = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (document.activeElement?.id !== "assistente-programacao") alto.current?.focus({ preventScroll: true }); alto.current?.scrollIntoView({ block: "center" }); }, [item.id]);
  const chave = (campo: string) => (abrirCampo?.campo === campo ? `${campo}-${abrirCampo.n}` : campo);
  const linha = (rotulo: string, corpo: ReactNode, id: string) => <div key={id} className="grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[8.5rem_minmax(0,1fr)]"><p className="pt-1.5 text-[0.75rem] text-black/50 [overflow-wrap:anywhere]">{rotulo}</p><div className="min-w-0">{corpo}</div></div>;
  return (
    <article aria-label={item.titulo} className="max-w-[52rem]">
      <button ref={alto} type="button" onClick={onFechar} className={`-ml-2 inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[0.8125rem] text-black/55 transition hover:bg-black/[.04] hover:text-[#282525] ${FOCO}`}><ArrowLeft size={14} aria-hidden="true" />{conteudo.nome}</button>
      <div className="mt-2"><Escrita key={`${item.id}-${chave("titulo")}`} campo={null} valor={item.titulo} jeito="titulo" abrirJa={abrirCampo?.campo === "titulo"} travado={!podeEditar} organizationId={organizationId} onSalvar={v => onTitulo(v as string)} /></div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <MarcaDaSituacao item={item} campos={conteudo.campos} />
        {previa && <a href={previa} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-8 items-center gap-1 rounded text-[0.8125rem] text-black/55 underline-offset-2 hover:text-[#282525] hover:underline ${FOCO}`}>Ver como fica no site<ExternalLink size={12} aria-hidden="true" /></a>}
      </div>
      <div className="mt-4 divide-y divide-black/[.07] border-y border-black/[.07]">
        {conteudo.campos.map(c => linha(c.nome, <Escrita key={`${item.id}-${chave(c.id)}`} campo={c} valor={item.valores[c.id]} jeito="campo" abrirJa={abrirCampo?.campo === c.id} travado={!podeEditar} organizationId={organizationId} onSalvar={v => onValor(c, v)} />, c.id))}
        {eventos.length > 0 && linha("Eventos", <NosEventos eventos={eventos} ligados={item.eventos} travado={!podeEditar || ocupado} aoMudar={onLigar} />, "eventos da casa")}
      </div>
      {podeEditar && (
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {s !== "no_ar" && <button type="button" onClick={() => onPublicar(true)} disabled={ocupado} className={FAZER}>{s === "mudou" ? "Pôr a mudança no ar" : "Pôr no ar"}</button>}
          {s !== "rascunho" && <button type="button" onClick={() => onPublicar(false)} disabled={ocupado} className={AJUDAR}>Tirar do ar</button>}
          <ConfirmarAqui rotulo="Apagar" pergunta={`Apagar “${item.titulo}”? Não dá para desfazer.`} sim="Apagar" ocupado={ocupado} onSim={onApagar} className={DESISTIR} />
        </div>
      )}
    </article>
  );
}

"use client";

import { useId, useState } from "react";
import { WalletCards, CalendarClock, Clock, Columns2, HelpCircle, Image as IconeImagem, ImagePlus, LayoutGrid, MapPin, MousePointerClick, Newspaper, Phone, Play, Store, Ticket, Type, AlignLeft, CalendarDays, Plus, Trash2, type LucideIcon } from "lucide-react";
import { Aviso, AREA, CAMPO, ROTULO } from "@/components/ticketeria/FolhasDosEventos";
import { MelhorarTexto } from "@/components/ticketeria/MelhorarTexto";
import { DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { CampoDeImagem } from "@/components/ticketeria/CampoDeImagem";
import { instanteNoFuso, partesNoFuso } from "@/lib/ticketeria/eventos";
import { blocoDoConteudo, type ConteudoDaCasa } from "@/lib/ticketeria/chat-do-site";
import { JEITOS_DOS_CONTEUDOS, ROTULO_DO_JEITO, type JeitoDosConteudos, BLOCOS_EM_BREVE, GRUPOS_DE_BLOCOS, LAYOUTS_DO_DESTAQUE, LAYOUT_PADRAO_DO_DESTAQUE, MAX_SLIDES_DO_DESTAQUE, ROTULO_DO_LAYOUT_DO_DESTAQUE, type LayoutDoDestaque, type SlideDoDestaque, LAYOUTS_DA_AGENDA, LAYOUT_PADRAO_DA_AGENDA, ROTULO_DO_LAYOUT_DA_AGENDA, ROTULO_DO_TIPO_DE_BLOCO, lerBloco, type Bloco, type LayoutDaAgenda, type TipoDeBloco } from "@/lib/ticketeria/site";

// O seletor de blocos e as formas dos blocos do construtor (capa, duas colunas, galeria, vídeo, mapa, contagem regressiva, perguntas e patrocinadores), abertos na própria lista do editor
// (Luan, 23/12/2026: sem janelas). Os blocos antigos têm a forma deles em EditorDoSite.tsx.

const FUSO = "America/Sao_Paulo";
const LINK = "rounded-xl text-[0.75rem] text-black/55 underline-offset-2 transition hover:text-black/75 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";

/** Os tipos que `FormaDoBloco` edita (os outros têm forma própria em EditorDoSite.tsx). */
export const TIPOS_DAS_FORMAS_NOVAS: readonly TipoDeBloco[] = ["capa", "colunas", "galeria", "video", "mapa", "contagem", "faq", "patrocinadores", "agenda", "conteudos"];

const ICONE_DO_TIPO: Record<TipoDeBloco, LucideIcon> = {
  capa: IconeImagem, titulo: Type, texto: AlignLeft, colunas: Columns2, imagem: ImagePlus, galeria: LayoutGrid, video: Play, mapa: MapPin, contato: Phone,
  ingressos: Ticket, agenda: CalendarClock, botao: MousePointerClick, contagem: Clock, faq: HelpCircle, patrocinadores: Store, programacao: CalendarDays, conteudos: Newspaper,
};

const escolha = (sim: boolean) => `min-h-9 rounded-full border px-3 text-[0.8125rem] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50 ${sim ? "border-[#7259B5] bg-[#F5F2FB] text-[#1C0E33]" : "border-black/[.12] bg-white text-[#282525] hover:border-[#7259B5]/50"}`;

const NOME_CURTO: Partial<Record<TipoDeBloco, string>> = { agenda: "Agenda", programacao: "Programação", botao: "Botão", contagem: "Contagem", faq: "Perguntas", conteudos: "Notícias, elenco…" };

/** O seletor "Acrescentar bloco", no pé da lista: os blocos em grupos, cada um com seu ícone. Programação só aparece com espaço da Produção, ingressos só com evento na loja e conteúdos só com algum cadastrado. */
export function EscolherBloco({ temEspacos, temEventos, temConteudos = false, onEscolher, onClose }: { temEspacos: boolean; temEventos: boolean; temConteudos?: boolean; onEscolher: (tipo: TipoDeBloco) => void; onClose: () => void }) {
  return (
    <NaPagina titulo="Acrescentar bloco" aoFechar={onClose}>
      <div className="space-y-4">
        {GRUPOS_DE_BLOCOS.map(grupo => {
          const tipos = grupo.tipos.filter(t => (t !== "programacao" || temEspacos) && ((t !== "ingressos" && t !== "agenda") || temEventos) && (t !== "conteudos" || temConteudos));
          if (tipos.length === 0) return null;
          return (
            <section key={grupo.titulo} aria-label={grupo.titulo}>
              <h3 className="mb-1.5 text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">{grupo.titulo}</h3>
              <div className="grid grid-cols-3 gap-1.5">
                {tipos.map(tipo => {
                  const Icone = ICONE_DO_TIPO[tipo];
                  return (
                    <button key={tipo} type="button" onClick={() => onEscolher(tipo)} className="flex min-h-[4.25rem] flex-col items-center justify-center gap-1 rounded-xl border border-black/[.1] bg-white px-1.5 py-2 text-center text-[0.75rem] text-[#282525] transition hover:border-black/25 hover:bg-black/[.02] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">
                      <Icone size={17} aria-hidden="true" className="text-black/60" />
                      <span>{NOME_CURTO[tipo] ?? ROTULO_DO_TIPO_DE_BLOCO[tipo]}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
        <BlocosEmBreve />
      </div>
    </NaPagina>
  );
}

/** O grupo "Em breve" do seletor: os blocos que ainda vão ser criados (o passe na carteira do celular), desabilitados. */
export function BlocosEmBreve() {
  return (
    <section aria-label="Em breve">
      <h3 className="mb-1.5 text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">Em breve</h3>
      <div className="grid grid-cols-3 gap-1.5">
        {BLOCOS_EM_BREVE.map(b => (
          <button key={b.id} type="button" disabled aria-disabled="true" className="flex min-h-[4.25rem] cursor-not-allowed flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-black/[.14] bg-transparent px-1.5 py-2 text-center text-[0.75rem] text-black/40">
            <WalletCards size={17} aria-hidden="true" className="text-black/35" />
            <span>{b.rotulo}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

type ColunaEmEdicao = { tipo: "texto" | "imagem"; texto: string; url: string; alt: string };
type ImagemEmEdicao = { url: string; alt: string; link: string };
type PerguntaEmEdicao = { pergunta: string; resposta: string };

const colunaInicial = (c: Extract<Bloco, { tipo: "colunas" }>["esquerda"] | undefined, tipo: "texto" | "imagem"): ColunaEmEdicao => (c ? { tipo: c.tipo, texto: c.tipo === "texto" ? c.texto : "", url: c.tipo === "imagem" ? c.url : "https://", alt: c.tipo === "imagem" ? c.alt : "" } : { tipo, texto: "", url: "https://", alt: "" });
const entradaDaColuna = (c: ColunaEmEdicao) => (c.tipo === "texto" ? { tipo: "texto", texto: c.texto } : { tipo: "imagem", url: c.url, alt: c.alt });

function CamposDaColuna({ id, nome, coluna, onChange, desabilitado, organizationId }: { id: string; nome: string; coluna: ColunaEmEdicao; onChange: (c: ColunaEmEdicao) => void; desabilitado: boolean; organizationId: string }) {
  return (
    <fieldset className="space-y-2 rounded-xl border border-black/[.08] p-3">
      <legend className="px-1 text-[0.6875rem] text-black/55">{nome}</legend>
      <div className="flex gap-4 text-[0.8125rem]">
        {(["texto", "imagem"] as const).map(t => (
          <label key={t} className="flex items-center gap-1.5"><input type="radio" name={`${id}-tipo`} checked={coluna.tipo === t} onChange={() => onChange({ ...coluna, tipo: t })} disabled={desabilitado} className="accent-[#7259B5]" />{t === "texto" ? "Texto" : "Imagem"}</label>
        ))}
      </div>
      {coluna.tipo === "texto"
        ? (
          <>
            <textarea aria-label={`Texto da coluna ${nome.toLowerCase()}`} rows={4} className={AREA} value={coluna.texto} onChange={e => onChange({ ...coluna, texto: e.target.value })} maxLength={2000} disabled={desabilitado} />
            <MelhorarTexto texto={coluna.texto} max={2000} aoUsar={texto => onChange({ ...coluna, texto })} desabilitado={desabilitado} />
          </>
        ) : (
          <>
            <CampoDeImagem id={`${id}-url`} ariaLabel={`Endereço da imagem da coluna ${nome.toLowerCase()}`} valor={coluna.url} onChange={url => onChange({ ...coluna, url })} organizationId={organizationId} desabilitado={desabilitado} />
            <input aria-label={`Texto alternativo da imagem da coluna ${nome.toLowerCase()}`} className={CAMPO} value={coluna.alt} onChange={e => onChange({ ...coluna, alt: e.target.value })} maxLength={200} placeholder="Descreva a imagem" disabled={desabilitado} />
          </>
        )}
    </fieldset>
  );
}

/** A miniatura de cada layout do destaque: um esquema em caixas, só para reconhecer a forma. */
function MiniaturaDoDestaque({ layout }: { layout: LayoutDoDestaque }) {
  const forte = "bg-[#7259B5]/55", suave = "bg-[#7259B5]/25";
  return (
    <span aria-hidden="true" className="relative flex h-14 w-full items-stretch gap-1 overflow-hidden rounded-lg bg-black/[.04] p-1.5">
      {layout === "tela_cheia" && <span className={`flex w-full flex-col justify-end gap-1 rounded-[3px] p-1.5 ${forte}`}><span className="h-1.5 w-1/2 rounded-full bg-white/90" /><span className="h-1 w-1/3 rounded-full bg-white/60" /></span>}
      {layout === "dividido" && <><span className="flex w-1/2 flex-col justify-center gap-1"><span className="h-1.5 w-3/4 rounded-full bg-[#7259B5]/70" /><span className="h-1 w-full rounded-full bg-[#7259B5]/30" /><span className="h-2 w-8 rounded-[3px] bg-[#7259B5]/70" /></span><span className={`w-1/2 rounded-[3px] ${forte}`} /></>}
      {layout === "carrossel" && <><span className={`relative flex flex-1 flex-col justify-end gap-1 rounded-[3px] p-1.5 ${forte}`}><span className="h-1.5 w-1/2 rounded-full bg-white/90" /></span><span className={`w-3 rounded-[3px] ${suave}`} /><span className="absolute left-3 top-2.5 flex gap-0.5"><span className="h-1 w-1 rounded-full bg-white" /><span className="h-1 w-1 rounded-full bg-white/50" /><span className="h-1 w-1 rounded-full bg-white/50" /></span></>}
      {layout === "proximo" && <span className={`flex w-full flex-col justify-end gap-1 rounded-[3px] p-1.5 ${forte}`}><span className="h-1.5 w-1/3 rounded-full bg-white/50" /><span className="h-1.5 w-2/3 rounded-full bg-white/90" /><span className="h-1 w-1/2 rounded-full bg-white/60" /></span>}
      {layout === "cartao" && <><span className={`w-full rounded-[3px] ${forte}`} /><span className="absolute inset-x-3 bottom-1.5 flex h-5 items-center justify-between rounded-[3px] bg-white px-1.5 shadow"><span className="h-1 w-1/2 rounded-full bg-[#7259B5]/50" /><span className="h-2 w-6 rounded-[3px] bg-[#7259B5]/70" /></span></>}
    </span>
  );
}

/** A miniatura de cada layout da agenda: um esquema em caixas, só para reconhecer a forma. */
function MiniaturaDaAgenda({ layout }: { layout: LayoutDaAgenda }) {
  const caixa = "rounded-[3px] bg-[#7259B5]/25";
  const linha = "h-1 rounded-full bg-[#7259B5]/45";
  return (
    <span aria-hidden="true" className="flex h-14 w-full items-stretch gap-1 overflow-hidden rounded-lg bg-black/[.04] p-1.5">
      {layout === "carrossel" && <><span className={`${caixa} w-[34%]`} /><span className={`${caixa} w-[34%]`} /><span className={`${caixa} w-[34%] opacity-60`} /></>}
      {layout === "grade" && <><span className={`${caixa} flex-1`} /><span className={`${caixa} flex-1`} /><span className={`${caixa} flex-1`} /></>}
      {layout === "lista" && <span className="flex w-full flex-col justify-center gap-1.5"><span className="flex items-center gap-1.5"><span className={`${caixa} h-2.5 w-3`} /><span className={`${linha} flex-1`} /></span><span className="flex items-center gap-1.5"><span className={`${caixa} h-2.5 w-3`} /><span className={`${linha} flex-1`} /></span><span className="flex items-center gap-1.5"><span className={`${caixa} h-2.5 w-3`} /><span className={`${linha} w-2/3`} /></span></span>}
      {layout === "calendario" && <><span className="grid flex-1 grid-cols-7 gap-0.5">{Array.from({ length: 21 }, (_, i) => <span key={i} className={`rounded-[2px] ${[3, 4, 11, 17].includes(i) ? "bg-[#7259B5]/70" : "bg-[#7259B5]/20"}`} />)}</span><span className="flex w-[30%] flex-col justify-center gap-1.5"><span className={linha} /><span className={`${linha} w-2/3`} /></span></>}
      {layout === "filtros" && <span className="flex w-full flex-col gap-1.5"><span className="flex gap-1"><span className="h-2 w-5 rounded-full bg-[#7259B5]/70" /><span className="h-2 w-5 rounded-full bg-[#7259B5]/25" /><span className="h-2 w-5 rounded-full bg-[#7259B5]/25" /></span><span className="flex flex-1 gap-1"><span className={`${caixa} flex-1`} /><span className={`${caixa} flex-1`} /><span className={`${caixa} flex-1`} /></span></span>}
    </span>
  );
}

/** A miniatura de cada jeito de mostrar um conteúdo da casa. */
function MiniaturaDoConteudo({ layout }: { layout: JeitoDosConteudos }) {
  const caixa = "rounded-[3px] bg-[#7259B5]/25", linha = "h-1 rounded-full bg-[#7259B5]/45";
  return (
    <span aria-hidden="true" className="flex h-14 w-full items-stretch gap-1.5 overflow-hidden rounded-lg bg-black/[.04] p-1.5">
      {layout === "cartoes" && [0, 1, 2].map(i => <span key={i} className="flex flex-1 flex-col gap-1"><span className={`${caixa} flex-1`} /><span className={`${linha} w-3/4`} /></span>)}
      {layout === "retratos" && [0, 1, 2, 3].map(i => <span key={i} className="flex flex-1 flex-col items-center gap-1"><span className={`${caixa} w-full flex-1`} /><span className={`${linha} w-2/3`} /></span>)}
      {layout === "lista" && <span className="flex w-full flex-col justify-center gap-2">{[0, 1, 2].map(i => <span key={i} className="flex gap-1.5"><span className={`${linha} w-1/5 opacity-60`} /><span className={`${linha} flex-1`} /></span>)}</span>}
    </span>
  );
}

/** A forma de um bloco, no lugar dele na lista. `tipo` é um de TIPOS_DAS_FORMAS_NOVAS; `novo`: ainda não está na página (`bloco` traz o que o chat já entendeu). */
export function FormaDoBloco({ bloco, novo = !bloco, tipo, organizationId, conteudos = [], onClose, onSalvar }: { /** Os conteúdos da casa que o bloco pode mostrar. */ conteudos?: readonly ConteudoDaCasa[]; bloco?: Bloco; novo?: boolean; tipo: TipoDeBloco; organizationId: string; onClose: () => void; onSalvar: (bloco: Bloco) => Promise<string | null> }) {
  const id = useId();
  const b = bloco?.tipo === tipo ? bloco : undefined;
  const [titulo, setTitulo] = useState(b && "titulo" in b ? b.titulo : "");
  const [subtitulo, setSubtitulo] = useState(b?.tipo === "capa" ? b.subtitulo : "");
  const [imagem, setImagem] = useState(b?.tipo === "capa" ? b.imagem : "");
  const [botaoRotulo, setBotaoRotulo] = useState(b?.tipo === "capa" ? b.botao_rotulo : "");
  const [botaoUrl, setBotaoUrl] = useState(b?.tipo === "capa" ? b.botao_url : "");
  const [layoutDestaque, setLayoutDestaque] = useState<LayoutDoDestaque>(b?.tipo === "capa" ? b.layout : LAYOUT_PADRAO_DO_DESTAQUE);
  const [botao2Rotulo, setBotao2Rotulo] = useState(b?.tipo === "capa" ? b.botao2_rotulo : "");
  const [botao2Url, setBotao2Url] = useState(b?.tipo === "capa" ? b.botao2_url : "");
  const [chamada, setChamada] = useState(b?.tipo === "capa" ? b.chamada : "");
  const [info, setInfo] = useState(b?.tipo === "capa" ? b.info : "");
  const [slides, setSlides] = useState<SlideDoDestaque[]>(b?.tipo === "capa" && b.slides.length > 0 ? b.slides : [{ titulo: "", frase: "", imagem: "", botao_rotulo: "", botao_url: "" }]);
  const [esquerda, setEsquerda] = useState<ColunaEmEdicao>(colunaInicial(b?.tipo === "colunas" ? b.esquerda : undefined, "texto"));
  const [direita, setDireita] = useState<ColunaEmEdicao>(colunaInicial(b?.tipo === "colunas" ? b.direita : undefined, "imagem"));
  const [imagens, setImagens] = useState<ImagemEmEdicao[]>(b?.tipo === "galeria" ? b.imagens.map(i => ({ ...i, link: "" })) : [{ url: "https://", alt: "", link: "" }, { url: "https://", alt: "", link: "" }]);
  const [patrocinadores, setPatrocinadores] = useState<ImagemEmEdicao[]>(b?.tipo === "patrocinadores" ? b.itens : [{ url: "https://", alt: "", link: "" }]);
  const [video, setVideo] = useState(b?.tipo === "video" ? (b.provedor === "youtube" ? `https://www.youtube.com/watch?v=${b.id}` : `https://vimeo.com/${b.id}`) : "");
  const [endereco, setEndereco] = useState(b?.tipo === "mapa" ? b.endereco : "");
  const [layoutAgenda, setLayoutAgenda] = useState<LayoutDaAgenda>(b?.tipo === "agenda" ? b.layout : LAYOUT_PADRAO_DA_AGENDA);
  const doConteudo = b?.tipo === "conteudos" ? b : tipo === "conteudos" && conteudos[0] ? blocoDoConteudo(conteudos[0]) : null;
  const [conteudoId, setConteudoId] = useState(doConteudo?.conteudo_id ?? ""), [jeito, setJeito] = useState<JeitoDosConteudos>(doConteudo?.layout ?? "cartoes"), [limite, setLimite] = useState(doConteudo?.limite ?? 0);
  const [tituloDoConteudo, setTituloDoConteudo] = useState(doConteudo?.titulo ?? "");
  const inicial = b?.tipo === "contagem" ? partesNoFuso(b.ate, FUSO) : { dia: "", hora: "20:00" };
  const [dia, setDia] = useState(inicial.dia);
  const [hora, setHora] = useState(inicial.hora);
  const [depois, setDepois] = useState(b?.tipo === "contagem" ? b.depois : "Já começou!");
  const [perguntas, setPerguntas] = useState<PerguntaEmEdicao[]>(b?.tipo === "faq" ? b.itens : [{ pergunta: "", resposta: "" }]);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function entrada(): unknown {
    switch (tipo) {
      case "capa": return { tipo, layout: layoutDestaque, titulo, subtitulo, imagem, botao_rotulo: botaoRotulo, botao_url: botaoUrl, botao2_rotulo: botao2Rotulo, botao2_url: botao2Url, chamada, info, slides: layoutDestaque === "carrossel" ? slides : [] };
      case "colunas": return { tipo, esquerda: entradaDaColuna(esquerda), direita: entradaDaColuna(direita) };
      case "galeria": return { tipo, titulo, imagens: imagens.map(i => ({ url: i.url, alt: i.alt })) };
      case "video": return { tipo, titulo, url: video };
      case "mapa": return { tipo, titulo, endereco };
      case "contagem": return { tipo, titulo, depois, ate: instanteNoFuso(dia, hora, FUSO) ?? "" };
      case "faq": return { tipo, titulo, itens: perguntas };
      case "patrocinadores": return { tipo, titulo, itens: patrocinadores };
      case "agenda": return { tipo, titulo, layout: layoutAgenda };
      case "conteudos": return { tipo, titulo: tituloDoConteudo, conteudo_id: conteudoId, layout: jeito, limite };
      default: return { tipo };
    }
  }

  async function salvar() {
    const leitura = lerBloco(entrada());
    if (!leitura.ok) { setErro(leitura.erro); return; }
    setSalvando(true);
    const problema = await onSalvar(leitura.bloco);
    setSalvando(false);
    if (problema) { setErro(problema); return; }
    onClose();
  }

  const campoTitulo = (rotulo = "Título (opcional)") => <div><label className={ROTULO} htmlFor={`${id}-titulo`}>{rotulo}</label><input id={`${id}-titulo`} className={CAMPO} value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={120} disabled={salvando} /></div>;
  const mudar = <T,>(lista: T[], indice: number, valor: Partial<T>): T[] => lista.map((x, i) => (i === indice ? { ...x, ...valor } : x));

  return (
    <NaPagina titulo={`${novo ? "Novo bloco: " : ""}${ROTULO_DO_TIPO_DE_BLOCO[tipo]}`} ocupado={salvando} aoFechar={onClose}
      pe={<><button type="button" className={DESISTIR} disabled={salvando} onClick={onClose}>Cancelar</button><button type="button" className={FAZER} disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : novo ? "Acrescentar" : "Salvar"}</button></>}>
      <div className="space-y-4">
        {erro && <Aviso texto={erro} />}
        {tipo === "capa" && (
          <>
            <fieldset>
              <legend className={ROTULO}>Como mostrar o destaque</legend>
              <div className="grid grid-cols-2 gap-2.5">
                {LAYOUTS_DO_DESTAQUE.map(opcao => (
                  <label key={opcao} className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border p-2.5 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[#7259B5] ${layoutDestaque === opcao ? "border-[#7259B5] bg-[#7259B5]/[.06] ring-1 ring-[#7259B5]" : "border-black/[.12] hover:bg-black/[.02]"}`}>
                    <input type="radio" name={`${id}-layout`} value={opcao} checked={layoutDestaque === opcao} onChange={() => setLayoutDestaque(opcao)} disabled={salvando} className="sr-only" />
                    <MiniaturaDoDestaque layout={opcao} />
                    <span className="text-[0.8125rem] font-normal text-[#282525]">{ROTULO_DO_LAYOUT_DO_DESTAQUE[opcao].nome}</span>
                    <span className="text-[0.6875rem] leading-snug text-black/55">{ROTULO_DO_LAYOUT_DO_DESTAQUE[opcao].frase}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {layoutDestaque === "proximo" ? (
              <p className="rounded-xl border border-black/[.08] bg-black/[.02] p-3 text-[0.75rem] leading-relaxed text-black/65">Nada a preencher. O destaque mostra o próximo evento publicado da loja, com a imagem, a data, o espaço, o preço e o botão para escolher ingressos. Quando o evento muda, o destaque muda. Sem evento publicado com sessão por vir, ele não aparece.</p>
            ) : layoutDestaque === "carrossel" ? (
              <>
                <ul className="space-y-2">
                  {slides.map((sl, i) => (
                    <li key={i} className="space-y-1.5 rounded-xl border border-black/[.08] p-3">
                      <div className="flex items-center justify-between"><span className="text-[0.6875rem] text-black/55">Destaque {i + 1}</span>{slides.length > 1 && <button type="button" onClick={() => setSlides(slides.filter((_, j) => j !== i))} disabled={salvando} aria-label={`Tirar o destaque ${i + 1}`} className="flex h-7 w-7 items-center justify-center rounded-xl text-black/35 hover:bg-black/[.05] hover:text-[#B23B3B]"><Trash2 size={13} aria-hidden="true" /></button>}</div>
                      <input aria-label={`Título do destaque ${i + 1}`} className={CAMPO} value={sl.titulo} onChange={e => setSlides(mudar(slides, i, { titulo: e.target.value }))} maxLength={120} placeholder="Título" disabled={salvando} />
                      <input aria-label={`Frase do destaque ${i + 1}`} className={CAMPO} value={sl.frase} onChange={e => setSlides(mudar(slides, i, { frase: e.target.value }))} maxLength={200} placeholder="Frase de apoio (opcional)" disabled={salvando} />
                      <CampoDeImagem id={`${id}-sl-${i}`} ariaLabel={`Imagem do destaque ${i + 1}`} valor={sl.imagem} onChange={imagem => setSlides(mudar(slides, i, { imagem }))} organizationId={organizationId} desabilitado={salvando} />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <input aria-label={`Texto do botão do destaque ${i + 1}`} className={CAMPO} value={sl.botao_rotulo} onChange={e => setSlides(mudar(slides, i, { botao_rotulo: e.target.value }))} maxLength={60} placeholder="Botão: texto (opcional)" disabled={salvando} />
                        <input aria-label={`Endereço do botão do destaque ${i + 1}`} className={CAMPO} value={sl.botao_url} onChange={e => setSlides(mudar(slides, i, { botao_url: e.target.value }))} maxLength={500} placeholder="https://" disabled={salvando} />
                      </div>
                    </li>
                  ))}
                </ul>
                {slides.length < MAX_SLIDES_DO_DESTAQUE && <button type="button" onClick={() => setSlides([...slides, { titulo: "", frase: "", imagem: "", botao_rotulo: "", botao_url: "" }])} disabled={salvando} className={`inline-flex items-center gap-1 ${LINK}`}><Plus size={12} aria-hidden="true" /> Outro destaque</button>}
                <p className="text-[0.75rem] text-black/55">De 1 a {MAX_SLIDES_DO_DESTAQUE} destaques. Passam sozinhos a cada 6 segundos, param quando a pessoa passa o mouse e têm botão de pausa.</p>
              </>
            ) : (
              <>
                <div><label className={ROTULO} htmlFor={`${id}-titulo`}>Título</label><input id={`${id}-titulo`} className={CAMPO} value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={120} placeholder="Hamlet, em cartaz até 6 de dezembro" disabled={salvando} /></div>
                <div><label className={ROTULO} htmlFor={`${id}-sub`}>Frase de apoio (opcional)</label><input id={`${id}-sub`} className={CAMPO} value={subtitulo} onChange={e => setSubtitulo(e.target.value)} maxLength={200} placeholder="Uma montagem íntima, com 14 atores." disabled={salvando} /></div>
                {(layoutDestaque === "tela_cheia" || layoutDestaque === "dividido") && <div><label className={ROTULO} htmlFor={`${id}-cham`}>Chamada em destaque (opcional, como “Estreia”)</label><input id={`${id}-cham`} className={CAMPO} value={chamada} onChange={e => setChamada(e.target.value)} maxLength={40} disabled={salvando} /></div>}
                {layoutDestaque === "dividido" && <div><label className={ROTULO} htmlFor={`${id}-info`}>Data e local (opcional)</label><input id={`${id}-info`} className={CAMPO} value={info} onChange={e => setInfo(e.target.value)} maxLength={120} placeholder="Sáb, 12 de dezembro, 20h · Teatro Municipal" disabled={salvando} /></div>}
                <CampoDeImagem id={`${id}-img`} rotulo="Imagem (https://…, opcional)" valor={imagem} onChange={setImagem} organizationId={organizationId} desabilitado={salvando} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><label className={ROTULO} htmlFor={`${id}-br`}>Botão: texto (opcional)</label><input id={`${id}-br`} className={CAMPO} value={botaoRotulo} onChange={e => setBotaoRotulo(e.target.value)} maxLength={60} placeholder="Escolher ingressos" disabled={salvando} /></div>
                  <div><label className={ROTULO} htmlFor={`${id}-bu`}>Botão: para onde leva</label><input id={`${id}-bu`} className={CAMPO} value={botaoUrl} onChange={e => setBotaoUrl(e.target.value)} maxLength={500} placeholder="https://" disabled={salvando} /></div>
                </div>
                {(layoutDestaque === "tela_cheia" || layoutDestaque === "dividido") && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><label className={ROTULO} htmlFor={`${id}-b2r`}>Segundo botão: texto (opcional)</label><input id={`${id}-b2r`} className={CAMPO} value={botao2Rotulo} onChange={e => setBotao2Rotulo(e.target.value)} maxLength={60} placeholder="Ver a programação" disabled={salvando} /></div>
                    <div><label className={ROTULO} htmlFor={`${id}-b2u`}>Segundo botão: para onde leva</label><input id={`${id}-b2u`} className={CAMPO} value={botao2Url} onChange={e => setBotao2Url(e.target.value)} maxLength={500} placeholder="https://" disabled={salvando} /></div>
                  </div>
                )}
                <p className="text-[0.75rem] text-black/55">O texto sobre a imagem sai em branco, com um degradê escuro para ler bem. Sem imagem, o destaque usa a cor do site.</p>
              </>
            )}
          </>
        )}
        {tipo === "colunas" && (
          <>
            <CamposDaColuna id={`${id}-e`} nome="Esquerda" coluna={esquerda} onChange={setEsquerda} desabilitado={salvando} organizationId={organizationId} />
            <CamposDaColuna id={`${id}-d`} nome="Direita" coluna={direita} onChange={setDireita} desabilitado={salvando} organizationId={organizationId} />
            <p className="text-[0.75rem] text-black/55">No celular, as colunas ficam uma em cima da outra.</p>
          </>
        )}
        {tipo === "galeria" && (
          <>
            {campoTitulo()}
            <ul className="space-y-2">
              {imagens.map((im, i) => (
                <li key={i} className="space-y-1.5 rounded-xl border border-black/[.08] p-3">
                  <div className="flex items-center justify-between"><span className="text-[0.6875rem] text-black/55">Imagem {i + 1}</span>{imagens.length > 2 && <button type="button" onClick={() => setImagens(imagens.filter((_, j) => j !== i))} disabled={salvando} aria-label={`Tirar a imagem ${i + 1}`} className="flex h-7 w-7 items-center justify-center rounded-xl text-black/45 hover:bg-black/[.05]"><Trash2 size={13} aria-hidden="true" /></button>}</div>
                  <CampoDeImagem id={`${id}-gal-${i}`} ariaLabel={`Endereço da imagem ${i + 1}`} valor={im.url} onChange={url => setImagens(mudar(imagens, i, { url }))} organizationId={organizationId} desabilitado={salvando} />
                  <input aria-label={`Texto alternativo da imagem ${i + 1}`} className={CAMPO} value={im.alt} onChange={e => setImagens(mudar(imagens, i, { alt: e.target.value }))} maxLength={200} placeholder="Descreva a imagem" disabled={salvando} />
                </li>
              ))}
            </ul>
            {imagens.length < 12 && <button type="button" onClick={() => setImagens([...imagens, { url: "https://", alt: "", link: "" }])} disabled={salvando} className={`inline-flex items-center gap-1 ${LINK}`}><Plus size={12} aria-hidden="true" /> Outra imagem</button>}
            <p className="text-[0.75rem] text-black/55">De 2 a 12 imagens, em quadrados.</p>
          </>
        )}
        {tipo === "video" && (
          <>
            {campoTitulo()}
            <div><label className={ROTULO} htmlFor={`${id}-video`}>Endereço do vídeo (YouTube ou Vimeo)</label><input id={`${id}-video`} className={CAMPO} value={video} onChange={e => setVideo(e.target.value)} maxLength={300} placeholder="https://www.youtube.com/watch?v=…" disabled={salvando} /></div>
            <p className="text-[0.75rem] text-black/55">Cole o endereço da página do vídeo. Só YouTube e Vimeo.</p>
          </>
        )}
        {tipo === "mapa" && (
          <>
            {campoTitulo()}
            <div><label className={ROTULO} htmlFor={`${id}-end`}>Endereço</label><input id={`${id}-end`} className={CAMPO} value={endereco} onChange={e => setEndereco(e.target.value)} maxLength={200} placeholder="Rua Exemplo, 100, São Paulo" disabled={salvando} /></div>
            <p className="text-[0.75rem] text-black/55">O mapa do Google aparece no site, com o endereço escrito embaixo.</p>
          </>
        )}
        {tipo === "contagem" && (
          <>
            {campoTitulo("Título (opcional, como “Faltam”)")}
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={ROTULO} htmlFor={`${id}-dia`}>Dia do fim</label><input id={`${id}-dia`} type="date" className={CAMPO} value={dia} onChange={e => setDia(e.target.value)} disabled={salvando} /></div>
              <div><label className={ROTULO} htmlFor={`${id}-hora`}>Hora</label><input id={`${id}-hora`} type="time" className={CAMPO} value={hora} onChange={e => setHora(e.target.value)} disabled={salvando} /></div>
            </div>
            <div><label className={ROTULO} htmlFor={`${id}-depois`}>Frase depois que acabar</label><input id={`${id}-depois`} className={CAMPO} value={depois} onChange={e => setDepois(e.target.value)} maxLength={120} disabled={salvando} /></div>
            <p className="text-[0.75rem] text-black/55">A hora é a de Brasília.</p>
          </>
        )}
        {tipo === "faq" && (
          <>
            {campoTitulo()}
            <ul className="space-y-2">
              {perguntas.map((p, i) => (
                <li key={i} className="space-y-1.5 rounded-xl border border-black/[.08] p-3">
                  <div className="flex items-center justify-between"><span className="text-[0.6875rem] text-black/55">Pergunta {i + 1}</span>{perguntas.length > 1 && <button type="button" onClick={() => setPerguntas(perguntas.filter((_, j) => j !== i))} disabled={salvando} aria-label={`Tirar a pergunta ${i + 1}`} className="flex h-7 w-7 items-center justify-center rounded-xl text-black/45 hover:bg-black/[.05]"><Trash2 size={13} aria-hidden="true" /></button>}</div>
                  <input aria-label={`Pergunta ${i + 1}`} className={CAMPO} value={p.pergunta} onChange={e => setPerguntas(mudar(perguntas, i, { pergunta: e.target.value }))} maxLength={200} disabled={salvando} />
                  <textarea aria-label={`Resposta ${i + 1}`} rows={3} className={AREA} value={p.resposta} onChange={e => setPerguntas(mudar(perguntas, i, { resposta: e.target.value }))} maxLength={2000} placeholder="Resposta" disabled={salvando} />
                  <MelhorarTexto texto={p.resposta} max={2000} aoUsar={resposta => setPerguntas(l => mudar(l, i, { resposta }))} desabilitado={salvando} />
                </li>
              ))}
            </ul>
            {perguntas.length < 20 && <button type="button" onClick={() => setPerguntas([...perguntas, { pergunta: "", resposta: "" }])} disabled={salvando} className={`inline-flex items-center gap-1 ${LINK}`}><Plus size={12} aria-hidden="true" /> Outra pergunta</button>}
          </>
        )}
        {tipo === "agenda" && (
          <>
            <div><label className={ROTULO} htmlFor={`${id}-titulo`}>Título (opcional, como “Em cartaz”)</label><input id={`${id}-titulo`} className={CAMPO} value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={120} disabled={salvando} /></div>
            <fieldset>
              <legend className={ROTULO}>Como mostrar os eventos</legend>
              <div className="grid grid-cols-2 gap-2.5">
                {LAYOUTS_DA_AGENDA.map(opcao => (
                  <label key={opcao} className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border p-2.5 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[#7259B5] ${layoutAgenda === opcao ? "border-[#7259B5] bg-[#7259B5]/[.06] ring-1 ring-[#7259B5]" : "border-black/[.12] hover:bg-black/[.02]"}`}>
                    <input type="radio" name={`${id}-layout`} value={opcao} checked={layoutAgenda === opcao} onChange={() => setLayoutAgenda(opcao)} disabled={salvando} className="sr-only" />
                    <MiniaturaDaAgenda layout={opcao} />
                    <span className="text-[0.8125rem] font-normal text-[#282525]">{ROTULO_DO_LAYOUT_DA_AGENDA[opcao].nome}</span>
                    <span className="text-[0.6875rem] leading-snug text-black/55">{ROTULO_DO_LAYOUT_DA_AGENDA[opcao].frase}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <p className="text-[0.75rem] text-black/55">Os eventos publicados da loja com sessão por vir entram sozinhos e a lista se atualiza sozinha. Trocar o layout não muda nada além da forma.</p>
          </>
        )}
        {tipo === "conteudos" && (
          <>
            <fieldset>
              <legend className={ROTULO}>O que mostrar</legend>
              <div className="flex flex-wrap gap-1.5">
                {conteudos.map(c => <button key={c.id} type="button" aria-pressed={c.id === conteudoId} disabled={salvando} onClick={() => { const novoBloco = blocoDoConteudo(c), antes = conteudos.find(x => x.id === conteudoId); setConteudoId(c.id); setJeito(novoBloco.layout); setLimite(novoBloco.limite); if (!tituloDoConteudo || tituloDoConteudo === antes?.nome) setTituloDoConteudo(c.nome); }} className={escolha(c.id === conteudoId)}>{c.nome}</button>)}
              </div>
            </fieldset>
            <fieldset>
              <legend className={ROTULO}>Quantos</legend>
              <div className="flex flex-wrap gap-1.5">
                {[...new Set([3, 4, 6, 8, 12, limite])].filter(n => n > 0).sort((x, y) => x - y).map(n => <button key={n} type="button" aria-pressed={n === limite} disabled={salvando} onClick={() => setLimite(n)} className={escolha(n === limite)}>{n}</button>)}
                <button type="button" aria-pressed={limite === 0} disabled={salvando} onClick={() => setLimite(0)} className={escolha(limite === 0)}>todos</button>
              </div>
            </fieldset>
            <fieldset>
              <legend className={ROTULO}>Como mostrar</legend>
              <div className="grid grid-cols-3 gap-2">
                {JEITOS_DOS_CONTEUDOS.map(opcao => (
                  <label key={opcao} className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border p-2 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[#7259B5] ${jeito === opcao ? "border-[#7259B5] bg-[#7259B5]/[.06] ring-1 ring-[#7259B5]" : "border-black/[.12] hover:bg-black/[.02]"}`}>
                    <input type="radio" name={`${id}-jeito`} value={opcao} checked={jeito === opcao} onChange={() => setJeito(opcao)} disabled={salvando} className="sr-only" />
                    <MiniaturaDoConteudo layout={opcao} />
                    <span className="text-[0.8125rem] font-normal text-[#282525]">{ROTULO_DO_JEITO[opcao].nome}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div><label className={ROTULO} htmlFor={`${id}-tc`}>Título (opcional)</label><input id={`${id}-tc`} className={CAMPO} value={tituloDoConteudo} onChange={e => setTituloDoConteudo(e.target.value)} maxLength={120} disabled={salvando} /></div>
            <p className="text-[0.75rem] text-black/55">Aparece o que está no ar em Conteúdos, e muda sozinho quando você muda lá.</p>
          </>
        )}
        {tipo === "patrocinadores" && (
          <>
            {campoTitulo("Título (opcional, como “Patrocínio”)")}
            <ul className="space-y-2">
              {patrocinadores.map((p, i) => (
                <li key={i} className="space-y-1.5 rounded-xl border border-black/[.08] p-3">
                  <div className="flex items-center justify-between"><span className="text-[0.6875rem] text-black/55">Patrocinador {i + 1}</span>{patrocinadores.length > 1 && <button type="button" onClick={() => setPatrocinadores(patrocinadores.filter((_, j) => j !== i))} disabled={salvando} aria-label={`Tirar o patrocinador ${i + 1}`} className="flex h-7 w-7 items-center justify-center rounded-xl text-black/45 hover:bg-black/[.05]"><Trash2 size={13} aria-hidden="true" /></button>}</div>
                  <CampoDeImagem id={`${id}-pat-${i}`} ariaLabel={`Endereço do logo ${i + 1}`} valor={p.url} onChange={url => setPatrocinadores(mudar(patrocinadores, i, { url }))} organizationId={organizationId} desabilitado={salvando} />
                  <input aria-label={`Nome do patrocinador ${i + 1}`} className={CAMPO} value={p.alt} onChange={e => setPatrocinadores(mudar(patrocinadores, i, { alt: e.target.value }))} maxLength={200} placeholder="Nome (texto alternativo do logo)" disabled={salvando} />
                  <input aria-label={`Site do patrocinador ${i + 1}`} className={CAMPO} value={p.link} onChange={e => setPatrocinadores(mudar(patrocinadores, i, { link: e.target.value }))} maxLength={500} placeholder="Site (https://…, opcional)" disabled={salvando} />
                </li>
              ))}
            </ul>
            {patrocinadores.length < 12 && <button type="button" onClick={() => setPatrocinadores([...patrocinadores, { url: "https://", alt: "", link: "" }])} disabled={salvando} className={`inline-flex items-center gap-1 ${LINK}`}><Plus size={12} aria-hidden="true" /> Outro patrocinador</button>}
          </>
        )}
      </div>
    </NaPagina>
  );
}

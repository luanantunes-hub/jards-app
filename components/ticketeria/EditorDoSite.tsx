"use client";

import { CampoRico } from "@/components/ticketeria/CampoRico";
import { semMarcas } from "@/lib/ticketeria/texto-rico";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowDown, ArrowUp, Copy, ExternalLink, Eye, GripVertical, PencilLine, Plus, Trash2, X } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { partesNoFuso } from "@/lib/ticketeria/eventos";
import { copiaDeUmaPagina, duplicarBloco, enderecoDaPrevia, moverBloco, type ModoDaPrevia } from "@/lib/ticketeria/editor-site";
import { PreviaDoSite } from "@/components/ticketeria/PreviaDoSite";
import { CampoDeImagem } from "@/components/ticketeria/CampoDeImagem";
import { VersoesDaPagina } from "@/components/ticketeria/VersoesDoSite";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";
import { LojaDoSite, MelhorarTexto } from "@/components/ticketeria/MelhorarTexto";
import { DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { perguntarATela, useReescrita } from "@/components/ticketeria/useReescrita";
import { entenderNoSite, nomeDoBloco, trocarNosBlocos, type ContextoDoSite, type DoSite, type EntendidoNoSite } from "@/lib/ticketeria/chat-do-site";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import type { JeitoDoTexto } from "@/lib/ticketeria/texto-do-site";
import { blocosDoJson, lerBloco, lerSeo, ordemDasPaginas, ROTULO_DO_JEITO, ROTULO_DO_LAYOUT_DA_AGENDA, ROTULO_DO_LAYOUT_DO_DESTAQUE, ROTULO_DO_TIPO_DE_BLOCO, slugDaPagina, type Bloco, type TipoDeBloco } from "@/lib/ticketeria/site";
import { lerConteudo } from "@/lib/ticketeria/conteudos";
import type { ConteudoDaCasa } from "@/lib/ticketeria/chat-do-site";
import { EscolherBloco, FormaDoBloco, TIPOS_DAS_FORMAS_NOVAS } from "@/components/ticketeria/BlocosDoSite";

/** Um evento da loja: a fonte de um bloco de ingressos. */
export type EventoParaBloco = { id: string; titulo: string; situacao: string };

/** Um espaço da Produção da organização: a fonte de um bloco de programação. */
export type EspacoDaProgramacao = { id: string; nome: string };

type Pagina = { id: string; slug: string; titulo: string; ordem: number; blocos: Bloco[]; blocos_publicados: Bloco[] | null; publicada_em: string | null; descricao: string | null; imagem_url: string | null };

const CAMPO = "h-10 w-full rounded-xl border border-black/[.12] bg-white px-3 text-[0.8125rem] text-[#282525] outline-none transition placeholder:text-black/30 focus:border-[#7259B5]/40 focus:ring-2 focus:ring-[#7259B5]/10 disabled:opacity-50";
const AREA = "w-full rounded-xl border border-black/[.12] bg-white px-3 py-2.5 text-[0.8125rem] text-[#282525] outline-none transition focus:border-[#7259B5]/40 focus:ring-2 focus:ring-[#7259B5]/10 disabled:opacity-50";
const ROTULO = "mb-1.5 block text-[0.6875rem] font-normal text-black/55";
const BOTAO = "inline-flex h-9 items-center gap-1.5 rounded-xl border border-black/[.12] px-3 text-[0.75rem] font-normal text-black/60 transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";

const ICONE = "flex h-8 w-7 items-center justify-center rounded-xl text-black/45 hover:bg-black/[.05] focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-30 sm:w-8";

const resumoDoBloco = (bloco: Bloco, espacos: readonly EspacoDaProgramacao[], eventos: readonly EventoParaBloco[] = [], conteudos: readonly ConteudoDaCasa[] = []): string => {
  switch (bloco.tipo) {
    case "titulo": return bloco.texto.slice(0, 120);
    case "texto": return semMarcas(bloco.texto).slice(0, 120);
    case "imagem": return bloco.alt;
    case "botao": return `${bloco.rotulo} → ${bloco.url}`;
    case "programacao": {
      const espaco = espacos.find(item => item.id === bloco.espaco_id)?.nome;
      return [bloco.titulo, espaco ? `as sessões de ${espaco}` : "sem espaço: o bloco não mostra nada"].filter(Boolean).join(" · ");
    }
    case "ingressos": {
      const evento = eventos.find(item => item.id === bloco.evento_id);
      return [bloco.titulo, evento ? `as sessões de ${evento.titulo}${evento.situacao === "publicado" ? "" : " (o evento ainda não está publicado: o bloco não mostra nada)"}` : "sem evento: o bloco não mostra nada"].filter(Boolean).join(" · ");
    }
    case "conteudos": {
      const conteudo = conteudos.find(item => item.id === bloco.conteudo_id);
      return [bloco.titulo, conteudo ? `${bloco.limite ? `${bloco.limite} de ` : "tudo em "}${conteudo.nome} · ${ROTULO_DO_JEITO[bloco.layout].nome.toLowerCase()}` : "sem conteúdo: o bloco não mostra nada"].filter(Boolean).join(" · ");
    }
    case "contato": return [bloco.endereco, bloco.telefone, bloco.email].filter(Boolean).join(" · ");
    case "capa": return [ROTULO_DO_LAYOUT_DO_DESTAQUE[bloco.layout].nome, bloco.layout === "carrossel" ? `${bloco.slides.length} ${bloco.slides.length === 1 ? "destaque" : "destaques"}` : bloco.layout === "proximo" ? "o próximo evento" : bloco.titulo, bloco.layout === "carrossel" || bloco.layout === "proximo" ? "" : bloco.subtitulo].filter(Boolean).join(" · ");
    case "colunas": return `${bloco.esquerda.tipo === "texto" ? "texto" : "imagem"} e ${bloco.direita.tipo === "texto" ? "texto" : "imagem"}`;
    case "galeria": return [bloco.titulo, `${bloco.imagens.length} imagens`].filter(Boolean).join(" · ");
    case "video": return [bloco.titulo, bloco.provedor === "youtube" ? "YouTube" : "Vimeo"].filter(Boolean).join(" · ");
    case "mapa": return [bloco.titulo, bloco.endereco].filter(Boolean).join(" · ");
    case "contagem": return [bloco.titulo, `até ${partesNoFuso(bloco.ate, "America/Sao_Paulo").dia.split("-").reverse().join("/")} ${partesNoFuso(bloco.ate, "America/Sao_Paulo").hora}`].filter(Boolean).join(" · ");
    case "faq": return [bloco.titulo, `${bloco.itens.length} ${bloco.itens.length === 1 ? "pergunta" : "perguntas"}`].filter(Boolean).join(" · ");
    case "agenda": return [bloco.titulo, `os eventos da loja · ${ROTULO_DO_LAYOUT_DA_AGENDA[bloco.layout].nome.toLowerCase()}`].filter(Boolean).join(" · ");
    case "patrocinadores": return [bloco.titulo, `${bloco.itens.length} ${bloco.itens.length === 1 ? "patrocinador" : "patrocinadores"}`].filter(Boolean).join(" · ");
  }
};

/** A forma dos blocos de sempre (título, texto, imagem, botão, programação, ingressos, contato), no lugar deles na lista. */
export function FormaComum({ bloco, novo = !bloco, jeito, tipoInicial, organizationId, espacos, eventos = [], onClose, onSalvar }: { bloco?: Bloco; /** Ainda não está na página: `bloco` traz o que o chat já entendeu. */ novo?: boolean; /** O chat pediu para a IA reescrever o texto deste jeito. */ jeito?: JeitoDoTexto; organizationId: string; tipoInicial: TipoDeBloco; espacos: readonly EspacoDaProgramacao[]; eventos?: readonly EventoParaBloco[]; onClose: () => void; onSalvar: (bloco: Bloco) => Promise<string | null> }) {
  const tipo = bloco?.tipo ?? tipoInicial;
  const [texto, setTexto] = useState(bloco && (bloco.tipo === "titulo" || bloco.tipo === "texto") ? bloco.texto : "");
  const [url, setUrl] = useState(bloco && (bloco.tipo === "imagem" || bloco.tipo === "botao") ? bloco.url : "https://");
  const [alt, setAlt] = useState(bloco?.tipo === "imagem" ? bloco.alt : "");
  const [rotulo, setRotulo] = useState(bloco?.tipo === "botao" ? bloco.rotulo : "");
  const [tituloProg, setTituloProg] = useState(bloco?.tipo === "programacao" ? bloco.titulo : "Programação");
  const [espacoId, setEspacoId] = useState(bloco?.tipo === "programacao" && bloco.espaco_id ? bloco.espaco_id : espacos[0]?.id ?? "");
  const [tituloIng, setTituloIng] = useState(bloco?.tipo === "ingressos" ? bloco.titulo : "Ingressos");
  const [eventoId, setEventoId] = useState(bloco?.tipo === "ingressos" && bloco.evento_id ? bloco.evento_id : eventos.find(e => e.situacao === "publicado")?.id ?? eventos[0]?.id ?? "");
  const [email, setEmail] = useState(bloco?.tipo === "contato" ? bloco.email : "");
  const [telefone, setTelefone] = useState(bloco?.tipo === "contato" ? bloco.telefone : "");
  const [endereco, setEndereco] = useState(bloco?.tipo === "contato" ? bloco.endereco : "");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function salvar() {
    if (tipo === "programacao" && !espacos.some(espaco => espaco.id === espacoId)) { setErro("Escolha o espaço da Produção de onde vem a programação."); return; }
    if (tipo === "ingressos" && !eventos.some(evento => evento.id === eventoId)) { setErro("Escolha o evento dos ingressos."); return; }
    const leitura = lerBloco({ tipo, texto, url, alt, rotulo, titulo: tipo === "ingressos" ? tituloIng : tituloProg, espaco_id: espacoId, evento_id: eventoId, email, telefone, endereco });
    if (!leitura.ok) { setErro(leitura.erro); return; }
    setSalvando(true);
    const problema = await onSalvar(leitura.bloco);
    setSalvando(false);
    if (problema) { setErro(problema); return; }
    onClose();
  }

  return (
    <NaPagina titulo={`${novo ? "Novo bloco: " : ""}${ROTULO_DO_TIPO_DE_BLOCO[tipo]}`} ocupado={salvando} aoFechar={onClose}
      pe={<><button type="button" className={DESISTIR} disabled={salvando} onClick={onClose}>Cancelar</button><button type="button" className={FAZER} disabled={salvando} onClick={() => void salvar()}>{salvando ? "Salvando…" : novo ? "Acrescentar" : "Salvar"}</button></>}>
      <div className="space-y-4">
        {erro && <Aviso texto={erro} />}
        {tipo === "titulo" && <div><label className={ROTULO} htmlFor="bl-texto">Título</label><input id="bl-texto" className={CAMPO} value={texto} onChange={event => setTexto(event.target.value)} maxLength={120} disabled={salvando} /></div>}
        {tipo === "texto" && <div><CampoRico id="bl-texto" rotulo="Texto" valor={texto} onChange={setTexto} max={5000} linhas={7} desabilitado={salvando} /><MelhorarTexto texto={texto} max={5000} aoUsar={setTexto} desabilitado={salvando} jaPedido={jeito} /></div>}
        {tipo === "imagem" && (
          <>
            <CampoDeImagem id="bl-url" rotulo="Endereço da imagem (https://…) ou da biblioteca" valor={url} onChange={setUrl} organizationId={organizationId} desabilitado={salvando} />
            <div><label className={ROTULO} htmlFor="bl-alt">Descreva a imagem (texto alternativo)</label><input id="bl-alt" className={CAMPO} value={alt} onChange={event => setAlt(event.target.value)} maxLength={200} placeholder="Fachada do teatro à noite" disabled={salvando} /></div>
          </>
        )}
        {tipo === "botao" && (
          <>
            <div><label className={ROTULO} htmlFor="bl-rotulo">Texto do botão</label><input id="bl-rotulo" className={CAMPO} value={rotulo} onChange={event => setRotulo(event.target.value)} maxLength={60} placeholder="Comprar ingressos" disabled={salvando} /></div>
            <div><label className={ROTULO} htmlFor="bl-url">Para onde leva (https://…)</label><input id="bl-url" className={CAMPO} value={url} onChange={event => setUrl(event.target.value)} maxLength={500} disabled={salvando} /></div>
          </>
        )}
        {tipo === "programacao" && (
          <>
            <div><label className={ROTULO} htmlFor="bl-prog">Título (opcional)</label><input id="bl-prog" className={CAMPO} value={tituloProg} onChange={event => setTituloProg(event.target.value)} maxLength={120} disabled={salvando} /></div>
            {espacos.length === 0 ? (
              <p className="text-[0.75rem] text-black/55">A programação vem dos espaços da Produção, e esta organização não tem nenhum. Cadastre um espaço na Produção para mostrar as sessões dele aqui.</p>
            ) : (
              <div><span className={ROTULO}>Espaço</span><Dropdown ariaLabel="Espaço da programação" value={espacoId} onChange={setEspacoId} disabled={salvando} options={espacos.map(espaco => ({ value: espaco.id, label: espaco.nome }))} /></div>
            )}
            <p className="text-[0.75rem] text-black/55">Mostra as sessões confirmadas do espaço, de hoje em diante.</p>
          </>
        )}
        {tipo === "ingressos" && (
          <>
            <div><label className={ROTULO} htmlFor="bl-ing">Título (opcional)</label><input id="bl-ing" className={CAMPO} value={tituloIng} onChange={event => setTituloIng(event.target.value)} maxLength={120} disabled={salvando} /></div>
            {eventos.length === 0 ? (
              <p className="text-[0.75rem] text-black/55">Os ingressos vêm dos eventos da loja, e ainda não há nenhum. Crie e publique um evento para mostrar as sessões dele aqui.</p>
            ) : (
              <div><span className={ROTULO}>Evento</span><Dropdown ariaLabel="Evento dos ingressos" value={eventoId} onChange={setEventoId} disabled={salvando} options={eventos.map(evento => ({ value: evento.id, label: evento.situacao === "publicado" ? evento.titulo : `${evento.titulo} (não publicado)` }))} /></div>
            )}
            <p className="text-[0.75rem] text-black/55">Mostra as sessões que ainda vão acontecer, cada uma com o botão que leva à compra. O evento precisa estar publicado.</p>
          </>
        )}
        {tipo === "contato" && (
          <>
            <div><label className={ROTULO} htmlFor="bl-end">Endereço</label><input id="bl-end" className={CAMPO} value={endereco} onChange={event => setEndereco(event.target.value)} maxLength={200} disabled={salvando} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label className={ROTULO} htmlFor="bl-tel">Telefone</label><input id="bl-tel" className={CAMPO} value={telefone} onChange={event => setTelefone(event.target.value)} maxLength={40} disabled={salvando} /></div>
              <div><label className={ROTULO} htmlFor="bl-email">E-mail</label><input id="bl-email" type="email" className={CAMPO} value={email} onChange={event => setEmail(event.target.value)} maxLength={254} disabled={salvando} /></div>
            </div>
            <p className="text-[0.75rem] text-black/55">O que você escrever aqui fica público no site.</p>
          </>
        )}
      </div>
    </NaPagina>
  );
}

function PaginaNova({ siteId, organizationId, sugerido, existentes, onClose, onCreated }: { siteId: string; organizationId: string; /** O título que a pessoa disse no chat. */ sugerido: string; existentes: Pagina[]; onClose: () => void; onCreated: (slug: string) => void }) {
  const [titulo, setTitulo] = useState(sugerido);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function criar() {
    const limpo = titulo.trim();
    if (limpo === "" || limpo.length > 120) { setErro("Dê um título à página (até 120 letras)."); return; }
    const slug = slugDaPagina(limpo, new Set(existentes.map(pagina => pagina.slug)));
    setSalvando(true);
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_site_paginas").insert({ organization_id: organizationId, site_id: siteId, slug, titulo: limpo, ordem: Math.min(1000, Math.max(0, ...existentes.map(pagina => pagina.ordem)) + 10), blocos: [] });
    setSalvando(false);
    if (error) { setErro(error.code === "42501" ? "Você não pode criar páginas neste site." : "Não foi possível criar a página. Tente de novo."); return; }
    onCreated(slug);
    onClose();
  }

  return (
    <NaPagina titulo="Nova página" ocupado={salvando} aoFechar={onClose}
      pe={<><button type="button" className={DESISTIR} disabled={salvando} onClick={onClose}>Cancelar</button><button type="button" className={FAZER} disabled={salvando || titulo.trim() === ""} onClick={() => void criar()}>{salvando ? "Criando…" : "Criar página"}</button></>}>
      <div className="space-y-4">
        {erro && <Aviso texto={erro} />}
        <div><label className={ROTULO} htmlFor="pg-titulo">Título da página</label><input id="pg-titulo" onKeyDown={e => { if (e.key === "Enter" && titulo.trim()) void criar(); }} className={CAMPO} value={titulo} onChange={event => setTitulo(event.target.value)} placeholder="Quem somos" maxLength={120} disabled={salvando} /></div>
        <p className="text-[0.75rem] text-black/55">O endereço sai do título (Quem somos fica em /quem-somos).</p>
      </div>
    </NaPagina>
  );
}

/** A descrição e a imagem de compartilhamento de uma página: o que buscadores e redes sociais mostram. Salvam na hora, sem publicar de novo. */
function SeoDaPagina({ pagina, aberto, organizationId, podeEditar, onSalvo }: { aberto: boolean; pagina: Pagina; organizationId: string; podeEditar: boolean; onSalvo: () => void }) {
  const [descricao, setDescricao] = useState(pagina.descricao ?? "");
  const [imagem, setImagem] = useState(pagina.imagem_url ?? "");
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null);
  const mudou = descricao.trim() !== (pagina.descricao ?? "") || imagem.trim() !== (pagina.imagem_url ?? "");

  async function salvar() {
    const leitura = lerSeo({ descricao, imagem });
    if (!leitura.ok) { setAviso({ erro: true, texto: leitura.erro }); return; }
    setSalvando(true);
    setAviso(null);
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_site_paginas").update({ descricao: leitura.descricao, imagem_url: leitura.imagem_url }).eq("id", pagina.id);
    setSalvando(false);
    if (error) { setAviso({ erro: true, texto: error.code === "42501" ? "Você não pode mudar este site." : "Não foi possível salvar. Tente de novo." }); return; }
    setAviso({ erro: false, texto: "Salvo." });
    onSalvo();
  }

  return (
    <details open={aberto || undefined} className="mt-6 rounded-xl border bg-white" style={{ borderColor: "rgba(13,13,13,.08)" }}>
      <summary className="cursor-pointer px-4 py-3 text-[0.75rem] font-normal text-black/60 hover:text-black/80">Buscadores e redes sociais</summary>
      <div className="space-y-3 border-t px-4 py-4" style={{ borderColor: "rgba(13,13,13,.06)" }}>
        <div><label className={ROTULO} htmlFor="seo-descricao">Descrição (até 300 letras)</label><textarea id="seo-descricao" rows={3} className={AREA} value={descricao} onChange={event => setDescricao(event.target.value)} maxLength={300} disabled={!podeEditar || salvando} />{podeEditar && <MelhorarTexto texto={descricao} max={300} aoUsar={setDescricao} desabilitado={salvando} />}</div>
        <CampoDeImagem id="seo-imagem" rotulo="Imagem de compartilhamento (https://…) ou da biblioteca" valor={imagem} onChange={setImagem} organizationId={organizationId} desabilitado={!podeEditar} placeholder="https://…/capa.jpg" />
        {aviso && <p role={aviso.erro ? "alert" : "status"} className={`text-[0.75rem] ${aviso.erro ? "text-[#B23B3B]" : "text-black/55"}`}>{aviso.texto}</p>}
        {podeEditar && <button type="button" onClick={() => void salvar()} disabled={salvando || !mudou} className="inline-flex h-9 items-center rounded-xl acao-salvar px-3.5 text-[0.75rem] font-normal text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-40">{salvando ? "Salvando…" : "Salvar"}</button>}
      </div>
    </details>
  );
}

type Aberto = { tipo: "bloco"; /** null: um bloco novo. */ indice: number | null; tipoDeBloco: TipoDeBloco; inicial?: Bloco | null; /** Onde o novo entra; null = no fim. */ posicao?: number | null; jeito?: JeitoDoTexto; vez: number } | { tipo: "pagina"; titulo: string; vez: number } | { tipo: "escolher" } | { tipo: "versoes" };
const DICAS = ["Acrescente um texto dizendo: a casa abre uma hora antes", "Leve o mapa para o fim", "Troque Teatro Central por Teatro Novo", "Deixe o texto mais curto", "Mude o tema para noite"];
const SAIDAS = [{ rotulo: "Acrescentar um bloco", frase: "acrescente um bloco" }, { rotulo: "Criar uma página", frase: "crie uma página nova" }, { rotulo: "Mudar o tema", frase: "mude o tema" }];

/** O que o editor divide com a tela do site: a marca com Desfazer, a dúvida, a confirmação que espera um “sim” e o que muda o site inteiro. */
export type ConversaDoSite = {
  marca: Marca | null; duvida: Duvida | null; esperando: boolean; setMarca: (m: Marca | null) => void; setDuvida: React.Dispatch<React.SetStateAction<Duvida | null>>; limpar: () => void;
  /** Faz a pergunta e só segue com o “sim” da pessoa. */ perguntar: (frase: string, texto: string, sim: string, fazer: () => Promise<void>) => void; responderSim: () => Promise<void>; aplicarNoSite: (e: DoSite, frase: string) => Promise<void>;
};

/**
 * O editor do site em TELA INTEIRA (pedido do dono em 20/11/2026): por cima do painel, o editor das páginas à esquerda e a prévia da página de verdade à direita. O rascunho salva a cada
 * mudança, com Desfazer, e "Publicar esta página" põe no ar. Nada abre por cima dele (Luan, 23/12/2026): o bloco se edita no lugar dele na lista, e o chat no pé é mais um caminho. Em
 * tela estreita (celular), um botão alterna entre o editor e a prévia. `onFechar` volta para a tela do site.
 */
export function EditorDoSite({ lojaId, siteId, nomeDoSite, organizationId, podeEditar, espacos, eventos = [], fraseInicial = null, conversa, versaoDoSite = 0, onFechar }: { lojaId: string; siteId: string; nomeDoSite: string; organizationId: string; podeEditar: boolean; espacos: readonly EspacoDaProgramacao[]; eventos?: readonly EventoParaBloco[]; /** O pedido feito na tela do site, para o editor atender ao abrir. */ fraseInicial?: string | null; conversa: ConversaDoSite; /** Sobe quando o tema, o menu ou a cor mudam: a prévia recarrega. */ versaoDoSite?: number; onFechar: () => void }) {
  const [paginas, setPaginas] = useState<Pagina[] | null>(null);
  const [conteudos, setConteudos] = useState<ConteudoDaCasa[]>([]);
  const [slug, setSlug] = useState("inicio");
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [arrastando, setArrastando] = useState<number | null>(null);
  const [sobre, setSobre] = useState<number | null>(null);
  const [seo, setSeo] = useState(false);
  const [modo, setModo] = useState<{ modo: ModoDaPrevia; vez: number } | null>(null);
  // Em tela larga o editor e a prévia ficam lado a lado; em tela estreita, um de cada vez (este botão alterna).
  const [mostrarPrevia, setMostrarPrevia] = useState(false);
  const vez = useRef(0), pendente = useRef(fraseInicial);
  const recarregar = () => setVersao(atual => atual + 1);
  const { setMarca, setDuvida, limpar, perguntar } = conversa;
  const reescrever = useReescrita({ perguntar: perguntarATela(lojaId, "site"), avisarDuvida: setDuvida, saidas: SAIDAS });

  // O editor ocupa a tela: o painel por baixo não rola enquanto ele está aberto.
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = antes; };
  }, []);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_site_paginas").select("id, slug, titulo, ordem, blocos, blocos_publicados, publicada_em, descricao, imagem_url").eq("site_id", siteId);
      if (!ativo) return;
      if (error) { setErro("Não foi possível carregar as páginas. Recarregue a página."); setPaginas(p => p ?? []); return; }
      setPaginas(ordemDasPaginas((data ?? []).map(item => ({ ...item, blocos: blocosDoJson(item.blocos), blocos_publicados: item.blocos_publicados === null ? null : blocosDoJson(item.blocos_publicados) }))));
    })();
    return () => { ativo = false; };
  }, [siteId, versao]);

  // Os conteúdos da casa que um bloco pode mostrar. Sem eles, o bloco nem aparece para escolher.
  useEffect(() => {
    let ativo = true;
    void clienteDaTicketeria(createClient()).from("ticketeria_conteudos").select("id, nome, singular, jeito, ordenar, slug, campos, no_menu, ordem").eq("loja_id", lojaId).order("ordem").then(({ data }) => { if (ativo && data) setConteudos(data.map(lerConteudo)); });
    return () => { ativo = false; };
  }, [lojaId]);

  const atual = useMemo(() => paginas?.find(pagina => pagina.slug === slug) ?? paginas?.[0] ?? null, [paginas, slug]);
  const publicadaIgual = atual !== null && atual.blocos_publicados !== null && JSON.stringify(atual.blocos_publicados) === JSON.stringify(atual.blocos);
  const abrir = (a: Aberto | null) => { limpar(); setErro(null); setAberto(a); if (a) setMostrarPrevia(false); };
  const abrirBloco = (indice: number, tipoDeBloco: TipoDeBloco, jeito?: JeitoDoTexto) => abrir({ tipo: "bloco", indice, tipoDeBloco, jeito, vez: ++vez.current });
  const abrirNovo = (tipoDeBloco: TipoDeBloco, inicial: Bloco | null = null, posicao: number | null = null) => abrir({ tipo: "bloco", indice: null, tipoDeBloco, inicial, posicao, vez: ++vez.current });

  async function porBlocos(id: string, blocos: Bloco[]): Promise<string | null> {
    const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_site_paginas").update({ blocos }).eq("id", id).select("id");
    if (error || !data?.length) return !error || error.code === "42501" ? "Você não pode mudar este site." : "Não foi possível salvar. Tente de novo.";
    setPaginas(l => l?.map(p => (p.id === id ? { ...p, blocos } : p)) ?? l);
    recarregar();
    return null;
  }
  /** Grava a lista de blocos do rascunho e deixa a marca com Desfazer. Devolve a mensagem de erro, ou null se deu certo. */
  async function gravar(blocos: Bloco[], texto: string): Promise<string | null> {
    if (!atual) return "Página não encontrada.";
    const { id, blocos: antes } = atual, problema = await porBlocos(id, blocos);
    if (problema) return problema;
    limpar();
    setAberto(null);
    setMarca({ texto, volta: { rotulo: "Desfazer", fazer: async () => { setAberto(null); return porBlocos(id, antes); } } });
    return null;
  }

  async function mover(de: number, para: number) {
    if (!atual || de === para || para < 0 || para >= atual.blocos.length) return;
    setErro(await gravar(moverBloco(atual.blocos, de, para), `${ROTULO_DO_TIPO_DE_BLOCO[atual.blocos[de].tipo]} mudou de lugar`));
  }
  async function tirar(indice: number) {
    if (!atual?.blocos[indice]) return;
    setErro(await gravar(atual.blocos.filter((_, i) => i !== indice), `Saiu da página: ${nomeDoBloco(atual.blocos[indice])}`));
  }

  /** Duplicar: uma cópia do bloco logo depois dele. */
  async function duplicar(indice: number) {
    if (!atual) return;
    const lista = duplicarBloco(atual.blocos, indice);
    if (!lista) { setErro("A página já tem 60 blocos, o máximo."); return; }
    setErro(await gravar(lista, "Bloco duplicado"));
  }

  /** Duplicar a página: uma nova, em rascunho, com os mesmos blocos, a descrição e a imagem de compartilhamento. */
  async function duplicarPagina(pagina: Pagina) {
    if (!paginas) return;
    setErro(null);
    const copia = copiaDeUmaPagina(pagina.titulo, paginas);
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_site_paginas").insert({
      organization_id: organizationId, site_id: siteId, slug: copia.slug, titulo: copia.titulo, ordem: Math.min(1000, Math.max(0, ...paginas.map(p => p.ordem)) + 1),
      blocos: pagina.blocos, descricao: pagina.descricao, imagem_url: pagina.imagem_url,
    });
    if (error) { setErro(error.code === "42501" ? "Você não pode criar páginas neste site." : "Não foi possível duplicar a página. Tente de novo."); return; }
    irPara(copia.slug);
    setMarca({ texto: `Página criada: ${copia.titulo}` });
    recarregar();
  }

  async function publicar(pagina: Pagina) {
    limpar();
    setErro(null);
    const { error } = await clienteDaTicketeria(createClient()).rpc("fn_ticketeria_site_publicar_pagina", { p_pagina: pagina.id });
    if (error) { setErro(error.code === "42501" ? "Você não pode publicar este site." : "Não foi possível publicar. Tente de novo."); return; }
    setMarca({ texto: `${pagina.titulo} publicada. A versão de antes fica em Versões` });
    recarregar();
  }

  async function apagarPagina(pagina: Pagina) {
    if (pagina.slug === "inicio") return;
    limpar();
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_site_paginas").delete().eq("id", pagina.id);
    if (error) { setErro("Não foi possível apagar a página."); return; }
    irPara("inicio");
    setMarca({ texto: `Página apagada: ${pagina.titulo}` });
    recarregar();
  }
  function irPara(novo: string) { limpar(); setErro(null); setAberto(null); setSeo(false); setSlug(novo); }

  async function aplicar(e: EntendidoNoSite, frase: string): Promise<void> {
    if (!atual || !paginas) return;
    const pagina = (s: string) => paginas.find(p => p.slug === s) ?? atual;
    switch (e.tipo) {
      case "sim": return conversa.responderSim();
      case "fechar": setAberto(null); return;
      case "duvida": setDuvida({ frase, pergunta: e.pergunta, opcoes: e.opcoes }); return;
      case "bloco_novo": abrirNovo(e.tipoDeBloco, e.inicial, e.posicao); return;
      case "escolher_bloco": abrir({ tipo: "escolher" }); return;
      case "abrir_bloco": abrirBloco(e.indice, atual.blocos[e.indice].tipo); return;
      case "melhorar": abrirBloco(e.indice, atual.blocos[e.indice].tipo, e.jeito); return;
      case "trocar": {
        const leitura = lerBloco(e.bloco);
        if (!leitura.ok) { setErro(leitura.erro); return; }
        setErro(await gravar(atual.blocos.map((b, i) => (i === e.indice ? leitura.bloco : b)), `Mudou: ${nomeDoBloco(leitura.bloco)}`));
        return;
      }
      case "forma": {
        if (e.blocos.some(b => !lerBloco(b).ok)) { setErro("Com essa mudança, o texto passa do tamanho do campo."); return; }
        setErro(await gravar(e.blocos, e.texto));
        return;
      }
      case "trocar_palavra": {
        const { blocos, vezes } = trocarNosBlocos(atual.blocos, e.de, e.para);
        if (blocos.some(b => !lerBloco(b).ok)) { setErro("Com essa troca, um dos textos passa do tamanho do campo."); return; }
        setErro(await gravar(blocos, `${e.de} virou ${e.para} em ${vezes} ${vezes === 1 ? "lugar" : "lugares"}`));
        return;
      }
      case "mover": return mover(e.de, e.para);
      case "tirar": return tirar(e.indice);
      case "duplicar": return duplicar(e.indice);
      case "pagina_nova": abrir({ tipo: "pagina", titulo: e.titulo, vez: ++vez.current }); return;
      case "ir_pagina": irPara(e.slug); return;
      case "duplicar_pagina": return duplicarPagina(pagina(e.slug));
      case "apagar_pagina": { const p = pagina(e.slug); return perguntar(frase, `A página ${p.titulo} sai do site, o rascunho e a publicada`, "Apagar a página", () => apagarPagina(p)); }
      case "publicar_pagina": { const p = pagina(e.slug); return perguntar(frase, `As mudanças da página ${p.titulo} vão para o ar`, "Publicar", () => publicar(p)); }
      case "versoes": abrir({ tipo: "versoes" }); return;
      case "seo": setAberto(null); setSeo(true); requestAnimationFrame(() => document.getElementById("seo-descricao")?.scrollIntoView({ block: "center" })); return;
      case "previa": setModo({ modo: e.modo, vez: ++vez.current }); setMostrarPrevia(true); return;
      case "no_editor": case "criar_site": case "abrir_editor": return;
      default: return conversa.aplicarNoSite(e, frase);
    }
  }
  const ctx: ContextoDoSite = { noEditor: true, paginas: paginas ?? [], atual: atual?.slug ?? "inicio", blocos: atual?.blocos ?? [], aberto: aberto?.tipo === "bloco" ? aberto.indice : null, esperando: conversa.esperando, eventos, espacos, conteudos };
  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (!atual) return { aviso: "Espere a página carregar." };
    const e = entenderNoSite(frase, ctx);
    if (e?.tipo === "sim") { await conversa.responderSim(); return {}; }
    limpar();
    if (e) { await aplicar(e, frase); return {}; }
    // A IA vê os títulos das páginas e o começo de cada bloco (é o que está no site), e publicar ou apagar continua perguntando à pessoa.
    const nomes = [...paginas!.map(p => `página ${p.titulo}`), ...atual.blocos.slice(0, 25).map((b, i) => `bloco ${i + 1} = ${nomeDoBloco(b)}`), ...conteudos.map(c => `conteúdo da casa ${c.nome}`)];
    return reescrever(frase, { nomes, tentar: async c => { const x = entenderNoSite(c, { ...ctx, esperando: false }); if (!x || x.tipo === "sim") return false; await aplicar(x, frase); return true; } });
  }
  useEffect(() => {
    if (!atual || !pendente.current) return;
    const frase = pendente.current;
    pendente.current = null;
    void Promise.resolve().then(() => pedir(frase));
    // O pedido que abriu o editor se atende uma vez, quando a página chega.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atual]);

  /** A forma do bloco aberto, para o lugar dele na lista (ou o pé dela, se é novo). */
  const forma = (a: Extract<Aberto, { tipo: "bloco" }>, pagina: Pagina) => {
    const novo = a.indice === null, bloco = a.indice === null ? a.inicial ?? undefined : pagina.blocos[a.indice];
    const salvar = (b: Bloco) => {
      const lista = [...pagina.blocos];
      if (a.indice === null) lista.splice(a.posicao ?? lista.length, 0, b); else lista[a.indice] = b;
      return gravar(lista, novo ? `Entrou na página: ${nomeDoBloco(b)}` : `Mudou: ${nomeDoBloco(b)}`);
    };
    const comuns = { bloco, novo, organizationId, onClose: () => setAberto(null), onSalvar: salvar };
    return TIPOS_DAS_FORMAS_NOVAS.includes(a.tipoDeBloco) ? <FormaDoBloco key={a.vez} tipo={a.tipoDeBloco} conteudos={conteudos} {...comuns} /> : <FormaComum key={a.vez} tipoInicial={a.tipoDeBloco} jeito={a.jeito} espacos={espacos} eventos={eventos} {...comuns} />;
  };

  // O bloco novo se preenche no lugar em que vai entrar; sem lugar dito, no pé da lista.
  const novoAqui = aberto?.tipo === "bloco" && aberto.indice === null && atual && aberto.posicao != null && aberto.posicao < atual.blocos.length ? aberto.posicao : null;

  const tela = (
    <LojaDoSite.Provider value={podeEditar ? lojaId : null}>
    <div role="region" aria-label="Editor do site" className="fixed inset-0 z-[45] flex flex-col bg-[#F7F6F4]">
      <header className="shrink-0 border-b bg-white" style={{ borderColor: "rgba(13,13,13,.08)" }}>
        <div className="flex items-center gap-3 px-4 py-2.5">
          <button type="button" onClick={onFechar} className={`${BOTAO} shrink-0`}><X size={13} aria-hidden="true" /><span className="sm:hidden">Fechar</span><span className="hidden sm:inline">Fechar o editor</span></button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.875rem] font-medium text-[#282525]">{nomeDoSite}</p>
            {atual && <p className="truncate text-[0.6875rem] text-black/50">{atual.publicada_em === null ? "Ainda não publicada" : publicadaIgual ? "Publicada, sem mudanças" : "Há mudanças que ainda não estão no ar"}</p>}
          </div>
          <button type="button" onClick={() => setMostrarPrevia(valor => !valor)} aria-pressed={mostrarPrevia} className={`${BOTAO} shrink-0 lg:hidden`}>{mostrarPrevia ? <><PencilLine size={13} aria-hidden="true" /> Editar</> : <><Eye size={13} aria-hidden="true" /> Prévia</>}</button>
          {podeEditar && atual && <button type="button" onClick={() => void publicar(atual)} disabled={publicadaIgual} className="inline-flex h-9 shrink-0 items-center rounded-xl acao-salvar px-3.5 text-[0.75rem] font-normal text-white transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-40"><span className="sm:hidden">Publicar</span><span className="hidden sm:inline">Publicar esta página</span></button>}
        </div>
        {paginas !== null && (
          <div className="flex items-center gap-2 border-t px-4 py-2" style={{ borderColor: "rgba(13,13,13,.06)" }}>
            <div role="tablist" aria-label="Páginas do site" className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
              {paginas.map(pagina => (
                <button key={pagina.id} type="button" role="tab" aria-selected={atual?.id === pagina.id} onClick={() => irPara(pagina.slug)} className={`h-9 shrink-0 rounded-xl border px-3.5 text-[0.75rem] transition focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#7259B5] ${atual?.id === pagina.id ? "border-[#1C0E33] bg-[#1C0E33] text-white" : "border-black/[.12] bg-white text-black/60 hover:bg-black/[.04]"}`}>{pagina.titulo}</button>
              ))}
            </div>
            {podeEditar && <button type="button" onClick={() => abrir({ tipo: "pagina", titulo: "", vez: ++vez.current })} className={`${BOTAO} shrink-0`}><Plus size={13} aria-hidden="true" /> Nova página</button>}
          </div>
        )}
      </header>
      <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[440px_minmax(0,1fr)]">
        <div className={`min-h-0 min-w-0 overflow-y-auto border-black/[.08] bg-white p-4 lg:col-start-1 lg:row-start-1 lg:block lg:border-r ${mostrarPrevia ? "hidden" : ""}`}>
          {erro && <p role="alert" className="mb-3 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p>}
          {aberto?.tipo === "pagina" && paginas && <div className="mb-3"><PaginaNova key={aberto.vez} siteId={siteId} organizationId={organizationId} sugerido={aberto.titulo} existentes={paginas} onClose={() => setAberto(null)} onCreated={novoSlug => { irPara(novoSlug); recarregar(); }} /></div>}
          {paginas === null ? (
            <div className="h-24 rounded-xl border bg-black/[.02] motion-safe:animate-pulse" style={{ borderColor: "rgba(13,13,13,.06)" }} />
          ) : atual && (
            <>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <a href={enderecoDaPrevia(siteId, atual.slug)} target="_blank" rel="noopener noreferrer" className={BOTAO}><ExternalLink size={13} aria-hidden="true" /> Ver em outra aba</a>
                {podeEditar && <button type="button" aria-expanded={aberto?.tipo === "versoes"} onClick={() => abrir(aberto?.tipo === "versoes" ? null : { tipo: "versoes" })} className={BOTAO}>Versões</button>}
                {podeEditar && <button type="button" onClick={() => void duplicarPagina(atual)} className={BOTAO}>Duplicar a página</button>}
                {podeEditar && atual.slug !== "inicio" && <ConfirmarAqui key={atual.id} rotulo="Apagar a página" pergunta="Sai do site, o rascunho e a publicada" sim="Apagar a página" onSim={() => void apagarPagina(atual)} className={BOTAO} />}
              </div>
              {aberto?.tipo === "versoes" && <div className="mb-3"><VersoesDaPagina key={atual.id} paginaId={atual.id} titulo={atual.titulo} publicados={atual.blocos_publicados} podeEditar={podeEditar} onClose={() => setAberto(null)} onRestaurado={mensagem => { setMarca({ texto: mensagem }); recarregar(); }} /></div>}
              {atual.blocos.length === 0 ? (
                <p className="rounded-xl border bg-white px-4 py-5 text-[0.75rem] text-black/45" style={{ borderColor: "rgba(13,13,13,.08)" }}>Página vazia. Acrescente títulos, textos, imagens, botões e o contato.</p>
              ) : (
                <ol className="divide-y divide-black/[.06] overflow-hidden rounded-xl border bg-white" style={{ borderColor: "rgba(13,13,13,.08)" }}>
                  {atual.blocos.map((bloco, indice) => {
                    const editando = aberto?.tipo === "bloco" && aberto.indice === indice ? aberto : null, arrasta = podeEditar && !editando;
                    return (
                      <li
                        key={indice}
                        draggable={arrasta}
                        onDragStart={event => { if (!arrasta) return; setArrastando(indice); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", String(indice)); }}
                        onDragOver={event => { if (arrastando !== null) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; if (sobre !== indice) setSobre(indice); } }}
                        onDrop={event => { if (arrastando === null) return; event.preventDefault(); void mover(arrastando, indice); setArrastando(null); setSobre(null); }}
                        onDragEnd={() => { setArrastando(null); setSobre(null); }}
                        className={`${arrastando === indice ? "bg-black/[.04] opacity-60" : ""} ${sobre === indice && arrastando !== null && arrastando !== indice ? "shadow-[inset_0_2px_0_#7259B5]" : ""}`}
                      >
                        {novoAqui === indice && aberto?.tipo === "bloco" && <div className="px-2 pt-2">{forma(aberto, atual)}</div>}
                        <div className="flex items-center gap-1 px-3 py-2 sm:gap-2">
                          {podeEditar && <span aria-hidden="true" title="Arraste para mudar a ordem" className="flex h-8 w-5 shrink-0 cursor-grab items-center justify-center text-black/30 active:cursor-grabbing"><GripVertical size={14} /></span>}
                          <button type="button" disabled={!podeEditar} aria-expanded={podeEditar ? editando !== null : undefined} onClick={() => (editando ? setAberto(null) : abrirBloco(indice, bloco.tipo))} className="min-w-0 flex-1 rounded-xl px-1 py-1 text-left transition enabled:hover:bg-black/[.03] focus-visible:outline-2 focus-visible:outline-[#7259B5]">
                            <span className="block truncate text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">{ROTULO_DO_TIPO_DE_BLOCO[bloco.tipo]}</span>
                            <span className="block truncate text-[0.8125rem] text-[#282525]">{resumoDoBloco(bloco, espacos, eventos, conteudos)}</span>
                          </button>
                          {podeEditar && (
                            <span className="flex shrink-0 items-center">
                              <button type="button" onClick={() => void mover(indice, indice - 1)} disabled={indice === 0} aria-label="Subir o bloco" className={ICONE}><ArrowUp size={14} aria-hidden="true" /></button>
                              <button type="button" onClick={() => void mover(indice, indice + 1)} disabled={indice === atual.blocos.length - 1} aria-label="Descer o bloco" className={ICONE}><ArrowDown size={14} aria-hidden="true" /></button>
                              <button type="button" onClick={() => void duplicar(indice)} disabled={atual.blocos.length >= 60} aria-label="Duplicar o bloco" title="Duplicar o bloco" className={ICONE}><Copy size={14} aria-hidden="true" /></button>
                              <button type="button" onClick={() => void tirar(indice)} aria-label="Tirar o bloco" className={`${ICONE} hover:text-[#B23B3B]`}><Trash2 size={14} aria-hidden="true" /></button>
                            </span>
                          )}
                        </div>
                        {editando && <div className="px-2 pb-2">{forma(editando, atual)}</div>}
                      </li>
                    );
                  })}
                </ol>
              )}
              {podeEditar && atual.blocos.length < 60 && (
                <div className="mt-3">
                  {aberto?.tipo === "bloco" && aberto.indice === null && novoAqui === null ? forma(aberto, atual)
                    : aberto?.tipo === "escolher" ? <EscolherBloco temEspacos={espacos.length > 0} temEventos={eventos.length > 0} temConteudos={conteudos.length > 0} onClose={() => setAberto(null)} onEscolher={tipoDeBloco => abrirNovo(tipoDeBloco)} />
                    : <button type="button" onClick={() => abrir({ tipo: "escolher" })} className={BOTAO}><Plus size={13} aria-hidden="true" /> Acrescentar bloco</button>}
                </div>
              )}
              <SeoDaPagina key={`${atual.id}-${atual.descricao ?? ""}-${atual.imagem_url ?? ""}-${seo}`} aberto={seo} pagina={atual} organizationId={organizationId} podeEditar={podeEditar} onSalvo={recarregar} />
            </>
          )}
        </div>
        <div className={`min-h-0 min-w-0 p-2 sm:p-4 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block ${mostrarPrevia ? "" : "hidden"}`}>
          {atual ? <PreviaDoSite key={modo?.vez ?? 0} siteId={siteId} slug={atual.slug} versao={versao + versaoDoSite * 1000} modoInicial={modo?.modo} telaInteira /> : null}
        </div>
        {podeEditar && (
          <div className="max-h-[55dvh] min-w-0 overflow-y-auto border-t border-black/[.08] bg-white lg:col-start-1 lg:row-start-2 lg:border-r [&>div]:!px-4">
            <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Site", respondendo: conversa.esperando || aberto !== null, daTela: f => entenderNoSite(f, ctx) !== null }} dica={DICAS} etiqueta={null} aoLimpar={limpar} duvida={conversa.duvida} aoFecharDuvida={limpar} marca={conversa.marca} aoMudarMarca={setMarca} />
          </div>
        )}
      </div>
    </div>
    </LojaDoSite.Provider>
  );
  // O editor só se abre por um clique (nunca vem no HTML do servidor); a guarda é para quem o montar já no carregamento.
  return typeof document === "undefined" ? null : createPortal(tela, document.body);
}

"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { FileText, Globe, Landmark, Music, Newspaper, PencilLine, Users, type LucideIcon } from "lucide-react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaProducao } from "@/lib/producao/cliente";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import type { SituacaoDoSite } from "@/lib/ticketeria/estados";
import { corDoTema } from "@/lib/ticketeria/site";
import { ListEmptyState, ListPageHeader, ListTableSurface } from "@/components/list/ListPagePrimitives";
import { DetailPageSkeleton } from "@/components/ui/DetailPagePrimitives";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { AJUDAR, FAZER } from "@/components/ticketeria/NaPagina";
import { PreviaDoSite } from "@/components/ticketeria/PreviaDoSite";
import { EscolherTema } from "@/components/ticketeria/TemaDoSite";
import { EditarMenu, EditarRodape, type GravarAparencia } from "@/components/ticketeria/AparenciaDoSite";
import { perguntarATela, useReescrita } from "@/components/ticketeria/useReescrita";
import { lerAparencia, lerCabecalhoParaSalvar, lerRodapeParaSalvar, ROTULO_DO_LAYOUT_DO_MENU, ROTULO_DO_LAYOUT_DO_RODAPE, type AparenciaDoSite } from "@/lib/ticketeria/aparencia";
import { entenderNoSite, type ContextoDoSite, type DoSite, type EntendidoNoSite } from "@/lib/ticketeria/chat-do-site";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { IDS_DOS_MODELOS, MODELOS_DE_SITE, paginasDoModelo, type IdDoModelo } from "@/lib/ticketeria/modelos-de-site";
import { TEMAS, temaDoSite } from "@/lib/ticketeria/temas";
import { EditorDoSite, type EspacoDaProgramacao, type EventoParaBloco } from "@/components/ticketeria/EditorDoSite";
import { DominiosDoSite } from "@/components/ticketeria/DominiosDoSite";

type Loja = { id: string; nome: string };
type Site = { id: string; nome: string; titulo: string | null; cor: string; tema: string; aparencia: unknown; situacao: SituacaoDoSite };

const CAMPO = "h-10 w-full rounded-xl border border-black/[.12] bg-white px-3 text-[0.8125rem] text-[#282525] outline-none transition placeholder:text-black/30 focus:border-[#7259B5]/40 focus:ring-2 focus:ring-[#7259B5]/10 disabled:opacity-50";
const ROTULO = "mb-1.5 block text-[0.6875rem] font-normal text-black/55";

const ICONE_DO_MODELO: Record<IdDoModelo, LucideIcon> = { em_branco: FileText, companhia: Users, casa: Landmark, festival: Music };

/** O site novo, na própria página. Cria a loja (se ainda não houver) e o site dela, a partir de um modelo: as páginas, as seções e os textos de exemplo já escritos, o tema, o menu e o rodapé. */
function SiteNovo({ organizationId, loja, espacos, sugerido, onCreated }: { /** O que a pessoa já disse no chat. */ sugerido: { modelo: IdDoModelo | null; nome: string | null }; organizationId: string; loja: Loja | null; espacos: readonly EspacoDaProgramacao[]; onCreated: () => void }) {
  const [nome, setNome] = useState(sugerido.nome ?? loja?.nome ?? "");
  const [modelo, setModelo] = useState<IdDoModelo>(sugerido.modelo ?? "companhia");
  const [cor, setCor] = useState(MODELOS_DE_SITE[sugerido.modelo ?? "companhia"].cor);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function criar() {
    const limpo = nome.trim();
    if (limpo === "" || limpo.length > 120) { setErro("Dê um nome ao site (até 120 letras)."); return; }
    setSalvando(true);
    setErro(null);
    const ticketeria = clienteDaTicketeria(createClient());
    let lojaId = loja?.id ?? null;
    if (!lojaId) {
      const { data: nova, error } = await ticketeria.from("ticketeria_lojas").insert({ organization_id: organizationId, nome: limpo }).select("id").single();
      if (error || !nova) { setSalvando(false); setErro(error?.code === "42501" ? "Você não pode criar a loja desta organização." : "Não foi possível criar a loja. Tente de novo."); return; }
      lojaId = nova.id;
    }
    const { data: site, error } = await ticketeria.from("ticketeria_sites").insert({ organization_id: organizationId, loja_id: lojaId, nome: limpo, cor: corDoTema(cor), tema: MODELOS_DE_SITE[modelo].tema, aparencia: MODELOS_DE_SITE[modelo].aparencia as never }).select("id").single();
    if (error || !site) { setSalvando(false); setErro(error?.code === "42501" ? "Você não pode criar o site." : error?.code === "23505" ? "A loja já tem um site. Recarregue a página." : "Não foi possível criar o site. Tente de novo."); return; }
    // As páginas do modelo nascem em rascunho, com os textos de exemplo que a pessoa vai trocar.
    const paginas = paginasDoModelo(modelo, { nome: limpo, agora: Date.now(), espacoId: espacos[0]?.id ?? null });
    const { error: erroDaPagina } = await ticketeria.from("ticketeria_site_paginas").insert(paginas.map(p => ({ organization_id: organizationId, site_id: site.id, slug: p.slug, titulo: p.titulo, ordem: p.ordem, blocos: p.blocos as never })));
    setSalvando(false);
    if (erroDaPagina) setErro("O site foi criado, mas as páginas do modelo não. Crie as páginas no editor.");
    onCreated();
  }

  return (
    <section aria-label="Site novo" className="painel-entra max-w-3xl">
      <h2 className="mb-3 text-[1rem] font-medium text-[#282525]">Comece de um modelo</h2>
      <div className="space-y-4">
        {erro && <p role="alert" className="rounded-xl border bg-white px-3 py-2 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p>}
        <fieldset>
          <legend className="sr-only">Modelo do site</legend>
          <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr))]">
            {IDS_DOS_MODELOS.map(id => {
              const m = MODELOS_DE_SITE[id];
              const Icone = ICONE_DO_MODELO[id];
              return (
                <label key={id} className={`flex cursor-pointer flex-col gap-1.5 rounded-xl border p-3 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[#7259B5] ${modelo === id ? "border-[#7259B5] bg-[#7259B5]/[.06] ring-1 ring-[#7259B5]" : "border-black/[.12] hover:bg-black/[.02]"}`}>
                  <input type="radio" name="modelo-do-site" value={id} checked={modelo === id} onChange={() => { setModelo(id); setCor(m.cor); }} disabled={salvando} className="sr-only" />
                  <span className="flex items-center gap-2"><Icone size={15} aria-hidden="true" className="text-[#7259B5]" /><span className="text-[0.8125rem] font-normal text-[#282525]">{m.nome}</span></span>
                  <span className="text-[0.6875rem] leading-snug text-black/60">{m.frase}</span>
                  <span className="text-[0.6875rem] text-black/45">{m.contem}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div><label className={ROTULO} htmlFor="site-nome">Nome do site</label><input id="site-nome" className={CAMPO} value={nome} onChange={event => setNome(event.target.value)} placeholder="Teatro Central" maxLength={120} disabled={salvando} /></div>
        <div className="flex items-center gap-3"><label className={`${ROTULO} mb-0`} htmlFor="site-cor">Cor do cabeçalho</label><input id="site-cor" type="color" value={cor} onChange={event => setCor(event.target.value)} className="h-10 w-14 cursor-pointer rounded-xl border border-black/[.12] bg-white p-1" disabled={salvando} /></div>
        <p className="text-[0.75rem] text-black/55">Os textos do modelo são exemplos: troque todos pelos seus antes de publicar. O site abre só no domínio da sua casa, festival ou companhia, que você liga depois de criar.</p>
        <button type="button" onClick={() => void criar()} disabled={salvando || nome.trim() === ""} className={FAZER}>{salvando ? "Criando…" : "Criar o site"}</button>
      </div>
    </section>
  );
}

const DICAS = ["Mude o tema para noite", "Menu centralizado", "Mude a cor para vinho", "Acrescente um mapa na página de início", "Conecte o domínio www.suacasa.com.br"];
const SAIDAS = [{ rotulo: "Mudar o tema", frase: "mude o tema" }, { rotulo: "Editar as páginas", frase: "abra o editor" }, { rotulo: "Conectar um domínio", frase: "conecte o domínio" }];
const LINK = "rounded-xl text-[0.8125rem] text-black/55 underline underline-offset-2 transition hover:text-black/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
type Mudanca = Partial<Pick<Site, "titulo" | "cor" | "tema" | "situacao">> & { aparencia?: AparenciaDoSite };

/**
 * O site da loja (um por produtor): título, cor, tema, menu e rodapé, pôr no ar, as páginas e o domínio da pessoa. Sem janelas (Luan, 23/12/2026): cada parte abre no lugar
 * dela, com a prévia ao lado, e a escolha vale na hora com Desfazer. O chat no pé faz o mesmo, e segue dentro do editor das páginas.
 */
export default function SiteDaLojaPage() {
  const organizationId = useOrganizationId();
  const podeEditar = podeEditarATicketeria(useOrganizationRole());
  const [estado, setEstado] = useState<{ loja: Loja | null; site: Site | null } | undefined>(undefined);
  const [espacos, setEspacos] = useState<EspacoDaProgramacao[]>([]);
  const [eventos, setEventos] = useState<EventoParaBloco[]>([]);
  const [aberto, setAberto] = useState<"tema" | "menu" | "rodape" | null>(null);
  // O editor das páginas abre em tela inteira (editor à esquerda, prévia à direita).
  const [editando, setEditando] = useState(false);
  const [fraseDoEditor, setFraseDoEditor] = useState<string | null>(null);
  const [dominio, setDominio] = useState<{ texto: string; vez: number }>({ texto: "", vez: 0 });
  const [novo, setNovo] = useState<{ modelo: IdDoModelo | null; nome: string | null; vez: number }>({ modelo: null, nome: null, vez: 0 });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const [mudou, setMudou] = useState(0);
  const [marca, setMarca] = useState<Marca | null>(null);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [pergunta, setPergunta] = useState<{ fazer: () => Promise<void> } | null>(null);
  const recarregar = () => setVersao(atual => atual + 1);
  const limpar = () => { setMarca(null); setDuvida(null); setPergunta(null); setErro(null); };
  const lojaId = estado?.loja?.id ?? null;
  const reescrever = useReescrita({ perguntar: perguntarATela(lojaId ?? "", "site"), avisarDuvida: setDuvida, saidas: SAIDAS });

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const cliente = createClient();
      const ticketeria = clienteDaTicketeria(cliente);
      // Os espaços são da Produção: quem não usa a Produção recebe a lista vazia (as regras do banco), e o bloco de programação some.
      const [lojas, esp] = await Promise.all([
        ticketeria.from("ticketeria_lojas").select("id, nome").eq("organization_id", organizationId).maybeSingle(),
        clienteDaProducao(cliente).from("producao_espacos").select("id, nome").eq("organization_id", organizationId).eq("arquivado", false).order("nome"),
      ]);
      const loja = lojas.data ?? null;
      const sites = loja ? await ticketeria.from("ticketeria_sites").select("id, nome, titulo, cor, tema, aparencia, situacao").eq("loja_id", loja.id).maybeSingle() : { data: null, error: null };
      if (!ativo) return;
      const site = (sites.data ?? null) as Site | null;
      const ev = loja ? await ticketeria.from("ticketeria_eventos").select("id, titulo, situacao").eq("loja_id", loja.id).neq("situacao", "cancelado").order("titulo") : { data: [] };
      if (!ativo) return;
      setEventos((ev.data ?? []) as EventoParaBloco[]);
      setEstado({ loja, site });
      setEspacos((esp.data ?? []) as EspacoDaProgramacao[]);
      setErro(lojas.error || sites.error ? "Não foi possível carregar o site. Recarregue a página." : null);
    })();
    return () => { ativo = false; };
  }, [organizationId, versao]);

  const site = estado?.site ?? null;

  async function porNoSite(mudanca: Mudanca): Promise<string | null> {
    if (!site) return "Site não encontrado.";
    const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_sites").update(mudanca as never).eq("id", site.id).select("id");
    if (error || !data?.length) return !error || error.code === "42501" ? "Você não pode mudar este site." : error.code === "23514" ? "Confira o título e a cor." : "Não foi possível salvar. Tente de novo.";
    setEstado(e => (e?.site ? { ...e, site: { ...e.site, ...mudanca } } : e));
    setMudou(n => n + 1);
    return null;
  }
  /** Muda o site na hora e deixa a marca com Desfazer. Devolve o erro, ou null. */
  async function mudar(mudanca: Mudanca, texto: string): Promise<string | null> {
    if (!site) return "Site não encontrado.";
    const antes = Object.fromEntries(Object.keys(mudanca).map(k => [k, k === "aparencia" ? lerAparencia(site.aparencia) : site[k as keyof Site]])) as Mudanca;
    limpar();
    setSalvando(true);
    const falha = await porNoSite(mudanca);
    setSalvando(false);
    if (falha) { setErro(falha); return falha; }
    setMarca({ texto, volta: { rotulo: "Desfazer", fazer: () => porNoSite(antes) } });
    return null;
  }
  const mudarAparencia: GravarAparencia = (parte, texto) => mudar({ aparencia: { ...lerAparencia(site?.aparencia), ...parte } }, texto);
  const noAr = (publicado: boolean) => mudar({ situacao: publicado ? "publicado" : "rascunho" }, publicado ? "O site está no ar" : "O site saiu do ar").then(() => undefined);

  async function apagar() {
    if (!site) return;
    limpar();
    setSalvando(true);
    // Os domínios saem também do servidor (senão ficariam cadastrados lá sem site).
    const ticketeria = clienteDaTicketeria(createClient());
    const { data: dominios } = await ticketeria.from("ticketeria_site_dominios").select("id").eq("site_id", site.id);
    let falha: string | null = null;
    for (const d of dominios ?? []) {
      const resposta = await fetch(`/api/ticketeria/sites/${site.id}/dominio`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: d.id }) }).catch(() => null);
      if (!resposta?.ok) { falha = "Não foi possível tirar um dos domínios do servidor. Tire os domínios um a um e tente de novo."; break; }
    }
    if (!falha && (await ticketeria.from("ticketeria_sites").delete().eq("id", site.id)).error) falha = "Não foi possível apagar o site.";
    setSalvando(false);
    if (falha) { setErro(falha); return; }
    setEditando(false);
    setAberto(null);
    setMarca({ texto: `Site apagado: ${site.nome}` });
    recarregar();
  }

  const perguntar = (frase: string, texto: string, sim: string, fazer: () => Promise<void>) => { setPergunta({ fazer }); setDuvida({ frase, pergunta: `${texto}.`, opcoes: [{ rotulo: sim, frase: "sim" }, { rotulo: "Deixar como está", frase: "não" }] }); };
  const responderSim = async () => { const p = pergunta; limpar(); await p?.fazer(); };
  const PERGUNTA_DE_APAGAR = "O site, as páginas e os domínios ligados saem, e não dá para desfazer";

  async function aplicarNoSite(e: DoSite, frase: string): Promise<void> {
    if (!site) return;
    const a = lerAparencia(site.aparencia);
    const mostrar = (qual: "tema" | "menu" | "rodape") => { setEditando(false); setAberto(qual); };
    switch (e.tipo) {
      case "tema": await mudar({ tema: e.tema }, `Tema: ${TEMAS[e.tema].nome}`); return;
      case "menu": { const l = lerCabecalhoParaSalvar({ ...a.cabecalho, layout: e.layout }); if (l.ok) await mudarAparencia({ cabecalho: l.valor }, `Menu: ${ROTULO_DO_LAYOUT_DO_MENU[e.layout].nome}`); else mostrar("menu"); return; }
      case "rodape": { const l = lerRodapeParaSalvar({ ...a.rodape, layout: e.layout }); if (l.ok) await mudarAparencia({ rodape: l.valor }, `Rodapé: ${ROTULO_DO_LAYOUT_DO_RODAPE[e.layout].nome}`); else mostrar("rodape"); return; }
      case "abrir_aparencia": mostrar(e.qual); return;
      case "titulo_do_site": await mudar({ titulo: e.texto }, `Título no alto: ${e.texto}`); return;
      case "cor": await mudar({ cor: corDoTema(e.cor) }, "Cor nova no cabeçalho"); return;
      case "no_ar":
        if ((site.situacao === "publicado") === e.publicado) { setMarca({ texto: e.publicado ? "O site já está no ar" : "O site já está fora do ar" }); return; }
        return perguntar(frase, e.publicado ? "O site abre ao público no seu domínio, com as páginas publicadas" : "Quem abrir o domínio não vê mais o site", e.publicado ? "Pôr no ar" : "Tirar do ar", () => noAr(e.publicado));
      case "apagar_site": return perguntar(frase, PERGUNTA_DE_APAGAR, "Apagar o site", apagar);
      case "abrir_editor": abrirEditor(null); return;
      case "dominio": setEditando(false); setDominio(d => ({ texto: e.dominio ?? "", vez: d.vez + 1 })); requestAnimationFrame(() => { const campo = document.getElementById("novo-dominio"); campo?.scrollIntoView({ block: "center" }); campo?.focus(); });
    }
  }
  function abrirEditor(frase: string | null) { limpar(); setAberto(null); setFraseDoEditor(frase); setEditando(true); }

  async function aplicar(e: EntendidoNoSite, frase: string, comando = frase): Promise<void> {
    switch (e.tipo) {
      case "sim": return responderSim();
      case "fechar": setAberto(null); return;
      case "duvida": setDuvida({ frase, pergunta: e.pergunta, opcoes: e.opcoes }); return;
      case "criar_site": setNovo(n => ({ modelo: e.modelo, nome: e.nome, vez: n.vez + 1 })); return;
      case "no_editor": abrirEditor(comando); return;
      case "tema": case "menu": case "rodape": case "abrir_aparencia": case "titulo_do_site": case "cor": case "no_ar": case "apagar_site": case "abrir_editor": case "dominio": return aplicarNoSite(e, frase);
    }
  }
  const ctx: ContextoDoSite = { semSite: !site, noEditor: false, paginas: [], atual: "inicio", blocos: [], aberto: null, esperando: pergunta !== null, eventos, espacos };
  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (salvando) return { aviso: "Espere um instante." };
    const e = entenderNoSite(frase, ctx);
    if (e?.tipo === "sim") { await responderSim(); return {}; }
    limpar();
    if (e) { await aplicar(e, frase); return {}; }
    if (!site || !lojaId) { setDuvida({ frase, pergunta: "Primeiro, o site: de que tipo ele é?", opcoes: IDS_DOS_MODELOS.map(id => ({ rotulo: MODELOS_DE_SITE[id].nome, frase: `crie um site ${id === "em_branco" ? "em branco" : `de ${id}`}` })) }); return {}; }
    return reescrever(frase, { tentar: async c => { const x = entenderNoSite(c, { ...ctx, esperando: false }); if (!x || x.tipo === "sim") return false; await aplicar(x, frase, c); return true; } });
  }

  if (estado === undefined || !organizationId) return <DetailPageSkeleton />;
  const chat = podeEditar && !editando && <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Site", respondendo: pergunta !== null, daTela: f => entenderNoSite(f, ctx) !== null }} dica={site ? DICAS : ["Crie um site de festival chamado Som da Serra"]} etiqueta={null} aoLimpar={limpar} duvida={duvida} aoFecharDuvida={limpar} marca={marca} aoMudarMarca={setMarca} />;
  const alerta = erro && <p role="alert" className="mb-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p>;

  if (!site) {
    return (
      <div className="flex min-h-full flex-col">
        <ListPageHeader title="Loja online" />
        <main className="min-w-0 flex-1 px-4 pb-5 pt-5 md:px-8 md:pb-6">
          {alerta}
          {podeEditar ? <SiteNovo key={novo.vez} organizationId={organizationId} loja={estado.loja} espacos={espacos} sugerido={novo} onCreated={recarregar} />
            : <ListTableSurface><ListEmptyState icon={Globe} title="Nenhum site ainda" /></ListTableSurface>}
        </main>
        {chat}
      </div>
    );
  }

  const a = lerAparencia(site.aparencia), nomeNoAlto = site.titulo ?? site.nome, corAtual = corDoTema(site.cor);
  return (
    <div className="flex min-h-full flex-col">
      <ListPageHeader
        title={site.nome}
        actions={podeEditar ? (site.situacao === "publicado"
          ? <ConfirmarAqui rotulo="Tirar do ar" pergunta="Quem abrir o domínio não vê mais o site" sim="Tirar do ar" nao="Deixar no ar" ocupado={salvando} onSim={() => void noAr(false)} className="inline-flex h-10 items-center rounded-xl border border-black/[.12] px-4 text-[0.75rem] font-normal text-black/60 transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50" />
          : <button type="button" disabled={salvando} onClick={() => void noAr(true)} className={FAZER}>Pôr o site no ar</button>) : undefined}
      />
      <main className="min-w-0 flex-1 px-4 pb-5 pt-5 md:px-8 md:pb-6">
        {alerta}
        <div className={aberto ? "grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_466px]" : ""}>
          <div className="min-w-0 max-w-[68rem]">
            <section aria-label="Aparência do site">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[1rem]">
                {podeEditar ? <FraseComLacunas travada={salvando} className="text-[1rem] sm:text-[1.0625rem]" partes={["No alto do site aparece ", { chave: "titulo", rotulo: "Título no cabeçalho", valor: nomeNoAlto, opcoes: [], vazio: site.nome, campo: { tipo: "texto", exemplo: site.nome, max: 120 } }]} aoMudar={(_, v) => { const t = v.trim(); if (t && t !== nomeNoAlto) void mudar({ titulo: t }, `Título no alto: ${t}`); }} /> : <p className="text-[#282525]">No alto do site aparece {nomeNoAlto}</p>}
                <CorDoSite key={corAtual} cor={corAtual} desabilitada={!podeEditar || salvando} aoEscolher={c => void mudar({ cor: c }, "Cor nova no cabeçalho")} />
              </div>
              <ul className="mt-4 divide-y divide-black/[.06] border-y border-black/[.06] text-[0.8125rem]">
                {([["Tema", "tema", temaDoSite(site.tema).nome], ["Menu", "menu", ROTULO_DO_LAYOUT_DO_MENU[a.cabecalho.layout].nome], ["Rodapé", "rodape", ROTULO_DO_LAYOUT_DO_RODAPE[a.rodape.layout].nome]] as const).map(([rotulo, qual, nome]) => (
                  <li key={qual} className="py-2.5">
                    <div className="flex items-center gap-3"><span className="w-14 text-black/50">{rotulo}</span><span className="min-w-0 flex-1 text-[#282525]">{nome}</span>{podeEditar && aberto !== qual && <button type="button" onClick={() => { limpar(); setAberto(qual); }} aria-label={`Mudar: ${rotulo.toLowerCase()}`} className={LINK}>Mudar</button>}</div>
                    {aberto === qual && (
                      <div className="mt-2.5">
                        {qual === "tema" && <EscolherTema temaAtual={site.tema} cor={corAtual} ocupado={salvando} onEscolher={t => void mudar({ tema: t }, `Tema: ${TEMAS[t].nome}`)} onClose={() => setAberto(null)} />}
                        {qual === "menu" && <EditarMenu aparenciaAtual={site.aparencia} onGravar={mudarAparencia} onClose={() => setAberto(null)} />}
                        {qual === "rodape" && <EditarRodape aparenciaAtual={site.aparencia} nomeDoSite={nomeNoAlto} onGravar={mudarAparencia} onClose={() => setAberto(null)} />}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="paginas-do-site" className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border bg-white px-4 py-4" style={{ borderColor: "rgba(13,13,13,.08)" }}>
              <div className="min-w-0 flex-1 basis-60">
                <h2 id="paginas-do-site" className="text-[0.875rem] font-medium text-[#282525]">Páginas do site</h2>
                <p className="mt-0.5 text-[0.75rem] leading-relaxed text-black/55">Monte as páginas com a prévia ao lado, em tela inteira: o editor à esquerda e a página de verdade à direita.</p>
              </div>
              <button type="button" onClick={() => abrirEditor(null)} className={`inline-flex items-center gap-2 ${FAZER}`}><PencilLine size={13} aria-hidden="true" /> {podeEditar ? "Abrir o editor" : "Ver as páginas"}</button>
            </section>
            <section aria-labelledby="conteudos-da-casa" className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border bg-white px-4 py-4" style={{ borderColor: "rgba(13,13,13,.08)" }}>
              <div className="min-w-0 flex-1 basis-60">
                <h2 id="conteudos-da-casa" className="text-[0.875rem] font-medium text-[#282525]">Conteúdos</h2>
                <p className="mt-0.5 text-[0.75rem] leading-relaxed text-black/55">Notícias, elenco, oficinas e patrocinadores. Você escreve uma vez e o site mostra em todas as páginas.</p>
              </div>
              <Link href="/ingressos/conteudos" className={`inline-flex items-center gap-2 ${AJUDAR}`}><Newspaper size={13} aria-hidden="true" /> Abrir conteúdos</Link>
            </section>
            <DominiosDoSite key={dominio.vez} siteId={site.id} podeEditar={podeEditar} sugerido={dominio.texto} />
            {podeEditar && <div className="mt-10"><ConfirmarAqui rotulo="Apagar este site" pergunta={PERGUNTA_DE_APAGAR} sim="Apagar o site" ocupado={salvando} onSim={() => void apagar()} className="text-[0.75rem] font-normal text-black/45 underline underline-offset-2 hover:text-[#B23B3B] focus-visible:outline-2 focus-visible:outline-[#7259B5]" /></div>}
          </div>
          {aberto && <div className="hidden xl:block"><PreviaDoSite siteId={site.id} slug="inicio" versao={mudou} modoInicial="computador" /></div>}
        </div>
      </main>
      {chat}
      {editando && lojaId && <EditorDoSite lojaId={lojaId} siteId={site.id} nomeDoSite={nomeNoAlto} organizationId={organizationId} podeEditar={podeEditar} espacos={espacos} eventos={eventos} fraseInicial={fraseDoEditor} versaoDoSite={mudou} conversa={{ marca, duvida, esperando: pergunta !== null, setMarca, setDuvida, limpar, perguntar, responderSim, aplicarNoSite }} onFechar={() => { limpar(); setEditando(false); }} />}
    </div>
  );
}

/** A cor do cabeçalho: o seletor do navegador manda muitas cores enquanto a pessoa passeia; vale a que ficou parada. */
function CorDoSite({ cor, desabilitada, aoEscolher }: { cor: string; desabilitada: boolean; aoEscolher: (cor: string) => void }) {
  const [vista, setVista] = useState(cor);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(espera.current), []);
  return (
    <label className="inline-flex items-center gap-2 text-[0.8125rem] text-black/55">na cor
      <input type="color" aria-label="Cor do cabeçalho" value={vista} disabled={desabilitada} onChange={e => { const c = e.target.value; setVista(c); clearTimeout(espera.current); espera.current = setTimeout(() => { if (c !== cor) aoEscolher(c); }, 700); }} className="h-9 w-12 cursor-pointer rounded-xl border border-black/[.12] bg-white p-1 disabled:cursor-default" />
    </label>
  );
}

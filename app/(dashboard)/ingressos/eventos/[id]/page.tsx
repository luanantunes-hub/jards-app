"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CalendarPlus, Copy } from "lucide-react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import type { SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { mensagemDoErroDoEvento, partesNoFuso, situacaoDaSessao } from "@/lib/ticketeria/eventos";
import { DescricaoDoEvento } from "@/components/ticketeria/DescricaoDoEvento";
import { ConteudosDoEvento } from "@/components/ticketeria/ConteudosDoEvento";
import { PaginaDoEventoNoSite } from "@/components/ticketeria/PaginaDoEventoNoSite";
import { DetailBackLink, DetailNotFound, DetailPageSkeleton } from "@/components/ui/DetailPagePrimitives";
import { SecondaryListAction } from "@/components/list/ListPagePrimitives";
import { CatalogoDoEvento, useCatalogoDoEvento } from "@/components/ticketeria/CatalogoDoEvento";
import { temVariasSalas, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import { QuadroDePrecificacao, useQuadroDePrecificacao } from "@/components/ticketeria/QuadroDePrecificacao";
import { PrecoDinamicoDoEvento } from "@/components/ticketeria/PrecoDinamicoDoEvento";
import { SessoesPorToque, type LinhaDeSessao } from "@/components/ticketeria/SessoesPorToque";
import { NovasSessoes } from "@/components/ticketeria/NovasSessoes";
import { DivulgarOEvento } from "@/components/ticketeria/DivulgarOEvento";
import { DadosDoEvento } from "@/components/ticketeria/DadosDoEvento";
import { executarNoEvento, type Marca } from "@/components/ticketeria/acoes-do-evento";
import { direcaoDaSessao, sessaoAMais } from "@/lib/ticketeria/toque-nas-sessoes";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { abaDoEndereco, abasDoEvento, type AbaDoEvento } from "@/lib/ticketeria/abas-do-evento";
import { Aviso, type EventoEditavel, type LocalDaSessao, type SessaoEditavel } from "@/components/ticketeria/FolhasDosEventos";
import { ProcuraSobrandoAviso, usePrevisaoDaSessao } from "@/components/ticketeria/PrevisaoDeSessaoView";
import { ChatDoEvento, type Confirmacao, type FocoDoChat } from "@/components/ticketeria/ChatDoEvento";
import type { AbrirNaPagina } from "@/lib/ticketeria/chat-do-evento";
import { PaginaDeCompraDoEvento } from "@/components/ticketeria/PaginaDeCompraDoEvento";
import { PerguntasDaCompra } from "@/components/ticketeria/PerguntasDaCompra";
import { PortaDoEvento } from "@/components/ticketeria/PortaDoEvento";
import { CONTEUDO, Escolhas, SUPERFICIE } from "@/components/ticketeria/EstiloDaTela";

type Evento = EventoEditavel & { situacao: SituacaoDoEvento; loja_id: string; slug: string };
type Sessao = SessaoEditavel & { cancelada_em: string | null };

// Sem janelas: a página se usa tocando nas sessões, nos ingressos e no título. A conversa fica num botão e abre já com exemplos do que dizer ali.
const DICA_DA_PAGINA = ["Monte a página de compra", "Aviso: não entra comida nem bebida", "Põe o mapa do teatro", "Perguntas sobre meia-entrada", "Vídeo https://youtube.com/…", "Tire o mapa"];
const DICA_DA_PORTA = ["Monte a porta", "Lembra a equipe de pedir o documento da meia", "Aviso: portas abrem às 19h30", "Antes de abrir: celular carregado, internet", "Tire as últimas entradas"];
const DICA_DE_DIVULGAR = ["Escreva a legenda do Instagram mais curta", "Texto para a imprensa falando do elenco", "Mensagem de WhatsApp dizendo que tem bar", "Refaça o e-mail"];
const DICA_DO_EVENTO = ["Sessão sábado 20h", "Renomeie para …", "Artista Cia. Atores de Mar", "Classificação 14 anos", "Descrição: …", "Cartaz https://…", "Publique"];
const DICAS_DA_ABA: Partial<Record<AbaDoEvento, readonly string[]>> = { compra: DICA_DA_PAGINA, porta: DICA_DA_PORTA, divulgar: DICA_DE_DIVULGAR };
const DICA_DE_SESSAO_NOVA = ["Sessão sábado 20h", "Sessões 20 e 21/12 às 20h", "Sessão 27/12 às 21h no Teatro Guaíra, portas às 20h"];
const dicaDaSessao = (publicado: boolean) => ["Mude para domingo 21h", "Portas às 19h", "Termina às 22h", "No Teatro Guaíra", publicado ? "Cancele" : "Apague"];
const focarChat = () => requestAnimationFrame(() => document.getElementById("assistente-programacao")?.focus());

const BOTAO_ESCURO = "inline-flex h-10 items-center rounded-xl bg-[#6450D2] px-4 text-[0.75rem] font-normal text-white transition hover:bg-[#5342BA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";
const BOTAO_CLARO = "inline-flex h-10 items-center rounded-xl border border-black/[.12] bg-white px-4 text-[0.75rem] font-normal text-black/60 transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";

/** A sessão ainda não começou (fora do desenho da tela, que não pode ler a hora durante a montagem). */
const aindaVai = (inicio: string) => Date.parse(inicio) > Date.now();

/** O evento (T2): título, situação, publicar ou cancelar, e as sessões com dia, hora e local. Muda-se tocando no que se quer mudar. */
export default function EventoPage() {
  const { id } = useParams<{ id: string }>();
  const organizationId = useOrganizationId();
  const papel = useOrganizationRole();
  const router = useRouter();
  const [evento, setEvento] = useState<Evento | null | undefined>(undefined);
  const [abaPedida, setAbaPedida] = useState<AbaDoEvento>(() => (typeof window === "undefined" ? "sessoes" : abaDoEndereco(window.location.hash, true)));
  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [versaoDoCatalogo, setVersaoDoCatalogo] = useState(0);
  // Chegou da Programação logo depois de criar (?criado=1): o chat mostra os próximos passos. O parâmetro sai do endereço na hora.
  const [criadoAgora] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("criado"));
  useEffect(() => { if (criadoAgora) window.history.replaceState(null, "", window.location.pathname + window.location.hash); }, [criadoAgora]);
  const [locais, setLocais] = useState<LocalDaSessao[]>([]);
  const [salas, setSalas] = useState<SalaDoEspaco[]>([]);
  const [foco, setFoco] = useState<FocoDoChat | null>(null);
  const [dica, setDica] = useState<readonly string[]>(() => (typeof window === "undefined" ? DICA_DO_EVENTO : DICAS_DA_ABA[abaDoEndereco(window.location.hash, true)] ?? DICA_DO_EVENTO));
  // O que o chat pediu para abrir na página: uma pergunta para quem compra, o preço dinâmico ou a divulgação.
  const [pedido, setPedido] = useState<AbrirNaPagina | null>(null);
  const [versaoDaPagina, setVersaoDaPagina] = useState(0);
  const [confirmar, setConfirmar] = useState<Confirmacao | null>(null);
  const [conversa, setConversa] = useState(false);
  // A última mudança, tocada ou dita, com o Desfazer.
  const [marca, setMarca] = useState<Marca | null>(null);
  const [tocadas, setTocadas] = useState<string[]>([]);
  // Sessão nova aberta na página; null = ainda não se mexeu, e ela abre sozinha enquanto não há sessão nenhuma.
  const [nova, setNova] = useState<boolean | null>(null);
  const [comOpcoes, setComOpcoes] = useState(false);
  const [dinamico, setDinamico] = useState(false);
  const [agora, setAgora] = useState(() => Date.now());
  const pedirAoChat = (novaDica: readonly string[], novoFoco: FocoDoChat | null = null) => { setDica(novaDica); setFoco(novoFoco); setConfirmar(null); setConversa(true); focarChat(); };
  const catalogo = useCatalogoDoEvento(organizationId, id, versaoDoCatalogo);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const podeEditar = podeEditarATicketeria(papel);
  const recarregar = () => setVersao(atual => atual + 1);
  // A previsão por sessão (procura sobrando, "e se", a venda de cada sessão): só quem edita a Ticketeria lê.
  const previsao = usePrevisaoDaSessao(podeEditar && evento ? evento.loja_id : null, id, versao)?.evento ?? null;
  const { quadro, erro: erroDoQuadro } = useQuadroDePrecificacao(podeEditar && evento ? evento.loja_id : null, id, versaoDoCatalogo);
  const vendaDaSessao = useMemo(() => new Map((previsao?.sessoes ?? []).map(s => [s.id, s])), [previsao]);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const ticketeria = clienteDaTicketeria(createClient());
      const [ev, se, lo, sa, pd] = await Promise.all([
        ticketeria.from("ticketeria_eventos").select("id, loja_id, slug, titulo, descricao, imagem_url, classificacao, situacao, artista").eq("id", id).eq("organization_id", organizationId).maybeSingle(),
        ticketeria.from("ticketeria_sessoes").select("id, local_id, sala_id, inicio, fim, abertura_portas, cancelada_em").eq("evento_id", id).order("inicio"),
        ticketeria.from("ticketeria_locais").select("id, nome, fuso, arquivado").eq("organization_id", organizationId).order("nome"),
        ticketeria.from("ticketeria_salas").select("id, local_id, nome, ordem, arquivado").eq("organization_id", organizationId),
        ticketeria.from("ticketeria_preco_dinamico").select("ativo").eq("evento_id", id).maybeSingle(),
      ]);
      if (!ativo) return;
      setEvento(ev.error ? null : ((ev.data ?? null) as Evento | null));
      setSessoes((se.data ?? []) as Sessao[]);
      setLocais((lo.data ?? []) as LocalDaSessao[]);
      setSalas((sa.data ?? []) as SalaDoEspaco[]);
      setDinamico(pd.data?.ativo === true);
      setAgora(Date.now());
    })();
    return () => { ativo = false; };
  }, [id, organizationId, versao]);

  const linhas = useMemo((): LinhaDeSessao[] => sessoes.map(sessao => {
    const local = locais.find(item => item.id === sessao.local_id);
    const sala = temVariasSalas(salas, sessao.local_id) ? salas.find(item => item.id === sessao.sala_id) : undefined;
    const fuso = local?.fuso ?? "America/Sao_Paulo", venda = vendaDaSessao.get(sessao.id);
    return {
      ...sessao, fuso, situacao: situacaoDaSessao(sessao, agora), vendidos: venda?.vendidos ?? null, lugares: venda?.lugares ?? null, esgotou: venda?.esgotou ?? false,
      ...direcaoDaSessao(quadro?.linhas.filter(l => l.sessaoId === sessao.id) ?? []),
      onde: [local?.nome ?? "Local", sala?.nome, sessao.abertura_portas ? `portas às ${partesNoFuso(sessao.abertura_portas, fuso).hora}` : null, sessao.fim ? `até ${partesNoFuso(sessao.fim, fuso).hora}` : null].filter(Boolean).join(" · "),
    };
  }), [sessoes, locais, salas, agora, vendaDaSessao, quadro]);

  /** Mudou alguma coisa: mostra o que foi, com o Desfazer, e lê de novo. */
  const feito = (m: Marca) => { setErro(null); setConfirmar(null); setMarca(m); recarregar(); setVersaoDoCatalogo(v => v + 1); };

  async function mudarSituacao(situacao: "publicado" | "rascunho") {
    if (!evento || !organizationId) return;
    setSalvando(true);
    setErro(null);
    const r = await executarNoEvento({ tipo: "situacao", situacao }, { organizationId, evento, sessoes, locais, salas });
    setSalvando(false);
    if ("aviso" in r) setErro(r.aviso);
    else if ("texto" in r) feito(r);
  }

  /** Duplicar: uma cópia em rascunho, com os ingressos e os preços, sem sessões nem vendas (fn_ticketeria_duplicar_evento). Abre a cópia. */
  async function duplicar() {
    if (!evento) return;
    setSalvando(true);
    setErro(null);
    const { data, error } = await clienteDaTicketeria(createClient()).rpc("fn_ticketeria_duplicar_evento", { p_evento: evento.id });
    setSalvando(false);
    if (error || !data) { setErro(error ? mensagemDoErroDoEvento(error) : "Não foi possível duplicar o evento agora. Tente de novo."); return; }
    router.push(`/ingressos/eventos/${data}`);
  }

  if (evento === undefined) return <DetailPageSkeleton sidebar={false} />;
  if (evento === null || !organizationId) return <DetailNotFound title="Evento não encontrado" description="Ele pode ter sido apagado ou você não tem acesso." backHref="/ingressos/eventos" backLabel="Voltar aos eventos" />;

  const editavel = podeEditar && evento.situacao !== "cancelado";
  // A Precificação e o Divulgar são só de quem edita; quem não pode vê-los cai em Sessões (mesmo que o endereço peça a outra).
  const aba: AbaDoEvento = abasDoEvento(editavel).some(item => item.id === abaPedida) ? abaPedida : "sessoes";
  const escolherAba = (nova: AbaDoEvento) => { setPedido(null); setTocadas([]); setAbaPedida(nova); window.history.replaceState(null, "", `#${nova}`); const dela = DICAS_DA_ABA[nova]; if (dela) { setFoco(null); setDica(dela); } else if (DICAS_DA_ABA[aba]) setDica(DICA_DO_EVENTO); };
  const novaAberta = editavel && (nova ?? linhas.length === 0), opcoes = previsao?.opcoes ?? [];

  return (
    <div className="flex min-h-full flex-col">
      <header>
        <div className="max-w-miolo-com-margem px-4 pt-6 md:px-8">
          <DetailBackLink href="/ingressos/eventos" label="Eventos" />
          <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1 basis-72">
              <DadosDoEvento contexto={{ organizationId, evento, sessoes, locais, salas }} editavel={editavel} aoFazer={feito} />
              <DescricaoDoEvento eventoId={evento.id} lojaId={evento.loja_id} descricao={evento.descricao} editavel={editavel} aoMudar={recarregar} />
            </div>
            {editavel && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" disabled={salvando} onClick={() => void duplicar()} className={BOTAO_CLARO} title="Uma cópia em rascunho, com os ingressos e os preços, para marcar as datas novas"><Copy size={13} aria-hidden="true" className="mr-1.5" /> Duplicar</button>
                {evento.situacao === "rascunho"
                  ? <button type="button" disabled={salvando} onClick={() => void mudarSituacao("publicado")} className={BOTAO_ESCURO}>Publicar</button>
                  : <button type="button" disabled={salvando} onClick={() => void mudarSituacao("rascunho")} className={BOTAO_CLARO}>Voltar para rascunho</button>}
              </div>
            )}
          </div>
        </div>
      </header>
      <main className={CONTEUDO}>
        <PaginaDoEventoNoSite lojaId={evento.loja_id} slug={evento.slug} publicado={evento.situacao === "publicado"} />
        <ConteudosDoEvento lojaId={evento.loja_id} eventoId={evento.id} />
        {erro && <div className="mb-4"><Aviso texto={erro} /></div>}
        <div className="mb-6"><Escolhas rotulo="Partes do evento" itens={abasDoEvento(editavel)} ativo={aba} aoEscolher={id => escolherAba(id as AbaDoEvento)} /></div>
        {aba === "sessoes" && (
        <section aria-labelledby="sessoes-do-evento">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="sessoes-do-evento" className="text-[0.9375rem] font-medium tracking-[-.01em] text-[#282525]">Sessões</h2>
            {editavel && <SecondaryListAction onClick={() => { setTocadas([]); setComOpcoes(false); setNova(!novaAberta); }}><CalendarPlus size={13} aria-hidden="true" /> Nova sessão</SecondaryListAction>}
          </div>
          {editavel && previsao?.procura && <ProcuraSobrandoAviso procura={previsao.procura} temOpcoes={opcoes.length > 0} onAbrir={() => { setTocadas([]); setComOpcoes(true); setNova(true); }} />}
          {novaAberta && <NovasSessoes key={String(comOpcoes)} linhas={linhas} locais={locais} salas={salas} organizationId={organizationId} eventoId={evento.id} agora={agora} hoje={hojeEmBrasilia(new Date(agora))} opcoes={comOpcoes ? opcoes.slice(0, 4) : []} aoFazer={feito} aoFechar={() => { setNova(false); setComOpcoes(false); }} aoConversar={() => { setNova(false); pedirAoChat(DICA_DE_SESSAO_NOVA); }} />}
          {linhas.length === 0 ? !novaAberta && (
            <div className={`px-5 py-8 text-center ${SUPERFICIE}`}>
              <p className="text-[0.8125rem] font-normal text-black/55">Nenhuma sessão ainda</p>
              <p className="mx-auto mt-1 max-w-sm text-[0.75rem] text-black/45">Cada sessão é um dia e uma hora num local. Os ingressos valem para as sessões no local do setor.</p>
            </div>
          ) : (
            <SessoesPorToque linhas={linhas} catalogo={catalogo.dados} quadro={quadro} situacaoDoEvento={evento.situacao} extra={previsao?.procura ? sessaoAMais(opcoes, linhas, agora) : null} editavel={editavel} organizationId={organizationId} eventoId={evento.id} locais={locais} salas={salas}
              agora={agora} hoje={hojeEmBrasilia(new Date(agora))} dinamico={dinamico} tocadas={tocadas} setTocadas={ids => { setTocadas(ids); if (nova) setNova(false); }} aoFazer={feito}
              aoConversar={sessao => (sessao ? pedirAoChat(dicaDaSessao(evento.situacao === "publicado"), { tipo: "sessao", id: sessao }) : pedirAoChat(DICA_DO_EVENTO))} />
          )}
        </section>
        )}
        {aba === "ingressos" && (
          <div className="[&>section:first-child]:mt-0">
            <CatalogoDoEvento quadro={quadro} dados={catalogo.dados} erro={catalogo.erro} podeEditar={editavel} foco={foco && foco.tipo !== "sessao" ? { tipo: foco.tipo, id: foco.id } : null} aoPedir={(novaDica, novoFoco) => pedirAoChat(novaDica, novoFoco)} organizationId={organizationId} eventoId={evento.id} aoFazer={feito} aoConfirmar={c => { setMarca(null); setConfirmar(c); }} />
          </div>
        )}
        {aba === "divulgar" && editavel && <DivulgarOEvento lojaId={evento.loja_id} eventoId={evento.id} versao={versao} pedido={pedido?.tipo === "divulgar" ? pedido.quer : null} />}
        {aba === "porta" && <PortaDoEvento lojaId={evento.loja_id} eventoId={evento.id} versao={versaoDaPagina} editavel={editavel} aoMudar={() => setVersaoDaPagina(v => v + 1)} />}
        {aba === "compra" && (
          <>
            <PaginaDeCompraDoEvento lojaId={evento.loja_id} eventoId={evento.id} versao={versaoDaPagina} editavel={editavel} aoMudar={() => setVersaoDaPagina(v => v + 1)} />
            <PerguntasDaCompra eventoId={evento.id} editavel={editavel} pedido={pedido?.tipo === "pergunta" ? pedido : null} />
          </>
        )}
        {aba === "precificacao" && editavel && (
          <div className="[&>section:first-child]:mt-0">
            <QuadroDePrecificacao quadro={quadro} erro={erroDoQuadro} />
            <PrecoDinamicoDoEvento abrir={pedido?.tipo === "preco-dinamico" ? pedido : null} lojaId={evento.loja_id} eventoId={evento.id} sessoes={sessoes.filter(s => !s.cancelada_em && aindaVai(s.inicio)).map(s => ({ id: s.id, inicio: s.inicio, fuso: locais.find(l => l.id === s.local_id)?.fuso ?? "America/Sao_Paulo" }))} onMudou={() => { recarregar(); setVersaoDoCatalogo(v => v + 1); }} />
          </div>
        )}
        {editavel && (
          <div className="mt-12">
            {evento.situacao === "rascunho"
              ? <button type="button" onClick={() => setConfirmar({ tipo: "apagar-evento" })} className="text-[0.75rem] font-normal text-black/45 underline underline-offset-2 hover:text-[#B23B3B] focus-visible:outline-2 focus-visible:outline-[#7259B5]">Apagar este evento</button>
              : <button type="button" onClick={() => setConfirmar({ tipo: "cancelar-evento" })} className="text-[0.75rem] font-normal text-black/45 underline underline-offset-2 hover:text-[#B23B3B] focus-visible:outline-2 focus-visible:outline-[#7259B5]">Cancelar este evento</button>}
          </div>
        )}
      </main>
      {editavel && (
        <ChatDoEvento aberto={conversa} setAberto={setConversa} marca={marca} setMarca={setMarca} aoAbrir={o => { escolherAba(o.tipo === "pergunta" ? "compra" : o.tipo === "divulgar" ? "divulgar" : "precificacao"); setPedido(o); }} criadoAgora={criadoAgora} aoPedirDica={d => { if (/^sess/i.test(d)) { escolherAba("sessoes"); setComOpcoes(false); setNova(true); } else pedirAoChat([d]); }} lojaId={evento.loja_id} naPaginaDeCompra={aba === "compra"} naPorta={aba === "porta"} aoMudarPagina={() => setVersaoDaPagina(v => v + 1)} organizationId={organizationId} evento={evento} sessoes={sessoes} locais={locais} salas={salas} catalogo={catalogo.dados} foco={foco} aoLimparFoco={() => { setFoco(null); setDica(DICA_DO_EVENTO); }}
          dica={dica} confirmar={confirmar} setConfirmar={setConfirmar} onMudou={() => { recarregar(); setVersaoDoCatalogo(v => v + 1); }} aoMudarCatalogo={() => { setVersaoDoCatalogo(v => v + 1); if (aba === "sessoes") escolherAba("ingressos"); }} onApagado={() => router.push("/ingressos/eventos")} />
      )}
    </div>
  );
}

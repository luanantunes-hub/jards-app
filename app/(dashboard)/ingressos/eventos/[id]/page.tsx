"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CalendarPlus, Copy, MapPin, Pencil } from "lucide-react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import type { ClassificacaoIndicativa, SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { ROTULO_DA_CLASSIFICACAO, ROTULO_DA_SITUACAO_DO_EVENTO, mensagemDoErroDoEvento, partesNoFuso, quandoDaSessao, situacaoDaSessao } from "@/lib/ticketeria/eventos";
import { PaginaDoEventoNoSite } from "@/components/ticketeria/PaginaDoEventoNoSite";
import { DetailBackLink, DetailNotFound, DetailPageContent, DetailPageSkeleton } from "@/components/ui/DetailPagePrimitives";
import { SecondaryListAction } from "@/components/list/ListPagePrimitives";
import { CatalogoDoEvento, useCatalogoDoEvento } from "@/components/ticketeria/CatalogoDoEvento";
import { temVariasSalas, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import { QuadroDePrecificacao } from "@/components/ticketeria/QuadroDePrecificacao";
import { PrecoDinamicoDoEvento } from "@/components/ticketeria/PrecoDinamicoDoEvento";
import { LinkDeVenda } from "@/components/ticketeria/LinkDeVenda";
import { SubAbas } from "@/components/producao/SubAbas";
import { abaDoEndereco, abasDoEvento, type AbaDoEvento } from "@/lib/ticketeria/abas-do-evento";
import { Aviso, type EventoEditavel, type LocalDaSessao, type SessaoEditavel } from "@/components/ticketeria/FolhasDosEventos";
import { ProcuraSobrandoAviso, VendaDaSessao, usePrevisaoDaSessao } from "@/components/ticketeria/PrevisaoDeSessaoView";
import { ChatDoEvento, fraseDaSessao, type Confirmacao, type FocoDoChat } from "@/components/ticketeria/ChatDoEvento";
import type { AbrirNaPagina } from "@/lib/ticketeria/chat-do-evento";
import { PaginaDeCompraDoEvento } from "@/components/ticketeria/PaginaDeCompraDoEvento";
import { PerguntasDaCompra } from "@/components/ticketeria/PerguntasDaCompra";
import { PortaDoEvento } from "@/components/ticketeria/PortaDoEvento";

type Evento = EventoEditavel & { situacao: SituacaoDoEvento; loja_id: string; slug: string };
type Sessao = SessaoEditavel & { cancelada_em: string | null };

// Sem janelas ("tudo vira chat", 18/12/2026): os botões põem o foco no chat com o exemplo do que dizer.
const DICA_DA_PAGINA = ["Monte a página de compra", "Aviso: não entra comida nem bebida", "Põe o mapa do teatro", "Perguntas sobre meia-entrada", "Vídeo https://youtube.com/…", "Tire o mapa"];
const DICA_DA_PORTA = ["Monte a porta", "Lembra a equipe de pedir o documento da meia", "Aviso: portas abrem às 19h30", "Antes de abrir: celular carregado, internet", "Tire as últimas entradas"];
const DICA_DO_EVENTO = ["Sessão sábado 20h", "Renomeie para …", "Artista Cia. Atores de Mar", "Classificação 14 anos", "Descrição: …", "Cartaz https://…", "Publique"];
const DICA_DE_SESSAO_NOVA = ["Sessão sábado 20h", "Sessões 20 e 21/12 às 20h", "Sessão 27/12 às 21h no Teatro Guaíra, portas às 20h"];
const dicaDaSessao = (publicado: boolean) => ["Mude para domingo 21h", "Portas às 19h", "Termina às 22h", "No Teatro Guaíra", publicado ? "Cancele" : "Apague"];
const focarChat = () => requestAnimationFrame(() => document.getElementById("assistente-programacao")?.focus());

const BOTAO_ESCURO = "inline-flex h-10 items-center rounded-xl bg-[#6450D2] px-4 text-[0.75rem] font-normal text-white transition hover:bg-[#5342BA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";
const BOTAO_CLARO = "inline-flex h-10 items-center rounded-xl border border-black/[.12] bg-white px-4 text-[0.75rem] font-normal text-black/60 transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";
const ROTULO_DA_SESSAO = { agendada: "Por vir", realizada: "Realizada", cancelada: "Cancelada" } as const;

/** O evento (T2): título, situação, publicar ou cancelar, e as sessões com dia, hora e local. Editar é pelo chat, preso ao pé da tela. */
/** A sessão ainda não começou (fora do desenho da tela, que não pode ler a hora durante a montagem). */
const aindaVai = (inicio: string) => Date.parse(inicio) > Date.now();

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
  const [dica, setDica] = useState<readonly string[]>(() => (typeof window !== "undefined" && window.location.hash === "#compra" ? DICA_DA_PAGINA : typeof window !== "undefined" && window.location.hash === "#porta" ? DICA_DA_PORTA : DICA_DO_EVENTO));
  // O que o chat pediu para abrir na página: uma pergunta para quem compra ou o preço dinâmico.
  const [pedido, setPedido] = useState<AbrirNaPagina | null>(null);
  const [versaoDaPagina, setVersaoDaPagina] = useState(0);
  const [confirmar, setConfirmar] = useState<Confirmacao | null>(null);
  const pedirAoChat = (novaDica: readonly string[], novoFoco: FocoDoChat | null = null) => { setDica(novaDica); setFoco(novoFoco); setConfirmar(null); focarChat(); };
  const catalogo = useCatalogoDoEvento(organizationId, id, versaoDoCatalogo);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [versao, setVersao] = useState(0);
  const podeEditar = podeEditarATicketeria(papel);
  const recarregar = () => setVersao(atual => atual + 1);
  // A previsão por sessão (procura sobrando, "e se", a venda de cada sessão): só quem edita a Ticketeria lê.
  const previsao = usePrevisaoDaSessao(podeEditar && evento ? evento.loja_id : null, id, versao)?.evento ?? null;
  const vendaDaSessao = useMemo(() => new Map((previsao?.sessoes ?? []).map(s => [s.id, s])), [previsao]);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const ticketeria = clienteDaTicketeria(createClient());
      const [ev, se, lo, sa] = await Promise.all([

        ticketeria.from("ticketeria_eventos").select("id, loja_id, slug, titulo, descricao, imagem_url, classificacao, situacao, artista").eq("id", id).eq("organization_id", organizationId).maybeSingle(),
        ticketeria.from("ticketeria_sessoes").select("id, local_id, sala_id, inicio, fim, abertura_portas, cancelada_em").eq("evento_id", id).order("inicio"),
        ticketeria.from("ticketeria_locais").select("id, nome, fuso, arquivado").eq("organization_id", organizationId).order("nome"),
        ticketeria.from("ticketeria_salas").select("id, local_id, nome, ordem, arquivado").eq("organization_id", organizationId),
      ]);
      if (!ativo) return;
      setEvento(ev.error ? null : ((ev.data ?? null) as Evento | null));
      setSessoes((se.data ?? []) as Sessao[]);
      setLocais((lo.data ?? []) as LocalDaSessao[]);
      setSalas((sa.data ?? []) as SalaDoEspaco[]);
    })();
    return () => { ativo = false; };
  }, [id, organizationId, versao]);

  const linhas = useMemo(() => sessoes.map(sessao => {
    const local = locais.find(item => item.id === sessao.local_id);
    const sala = temVariasSalas(salas, sessao.local_id) ? salas.find(item => item.id === sessao.sala_id) : undefined;
    const fuso = local?.fuso ?? "America/Sao_Paulo";
    return { sessao, local, sala, quando: quandoDaSessao(sessao.inicio, fuso), situacao: situacaoDaSessao(sessao), detalhes: [sessao.abertura_portas ? `portas às ${partesNoFuso(sessao.abertura_portas, fuso).hora}` : null, sessao.fim ? `até ${partesNoFuso(sessao.fim, fuso).hora}` : null].filter(Boolean).join(" · ") };
  }), [sessoes, locais, salas]);

  async function mudarSituacao(situacao: SituacaoDoEvento) {
    if (!evento) return;
    setSalvando(true);
    setErro(null);
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_eventos").update({ situacao }).eq("id", evento.id);
    setSalvando(false);
    if (error) { setErro(mensagemDoErroDoEvento(error)); return; }
    recarregar();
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

  async function cancelarSessao(sessao: Sessao, cancelar: boolean) {
    setErro(null);
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_sessoes").update({ cancelada_em: cancelar ? new Date().toISOString() : null }).eq("id", sessao.id);
    if (error) { setErro(mensagemDoErroDoEvento(error)); return; }
    recarregar();
  }

  if (evento === undefined) return <DetailPageSkeleton sidebar={false} />;
  if (evento === null || !organizationId) return <DetailNotFound title="Evento não encontrado" description="Ele pode ter sido apagado ou você não tem acesso." backHref="/ingressos/eventos" backLabel="Voltar aos eventos" />;

  const editavel = podeEditar && evento.situacao !== "cancelado";
  // A Precificação é só de quem edita; quem não pode vê-la cai em Sessões (mesmo que o endereço peça a outra).
  const aba: AbaDoEvento = abasDoEvento(editavel).some(item => item.id === abaPedida) ? abaPedida : "sessoes";
  const escolherAba = (nova: AbaDoEvento) => { setPedido(null); setAbaPedida(nova); window.history.replaceState(null, "", `#${nova}`); if (nova === "compra" || nova === "porta") { setFoco(null); setDica(nova === "compra" ? DICA_DA_PAGINA : DICA_DA_PORTA); } else if (aba === "compra" || aba === "porta") setDica(DICA_DO_EVENTO); };
  const resumo = [ROTULO_DA_SITUACAO_DO_EVENTO[evento.situacao], evento.classificacao ? ROTULO_DA_CLASSIFICACAO[evento.classificacao as ClassificacaoIndicativa] : null].filter(Boolean).join(" · ");

  return (
    <div className="flex min-h-full flex-col">
      <header className="border-b" style={{ borderColor: "rgba(13,13,13,.06)" }}>
        <div className="mx-auto max-w-pagina px-4 pb-6 pt-6 sm:px-6 lg:px-10 lg:pt-9">
          <DetailBackLink href="/ingressos/eventos" label="Eventos" />
          <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-[1.5rem] font-medium tracking-[-.02em] text-[#282525] [text-wrap:balance]">{evento.titulo}</h1>
              <p className="mt-1 text-[0.75rem] text-black/45">{resumo}</p>
              {evento.descricao && <p className="mt-3 max-w-2xl whitespace-pre-line text-[0.8125rem] text-black/65 line-clamp-3">{evento.descricao}</p>}
            </div>
            {editavel && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={() => pedirAoChat(DICA_DO_EVENTO)} className={BOTAO_CLARO}><Pencil size={13} aria-hidden="true" className="mr-1.5" /> Editar</button>
                <button type="button" disabled={salvando} onClick={() => void duplicar()} className={BOTAO_CLARO} title="Uma cópia em rascunho, com os ingressos e os preços, para marcar as datas novas"><Copy size={13} aria-hidden="true" className="mr-1.5" /> Duplicar</button>
                {evento.situacao === "rascunho"
                  ? <button type="button" disabled={salvando} onClick={() => void mudarSituacao("publicado")} className={BOTAO_ESCURO}>Publicar</button>
                  : <button type="button" disabled={salvando} onClick={() => void mudarSituacao("rascunho")} className={BOTAO_CLARO}>Voltar para rascunho</button>}
              </div>
            )}
          </div>
        </div>
      </header>
      <DetailPageContent>
        <PaginaDoEventoNoSite lojaId={evento.loja_id} slug={evento.slug} publicado={evento.situacao === "publicado"} />
        {erro && <div className="mb-4"><Aviso texto={erro} /></div>}
        {evento.situacao === "publicado" && <p className="mb-6 max-w-2xl text-[0.75rem] text-black/55">Publicado: o catálogo de ingressos está montado abaixo; a venda e o pagamento entram nas próximas etapas.</p>}
        <div className="mb-6"><SubAbas ariaLabel="Partes do evento" itens={abasDoEvento(editavel)} ativo={aba} onChange={id => escolherAba(id as AbaDoEvento)} /></div>
        {aba === "sessoes" && (
        <section aria-labelledby="sessoes-do-evento">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 id="sessoes-do-evento" className="text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">Sessões</h2>
            {editavel && <SecondaryListAction onClick={() => pedirAoChat(DICA_DE_SESSAO_NOVA)}><CalendarPlus size={13} aria-hidden="true" /> Nova sessão</SecondaryListAction>}
          </div>
          {editavel && previsao?.procura && <ProcuraSobrandoAviso procura={previsao.procura} temOpcoes={previsao.opcoes.length > 0} onAbrir={() => pedirAoChat(previsao.opcoes.slice(0, 4).map(o => fraseDaSessao(o.dia, o.hora)))} />}
          {linhas.length === 0 ? (
            <div className="rounded-xl border bg-white px-5 py-8 text-center" style={{ borderColor: "rgba(13,13,13,.08)" }}>
              <p className="text-[0.8125rem] font-normal text-black/55">Nenhuma sessão ainda</p>
              <p className="mx-auto mt-1 max-w-sm text-[0.75rem] text-black/45">Cada sessão é um dia e uma hora num local. Os ingressos valem para as sessões no local do setor.</p>
            </div>
          ) : (
            <ul className="divide-y divide-black/[.06] overflow-hidden rounded-xl border bg-white" style={{ borderColor: "rgba(13,13,13,.08)" }}>
              {linhas.map(({ sessao, local, sala, quando, situacao, detalhes }) => (
                <li key={sessao.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors ${foco?.tipo === "sessao" && foco.id === sessao.id ? "bg-[#7259B5]/[.06]" : ""}`}>
                  <span className="min-w-0 flex-1 basis-60">
                    <span className={`block text-[0.8125rem] font-normal tabular-nums ${situacao === "cancelada" ? "text-black/40 line-through" : "text-[#282525]"}`}>{quando}</span>
                    <span className="flex items-center gap-1.5 truncate text-[0.6875rem] text-black/45"><MapPin size={12} aria-hidden="true" className="shrink-0 text-black/40" />{[local?.nome ?? "Local", sala?.nome, detalhes].filter(Boolean).join(" · ")}</span>
                  </span>
                  {situacao !== "cancelada" && vendaDaSessao.get(sessao.id) && <VendaDaSessao {...vendaDaSessao.get(sessao.id)!} />}
                  <span className="text-[0.6875rem] text-black/50">{ROTULO_DA_SESSAO[situacao]}</span>
                  {evento.situacao === "publicado" && situacao === "agendada" && <LinkDeVenda sessaoId={sessao.id} />}
                  {editavel && (
                    <span className="flex items-center gap-1">
                      {situacao !== "cancelada" && <button type="button" onClick={() => pedirAoChat(dicaDaSessao(evento.situacao === "publicado"), { tipo: "sessao", id: sessao.id })} className="h-8 rounded-xl px-2.5 text-[0.6875rem] font-normal text-black/55 transition hover:bg-black/[.05] focus-visible:outline-2 focus-visible:outline-[#7259B5]">Editar</button>}
                      {evento.situacao === "publicado" && situacao !== "realizada" && <button type="button" onClick={() => void cancelarSessao(sessao, situacao !== "cancelada")} className="h-8 rounded-xl px-2.5 text-[0.6875rem] font-normal text-black/55 transition hover:bg-black/[.05] focus-visible:outline-2 focus-visible:outline-[#7259B5]">{situacao === "cancelada" ? "Desfazer cancelamento" : "Cancelar"}</button>}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        )}
        {aba === "ingressos" && (
          <div className="[&>section:first-child]:mt-0">
            <CatalogoDoEvento dados={catalogo.dados} erro={catalogo.erro} podeEditar={editavel} foco={foco && foco.tipo !== "sessao" ? { tipo: foco.tipo, id: foco.id } : null} aoPedir={(novaDica, novoFoco) => pedirAoChat(novaDica, novoFoco)} />
          </div>
        )}
        {aba === "porta" && <PortaDoEvento lojaId={evento.loja_id} eventoId={evento.id} versao={versaoDaPagina} editavel={editavel} aoMudar={() => setVersaoDaPagina(v => v + 1)} />}
        {aba === "compra" && (
          <>
            <PaginaDeCompraDoEvento lojaId={evento.loja_id} eventoId={evento.id} versao={versaoDaPagina} editavel={editavel} aoMudar={() => setVersaoDaPagina(v => v + 1)} />
            <PerguntasDaCompra eventoId={evento.id} editavel={editavel} pedido={pedido?.tipo === "pergunta" ? pedido : null} />
          </>
        )}
        {aba === "precificacao" && editavel && (
          <div className="[&>section:first-child]:mt-0">
            <QuadroDePrecificacao lojaId={evento.loja_id} eventoId={evento.id} chave={versaoDoCatalogo} />
            <PrecoDinamicoDoEvento abrir={pedido?.tipo === "preco-dinamico" ? pedido : null} lojaId={evento.loja_id} eventoId={evento.id} sessoes={sessoes.filter(s => !s.cancelada_em && aindaVai(s.inicio)).map(s => ({ id: s.id, inicio: s.inicio, fuso: locais.find(l => l.id === s.local_id)?.fuso ?? "America/Sao_Paulo" }))} onMudou={() => setVersaoDoCatalogo(v => v + 1)} />
          </div>
        )}
        {editavel && (
          <div className="mt-12">
            {evento.situacao === "rascunho"
              ? <button type="button" onClick={() => { setConfirmar({ tipo: "apagar-evento" }); focarChat(); }} className="text-[0.75rem] font-normal text-black/45 underline underline-offset-2 hover:text-[#B23B3B] focus-visible:outline-2 focus-visible:outline-[#7259B5]">Apagar este evento</button>
              : <button type="button" onClick={() => { setConfirmar({ tipo: "cancelar-evento" }); focarChat(); }} className="text-[0.75rem] font-normal text-black/45 underline underline-offset-2 hover:text-[#B23B3B] focus-visible:outline-2 focus-visible:outline-[#7259B5]">Cancelar este evento</button>}
          </div>
        )}
      </DetailPageContent>
      {editavel && (
        <ChatDoEvento aoAbrir={o => { escolherAba(o.tipo === "pergunta" ? "compra" : "precificacao"); setPedido(o); }} criadoAgora={criadoAgora} aoPedirDica={d => pedirAoChat([d])} lojaId={evento.loja_id} naPaginaDeCompra={aba === "compra"} naPorta={aba === "porta"} aoMudarPagina={() => setVersaoDaPagina(v => v + 1)} organizationId={organizationId} evento={evento} sessoes={sessoes} locais={locais} salas={salas} catalogo={catalogo.dados} foco={foco} aoLimparFoco={() => { setFoco(null); setDica(DICA_DO_EVENTO); }}
          dica={dica} confirmar={confirmar} setConfirmar={setConfirmar} onMudou={() => { recarregar(); setVersaoDoCatalogo(v => v + 1); }} aoMudarCatalogo={() => { setVersaoDoCatalogo(v => v + 1); if (aba === "sessoes") escolherAba("ingressos"); }} onApagado={() => router.push("/ingressos/eventos")} />
      )}
    </div>
  );
}

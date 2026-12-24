"use client";

import { TetoDaIA, avisouTeto, fecharTeto } from "@/components/ticketeria/TetoDaIA";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { FileImage, Plus } from "lucide-react";
import { useOrganizationId, useOrganizationName, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import { ROTULO_DA_TELA, TELAS, lerTela, type Tela } from "@/lib/ticketeria/assistente-programacao";
import { AssistentePequeno, pedirAProgramacao, type AlcaDaTela, type RespostaDaProgramacao, type RespostaDosEventos } from "@/components/ticketeria/AssistenteDaProgramacao";
import { EventosDaProgramacao } from "@/components/ticketeria/EventosDaProgramacao";
import { EspacosDaProgramacao, type AlcaDosEspacos } from "@/components/ticketeria/EspacosDaProgramacao";
import { PrimaryListAction } from "@/components/list/ListPagePrimitives";
import { DuvidaDoChat } from "@/components/ticketeria/DuvidaDoChat";
import { ConversaDoChat } from "@/components/ticketeria/ConversaDoChat";
import { useConversa } from "@/components/ticketeria/useConversa";
import { ehPergunta, pedePainel } from "@/lib/ticketeria/conversa";
import { duvidaDoChat, type Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { useCasa } from "@/components/ticketeria/useCasa";
import { completarComCasa } from "@/lib/ticketeria/costume-da-casa";
import { RascunhoDoEvento, criarDoRascunho, type LocalDoRascunho } from "@/components/ticketeria/RascunhoDoEvento";
import { CartazLido } from "@/components/ticketeria/CartazLido";
import { ouvirLugares } from "@/components/ticketeria/lugares-mudaram";
import { useCartaz } from "@/components/ticketeria/useCartaz";
import { PeDoChat, acoesNoCampo, type AcaoDoPe } from "@/components/ticketeria/PeDoChat";
import { focarChat } from "@/lib/ticketeria/conversa-aberta";
import { normalizar } from "@/lib/ticketeria/assistente";
import { NADA_EXTRAIDO, comandoDoRascunho, emendarEvento, type EventoExtraido } from "@/lib/ticketeria/extrair-evento";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";

// O campo vazio mostra, um de cada vez, o que o chat faz: criar, editar, informar e moldar a lista (filtro e colunas).
const DICA: Record<Tela, readonly string[]> = {
  eventos: ["Crie Hamlet no Teatro Guaíra, 20/12 às 20h, R$ 50", "Crie o evento Festa Junina", "Sessão de Hamlet domingo 20h", "Como está o Hamlet?", "Renomeie Hamlet para Hamlet 2027", "Só os rascunhos, do mais vendido", "Mostre quantas sessões", "Tire a coluna onde"],
  espacos: ["Crie o espaço Teatro Guaíra", "Setor Plateia com 300 lugares no Teatro X", "10 fileiras de 20 e 8 mesas de 6 no Teatro X", "Esse espaço tem outra sala, o Guairinha", "Mostre os arquivados"],
};

// Com o rascunho na lista, o campo ensina a descrever e a corrigir.
const DESCREVA = ["Descreva: Hamlet no Teatro Guaíra, 20/12 às 20h, R$ 50"];
// Com um espaço em foco (o lápis da lista), o que dá para pedir sobre ele; "Novo espaço" mostra como criar.
/** Com o mapa de lugares aberto, a barra desenha. */
const DICA_DO_MAPA = ["8 mesas de 6 na frente", "Balcão de 4 fileiras de 20", "Pista para 300", "4 camarotes de 8 nas laterais", "Desfaça"];
const DICA_DO_ESPACO = ["Fica em Curitiba/PR", "Renomeie para …", "Sala Mezanino", "Setor Plateia com 300 lugares", "10 fileiras de 20 com corredor no meio", "Endereço Rua XV, 100", "Fuso do Acre", "Arquive"];
const DICA_DE_ESPACO_NOVO = ["Crie o espaço Teatro Guaíra em Curitiba/PR"];
const DICA_DO_RASCUNHO = ["Às 21h", "E dia 22/12", "No Teatro Guaíra", "300 lugares", "Sem meia", "O nome é Hamlet 2027", "Pode criar"];

/**
 * A Programação gira em torno do chat (pedido do dono, 18/12/2026), numa barra discreta presa ao pé da tela. Toda resposta é uma tela: Eventos ou
 * Espaços. A frase leva a uma tela ("espaços") ou cria e muda algo ("sessão de Hamlet domingo 20h"), e aí mostra a tela onde a
 * mudança aparece. Logo acima do chat, as mesmas telas para quem prefere tocar. "Vendas por dia" leva ao Início (a visualização
 * "Quando compram"). A tela fica no endereço (?v=espacos); /ingressos/locais leva para cá.
 */
export default function ProgramacaoPage() {
  return <Suspense fallback={null}><Programacao /></Suspense>;
}

function Programacao() {
  const organizationId = useOrganizationId();
  const podeEditar = podeEditarATicketeria(useOrganizationRole());
  const router = useRouter();
  const parametros = useSearchParams();
  const tela = lerTela(parametros.get("v"));
  const pedeNovo = parametros.has("novo");
  const [lojaId, setLojaId] = useState<string | null>(null);
  const [etiquetas, setEtiquetas] = useState<Partial<Record<Tela, string | null>>>({});
  const eventos = useRef<AlcaDaTela<RespostaDosEventos>>(null);
  const espacos = useRef<AlcaDosEspacos>(null);
  const nomeDaOrganizacao = useOrganizationName();
  // Vários eventos criados de uma vez: a lista relê.
  const [versaoDaLista, setVersaoDaLista] = useState(0);
  // O evento novo, em rascunho na lista, feito pelo chat ("tudo vira chat"): null sem rascunho.
  const [rascunho, setRascunho] = useState<EventoExtraido | null>(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("novo") ? NADA_EXTRAIDO : null));
  // O que a pessoa não disse vem do jeito de sempre da casa: basta o nome e o dia (Luan, 24/12/2026).
  const casa = useCasa(organizationId, rascunho !== null), [criando, setCriando] = useState(false);
  const [erroDoRascunho, setErroDoRascunho] = useState<string | null>(null);
  const [locais, setLocais] = useState<LocalDoRascunho[]>([]);
  const [mapaAberto, setMapaAberto] = useState(false);
  // O espaço em que o chat está (o lápis, um setor, ou o último espaço citado): as frases sem espaço são dele.
  const [focoDoEspaco, setFocoDoEspaco] = useState<{ id: string; nome: string; dica: string | null } | null>(null);
  const [espacoNovo, setEspacoNovo] = useState(false);
  // A IA desligada (sem chave) responde vazio: aí não pergunta de novo.
  const semIA = useRef(false);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    const ticketeria = clienteDaTicketeria(createClient());
    void ticketeria.from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle().then(({ data }) => { if (ativo) setLojaId(data?.id ?? null); });
    const lerLocais = () => void ticketeria.from("ticketeria_locais").select("id, nome, cidade, uf, fuso, arquivado").eq("organization_id", organizationId).eq("arquivado", false).then(({ data }) => {
      if (ativo) setLocais((data ?? []).map(l => ({ id: l.id, titulo: l.nome, cidade: l.cidade, uf: l.uf, fuso: l.fuso, arquivado: l.arquivado })));
    });
    lerLocais();
    const parar = ouvirLugares(lerLocais);
    return () => { ativo = false; parar(); };
  }, [organizationId]);

  const irPara = useCallback((t: Tela) => router.replace(t === "eventos" ? "/ingressos/eventos" : `/ingressos/eventos?v=${t}`, { scroll: false }), [router]);
  // "Novo evento" não abre janela: põe um rascunho vazio no alto da lista e o foco no chat, onde a pessoa descreve o evento.
  const criarEvento = useCallback(() => {
    setRascunho(r => r ?? NADA_EXTRAIDO);
    setErroDoRascunho(null);
    if (tela !== "eventos") irPara("eventos");
    focarChat();
  }, [tela, irPara]);
  // "Criar outro evento", sugerido na página do evento, chega aqui com ?novo=1.
  // O rascunho já nasce aberto (o estado inicial do rascunho lê ?novo); aqui só limpa o endereço e põe o foco no chat.
  useEffect(() => {
    if (!pedeNovo) return;
    router.replace("/ingressos/eventos", { scroll: false });
    focarChat();
  }, [pedeNovo, router]);

  // A IA (quando ligada) completa só o que a leitura local não achou na frase.
  const completarComIA = (frase: string) => {
    if (!lojaId || semIA.current || frase.trim().length < 20) return;
    void fetch(`/api/ticketeria/lojas/${lojaId}/assistente`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ extrair: frase }) })
      .then(r => (r.ok ? r.json() : null))
      .then((r: { extraido?: EventoExtraido | null } | null) => {
        if (r && r.extraido === null) { semIA.current = true; return; }
        const x = r?.extraido;
        if (x) setRascunho(atual => atual && {
          ...atual, titulo: atual.titulo ?? x.titulo, espaco: atual.espaco ?? (atual.espacoNovo ? null : x.espaco), espacoNovo: atual.espacoNovo ?? (atual.espaco ? null : x.espacoNovo),
          cidade: atual.cidade ?? x.cidade, uf: atual.uf ?? x.uf, ...(atual.datas.length ? {} : { datas: x.datas, periodo: x.periodo }),
          ...(atual.horas.length ? {} : { horas: x.horas, hora: x.horas[0] ?? null }), duracao: atual.duracao ?? x.duracao,
          lugares: atual.lugares ?? x.lugares, preco: atual.preco ?? x.preco, meia: atual.meia ?? x.meia,
        });
      })
      .catch(() => undefined);
  };

  const completo = rascunho && completarComCasa(rascunho, casa);
  const confirmar = async () => {
    if (!completo || !organizationId || criando) return;
    setCriando(true);
    setErroDoRascunho(null);
    const r = await criarDoRascunho(completo.r, locais, organizationId, nomeDaOrganizacao, completo.preco?.prontos);
    if ("erro" in r) { setCriando(false); setErroDoRascunho(r.erro); return; }
    router.push(`/ingressos/eventos/${r.evento}?criado=1`);
  };
  const descartar = () => { setRascunho(null); setErroDoRascunho(null); };

  // Com rascunho, o chat é dele: "pode criar" grava, "descarta" desiste e o resto o corrige ("às 21h", "e dia 22"). Sem rascunho,
  // quem descreve o evento ("Crie Hamlet no Teatro Guaíra dia 20 às 20h, R$ 50") ganha o rascunho para conferir; só o nome
  // ("Crie o evento Festa Junina") segue criando direto, como antes.
  // O que o chat não entendeu inteiro vira acompanhamento em cima dele, nunca um aviso escondido no campo.
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  // Dúvida técnica, mercado, “por que caiu?”: a resposta em texto abre em cima do chat (ConversaDoChat).
  const conversa = useConversa(lojaId, "Programação");
  const pedir = (pergunta: string): Promise<RespostaDaProgramacao> => {
    const hoje = hojeEmBrasilia();
    setDuvida(null);
    fecharTeto();
    if (conversa.tentar(pergunta, [], rascunho !== null)) return Promise.resolve({});
    conversa.fechar();
    if (rascunho) {
      const comando = comandoDoRascunho(pergunta);
      if (comando === "criar") { void confirmar(); return Promise.resolve({}); }
      if (comando === "descartar") { descartar(); return Promise.resolve({}); }
      const { rascunho: novo, mudou } = emendarEvento(rascunho, pergunta, locais, hoje);
      if (mudou) {
        setRascunho(novo);
        setErroDoRascunho(null);
        if (tela !== "eventos") irPara("eventos");
        if (!rascunho.titulo) completarComIA(pergunta);
        return Promise.resolve({});
      }
    } else if (tela === "eventos" && /^(?:quero\s+)?(?:cri[ae]r?|cadastr[ae]r?|nov[oa])\b/.test(normalizar(pergunta).trim())) {
      const { rascunho: novo } = emendarEvento(NADA_EXTRAIDO, pergunta, locais, hoje);
      if (novo.datas.length || novo.espaco || novo.espacoNovo || novo.preco !== null || novo.lugares) { setRascunho(novo); completarComIA(pergunta); return Promise.resolve({}); }
    }
    setEspacoNovo(false);
    // A sala descrita ("10 fileiras de 20 e 8 mesas de 6") abre desenhada no próprio espaço, em rascunho.
    if (tela === "espacos") {
      const r = espacos.current?.desenhar(pergunta, focoDoEspaco?.id ?? null);
      if (r) { if (r !== true) setDuvida(r); return Promise.resolve({}); }
    }
    return pedirAProgramacao(lojaId!, { pergunta, tela, foco: tela === "espacos" ? focoDoEspaco?.id ?? null : null }).then(r => {
      if (avisouTeto(r, pergunta)) return {};
      if (r.aviso && /^não entendi/i.test(r.aviso) && ehPergunta(pergunta)) { conversa.perguntar(pergunta); return {}; }
      if (r.aviso) { setDuvida(duvidaDoChat(pergunta, r.aviso, tela)); return {}; }
      if (!r.rascunho) return r;
      setRascunho(r.rascunho);
      setErroDoRascunho(null);
      completarComIA(pergunta);
      return {};
    });
  };
  const editarEspaco = (espaco: { id: string; nome: string }, dica: string) => {
    setFocoDoEspaco({ ...espaco, dica });
    setEtiquetas(atual => ({ ...atual, espacos: espaco.nome }));
    setEspacoNovo(false);
    focarChat();
  };

  const responder = (r: RespostaDaProgramacao) => {
    if (!r.alvo) return;
    if (r.eventos) { const e = eventos.current?.responder(r.eventos) ?? null; setEtiquetas(atual => ({ ...atual, eventos: e })); }
    if (r.espacos) {
      const e = espacos.current?.responder(r.espacos) ?? null;
      // O espaço citado vira o foco do chat; uma mudança mantém o foco que já havia.
      const foco = r.espacos.foco?.espaco ?? (r.espacos.mudanca ? focoDoEspaco?.id : null) ?? null;
      if (r.espacos.foco && e) setFocoDoEspaco({ id: r.espacos.foco.espaco, nome: e, dica: null });
      else if (!foco) setFocoDoEspaco(null);
      setEtiquetas(atual => ({ ...atual, espacos: e ?? (foco ? focoDoEspaco?.nome ?? null : null) }));
    }
    if (r.alvo === "vendas") router.push("/ingressos?v=quando");
    else if (r.alvo !== tela) irPara(r.alvo);
  };
  const limpar = () => {
    if (tela === "eventos") eventos.current?.limpar();
    if (tela === "espacos") { espacos.current?.limpar(); setFocoDoEspaco(null); }
    setEtiquetas(atual => ({ ...atual, [tela]: null }));
  };

  // Mostrar em vez de descrever (Luan, 24/12/2026): o cartaz ou o PDF vira o evento preenchido, para conferir. Escolhendo, soltando na página ou colando.
  const cartaz = useCartaz({ lojaId, organizationId, ligado: podeEditar && tela === "eventos" });
  const arquivo = useRef<HTMLInputElement>(null);
  const mandarCartaz = () => arquivo.current?.click();

  // Criar mora dentro do chat, à esquerda do microfone (pedido do dono, 18/12/2026), e muda com a tela. No celular, só o "+".
  const criarNaTela = tela === "espacos" ? () => { espacos.current?.novo(); setFocoDoEspaco(null); setEtiquetas(atual => ({ ...atual, espacos: null })); setEspacoNovo(true); focarChat(); } : criarEvento;
  const rotuloDeCriar = tela === "espacos" ? "Novo espaço" : "Novo evento";
  const acoes: AcaoDoPe[] = !podeEditar ? [] : [
    ...(tela === "eventos" ? [{ rotulo: "Criar pelo cartaz", titulo: "Mande a imagem ou o PDF do cartaz e o evento já vem preenchido para conferir", icone: <FileImage size={14} aria-hidden="true" />, fazer: mandarCartaz }] : []),
    { rotulo: rotuloDeCriar, icone: <Plus size={14} aria-hidden="true" />, fazer: criarNaTela },
  ];
  // Quando a lista está vazia, o convite a criar aparece também no meio dela.
  const novo = !podeEditar ? undefined : (
    <span className="flex flex-wrap items-center justify-center gap-2">
      <PrimaryListAction onClick={criarNaTela}><Plus size={13} aria-hidden="true" /> {rotuloDeCriar}</PrimaryListAction>
      {tela === "eventos" && <button type="button" onClick={mandarCartaz} className="min-h-9 rounded px-3 text-[0.8125rem] text-black/60 transition hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">Criar pelo cartaz</button>}
    </span>
  );

  return (
    <div className="flex min-h-full flex-col">
      <h1 className="sr-only">Programação</h1>
      <input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" tabIndex={-1} aria-label="Escolher o cartaz ou o PDF" onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void cartaz.ler(f); }} />
      {/* Com um arquivo no ar, a página inteira é o lugar de soltar. */}
      {cartaz.arrastando && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-[#FAF9FC]/85 p-6">
          <p className="rounded-2xl border-2 border-dashed border-[#7259B5]/60 bg-white px-8 py-10 text-center text-[1.0625rem] text-[#282525]">Solte o cartaz ou o PDF para criar o evento</p>
        </div>
      )}
      {/* O chat fica preso ao pé da área da lista (centrado nela, não na janela): com lista curta, desce até o fim da tela; com lista
          longa, acompanha a rolagem. Quem rola é a área principal do painel, por isso aqui não há rolagem própria. */}
      <div className="flex flex-1 flex-col px-4 pt-6 md:pl-8 md:pr-12 md:pt-8">
        {/* Largura (Luan, 18/12/2026): lista, filtros e chat ocupam o espaço até max-w-miolo, encostados à esquerda. Assim acompanham o menu
            quando ele muda de largura e, em tela larga, não grudam na borda direita. */}
        <div className="flex w-full max-w-miolo flex-1 flex-col gap-6">
          {/* As duas listas ficam montadas: o chat responde na tela certa mesmo antes de ela aparecer. */}
          <div hidden={tela !== "eventos"}>
            {cartaz.leitura && organizationId && (
              <div className="mb-6">
                <CartazLido leitura={cartaz.leitura} organizationId={organizationId} nomeDaOrganizacao={nomeDaOrganizacao} aoFechar={cartaz.fechar} aoTentar={cartaz.tentarDeNovo} aoTrocar={mandarCartaz}
                  aoCriar={ids => { if (ids.length === 1) router.push(`/ingressos/eventos/${ids[0]}?criado=1`); else { cartaz.fechar(); setVersaoDaLista(v => v + 1); } }} />
              </div>
            )}
            <EventosDaProgramacao key={versaoDaLista} ref={eventos} lojaId={lojaId} novo={novo} aoCriar={criarEvento} />
          </div>
          <div hidden={tela !== "espacos"}><EspacosDaProgramacao ref={espacos} lojaId={lojaId} podeEditar={podeEditar} novo={novo} aoEditar={editarEspaco} aoAbrirMapa={setMapaAberto} /></div>
          {/* Aqui o chat fica sempre aberto (Luan, 24/12/2026: “deixar a barra de IA sempre aberta”), sem botão de recolher. As respostas prontas do próximo passo
              mandam a frase como se fosse escrita. */}
          <PeDoChat sangra preso acoes={acoes} etiqueta={etiquetas[tela] ?? null} aoLimpar={limpar}
            conversa={<ConversaDoChat conversa={conversa} apertada={rascunho !== null && tela === "eventos"} aoSeguir={frase => { if (pedePainel(frase)) void pedir(frase).then(responder); else conversa.perguntar(frase); focarChat(); }} />}
            teto={<TetoDaIA aoRepetir={frase => { if (!frase) { cartaz.tentarDeNovo(); return; } void pedir(frase).then(responder); focarChat(); }} />}
            duvida={duvida && <DuvidaDoChat duvida={duvida} aoFechar={() => setDuvida(null)} aoResponder={frase => { void pedir(frase).then(responder); focarChat(); }} />}
            campo={podeEditar && lojaId ? visivel => (
              <AssistentePequeno pedir={pedir} dica={rascunho && tela === "eventos" ? (rascunho.titulo ? DICA_DO_RASCUNHO : DESCREVA)
                  : tela === "espacos" && mapaAberto ? DICA_DO_MAPA
                  : tela === "espacos" && focoDoEspaco ? (focoDoEspaco.dica ? [focoDoEspaco.dica, ...DICA_DO_ESPACO.filter(d => d !== focoDoEspaco.dica)] : DICA_DO_ESPACO)
                  : tela === "espacos" && espacoNovo ? DICA_DE_ESPACO_NOVO : DICA[tela]} etiqueta={etiquetas[tela] ?? null}
                aoLimpar={limpar} aoResponder={responder} aoAtender={() => setDuvida(null)} className="w-full" acao={acoesNoCampo(acoes)} visivel={visivel} />
            ) : null}
            /* Eventos · Espaços embaixo do chat (Luan, 18/12/2026): primeiro o pedido, depois para onde olhar. Para quem só lê não há campo, e elas ficam no canto. */
            lado={recolhida => (
              <nav aria-label="Telas da Programação" className={`flex items-center gap-1 ${recolhida ? "" : "mt-2"}`}>
                {TELAS.map(t => (
                  <button key={t} type="button" onClick={() => irPara(t)} aria-pressed={t === tela}
                    className={`flex items-center rounded-full px-3 text-[0.8125rem] font-normal transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] ${recolhida ? "h-9" : "h-7"} ${t === tela ? "bg-black/[.06] text-[#282525]" : `${recolhida ? "text-black/60" : "text-black/45"} hover:bg-black/[.04] hover:text-black/70`}`}>
                    {ROTULO_DA_TELA[t]}
                  </button>
                ))}
              </nav>
            )}>
            {completo && tela === "eventos" && (
              <RascunhoDoEvento completo={completo} casa={casa} locais={locais} hoje={hojeEmBrasilia()} criando={criando} erro={erroDoRascunho}
                onCriar={() => void confirmar()} onDescartar={descartar} aoResponder={frase => { void pedir(frase).then(responder); focarChat(); }} />
            )}
          </PeDoChat>
        </div>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useCatalogoDoEvento, type DadosDoCatalogo, type IngressoDoCatalogo, type LoteDoCatalogo } from "@/components/ticketeria/CatalogoDoEvento";
import { LoteAberto, NovoIngresso } from "@/components/ticketeria/IngressosPorToque";
import { LugarNovo } from "@/components/ticketeria/LugarNovo";
import { NovasSessoes } from "@/components/ticketeria/NovasSessoes";
import { FAZER_TOQUE, FOLHA, Grupo, OPCAO, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import { usePrevisaoDaSessao } from "@/components/ticketeria/PrevisaoDeSessaoView";
import { useQuadroDePrecificacao } from "@/components/ticketeria/QuadroDePrecificacao";
import { FaixaDoToque, SessoesPorToque } from "@/components/ticketeria/SessoesPorToque";
import type { Marca } from "@/components/ticketeria/acoes-do-evento";
import type { LugarCriado } from "@/components/ticketeria/criar-lugar";
import { mudarComIngressos, porIngressos } from "@/components/ticketeria/por-ingressos";
import { useCasa } from "@/components/ticketeria/useCasa";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { situacaoDoLote } from "@/lib/ticketeria/catalogo";
import { SEM_LOTACAO, levarIngressos, setoresSemIngresso, sugestoesDePreco, type SugestaoDePreco } from "@/lib/ticketeria/costume-da-casa";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import type { SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { linhasDeSessao, reaisCurtos, type LinhaDeSessao, type PrecosDaLista } from "@/lib/ticketeria/evento-na-lista";
import { porIds } from "@/lib/ticketeria/paginas";
import type { QuadroDoEvento } from "@/lib/ticketeria/precificacao";
import { salaDaSessao } from "@/lib/ticketeria/salas";
import { nomeDoToque, quemJaComprou, sessaoAMais } from "@/lib/ticketeria/toque-nas-sessoes";

export type ParteDaLinha = "nome" | "quando" | "onde" | "preco";
export type EventoDaLista = { id: string; loja_id: string; titulo: string; situacao: SituacaoDoEvento };
export type SessaoDaLista = { id: string; evento_id: string; local_id: string; sala_id: string | null; inicio: string; fim: string | null; abertura_portas: string | null; cancelada_em: string | null };

/** Quantas datas a faixa mostra de uma vez, para a lista não ir embora da tela. */
const DATAS_A_VISTA = 8;
const CAIXA = `${FOLHA} px-3 py-3 sm:px-4`;

/** Os ingressos, os lotes e os preços de todos os eventos com sessão por vir, para a linha de cada um dizer quanto custa. Null enquanto não chegou. */
export function usePrecosDaLista(organizationId: string | null, sessoes: readonly SessaoDaLista[], agora: number): PrecosDaLista | null {
  const [precos, setPrecos] = useState<PrecosDaLista | null>(null);
  useEffect(() => {
    if (!organizationId) return;
    const porVir = sessoes.filter(s => !s.cancelada_em && Date.parse(s.fim ?? s.inicio) >= agora);
    if (!porVir.length) return;
    let ativo = true;
    void (async () => {
      const t = clienteDaTicketeria(createClient());
      const [setores, ingressos, proprios] = await Promise.all([
        porIds([...new Set(porVir.map(s => s.local_id))], (ids, de, ate) => t.from("ticketeria_setores").select("id, local_id, sala_id, nome").in("local_id", ids).eq("arquivado", false).order("id").range(de, ate)),
        porIds([...new Set(porVir.map(s => s.evento_id))], (ids, de, ate) => t.from("ticketeria_ingressos").select("id, evento_id, setor_id, categoria, arquivado, meia_de").in("evento_id", ids).order("id").range(de, ate)),
        porIds(porVir.map(s => s.id), (ids, de, ate) => t.from("ticketeria_precos_da_sessao").select("sessao_id, lote_id, preco_centavos").in("sessao_id", ids).order("id").range(de, ate)),
      ]);
      const lotes = await porIds(ingressos.data.map(i => i.id), (ids, de, ate) => t.from("ticketeria_lotes").select("id, ingresso_id, ordem, preco_centavos, vendas_inicio, vendas_fim").in("ingresso_id", ids).order("id").range(de, ate));
      // Sem conseguir ler, a coluna fica vazia: nunca "falta o preço" de quem tem.
      if (ativo && ![setores, ingressos, proprios, lotes].some(r => r.error)) setPrecos({ setores: setores.data, ingressos: ingressos.data as PrecosDaLista["ingressos"][number][], lotes: lotes.data, precos: proprios.data });
    })();
    return () => { ativo = false; };
  }, [organizationId, sessoes, agora]);
  return precos;
}

/**
 * O que se abre embaixo da linha do evento ao tocar na data, no lugar ou no preço dela (Luan, 24/12/2026: "extremamente fácil e gostoso de usar"). São as mesmas
 * peças da página do evento. Vale na hora, com Desfazer na linha; o que atinge quem já comprou pergunta antes, aqui mesmo.
 */
export function EventoNaLista({ parte, evento, sessoes, organizationId, versao, aoFazer, aoTrocar, aoFechar }: {
  parte: Exclude<ParteDaLinha, "nome">; evento: EventoDaLista; sessoes: readonly SessaoDaLista[]; organizationId: string; /** Muda a cada gravação: lê de novo. */ versao: number;
  /** `continua`: há outras datas para mudar, e a faixa fica aberta. */ aoFazer: (m: Marca, continua: boolean) => void; aoTrocar: (p: ParteDaLinha) => void; aoFechar: () => void;
}) {
  const [agora] = useState(() => Date.now());
  const [tocadas, setTocadas] = useState<string[] | null>(null), [nova, setNova] = useState(false), [todas, setTodas] = useState(false), [dinamico, setDinamico] = useState(false);
  const { dados, erro } = useCatalogoDoEvento(organizationId, evento.id, versao);
  const { quadro } = useQuadroDePrecificacao(evento.loja_id, evento.id, versao);
  const previsao = usePrevisaoDaSessao(evento.loja_id, evento.id, versao)?.evento ?? null;
  useEffect(() => {
    let ativo = true;
    void clienteDaTicketeria(createClient()).from("ticketeria_preco_dinamico").select("ativo").eq("evento_id", evento.id).maybeSingle().then(r => { if (ativo) setDinamico(r.data?.ativo === true); });
    return () => { ativo = false; };
  }, [evento.id]);
  // Aberta perto do pé da tela, a faixa sobe até aparecer; o que já se vê não se mexe.
  const chegou = dados !== null;
  useEffect(() => {
    const faixa = chegou ? document.querySelector<HTMLElement>("[data-faixa-da-linha]") : null;
    if (!faixa) return;
    // Mais alta que a tela (no celular): começa pela linha do evento, para se saber de quem é.
    const alta = faixa.offsetHeight > window.innerHeight - 280;
    (alta ? faixa.closest("li") ?? faixa : faixa).scrollIntoView({ block: alta ? "start" : "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [chegou]);
  if (!dados) return <div className="flex min-h-24 items-center justify-center"><PolvoCarregando tamanho={32} rotulo="Abrindo" /></div>;
  if (erro) return <p role="alert" className={`${CAIXA} text-[0.75rem] text-[#B23B3B]`}>{erro}</p>;

  const linhas = linhasDeSessao({ sessoes, locais: dados.locais, salas: dados.salas, vendas: previsao?.sessoes ?? [], quadro, agora });
  const porVir = linhas.filter(l => l.situacao === "agendada"), datas = porVir.length ? porVir : linhas, hoje = hojeEmBrasilia(new Date(agora));
  if (parte === "preco" && porVir.length) return <PrecosDaLinha {...{ dados, quadro, porVir, organizationId, eventoId: evento.id, aoFechar }} aoFazer={m => aoFazer(m, false)} />;
  if (parte === "onde" && porVir.length) return <LugarDaLinha {...{ dados, porVir, situacao: evento.situacao, organizationId, eventoId: evento.id, aoFechar }} aoFazer={m => aoFazer(m, false)} aoEscolherDatas={() => aoTrocar("quando")} />;

  if (nova || !linhas.length) return <NovasSessoes linhas={linhas} locais={dados.locais} salas={dados.salas} catalogo={dados} organizationId={organizationId} eventoId={evento.id} agora={agora} hoje={hoje} opcoes={[]} aoFazer={m => aoFazer(m, false)} aoFechar={() => (nova ? setNova(false) : aoFechar())} />;
  const uma = datas.length === 1, escolhidas = tocadas ?? (uma ? [datas[0].id] : []);
  const peca = {
    linhas: datas, catalogo: dados, quadro, situacaoDoEvento: evento.situacao, extra: previsao?.procura ? sessaoAMais(previsao.opcoes, linhas, agora) : null, organizationId, eventoId: evento.id, locais: dados.locais, salas: dados.salas,
    agora, hoje, dinamico, tocadas: escolhidas, setTocadas: (ids: string[]) => { if (uma && !ids.length) aoFechar(); else setTocadas(ids); }, comecaMudando: true, aoFazer: (m: Marca) => aoFazer(m, !uma),
  };
  return (
    <div>
      {uma ? <FaixaDoToque {...peca} escolhidas={datas.filter(d => escolhidas.includes(d.id))} /> : (
        <>
          {!escolhidas.length && <p className="px-1 pb-1 text-[0.75rem] text-black/55">Toque na data que quer mudar, ou em várias para mudar juntas</p>}
          <div className="px-3"><SessoesPorToque {...peca} editavel limite={todas ? undefined : DATAS_A_VISTA} /></div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-x-1 pt-1">
        {!uma && !todas && datas.length > DATAS_A_VISTA && <button type="button" onClick={() => setTodas(true)} className={SOLTO}>Ver as {datas.length} datas</button>}
        <button type="button" onClick={() => setNova(true)} className={SOLTO}>Pôr mais datas</button>
        <button type="button" onClick={aoFechar} className={SOLTO}>Fechar</button>
      </div>
    </div>
  );
}

/** O lugar, num toque: vale para todas as datas por vir. Pergunta antes quando alguém já comprou ou quando não há ingresso no lugar novo. */
function LugarDaLinha({ dados, porVir, situacao, organizationId, eventoId, aoFazer, aoFechar, aoEscolherDatas }: { dados: DadosDoCatalogo; organizationId: string; eventoId: string; porVir: readonly LinhaDeSessao[]; situacao: SituacaoDoEvento; aoFazer: (m: Marca) => void; aoFechar: () => void; aoEscolherDatas: () => void }) {
  const [pedido, setPedido] = useState<string | null>(null), [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null), [criando, setCriando] = useState(false);
  const de = new Set(porVir.map(s => s.local_id)), lugares = dados.locais.filter(l => !l.arquivado || de.has(l.id)), nome = (id: string) => lugares.find(l => l.id === id)?.nome ?? "Outro lugar";
  const muda = (local: string) => porVir.filter(s => s.local_id !== local);
  /** Os ingressos vão junto com as datas; quando não dá, o porquê. */
  const junto = (local: string, novo?: LugarCriado) => levarIngressos({ catalogo: dados, sessoes: muda(local), local, salas: dados.salas, situacao, setoresNovos: novo?.setores });
  // Só para quando atinge quem comprou ou tira da venda o que já está à venda. No rascunho, muda na hora e o que faltar fica amarelo na linha.
  const avisos = (local: string) => [quemJaComprou(muda(local), situacao), situacao === "rascunho" ? null : junto(local).aviso].filter((a): a is string => a !== null);
  /** Leva as datas para lá; `novo`: o lugar acabou de nascer, e o Desfazer também o tira. */
  const levar = async (local: string, novo?: LugarCriado): Promise<string | null> => {
    const sala = novo ? novo.sala : salaDaSessao(dados.salas, local), quais = muda(local), { prontos, texto } = junto(local, novo);
    const r = await mudarComIngressos(quais.map(s => ({ id: s.id, antes: { local_id: s.local_id, ...(s.sala_id ? { sala_id: s.sala_id } : {}) }, depois: { local_id: local, ...(sala ? { sala_id: sala } : {}) } })),
      `Agora em ${novo?.nome ?? nome(local)}${porVir.length > 1 ? `: ${quais.length === 1 ? nomeDoToque(quais) : `${quais.length} datas`}` : ""}${texto}`, prontos, { organizationId, eventoId, ordem: dados.ingressos.length }, dados.precos);
    if ("aviso" in r) return r.aviso;
    aoFazer(novo ? { ...r, desfazer: async () => (await r.desfazer?.()) ?? novo.desfazer() } : r);
    return null;
  };
  const gravar = async (local: string) => {
    setOcupado(true);
    setErro(null);
    const falha = await levar(local);
    if (falha) { setOcupado(false); setErro(falha); setPedido(null); }
  };
  const compraram = quemJaComprou(porVir, situacao), avisosDoNovo = (temLotacao: boolean) => { const { aviso } = junto("novo"); return [compraram, aviso === SEM_LOTACAO && temLotacao ? null : aviso].filter((a): a is string => a !== null); };
  const escolher = (local: string) => { if (!muda(local).length) return; if (avisos(local).length) setPedido(local); else void gravar(local); };
  if (criando) return <LugarNovo organizationId={organizationId} rotuloDeCriar={compraram ? "Criar e levar mesmo assim" : "Criar e levar para lá"} avisos={avisosDoNovo} aoCriar={l => levar(l.id, l)} aoFechar={() => setCriando(false)} />;
  return (
    <div role="group" aria-label="Lugar" aria-busy={ocupado || undefined} className={`painel-entra space-y-2 ${CAIXA}`}>
      {pedido ? (
        <div role="alert">
          <p className="text-[0.8125rem] font-medium text-[#282525]">Levar para {nome(pedido)}?</p>
          {avisos(pedido).map(a => <p key={a} className="mt-1 text-[0.8125rem] text-[#282525]">{a}</p>)}
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button type="button" autoFocus onClick={() => setPedido(null)} className={OPCAO}>Deixar onde está</button>
            <button type="button" disabled={ocupado} onClick={() => void gravar(pedido)} className={FAZER_TOQUE}>Mudar mesmo assim</button>
          </div>
        </div>
      ) : (
        <>
          <Grupo rotulo="Lugar" opcoes={lugares.map(l => ({ v: l.id, r: l.nome }))} valor={de.size === 1 ? [...de][0] : undefined} desabilitado={ocupado} aoEscolher={escolher} />
          {porVir.length > 1 && <p className="text-[0.75rem] text-black/55">Muda as {porVir.length} datas de uma vez</p>}
        </>
      )}
      {!pedido && (
        <div className="-mx-2 flex flex-wrap items-center gap-x-1">
          {lugares.length > 1 && porVir.length > 1 && <button type="button" onClick={aoEscolherDatas} className={SOLTO}>Mudar só algumas datas</button>}
          <button type="button" onClick={() => setCriando(true)} className={SOLTO}>Novo lugar</button>
          <Link href="/ingressos/eventos?v=espacos" className={`${SOLTO} inline-flex items-center`}>Meus espaços</Link>
          <button type="button" onClick={aoFechar} className={SOLTO}>Fechar</button>
        </div>
      )}
      {erro && <p role="alert" className="text-[0.75rem] text-[#B23B3B]">{erro}</p>}
    </div>
  );
}

const nada = () => {};
/** O preço: com um ingresso só, a régua já abre; com vários, toca-se em qual. Sem nenhum no lugar das datas, a frase do ingresso novo. */
function PrecosDaLinha({ dados, quadro, porVir, organizationId, eventoId, aoFazer, aoFechar }: { dados: DadosDoCatalogo; quadro: QuadroDoEvento | null; porVir: readonly LinhaDeSessao[]; organizationId: string; eventoId: string; aoFazer: (m: Marca) => void; aoFechar: () => void }) {
  const [aberto, setAberto] = useState<string | null>(null), [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null);
  const setores = dados.setores.filter(s => porVir.some(v => v.local_id === s.local_id && (!v.sala_id || v.sala_id === s.sala_id)));
  const ingressos = dados.ingressos.filter(i => !i.arquivado && !i.meia_de && setores.some(s => s.id === i.setor_id));
  const itens = ingressos.flatMap((ingresso): { id: string; nome: string; preco: string; lote: LoteDoCatalogo | null; ingresso: IngressoDoCatalogo }[] => {
    const lotes = dados.lotes.filter(l => l.ingresso_id === ingresso.id).sort((a, b) => a.ordem - b.ordem), vivos = lotes.filter(l => situacaoDoLote(l) !== "encerrado"), setor = setores.find(s => s.id === ingresso.setor_id)?.nome;
    const nome = new Set(ingressos.map(i => i.setor_id)).size > 1 ? `${setor}, ${ingresso.nome}` : ingresso.nome;
    // Sem lote ainda: toca-se no ingresso e nasce o primeiro.
    return lotes.length ? (vivos.length ? vivos : lotes.slice(-1)).map(lote => ({ id: lote.id, nome: vivos.length > 1 ? `${nome}, ${lote.nome}` : nome, preco: vivos.length ? (lote.preco_centavos ? reaisCurtos(lote.preco_centavos) : "Grátis") : "encerrado", lote, ingresso })) : [{ id: ingresso.id, nome, preco: "sem preço", lote: null, ingresso }];
  });
  // A data que mudou de lugar: o ingresso novo já nasce para ela.
  const falta = porVir.some(v => !ingressos.some(i => setores.some(s => s.id === i.setor_id && s.local_id === v.local_id && (!v.sala_id || v.sala_id === s.sala_id))));
  const qual = aberto ?? (falta || !itens.length ? "novo" : itens.length === 1 ? itens[0].id : null), item = itens.find(i => i.id === qual);
  // Os preços que a casa já cobrou, num toque: preenchem todos os setores que faltam, com a meia.
  const alvo = [...new Map(porVir.map(v => [`${v.local_id}|${v.sala_id}`, v])).values()].flatMap(v => setoresSemIngresso(dados, v.local_id, v.sala_id)), casa = useCasa(organizationId, falta);
  const prontos = falta && casa ? sugestoesDePreco(casa, alvo, { evento: eventoId, proprio: dados }) : [];
  const usar = async (s: SugestaoDePreco) => {
    setOcupado(true);
    setErro(null);
    const r = await porIngressos(s.prontos, { organizationId, eventoId, ordem: dados.ingressos.length });
    if ("aviso" in r) { setOcupado(false); setErro(r.aviso); return; }
    aoFazer({ texto: `Preço: ${s.texto}`, desfazer: r.desfazer });
  };
  if (falta && !casa && qual === "novo") return <div className="flex min-h-24 items-center justify-center"><PolvoCarregando tamanho={32} rotulo="Abrindo" /></div>;
  const ambiente = { dados, quadro, organizationId, eventoId, aoFazer, aoConfirmar: nada, aoFechar };
  return (
    <div>
      {itens.length > 0 && (itens.length > 1 || qual === "novo") && (
        <div role="group" aria-label="Ingressos" className="flex flex-wrap gap-1.5 px-1 pt-1">
          {itens.map(i => (
            <button key={i.id} type="button" aria-expanded={qual === i.id} onClick={() => setAberto(i.id)} className={`${OPCAO} max-w-full truncate aria-expanded:ring-2 aria-expanded:ring-[#7259B5]`}>{i.nome} <span className="tabular-nums text-black/55">· {i.preco}</span></button>
          ))}
        </div>
      )}
      {qual === "novo" && prontos.length > 0 && !aberto ? (
        <div role="group" aria-label="Preços que a casa já usou" aria-busy={ocupado || undefined} className={`painel-entra ${CAIXA}`}>
          <p className="text-[0.8125rem] text-[#282525]">Quanto vai custar?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {prontos.map(s => (
              <button key={s.texto} type="button" disabled={ocupado} onClick={() => void usar(s)} className={`${OPCAO} max-w-full py-2 text-left`}>
                <span className="block tabular-nums">{s.texto}</span><span className="block truncate text-[0.75rem] text-black/60">{s.de === "este evento" ? "igual ao outro lugar" : `como em ${s.de}`}</span>
              </button>
            ))}
            <button type="button" disabled={ocupado} onClick={() => setAberto("novo")} className={OPCAO}>Outro preço</button>
          </div>
          {erro && <p role="alert" className="mt-2 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
          <button type="button" onClick={aoFechar} className={`${SOLTO} -ml-2 mt-1`}>Agora não</button>
        </div>
      ) : qual === "novo" ? <NovoIngresso {...ambiente} /> : item && <LoteAberto key={`${item.id}|${item.lote?.preco_centavos}|${item.lote?.quantidade}`} {...ambiente} lote={item.lote} novo={!item.lote} ingresso={item.ingresso} />}
      <div className="flex flex-wrap items-center gap-x-1 pt-1">
        {qual !== "novo" && <button type="button" onClick={() => setAberto("novo")} className={SOLTO}>Outro ingresso</button>}
        {!qual && <button type="button" onClick={aoFechar} className={SOLTO}>Fechar</button>}
      </div>
    </div>
  );
}

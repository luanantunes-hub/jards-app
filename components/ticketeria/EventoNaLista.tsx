"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useCatalogoDoEvento, type DadosDoCatalogo, type IngressoDoCatalogo, type LoteDoCatalogo } from "@/components/ticketeria/CatalogoDoEvento";
import { LoteAberto, NovoIngresso } from "@/components/ticketeria/IngressosPorToque";
import { LugarNovo } from "@/components/ticketeria/LugarNovo";
import { NovasSessoes } from "@/components/ticketeria/NovasSessoes";
import { EscolhaDoLugar } from "@/components/ticketeria/EscolhaDoLugar";
import { LinhaDoPreco, PrecosDosSetores, usePrecosDosSetores } from "@/components/ticketeria/PrecosDosSetores";
import { executarNoCatalogo } from "@/components/ticketeria/acoes-do-catalogo";
import { FAZER_TOQUE, FOLHA, FecharNoCanto, OPCAO, SOLTO } from "@/components/ticketeria/PecasDoToque";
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
import { SEM_LOTACAO, levarIngressos, setoresSemIngresso, sugestoesDePreco } from "@/lib/ticketeria/costume-da-casa";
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
          {!escolhidas.length && <div className="flex items-center gap-2 pl-1"><p className="min-w-0 flex-1 text-[0.75rem] text-black/60">Toque na data que quer mudar, ou em várias para mudar juntas</p><FecharNoCanto aoFechar={aoFechar} /></div>}
          <div className="px-3"><SessoesPorToque {...peca} editavel limite={todas ? undefined : DATAS_A_VISTA} /></div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-x-1 pt-1">
        {!uma && !todas && datas.length > DATAS_A_VISTA && <button type="button" onClick={() => setTodas(true)} className={SOLTO}>Ver as {datas.length} datas</button>}
        <button type="button" onClick={() => setNova(true)} className={SOLTO}>Pôr mais datas</button>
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
          <div className="flex items-start gap-2"><div className="min-w-0 flex-1"><EscolhaDoLugar lugares={lugares} valor={de.size === 1 ? [...de][0] : undefined} desabilitado={ocupado} aoEscolher={escolher} aoNovo={() => setCriando(true)} /></div><FecharNoCanto aoFechar={aoFechar} /></div>
          {lugares.length > 1 && porVir.length > 1 && <p className="flex flex-wrap items-center gap-x-1 text-[0.75rem] text-black/60 sm:pl-[4.625rem]">Muda as {porVir.length} datas de uma vez <button type="button" onClick={aoEscolherDatas} className={SOLTO}>Mudar só algumas</button></p>}
        </>
      )}
      {erro && <p role="alert" className="text-[0.75rem] text-[#B23B3B]">{erro}</p>}
    </div>
  );
}

const nada = () => {};
type ItemDePreco = { id: string; nome: string; preco: string; lote: LoteDoCatalogo | null; ingresso: IngressoDoCatalogo };
/**
 * O preço, sempre com a mesma peça: cada ingresso com o valor dele no mais e menos. Onde ainda não há ingresso, já vem com o que a casa cobrou, e é só confirmar.
 * Com um ingresso só, abre direto a régua, que conta quanto rende.
 */
function PrecosDaLinha({ dados, quadro, porVir, organizationId, eventoId, aoFazer, aoFechar }: { dados: DadosDoCatalogo; quadro: QuadroDoEvento | null; porVir: readonly LinhaDeSessao[]; organizationId: string; eventoId: string; aoFazer: (m: Marca) => void; aoFechar: () => void }) {
  const [aberto, setAberto] = useState<string | null>(null);
  const setores = dados.setores.filter(s => porVir.some(v => v.local_id === s.local_id && (!v.sala_id || v.sala_id === s.sala_id)));
  const ingressos = dados.ingressos.filter(i => !i.arquivado && !i.meia_de && setores.some(s => s.id === i.setor_id));
  const itens = ingressos.flatMap((ingresso): ItemDePreco[] => {
    const lotes = dados.lotes.filter(l => l.ingresso_id === ingresso.id).sort((a, b) => a.ordem - b.ordem), vivos = lotes.filter(l => situacaoDoLote(l) !== "encerrado"), setor = setores.find(s => s.id === ingresso.setor_id)?.nome;
    // O setor só aparece quando há mais de um; "Inteira" só quando o setor vende também outra coisa.
    const varios = new Set(ingressos.map(i => i.setor_id)).size > 1, outros = ingressos.some(i => i.id !== ingresso.id && i.setor_id === ingresso.setor_id), nome = !varios ? ingresso.nome : outros || ingresso.categoria !== "inteira" ? `${setor}, ${ingresso.nome}` : setor ?? ingresso.nome;
    // Sem lote ainda: toca-se no ingresso e nasce o primeiro.
    return lotes.length ? (vivos.length ? vivos : lotes.slice(-1)).map(lote => ({ id: lote.id, nome: vivos.length > 1 ? `${nome}, ${lote.nome}` : nome, preco: vivos.length ? (lote.preco_centavos ? reaisCurtos(lote.preco_centavos) : "Grátis") : "Encerrado", lote, ingresso })) : [{ id: ingresso.id, nome, preco: "Sem preço", lote: null, ingresso }];
  });
  // A data que mudou de lugar: o ingresso novo já nasce para ela.
  const falta = porVir.some(v => !ingressos.some(i => setores.some(s => s.id === i.setor_id && s.local_id === v.local_id && (!v.sala_id || v.sala_id === s.sala_id))));
  const alvo = falta ? [...new Map(porVir.map(v => [`${v.local_id}|${v.sala_id}`, v])).values()].flatMap(v => setoresSemIngresso(dados, v.local_id, v.sala_id)) : [];
  const qual = aberto ?? (falta && !alvo.length ? "novo" : !falta && itens.length === 1 ? itens[0].id : null), item = itens.find(i => i.id === qual), gravacao = { organizationId, eventoId, aoFazer };
  // Aberto pela pessoa, o x volta para os preços; aberto sozinho, fecha a linha.
  const ambiente = { ...gravacao, dados, quadro, aoConfirmar: nada, aoFechar: aberto ? () => setAberto(null) : aoFechar };
  const outro = <button type="button" onClick={() => setAberto("novo")} className={SOLTO}>Outro tipo de ingresso</button>;
  if (qual === "novo") return <NovoIngresso {...ambiente} />;
  if (item) return <div><LoteAberto key={`${item.id}|${item.lote?.preco_centavos}|${item.lote?.quantidade}`} {...ambiente} lote={item.lote} novo={!item.lote} ingresso={item.ingresso} />{!aberto && <div className="pt-1">{outro}</div>}</div>;
  return (
    <div className="space-y-2">
      {alvo.length > 0 && <PrecoQueFalta {...gravacao} dados={dados} alvo={alvo} aoFechar={aoFechar} outro={itens.length ? null : outro} />}
      {itens.length > 0 && <PrecosDeHoje key={itens.map(i => `${i.id}|${i.lote?.preco_centavos}`).join()} {...gravacao} dados={dados} itens={itens} aoAbrir={setAberto} aoFechar={alvo.length ? null : aoFechar} outro={outro} />}
    </div>
  );
}

type Gravacao = { organizationId: string; eventoId: string; aoFazer: (m: Marca) => void };
/** Onde ainda não se vende: os preços já postos com os da casa, e um botão. */
function PrecoQueFalta({ dados, alvo, organizationId, eventoId, aoFazer, aoFechar, outro }: Gravacao & { dados: DadosDoCatalogo; alvo: ReturnType<typeof setoresSemIngresso>; aoFechar: () => void; outro: ReactNode }) {
  const casa = useCasa(organizationId), [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null);
  const { prontos, texto, peca } = usePrecosDosSetores(alvo, casa ? sugestoesDePreco(casa, alvo, { evento: eventoId, proprio: dados }) : []);
  if (!casa) return <div className="flex min-h-24 items-center justify-center"><PolvoCarregando tamanho={32} rotulo="Abrindo" /></div>;
  const gravar = async () => {
    setOcupado(true);
    setErro(null);
    const r = await porIngressos(prontos, { organizationId, eventoId, ordem: dados.ingressos.length });
    if ("aviso" in r) { setOcupado(false); setErro(r.aviso); return; }
    aoFazer({ texto: `Preço: ${texto}`, desfazer: r.desfazer });
  };
  return (
    <div role="group" aria-label="Quanto vai custar" aria-busy={ocupado || undefined} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); aoFechar(); } }} className={`painel-entra ${CAIXA}`}>
      <div className="mb-1 flex items-center gap-2"><p className="min-w-0 flex-1 text-[0.8125rem] font-medium text-[#282525]">Quanto vai custar?</p><FecharNoCanto aoFechar={aoFechar} /></div>
      <PrecosDosSetores {...peca} desabilitado={ocupado} />
      <div className="mt-3 flex flex-wrap items-center gap-x-1 gap-y-2">
        <button type="button" disabled={ocupado || !prontos.length} onClick={() => void gravar()} className={`${FAZER_TOQUE} mr-1`}>{!prontos.length ? "Escolha o preço" : alvo.length > 1 ? "Pôr estes preços" : "Pôr este preço"}</button>
        {outro}
      </div>
      {erro && <p role="alert" className="mt-2 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
    </div>
  );
}

/** Os preços à venda, todos à vista: muda-se um ou vários e grava-se de uma vez, com um Desfazer só. */
function PrecosDeHoje({ dados, itens, organizationId, eventoId, aoFazer, aoAbrir, aoFechar, outro }: Gravacao & { dados: DadosDoCatalogo; itens: readonly ItemDePreco[]; aoAbrir: (id: string) => void; /** Null quando já há um x acima. */ aoFechar: (() => void) | null; outro: ReactNode }) {
  const [novos, setNovos] = useState<Readonly<Record<string, number>>>({}), [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null);
  const mudou = itens.filter(i => i.lote && novos[i.id] !== undefined && novos[i.id] !== i.lote.preco_centavos), proprios = dados.precos.filter(p => mudou.some(i => i.id === p.lote_id)).length;
  const gravar = async () => {
    setOcupado(true);
    setErro(null);
    const voltar: (() => Promise<string | null>)[] = [], desfazer = async () => { let falha: string | null = null; for (const v of [...voltar].reverse()) falha = (await v()) ?? falha; return falha; };
    for (const i of mudou) {
      const r = await executarNoCatalogo({ tipo: "mudar-lote", lote: i.id, preco: novos[i.id] }, dados, { organizationId, eventoId });
      if (!("texto" in r)) { await desfazer(); setOcupado(false); setErro("aviso" in r ? r.aviso : "Não deu para mudar o preço."); return; }
      if (r.desfazer) voltar.push(r.desfazer);
    }
    aoFazer({ texto: `Preço novo: ${mudou.map(i => `${i.nome} ${reaisCurtos(novos[i.id])}`).join(", ")}`, desfazer });
  };
  return (
    <div role="group" aria-label="Ingressos" aria-busy={ocupado || undefined} onKeyDown={e => { if (e.key === "Escape" && aoFechar) { e.stopPropagation(); aoFechar(); } }} className={`painel-entra ${CAIXA}`}>
      <div className="mb-1 flex items-center gap-2"><p className="min-w-0 flex-1 text-[0.8125rem] font-medium text-[#282525]">{aoFechar ? "Quanto custa" : "Já à venda"}</p>{aoFechar && <FecharNoCanto aoFechar={aoFechar} />}</div>
      <div className="max-w-md divide-y divide-black/[.06]">
        {itens.map(i => (
          <div key={i.id} className="flex items-center gap-x-1 py-1 max-sm:flex-wrap">
            <div className="min-w-0 flex-1 max-sm:basis-full">
              {i.lote && i.lote.preco_centavos > 0 && i.preco !== "Encerrado"
                ? <LinhaDoPreco nome={i.nome} detalhe={novos[i.id] !== undefined && novos[i.id] !== i.lote.preco_centavos ? `era ${i.preco}` : undefined} valor={novos[i.id] ?? i.lote.preco_centavos} desabilitado={ocupado} aoMudar={c => { if (c > 0) setNovos(n => ({ ...n, [i.id]: c })); }} />
                : <p className="flex min-h-10 items-center justify-between gap-2 text-[0.8125rem] text-[#282525]"><span className="min-w-0 truncate">{i.nome}</span><span className="flex-none text-black/60">{i.preco}</span></p>}
            </div>
            <button type="button" aria-label={`Detalhes de ${i.nome}`} onClick={() => aoAbrir(i.id)} className={`${SOLTO} flex-none max-sm:-ml-2.5 max-sm:-mt-1`}>Detalhes</button>
          </div>
        ))}
      </div>
      {mudou.length > 0 && proprios > 0 && <p className="mt-1.5 text-[0.75rem] text-black/60">{proprios === 1 ? "A sessão com preço próprio não muda" : `As ${proprios} sessões com preço próprio não mudam`}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-x-1 gap-y-2">
        {mudou.length > 0 && <button type="button" disabled={ocupado} onClick={() => void gravar()} className={`${FAZER_TOQUE} mr-1`}>{mudou.length === 1 ? `Mudar para ${reaisCurtos(novos[mudou[0].id])}` : `Mudar os ${mudou.length} preços`}</button>}
        <span className={mudou.length ? "" : "-ml-2.5"}>{outro}</span>
      </div>
      {erro && <p role="alert" className="mt-2 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
    </div>
  );
}

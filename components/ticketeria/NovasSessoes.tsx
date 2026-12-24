"use client";

import { useState } from "react";
import { CalendarioDoMes } from "@/components/ticketeria/CalendarioDoMes";
import { DURACAO, FAZER_TOQUE, FOLHA, Grupo, OPCAO, PORTAS, Passo, SOLTO, type OpcaoDeToque } from "@/components/ticketeria/PecasDoToque";
import type { DadosDoCatalogo } from "@/components/ticketeria/CatalogoDoEvento";
import { textoDaDuracao } from "@/components/ticketeria/RascunhoDoEvento";
import { porIngressos } from "@/components/ticketeria/por-ingressos";
import { useCasa } from "@/components/ticketeria/useCasa";
import { costumeDaCasa, costumeDasSessoes, setoresSemIngresso, sugestoesDePreco } from "@/lib/ticketeria/costume-da-casa";
import { EscolhaDoLugar } from "@/components/ticketeria/EscolhaDoLugar";
import { PrecosDosSetores, usePrecosDosSetores } from "@/components/ticketeria/PrecosDosSetores";
import { LugarNovo } from "@/components/ticketeria/LugarNovo";
import type { LugarCriado } from "@/components/ticketeria/criar-lugar";
import { criarSessoes } from "@/components/ticketeria/acoes-do-toque";
import type { Marca } from "@/components/ticketeria/acoes-do-evento";
import { NOME_DA_SALA_PADRAO, salaDaSessao, temVariasSalas, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import { horaCurta, horaDeSempre, montarNovas, previsaoDeVenda, quandoCurto, semanasSeguintes, somarNaHora, type SessaoTocavel } from "@/lib/ticketeria/toque-nas-sessoes";
import { partesNoFuso } from "@/lib/ticketeria/eventos";

const DIA_POR_EXTENSO = ["Também nos 3 domingos seguintes", "Também nas 3 segundas seguintes", "Também nas 3 terças seguintes", "Também nas 3 quartas seguintes", "Também nas 3 quintas seguintes", "Também nas 3 sextas seguintes", "Também nos 3 sábados seguintes"];
/** O valor de sempre aparece entre as escolhas, mesmo quando não é um dos comuns. */
const comOpcao = (opcoes: readonly OpcaoDeToque<number | null>[], valor: number | null, texto: (minutos: number) => string) => (valor === null || opcoes.some(o => o.v === valor) ? opcoes : [{ v: valor, r: texto(valor) }, ...opcoes]);

/**
 * Sessão nova por toque: os dias no calendário, a hora no mais e menos, o lugar nos botões. Nasce com a hora, o lugar, as portas e a duração de sempre do evento (ou da
 * casa, no primeiro dia dele) e, sem ingresso no lugar, com o preço que a casa já cobrou: marcar uma temporada é tocar nos dias e criar. `opcoes`: os dias e horas que a casa mais tende a encher, quando há procura sobrando.
 */
export function NovasSessoes({ linhas, locais: lidos, salas: salasLidas, organizationId, eventoId, agora, hoje, opcoes, catalogo, aoFazer, aoFechar, aoConversar }: {
  linhas: readonly SessaoTocavel[]; locais: readonly { id: string; nome: string; fuso: string; arquivado: boolean }[]; salas: readonly SalaDoEspaco[]; organizationId: string; eventoId: string; agora: number; hoje: string;
  /** Os ingressos do evento, para saber se falta o preço no lugar. */ catalogo: DadosDoCatalogo | null; opcoes: readonly { dia: string; hora: string; baixo: number; alto: number; lugares: number }[]; aoFazer: (m: Marca) => void; aoFechar: () => void; aoConversar?: () => void;
}) {
  // Os lugares criados aqui entram na escolha na hora, antes de a tela ler de novo.
  const [novos, setNovos] = useState<LugarCriado[]>([]), [criandoLugar, setCriandoLugar] = useState(false);
  const locais = [...lidos, ...novos.filter(l => !lidos.some(x => x.id === l.id)).map(l => ({ id: l.id, nome: l.nome, fuso: l.fuso, arquivado: false }))];
  const salas = [...salasLidas, ...novos.flatMap(l => (l.sala && !salasLidas.some(s => s.id === l.sala) ? [{ id: l.sala, local_id: l.id, nome: NOME_DA_SALA_PADRAO, ordem: 0, arquivado: false }] : []))];
  const ativos = locais.filter(l => !l.arquivado), ultima = linhas.at(-1);
  const casa = useCasa(organizationId), costume = costumeDasSessoes([...linhas].reverse(), l => locais.find(x => x.id === l)?.fuso ?? "America/Sao_Paulo") ?? (casa && costumeDaCasa(casa));
  // O que a pessoa tocou vale; no que ela não tocou, vale o de sempre.
  const [dias, setDias] = useState<string[]>([]), [horaTocada, setHora] = useState<string | null>(null), hora = horaTocada ?? costume?.hora ?? horaDeSempre(linhas);
  const [localTocado, setLocal] = useState<string | null>(null), local = localTocado ?? (ativos.find(l => l.id === ultima?.local_id) ?? ativos.find(l => l.id === costume?.local) ?? ativos[0])?.id ?? "";
  const [salaTocada, setSala] = useState<string | null>(null), salaPedida = salaTocada ?? ultima?.sala_id ?? costume?.sala ?? null;
  const [portasTocadas, setPortas] = useState<number | null | undefined>(undefined), [duracaoTocada, setDuracao] = useState<number | null | undefined>(undefined);
  const portas = portasTocadas !== undefined ? portasTocadas : costume?.portas ?? null, duracao = duracaoTocada !== undefined ? duracaoTocada : costume?.duracao ?? null;
  const [semPreco, setSemPreco] = useState(false), [detalhes, setDetalhes] = useState(false);
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null);
  const fuso = ativos.find(l => l.id === local)?.fuso ?? "America/Sao_Paulo", varias = temVariasSalas(salas, local), salasDaqui = salas.filter(s => s.local_id === local && !s.arquivado);
  const sala = varias && salasDaqui.some(s => s.id === salaPedida) ? salaPedida : salaDaSessao(salas, local) || null;
  // Sem ingresso ainda no lugar: o preço de sempre vai junto, e a pessoa não precisa voltar para pôr.
  const lidosDaCasa = casa?.setores ?? catalogo?.setores ?? [], setores = [...lidosDaCasa, ...novos.flatMap(l => l.setores).filter(s => !lidosDaCasa.some(x => x.id === s.id))];
  const alvo = catalogo && casa ? setoresSemIngresso({ ...catalogo, setores }, local, sala) : [], preco = usePrecosDosSetores(alvo, casa ? sugestoesDePreco(casa, alvo, { evento: eventoId, proprio: catalogo && { ...catalogo, setores } }) : []);
  const prontos = semPreco ? [] : preco.prontos, outroLugar = (id: string, s: string | null) => { setLocal(id); setSala(s); preco.limpar(); setSemPreco(false); };
  // Sem nenhum lugar ainda, o caminho já é criar o primeiro.
  if (criandoLugar || ativos.length === 0) return (
    <div className="mb-6">
      {ativos.length === 0 && <p className="px-1 pb-2 text-[0.8125rem] text-[#282525]">Primeiro, onde vai ser?</p>}
      <LugarNovo organizationId={organizationId} rotuloDeCriar="Criar o lugar" aoCriar={async l => { setNovos(n => [...n, l]); outroLugar(l.id, l.sala); setCriandoLugar(false); return null; }} aoFechar={() => (ativos.length === 0 ? aoFechar() : setCriandoLugar(false))} />
    </div>
  );
  const { novas, repetidas, passadas } = montarNovas({ dias, hora, local, sala, fuso, portas, duracao, todas: linhas, agora });
  const horas = [...new Set(linhas.map(l => partesNoFuso(l.inicio, l.fuso).hora))].filter(h => h !== hora).slice(0, 4);
  const criar = async () => {
    setOcupado(true);
    setErro(null);
    const postos = prontos.length ? await porIngressos(prontos, { organizationId, eventoId, ordem: catalogo?.ingressos.length }) : null;
    if (postos && "aviso" in postos) { setOcupado(false); setErro(postos.aviso); return; }
    const r = await criarSessoes(organizationId, eventoId, novas, `${novas.length === 1 ? "Sessão nova" : `${novas.length} sessões novas`}: ${novas.length <= 3 ? novas.map(n => quandoCurto(n.inicio, fuso)).join("; ") : `de ${quandoCurto(novas[0].inicio, fuso)} a ${quandoCurto(novas.at(-1)!.inicio, fuso)}`}${prontos.length ? `, ${preco.texto}` : ""}`);
    setOcupado(false);
    if ("aviso" in r) { await postos?.desfazer(); setErro(r.aviso); return; }
    aoFazer(postos ? { ...r, desfazer: async () => (await r.desfazer?.()) ?? postos.desfazer() } : r);
    aoFechar();
  };
  const aviso = [repetidas ? `${repetidas === 1 ? "um dia já tem" : `${repetidas} dias já têm`} sessão a essa hora` : null, passadas ? "a hora de hoje já passou" : null].filter(Boolean).join(" e ");
  return (
    <div role="group" aria-label="Nova sessão" onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); aoFechar(); } }} className={`painel-entra mb-6 px-3 py-4 sm:px-5 ${FOLHA}`}>
      {opcoes.length > 0 && (
        <div className="mb-4">
          <p className="mb-2 text-[0.75rem] text-black/55">Quanto cada dia tende a vender, pelas sessões da sua casa</p>
          <div className="flex flex-wrap gap-2">
            {opcoes.map(o => { const la = dias.length === 1 && dias[0] === o.dia && hora === o.hora; return (
              <button key={`${o.dia}${o.hora}`} type="button" aria-pressed={la} onClick={() => { setDias([o.dia]); setHora(o.hora); }} className={`${OPCAO} py-2 text-left ${la ? "ring-2 ring-[#7259B5]" : ""}`}>
                <span className="block">{quandoCurto(`${o.dia}T12:00:00Z`, "UTC").split(",")[0]}, {horaCurta(o.hora)}</span><span className="block text-[0.75rem] tabular-nums text-black/55">{previsaoDeVenda(o)}</span>
              </button>
            ); })}
          </div>
        </div>
      )}
      <div className="grid gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="rounded-xl bg-white px-1 py-3 ring-1 ring-inset ring-black/[.08] sm:px-3"><CalendarioDoMes key={opcoes.length && dias.length === 1 ? dias[0].slice(0, 7) : "livre"} valores={dias} hoje={hoje} onChange={setDias} />
          {dias.length === 1 && <p className="mt-1 text-center"><button type="button" onClick={() => setDias([dias[0], ...semanasSeguintes(dias[0], 3)])} className={SOLTO}>{DIA_POR_EXTENSO[new Date(`${dias[0]}T12:00:00Z`).getUTCDay()]}</button></p>}</div>
        <div className="space-y-4">
          <Passo rotulo="Hora" menos="30 minutos antes" mais="30 minutos depois" aoMenos={() => setHora(somarNaHora(hora, -30))} aoMais={() => setHora(somarNaHora(hora, 30))}>{horaCurta(hora)}</Passo>
          {horas.length > 0 && <Grupo rotulo="Também às" opcoes={horas.map(h => ({ v: h, r: horaCurta(h) }))} valor={undefined} aoEscolher={setHora} />}
          <EscolhaDoLugar lugares={ativos} valor={local} aoEscolher={v => outroLugar(v, null)} aoNovo={() => setCriandoLugar(true)} />
          {varias && <Grupo rotulo="Sala" opcoes={salasDaqui.map(s => ({ v: s.id, r: s.nome }))} valor={sala ?? undefined} aoEscolher={setSala} />}
          {alvo.length > 0 && (
            <div role="group" aria-label="Preço" className="flex flex-wrap gap-x-1.5 gap-y-1">
              <span className="w-full text-[0.75rem] text-black/55 sm:mr-0.5 sm:w-16 sm:flex-none sm:pt-3">Preço</span>
              {semPreco ? <p className="flex flex-wrap items-center gap-x-1 text-[0.8125rem] text-[#282525]">A venda só abre quando tiver preço <button type="button" onClick={() => setSemPreco(false)} className={SOLTO}>Pôr agora</button></p> : (
                <div className="min-w-0 flex-1 basis-64"><PrecosDosSetores {...preco.peca} desabilitado={ocupado}><button type="button" onClick={() => setSemPreco(true)} className={SOLTO}>Criar sem preço por enquanto</button></PrecosDosSetores></div>
              )}
            </div>
          )}
          {/* Quase nunca muda: fica dito numa linha, e abre só para quem quer trocar. */}
          {detalhes ? <>
          <Grupo rotulo="Portas" opcoes={comOpcao(PORTAS, portas, m => `${textoDaDuracao(m)} antes`)} valor={portas} aoEscolher={setPortas} />
          <Grupo rotulo="Duração" opcoes={comOpcao(DURACAO, duracao, textoDaDuracao)} valor={duracao} aoEscolher={setDuracao} />
          </> : <button type="button" aria-expanded={false} onClick={() => setDetalhes(true)} className={`${SOLTO} -ml-2.5 text-left sm:ml-[3.875rem]`}>{portas === null && duracao === null ? "Pôr portas e duração" : [portas !== null ? `Portas ${textoDaDuracao(portas)} antes` : null, duracao !== null ? `${portas !== null ? "dura" : "Dura"} ${textoDaDuracao(duracao)}` : null].filter(Boolean).join(", ")}</button>}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button type="button" disabled={ocupado || novas.length === 0} onClick={() => void criar()} className={FAZER_TOQUE}>{novas.length === 0 ? "Toque nos dias" : novas.length === 1 ? `Criar ${quandoCurto(novas[0].inicio, fuso)}` : `Criar ${novas.length} sessões`}</button>
            <button type="button" onClick={aoFechar} className={SOLTO}>Agora não</button>
            {aoConversar && <button type="button" onClick={aoConversar} className={SOLTO}>Pedir de outro jeito</button>}
          </div>
          {aviso && <p role="status" className="text-[0.75rem] text-[#8A5A0B] first-letter:uppercase">{aviso}</p>}
          {erro && <p role="alert" className="text-[0.75rem] text-[#B23B3B]">{erro}</p>}
        </div>
      </div>
    </div>
  );
}

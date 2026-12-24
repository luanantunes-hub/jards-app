"use client";

import { useState } from "react";
import { CalendarioDoMes } from "@/components/ticketeria/CalendarioDoMes";
import { DURACAO, FAZER_TOQUE, FOLHA, Grupo, OPCAO, PORTAS, Passo, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { LugarNovo } from "@/components/ticketeria/LugarNovo";
import type { LugarCriado } from "@/components/ticketeria/criar-lugar";
import { criarSessoes } from "@/components/ticketeria/acoes-do-toque";
import type { Marca } from "@/components/ticketeria/acoes-do-evento";
import { NOME_DA_SALA_PADRAO, salaDaSessao, temVariasSalas, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import { horaCurta, horaDeSempre, montarNovas, previsaoDeVenda, quandoCurto, somarNaHora, type SessaoTocavel } from "@/lib/ticketeria/toque-nas-sessoes";
import { partesNoFuso } from "@/lib/ticketeria/eventos";

/**
 * Sessão nova por toque: os dias no calendário, a hora no mais e menos, o lugar nos botões. Nasce com a hora e o lugar de sempre do evento, então marcar uma
 * temporada é tocar nos dias e criar. `opcoes`: os dias e horas que a casa mais tende a encher, quando há procura sobrando.
 */
export function NovasSessoes({ linhas, locais: lidos, salas: salasLidas, organizationId, eventoId, agora, hoje, opcoes, aoFazer, aoFechar, aoConversar }: {
  linhas: readonly SessaoTocavel[]; locais: readonly { id: string; nome: string; fuso: string; arquivado: boolean }[]; salas: readonly SalaDoEspaco[]; organizationId: string; eventoId: string; agora: number; hoje: string;
  opcoes: readonly { dia: string; hora: string; baixo: number; alto: number; lugares: number }[]; aoFazer: (m: Marca) => void; aoFechar: () => void; aoConversar?: () => void;
}) {
  // Os lugares criados aqui entram na escolha na hora, antes de a tela ler de novo.
  const [novos, setNovos] = useState<LugarCriado[]>([]), [criandoLugar, setCriandoLugar] = useState(false);
  const locais = [...lidos, ...novos.filter(l => !lidos.some(x => x.id === l.id)).map(l => ({ id: l.id, nome: l.nome, fuso: l.fuso, arquivado: false }))];
  const salas = [...salasLidas, ...novos.flatMap(l => (l.sala && !salasLidas.some(s => s.id === l.sala) ? [{ id: l.sala, local_id: l.id, nome: NOME_DA_SALA_PADRAO, ordem: 0, arquivado: false }] : []))];
  const ativos = locais.filter(l => !l.arquivado), ultima = linhas.at(-1);
  const [dias, setDias] = useState<string[]>([]), [hora, setHora] = useState(() => horaDeSempre(linhas));
  const [local, setLocal] = useState(() => ativos.find(l => l.id === ultima?.local_id)?.id ?? ativos[0]?.id ?? "");
  const [salaPedida, setSala] = useState<string | null>(() => ultima?.sala_id ?? null);
  const [portas, setPortas] = useState<number | null>(null), [duracao, setDuracao] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState<string | null>(null);
  // Sem nenhum lugar ainda, o caminho já é criar o primeiro.
  if (criandoLugar || ativos.length === 0) return (
    <div className="mb-6">
      {ativos.length === 0 && <p className="px-1 pb-2 text-[0.8125rem] text-[#282525]">Primeiro, onde vai ser?</p>}
      <LugarNovo organizationId={organizationId} rotuloDeCriar="Criar o lugar" aoCriar={async l => { setNovos(n => [...n, l]); setLocal(l.id); setSala(l.sala); setCriandoLugar(false); return null; }} aoFechar={() => (ativos.length === 0 ? aoFechar() : setCriandoLugar(false))} />
    </div>
  );
  const fuso = ativos.find(l => l.id === local)?.fuso ?? "America/Sao_Paulo", varias = temVariasSalas(salas, local), salasDaqui = salas.filter(s => s.local_id === local && !s.arquivado);
  const sala = varias && salasDaqui.some(s => s.id === salaPedida) ? salaPedida : salaDaSessao(salas, local) || null;
  const { novas, repetidas, passadas } = montarNovas({ dias, hora, local, sala, fuso, portas, duracao, todas: linhas, agora });
  const horas = [...new Set(linhas.map(l => partesNoFuso(l.inicio, l.fuso).hora))].filter(h => h !== hora).slice(0, 4);
  const criar = async () => {
    setOcupado(true);
    setErro(null);
    const r = await criarSessoes(organizationId, eventoId, novas, `${novas.length === 1 ? "Sessão nova" : `${novas.length} sessões novas`}: ${novas.length <= 3 ? novas.map(n => quandoCurto(n.inicio, fuso)).join("; ") : `de ${quandoCurto(novas[0].inicio, fuso)} a ${quandoCurto(novas.at(-1)!.inicio, fuso)}`}`);
    setOcupado(false);
    if ("aviso" in r) { setErro(r.aviso); return; }
    aoFazer(r);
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
        <div className="rounded-xl bg-white px-1 py-3 ring-1 ring-inset ring-black/[.08] sm:px-3"><CalendarioDoMes key={opcoes.length && dias.length === 1 ? dias[0].slice(0, 7) : "livre"} valores={dias} hoje={hoje} onChange={setDias} /></div>
        <div className="space-y-4">
          <Passo rotulo="Hora" menos="30 minutos antes" mais="30 minutos depois" aoMenos={() => setHora(h => somarNaHora(h, -30))} aoMais={() => setHora(h => somarNaHora(h, 30))}>{horaCurta(hora)}</Passo>
          {horas.length > 0 && <Grupo rotulo="Também às" opcoes={horas.map(h => ({ v: h, r: horaCurta(h) }))} valor={undefined} aoEscolher={setHora} />}
          <div>
            <Grupo rotulo="Lugar" opcoes={ativos.map(l => ({ v: l.id, r: l.nome }))} valor={local} aoEscolher={setLocal} />
            <button type="button" onClick={() => setCriandoLugar(true)} className={`${SOLTO} mt-1 sm:ml-[4.5rem]`}>Novo lugar</button>
          </div>
          {varias && <Grupo rotulo="Sala" opcoes={salasDaqui.map(s => ({ v: s.id, r: s.nome }))} valor={sala ?? undefined} aoEscolher={setSala} />}
          <Grupo rotulo="Portas" opcoes={PORTAS} valor={portas} aoEscolher={setPortas} />
          <Grupo rotulo="Duração" opcoes={DURACAO} valor={duracao} aoEscolher={setDuracao} />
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

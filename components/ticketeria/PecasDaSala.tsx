"use client";

import { useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Copy, Trash2 } from "lucide-react";
import { FecharNoCanto, Grupo, OPCAO, Passo, PassoComNumero, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { plural } from "@/lib/ticketeria/chat-de-tela";
import type { DesenhoDaSala } from "@/lib/ticketeria/desenho-da-sala";
import { MAX_FILEIRAS, MAX_LUGARES_NA_FILEIRA } from "@/lib/ticketeria/mapa";
import { CAMAROTE_MAX, MESA_MAX, MESA_MIN, NUMERACOES, colunasDoCamarote, rotuloDoGrupo, type Numeracao } from "@/lib/ticketeria/mapa-layout";
import { comAngulo, comCorredorNoMeio, comNumeracao, comPrimeiroNumero, comVendaInteira, temCorredorNoMeio } from "@/lib/ticketeria/mapa-layout-editor";
import { CORES_DOS_SETORES } from "@/lib/ticketeria/mapa-sala";
import { CURVA_MAXIMA, areaDaEscolha, comCurva, comNome, comPessoas, curvaDe, irmaosDe, lugaresDe, maisColunas, maisFileiras, maisLugares, medidaDe, passarPara, setoresVivos, type Montagem, type Peca } from "@/lib/ticketeria/montar-sala";

// O que fica em volta do mapa de montar: a bandeja de peças e o painel da peça escolhida (ou da sala, sem nada escolhido). Tudo o que se faz puxando no mapa também se faz aqui, com mais e menos.

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const QUADRADO = `grid size-10 flex-none place-items-center rounded-xl bg-white text-[#282525] ring-1 ring-inset ring-black/[.12] transition hover:ring-black/30 active:scale-95 disabled:opacity-35 ${FOCO}`;

// ─── A bandeja ──────────────────────────────────────────────────────────────

const PECAS: readonly { peca: Peca; nome: string }[] = [{ peca: "fileiras", nome: "Fileiras" }, { peca: "mesa", nome: "Mesa" }, { peca: "camarote", nome: "Camarote" }, { peca: "pista", nome: "Pista" }];
const PISTA_EM_PONTOS = [[7, 9], [15, 7], [23, 10], [31, 7], [39, 9], [11, 16], [19, 17], [27, 16], [35, 17], [7, 23], [15, 24], [23, 23], [31, 25], [39, 23]] as const;

/** A peça em miniatura, a mesma na bandeja e debaixo do dedo. */
export function MiniDaPeca({ peca, className = "h-8 w-12" }: { peca: Peca; className?: string }) {
  const redondos = Array.from({ length: 6 }, (_, i) => [23 + 11 * Math.cos((i * Math.PI) / 3), 16 + 11 * Math.sin((i * Math.PI) / 3)] as const);
  return (
    <svg viewBox="0 0 46 32" aria-hidden="true" className={className} fill="#6B645C">
      {peca === "fileiras" && [5, 13, 21].flatMap(y => [3, 10, 17, 24, 31, 38].map(x => <rect key={`${x}|${y}`} x={x} y={y} width="5" height="5" rx="1.5" />))}
      {peca === "mesa" && <><circle cx="23" cy="16" r="6.5" opacity=".28" />{redondos.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.8" />)}</>}
      {peca === "camarote" && <><rect x="8" y="4" width="30" height="24" rx="4" opacity=".22" />{[9, 18].flatMap(y => [13, 20.5, 28].map(x => <rect key={`${x}|${y}`} x={x} y={y} width="5" height="5" rx="1.5" />))}</>}
      {peca === "pista" && <><rect x="2" y="2" width="42" height="28" rx="4" opacity=".16" />{PISTA_EM_PONTOS.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.9" />)}</>}
    </svg>
  );
}

/** As peças para pôr na sala: tocar põe no lugar natural, arrastar leva até onde se quer. */
export function BandejaDePecas({ cheia, travada, aoTocar, aoPuxar, aoSoltar }: { cheia: boolean; travada: boolean; aoTocar: (p: Peca) => void; aoPuxar: (p: Peca, x: number, y: number) => void; /** `desistiu`: o gesto foi interrompido. */ aoSoltar: (p: Peca, x: number, y: number, desistiu: boolean) => void }) {
  const gesto = useRef<{ x: number; y: number; saiu: boolean } | null>(null);
  const arrastou = useRef(false);
  return (
    <div role="group" aria-label="Peças para pôr na sala" className="grid grid-cols-4 gap-2">
      {PECAS.map(({ peca, nome }) => (
        <button key={peca} type="button" disabled={travada || (cheia && peca !== "pista")} title={`Toque para pôr ${nome.toLowerCase()} na sala, ou arraste até o lugar`} style={{ touchAction: "none" }}
          onPointerDown={e => { if (e.button !== 0) return; gesto.current = { x: e.clientX, y: e.clientY, saiu: false }; arrastou.current = false; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ponteiro que já não existe */ } }}
          onPointerMove={e => { const g = gesto.current; if (!g) return; if (!g.saiu && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 8) return; g.saiu = true; arrastou.current = true; aoPuxar(peca, e.clientX, e.clientY); }}
          onPointerUp={e => { if (gesto.current?.saiu) aoSoltar(peca, e.clientX, e.clientY, false); gesto.current = null; }}
          onPointerCancel={e => { if (gesto.current?.saiu) aoSoltar(peca, e.clientX, e.clientY, true); gesto.current = null; }}
          onClick={() => { if (arrastou.current) { arrastou.current = false; return; } aoTocar(peca); }}
          className={`flex min-w-0 cursor-grab flex-col items-center justify-center gap-1 rounded-2xl bg-white px-1 py-2.5 text-[0.75rem] text-[#282525] ring-1 ring-inset ring-black/[.08] transition hover:-translate-y-0.5 hover:ring-black/25 active:translate-y-0 active:scale-[.97] active:cursor-grabbing disabled:opacity-40 motion-reduce:hover:translate-y-0 @2xl:flex-row @2xl:gap-2.5 @2xl:text-[0.8125rem] ${FOCO}`}>
          <MiniDaPeca peca={peca} />
          {nome}
        </button>
      ))}
    </div>
  );
}

// ─── O painel ───────────────────────────────────────────────────────────────

const COMO_NUMERA: Record<Numeracao, string> = { "esq-dir": "1, 2, 3", "dir-esq": "3, 2, 1", "centro-fora": "4, 2, 1, 3" };

/** O nome e a cor do setor da peça, trocados ali mesmo. */
function NomeECor({ m, setor, ids, aoMudar }: { m: Montagem; setor: string; ids: readonly string[]; aoMudar: (m: Montagem, agrupar?: boolean) => void }) {
  const [aberto, setAberto] = useState<"nome" | "cor" | null>(null);
  const dele = m.setores.find(s => s.id === setor), eUmaArea = areaDaEscolha(ids[0]) !== null, cor = m.d.cores[setor] ?? CORES_DOS_SETORES[0];
  const outros = eUmaArea ? [] : setoresVivos(m).filter(s => s.id !== setor && m.d.blocos.some(b => b.setor === s.id));
  const temMais = m.d.blocos.some(b => b.setor === setor && !ids.includes(b.id));
  const gravar = (nome: string) => { if (nome.trim() && nome.trim() !== dele?.nome) { const r = comNome(m, setor, nome); if (r) aoMudar(r); } };
  const passar = (para: string | null) => { const r = passarPara(m, ids, para); if (r) { aoMudar(r); setAberto(null); } };
  return (
    <div onKeyDown={e => { if (e.key === "Escape" && aberto) { e.stopPropagation(); setAberto(null); } }}>
      <div className="flex min-w-0 items-center gap-1">
        <button type="button" aria-label={`Cor de ${dele?.nome ?? "setor"}`} title="Trocar a cor" aria-expanded={aberto === "cor"} onClick={() => setAberto(a => (a === "cor" ? null : "cor"))} className={`-ml-2.5 grid size-10 flex-none place-items-center rounded-full transition hover:bg-black/[.05] ${FOCO}`}><span className="size-5 rounded-full ring-1 ring-inset ring-black/10" style={{ background: cor }} /></button>
        <button type="button" title="Trocar o nome" aria-expanded={aberto === "nome"} onClick={() => setAberto(a => (a === "nome" ? null : "nome"))} className={`min-h-10 min-w-0 rounded-lg px-1.5 text-left text-[1.0625rem] leading-tight text-[#282525] transition [overflow-wrap:anywhere] hover:bg-black/[.05] ${FOCO}`}>{dele?.nome ?? "Sem nome"}</button>
      </div>
      {aberto === "cor" && (
        <div role="radiogroup" aria-label="Cor do setor" className="painel-entra mt-1 flex flex-wrap gap-1">
          {CORES_DOS_SETORES.map((c, i) => <button key={c} type="button" role="radio" aria-checked={cor === c} aria-label={`Cor ${i + 1}`} onClick={() => aoMudar({ ...m, d: { ...m.d, cores: { ...m.d.cores, [setor]: c } } })} className={`grid size-10 place-items-center rounded-full transition hover:scale-110 motion-reduce:hover:scale-100 ${FOCO}`}><span className={`size-6 rounded-full ${cor === c ? "ring-2 ring-[#282525] ring-offset-2" : ""}`} style={{ background: c }} /></button>)}
        </div>
      )}
      {aberto === "nome" && (
        <div className="painel-entra mt-1 space-y-2">
          <input autoFocus key={dele?.id} aria-label="Nome do setor" defaultValue={dele?.nome ?? ""} maxLength={120} onFocus={e => e.currentTarget.select()} onBlur={e => gravar(e.currentTarget.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); gravar(e.currentTarget.value); setAberto(null); } }}
            className="h-10 w-full min-w-0 rounded-xl bg-white px-3 text-[0.875rem] text-[#282525] outline-none ring-1 ring-inset ring-black/[.12] focus:ring-2 focus:ring-[#7259B5]/50" />
          {!eUmaArea && (outros.length > 0 || temMais) && (
            <div role="group" aria-label="Passar esta peça para outro setor" className="flex flex-wrap items-center gap-1.5">
              <span className="w-full text-[0.75rem] text-black/60">Ou passe a peça para</span>
              {outros.map(s => <button key={s.id} type="button" onMouseDown={e => e.preventDefault()} onClick={() => passar(s.id)} className={`${OPCAO} inline-flex max-w-full items-center gap-2`}><span aria-hidden="true" className="size-3 flex-none rounded-full" style={{ background: m.d.cores[s.id] }} /><span className="min-w-0 truncate">{s.nome}</span></button>)}
              {temMais && <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => passar(null)} className={OPCAO}>Um setor novo</button>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** A peça escolhida: o nome, o tamanho e o que se faz com ela. O que quase ninguém muda fica em “Mais ajustes”. */
export function PainelDaPeca({ m, escolha, todas, ids, cheia, aoTodas, aoMudar, aoCrescer, aoRepetir, aoTirar, aoFechar }: {
  m: Montagem; escolha: string; todas: boolean; ids: readonly string[]; cheia: boolean; aoTodas: (v: boolean) => void;
  aoMudar: (m: Montagem, agrupar?: boolean) => void; /** O tamanho mudou: as vizinhas abrem espaço. */ aoCrescer: (d: DesenhoDaSala, agrupar?: boolean) => void; aoRepetir: () => void; aoTirar: () => void; aoFechar: () => void;
}) {
  const [mais, setMais] = useState(false);
  const { d } = m, idDaArea = areaDaEscolha(escolha), b = d.blocos.find(x => x.id === escolha), area = idDaArea ? d.areas.find(a => a.setor === idDaArea) : undefined, setor = idDaArea ?? b?.setor;
  if (!setor || (!b && !area)) return null;
  const irmas = irmaosDe(d, escolha), n = b?.fileiras.length ?? 0, porFileira = b ? Math.max(...b.fileiras.map(f => f.lugares)) : 0, variam = !!b && new Set(b.fileiras.map(f => f.lugares)).size > 1, forma = b?.grupo?.forma, gente = m.setores.find(s => s.id === setor)?.lugares ?? 0;
  const emTodas = (f: (x: DesenhoDaSala, id: string) => { blocos: DesenhoDaSala["blocos"] }) => ids.reduce<DesenhoDaSala>((x, id) => ({ ...x, blocos: f(x, id).blocos }), d);
  const andar = (dx: number, dy: number) => aoMudar({ ...m, d: { ...d, blocos: d.blocos.map(x => (ids.includes(x.id) ? { ...x, x: x.x + dx, y: x.y + dy } : x)), areas: d.areas.map(a => (a.setor === idDaArea ? { ...a, x: a.x + dx, y: a.y + dy } : a)) } }, true);
  const peca = forma === "mesa" ? "mesa" : forma === "camarote" ? "camarote" : "bloco";
  return (
    <section aria-label="Peça escolhida" className="painel-entra space-y-4">
      <div>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1"><NomeECor key={`${setor}|${escolha}`} m={m} setor={setor} ids={ids} aoMudar={aoMudar} /></div>
          <FecharNoCanto aoFechar={aoFechar} rotulo="Soltar a peça" />
        </div>
        <p className="text-[0.8125rem] tabular-nums text-black/60">{forma && !todas ? `${rotuloDoGrupo(b!.fileiras[0].nome, forma)}, com ` : ""}{medidaDe(m, ids)}{b && (!forma || todas) ? ` · ${plural(lugaresDe(d, ids), "lugar", "lugares")}` : ""}</p>
      </div>
      {irmas.length > 1 && <Grupo rotulo="Mudar" valor={todas} aoEscolher={aoTodas} opcoes={[{ v: false, r: forma === "mesa" ? "Só esta mesa" : forma ? "Só este" : "Só este bloco" }, { v: true, r: forma === "mesa" ? `As ${irmas.length}` : `Os ${irmas.length}` }]} />}
      <div className="space-y-2.5">
        {b && !forma && <Passo largo rotulo="Fileiras" menos="Menos uma fileira" mais="Mais uma fileira" semMenos={n <= 1} semMais={n >= MAX_FILEIRAS} aoMenos={() => aoCrescer(maisFileiras(d, ids, -1), true)} aoMais={() => aoCrescer(maisFileiras(d, ids, 1), true)}>{n}</Passo>}
        {b && <Passo largo rotulo={forma ? "Lugares" : "Lugares em cada fileira"} detalhe={variam ? "o maior número; as diferenças ficam" : undefined} menos="Menos um lugar" mais="Mais um lugar" semMenos={porFileira <= (forma === "mesa" ? MESA_MIN : 1)} semMais={porFileira >= (forma === "mesa" ? MESA_MAX : forma ? CAMAROTE_MAX : MAX_LUGARES_NA_FILEIRA)} aoMenos={() => aoCrescer(maisLugares(d, ids, -1), true)} aoMais={() => aoCrescer(maisLugares(d, ids, 1), true)}>{porFileira}</Passo>}
        {area && <PassoComNumero rotulo="Pessoas" valor={gente} passo={gente >= 1000 ? 100 : 50} min={1} max={200_000} unidade="pessoas" mostrar={x => x.toLocaleString("pt-BR")} ler={t => { const x = Number(t.replace(/\D/g, "")); return x >= 1 ? x : null; }} aoMudar={x => aoMudar(comPessoas(m, setor, x), true)} />}
      </div>
      {b && !forma && ids.length === 1 && (
        <label className="block">
          <span className="flex items-baseline justify-between text-[0.8125rem] text-[#282525]">Curva<span className="text-[0.75rem] text-black/60">{curvaDe(b) === 0 ? "retas" : curvaDe(b) < 4 ? "leve" : curvaDe(b) < 8 ? "em leque" : "bem fechada"}</span></span>
          <input type="range" min={0} max={CURVA_MAXIMA} step={1} value={curvaDe(b)} onChange={e => aoCrescer(comCurva(d, b.id, Number(e.target.value)), true)} className={`mt-1 h-8 w-full cursor-pointer accent-[#282525] ${FOCO}`} />
        </label>
      )}
      {b && !forma && porFileira >= 6 && <Grupo rotulo="Corredor" valor={temCorredorNoMeio(b)} aoEscolher={v => aoCrescer(emTodas((x, id) => comCorredorNoMeio(x, id, v)))} opcoes={[{ v: false, r: "Sem" }, { v: true, r: "No meio" }]} />}
      {b?.grupo && <Grupo rotulo="Vende" valor={b.grupo.inteiro} aoEscolher={v => aoMudar({ ...m, d: emTodas((x, id) => comVendaInteira(x, id, v)) })} opcoes={[{ v: false, r: "Por lugar" }, { v: true, r: forma === "mesa" ? "A mesa toda" : "O camarote todo" }]} />}
      <div className="flex flex-wrap gap-2">
        {b && <button type="button" onClick={aoRepetir} disabled={cheia} className={`${OPCAO} inline-flex items-center gap-2`}><Copy size={14} aria-hidden="true" />Mais {ids.length > 1 ? "um conjunto igual" : `${forma === "mesa" ? "uma" : "um"} igual`}</button>}
        <button type="button" onClick={aoTirar} className={`${OPCAO} inline-flex items-center gap-2`}><Trash2 size={14} aria-hidden="true" />Tirar{ids.length > 1 ? ` ${forma === "mesa" ? "as" : "os"} ${ids.length}` : ""}</button>
        <button type="button" aria-expanded={mais} onClick={() => setMais(v => !v)} className={SOLTO}>{mais ? "Menos ajustes" : "Mais ajustes"}</button>
      </div>
      {mais && (
        <div className="painel-entra space-y-4">
          {b && forma !== "mesa" && ids.length === 1 && <Passo largo rotulo="Girar" detalhe={`${b.angulo}°`} menos="Girar para a esquerda" mais="Girar para a direita" aoMenos={() => aoCrescer({ ...d, ...comAngulo(d, b.id, girado(b.angulo - 15)) }, true)} aoMais={() => aoCrescer({ ...d, ...comAngulo(d, b.id, girado(b.angulo + 15)) }, true)}>15° por vez</Passo>}
          {forma === "camarote" && ids.length === 1 && <Passo largo rotulo="Cadeiras em cada fila" menos="Menos uma cadeira por fila" mais="Mais uma cadeira por fila" aoMenos={() => aoCrescer(maisColunas(d, escolha, -1), true)} aoMais={() => aoCrescer(maisColunas(d, escolha, 1), true)}>{colunasDoCamarote(porFileira, b?.grupo?.colunas)}</Passo>}
          {b && !forma && <Grupo rotulo="Números" valor={b.numeracao} aoEscolher={v => aoMudar({ ...m, d: emTodas((x, id) => comNumeracao(x, id, v)) })} opcoes={NUMERACOES.map(v => ({ v, r: COMO_NUMERA[v] }))} />}
          {b && !forma && ids.length === 1 && <Passo largo rotulo="Começa no número" menos="Começar um número antes" mais="Começar um número depois" semMenos={b.primeiroNumero <= 1} aoMenos={() => aoMudar({ ...m, d: { ...d, ...comPrimeiroNumero(d, b.id, b.primeiroNumero - 1) } }, true)} aoMais={() => aoMudar({ ...m, d: { ...d, ...comPrimeiroNumero(d, b.id, b.primeiroNumero + 1) } }, true)}>{b.primeiroNumero}</Passo>}
          <div role="group" aria-label={`Mover ${peca}`} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-[0.8125rem] text-[#282525]">Mover um pouco</span>
            <button type="button" aria-label="Mover para a esquerda" className={QUADRADO} onClick={() => andar(-0.5, 0)}><ArrowLeft size={15} aria-hidden="true" /></button>
            <button type="button" aria-label="Mover para cima" className={QUADRADO} onClick={() => andar(0, -0.5)}><ArrowUp size={15} aria-hidden="true" /></button>
            <button type="button" aria-label="Mover para baixo" className={QUADRADO} onClick={() => andar(0, 0.5)}><ArrowDown size={15} aria-hidden="true" /></button>
            <button type="button" aria-label="Mover para a direita" className={QUADRADO} onClick={() => andar(0.5, 0)}><ArrowRight size={15} aria-hidden="true" /></button>
          </div>
        </div>
      )}
    </section>
  );
}
const girado = (angulo: number) => { const r = ((angulo + 540) % 360) - 180; return r === 0 ? 0 : r; };

/** Sem nada escolhido: o que há na sala. Tocar num setor escolhe as peças dele no mapa. */
export function PainelDaSala({ m, aoEscolher, children }: { m: Montagem; aoEscolher: (id: string, todas: boolean) => void; children?: ReactNode }) {
  const { d } = m;
  const linhas = setoresVivos(m).map(s => {
    const area = d.areas.some(a => a.setor === s.id), blocos = d.blocos.filter(b => b.setor === s.id);
    return { s, id: area ? `area:${s.id}` : blocos[0]?.id ?? null, varios: blocos.length > 1, quantos: area ? s.lugares : lugaresDe(d, blocos.map(b => b.id)), area };
  });
  return (
    <section aria-label="Setores da sala" className="space-y-3">
      <ul className="-mx-2">
        {linhas.map(({ s, id, varios, quantos, area }) => (
          <li key={s.id}>
            {id ? (
              <button type="button" onClick={() => aoEscolher(id, varios)} className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition hover:bg-black/[.04] ${FOCO}`}>
                <span aria-hidden="true" className="size-3.5 flex-none rounded-full" style={{ background: d.cores[s.id] }} />
                <span className="min-w-0 flex-1 text-[0.875rem] text-[#282525] [overflow-wrap:anywhere]">{s.nome}</span>
                <span className="flex-none text-[0.8125rem] tabular-nums text-black/60">{quantos.toLocaleString("pt-BR")}{area ? " em pé" : ""}</span>
              </button>
            ) : (
              <p className="px-2 py-1.5 text-[0.8125rem] text-black/60">{s.nome} está fora do desenho e continua à venda como estava</p>
            )}
          </li>
        ))}
      </ul>
      {children}
    </section>
  );
}


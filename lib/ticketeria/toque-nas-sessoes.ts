// APONTAR EM VEZ DE PEDIR (Luan, 24/12/2026: "a gente está muito limitado com um jeito de usar a interface da IA"). Na página do evento a pessoa toca nas sessões e
// aparecem ali só as ações que servem ao que foi tocado, com o efeito escrito no botão. Quem decide o que serve são os números da casa (vendas, previsão, procura
// sobrando), sem gastar IA. Só lógica: a tela é components/ticketeria/SessoesPorToque.tsx, quem grava é components/ticketeria/acoes-do-toque.ts.
// Testes: tests/ticketeria-toque-nas-sessoes.test.ts.

import { precoParaMostrar, semPreco, situacaoDoLote } from "@/lib/ticketeria/catalogo";
import type { CategoriaDoIngresso, SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { instanteNoFuso, partesNoFuso, type SituacaoDaSessao } from "@/lib/ticketeria/eventos";
import type { DirecaoDoPreco } from "@/lib/ticketeria/precificacao";

export type SessaoTocavel = {
  id: string; local_id: string; sala_id: string | null; inicio: string; fim: string | null; abertura_portas: string | null; fuso: string; situacao: SituacaoDaSessao;
  /** Null: ainda não se sabe (a venda não carregou, ou é uma sessão de vários dias). */ vendidos: number | null; lugares: number | null; esgotou: boolean;
  /** O que a comparação com eventos parecidos diz do preço; null sem leitura. */ direcao: DirecaoDoPreco | null; motivo: string | null;
};
export type CatalogoDoToque = {
  setores: readonly { id: string; local_id: string; sala_id: string; nome: string }[];
  ingressos: readonly { id: string; setor_id: string; categoria: CategoriaDoIngresso; arquivado: boolean; meia_de: string | null }[];
  lotes: readonly { id: string; ingresso_id: string; ordem: number; preco_centavos: number; vendas_inicio: string | null; vendas_fim: string | null }[];
  precos: readonly { sessao_id: string; lote_id: string; preco_centavos: number }[];
};
/** Um preço que muda: `antes` null é a sessão que seguia o preço do lote; `de` é o que valia. */
export type MudancaDePreco = { sessao: string; lote: string; antes: number | null; de: number; para: number };
export type SessaoNova = { local_id: string; sala_id: string | null; inicio: string; fim: string | null; abertura_portas: string | null };
export type AcaoDoToque =
  | { tipo: "preco"; rotulo: string; efeito: string; mudancas: MudancaDePreco[]; forte: boolean }
  | { tipo: "criar"; rotulo: string; efeito: string; novas: SessaoNova[]; forte: boolean }
  | { tipo: "quando" | "cancelar" | "apagar" | "reabrir"; rotulo: string };

const DIA_MS = 86_400_000, MINUTO_MS = 60_000;
export const PASSO_DO_PRECO = 10;
const DIAS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const DIAS_NO_PLURAL = ["domingos", "segundas", "terças", "quartas", "quintas", "sextas", "sábados"];
const CURTOS = ["dom.", "seg.", "ter.", "qua.", "qui.", "sex.", "sáb."];
const lista = (itens: readonly string[]) => (itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`);

const diaDaSemana = (dia: string) => new Date(`${dia}T12:00:00Z`).getUTCDay();
const semana = (s: { inicio: string; fuso: string }) => diaDaSemana(partesNoFuso(s.inicio, s.fuso).dia);
/** "20h", "19h30". */
export const horaCurta = (hora: string) => { const [h, m] = hora.split(":"); return `${Number(h)}h${m === "00" ? "" : m}`; };
/** "sex. 26/12, 20h". */
export function quandoCurto(iso: string, fuso: string): string {
  const p = partesNoFuso(iso, fuso);
  return `${CURTOS[diaDaSemana(p.dia)]} ${p.dia.slice(8, 10)}/${p.dia.slice(5, 7)}, ${horaCurta(p.hora)}`;
}
/** O nome do que foi tocado: a sessão, ou quantas são. */
export const nomeDoToque = (tocadas: readonly Pick<SessaoTocavel, "inicio" | "fuso">[]) => (tocadas.length === 1 ? quandoCurto(tocadas[0].inicio, tocadas[0].fuso) : `${tocadas.length} sessões`);

/** Os lotes pagos que a sessão cobra ou ainda vai cobrar: do espaço e da sala dela, sem a meia (ela segue a inteira) nem os encerrados. */
export function lotesDaSessao(s: Pick<SessaoTocavel, "local_id" | "sala_id">, c: CatalogoDoToque, agora: number) {
  const setores = new Set(c.setores.filter(x => x.local_id === s.local_id && (!s.sala_id || x.sala_id === s.sala_id)).map(x => x.id));
  const ingressos = new Set(c.ingressos.filter(i => setores.has(i.setor_id) && !i.arquivado && !i.meia_de && !semPreco(i.categoria)).map(i => i.id));
  return c.lotes.filter(l => ingressos.has(l.ingresso_id) && l.preco_centavos > 0 && situacaoDoLote(l, agora) !== "encerrado").sort((a, b) => a.ordem - b.ordem);
}
export const precoProprio = (c: CatalogoDoToque, sessao: string, lote: string) => c.precos.find(p => p.sessao_id === sessao && p.lote_id === lote)?.preco_centavos ?? null;

/** O que a sessão cobra agora, para a linha dela: "R$ 60", ou "R$ 60 a R$ 90" quando os ingressos têm preços diferentes. Null sem ingresso pago à venda. */
export function precoDaSessao(s: Pick<SessaoTocavel, "id" | "local_id" | "sala_id">, c: CatalogoDoToque, agora: number): string | null {
  const porIngresso = new Map<string, number>();
  for (const l of lotesDaSessao(s, c, agora)) if (!porIngresso.has(l.ingresso_id)) porIngresso.set(l.ingresso_id, precoProprio(c, s.id, l.id) ?? l.preco_centavos);
  const precos = [...porIngresso.values()];
  if (!precos.length) return null;
  const menor = Math.min(...precos), maior = Math.max(...precos);
  return menor === maior ? precoParaMostrar(menor) : `${precoParaMostrar(menor)} a ${precoParaMostrar(maior)}`;
}

/** O preço novo, em reais inteiros quando dá: 10% de R$ 60 é R$ 54, e o passo nunca é zero. */
export function precoComPasso(centavos: number, pct: number): number {
  const passo = centavos >= 1000 ? 100 : 10;
  const novo = Math.round((centavos * (100 + pct)) / 100 / passo) * passo;
  return Math.max(passo, novo === centavos ? centavos + Math.sign(pct) * passo : novo);
}
export function mudancasDePreco(tocadas: readonly SessaoTocavel[], c: CatalogoDoToque, pct: number, agora: number): MudancaDePreco[] {
  return tocadas.flatMap(s => lotesDaSessao(s, c, agora).map(l => {
    const antes = precoProprio(c, s.id, l.id), de = antes ?? l.preco_centavos;
    return { sessao: s.id, lote: l.id, antes, de, para: precoComPasso(de, pct) };
  })).filter(m => m.para !== m.de);
}
export function efeitoDoPreco(m: readonly MudancaDePreco[]): string {
  const pares = [...new Map(m.map(x => [`${x.de}|${x.para}`, x])).values()];
  return pares.length <= 2 ? pares.map(x => `${precoParaMostrar(x.de)} vira ${precoParaMostrar(x.para)}`).join(", ") : `de ${precoParaMostrar(Math.min(...m.map(x => x.para)))} a ${precoParaMostrar(Math.max(...m.map(x => x.para)))}`;
}

/** As mesmas sessões numa semana à frente: a primeira em que nenhuma cai no passado nem em cima de outra já marcada na mesma sala. Null se não há nas próximas 8. */
export function repetirNaOutraSemana(tocadas: readonly SessaoTocavel[], todas: readonly SessaoTocavel[], agora: number): SessaoNova[] | null {
  const ocupado = new Set(todas.filter(s => s.situacao !== "cancelada").map(s => `${s.local_id}|${s.sala_id}|${Date.parse(s.inicio)}`));
  for (let k = 1; k <= 8; k++) {
    const mais = (iso: string | null) => (iso ? new Date(Date.parse(iso) + k * 7 * DIA_MS).toISOString() : null);
    const novas = tocadas.map(s => ({ local_id: s.local_id, sala_id: s.sala_id, inicio: mais(s.inicio)!, fim: mais(s.fim), abertura_portas: mais(s.abertura_portas) }));
    if (novas.every(n => Date.parse(n.inicio) > agora && !ocupado.has(`${n.local_id}|${n.sala_id}|${Date.parse(n.inicio)}`))) return novas;
  }
  return null;
}

/** As ações que servem a TODAS as sessões tocadas, a que os números pedem primeiro. `porque` explica o destaque (ou por que não há um). */
export function acoesDoToque({ tocadas, todas, catalogo, situacaoDoEvento, extra, agora }: {
  tocadas: readonly SessaoTocavel[]; todas: readonly SessaoTocavel[]; catalogo: CatalogoDoToque | null; situacaoDoEvento: SituacaoDoEvento; agora: number;
  /** A sessão a mais que a casa mais tende a encher, quando há procura sobrando. */ extra: (SessaoNova & { fuso: string; previsao: string }) | null;
}): { acoes: AcaoDoToque[]; porque: string | null } {
  if (!tocadas.length || situacaoDoEvento === "cancelado") return { acoes: [], porque: null };
  const acoes: AcaoDoToque[] = [];
  let porque: string | null = null;
  const porVir = tocadas.every(s => s.situacao === "agendada");
  if (porVir) {
    const cheias = tocadas.filter(s => s.esgotou).length;
    if (cheias > 0 && extra) {
      acoes.push({ tipo: "criar", forte: true, rotulo: `Abrir outra ${quandoCurto(extra.inicio, extra.fuso)}`, efeito: extra.previsao, novas: [{ local_id: extra.local_id, sala_id: extra.sala_id, inicio: extra.inicio, fim: extra.fim, abertura_portas: extra.abertura_portas }] });
      porque = tocadas.length === 1 ? "Esta sessão esgotou e ainda há procura." : "Há sessões esgotadas e ainda há procura.";
    }
    // Esgotada não vende mais nada: mexer no preço dela não faz efeito.
    if (cheias === 0 && catalogo) {
      const direcoes = new Set(tocadas.map(s => s.direcao)), so = direcoes.size === 1 ? [...direcoes][0] : null;
      const preco = (pct: number): AcaoDoToque | null => { const m = mudancasDePreco(tocadas, catalogo, pct, agora); return m.length ? { tipo: "preco", rotulo: `${pct > 0 ? "Subir" : "Baixar"} ${Math.abs(pct)}%`, efeito: efeitoDoPreco(m), mudancas: m, forte: so === (pct > 0 ? "subir" : "baixar") } : null; };
      const precos = (so === "subir" ? [PASSO_DO_PRECO, -PASSO_DO_PRECO] : [-PASSO_DO_PRECO, PASSO_DO_PRECO]).map(preco).filter(a => a !== null);
      acoes.push(...precos);
      if (precos.length && so) porque = tocadas.length === 1 ? tocadas[0].motivo : so === "subir" ? "Todas vendem acima de eventos parecidos." : so === "baixar" ? "Todas vendem abaixo de eventos parecidos." : null;
    }
    acoes.push({ tipo: "quando", rotulo: "Mudar dia, hora ou lugar" });
  }
  if (tocadas.every(s => s.situacao === "cancelada" && Date.parse(s.inicio) > agora)) acoes.push({ tipo: "reabrir", rotulo: "Desfazer o cancelamento" });
  if (tocadas.every(s => s.situacao !== "cancelada")) {
    const novas = repetirNaOutraSemana(tocadas, todas, agora);
    if (novas) acoes.push({ tipo: "criar", forte: false, rotulo: tocadas.length === 1 ? "Repetir em outra semana" : "Repetir todas em outra semana", efeito: novas.length <= 3 ? lista(novas.map((n, i) => quandoCurto(n.inicio, tocadas[i].fuso))) : `${novas.length} sessões, a partir de ${quandoCurto([...novas].sort((a, b) => a.inicio.localeCompare(b.inicio))[0].inicio, tocadas[0].fuso)}`, novas });
  }
  if (situacaoDoEvento === "rascunho") acoes.push({ tipo: "apagar", rotulo: tocadas.length === 1 ? "Apagar" : "Apagar todas" });
  else if (porVir) acoes.push({ tipo: "cancelar", rotulo: tocadas.length === 1 ? "Cancelar a sessão" : "Cancelar todas" });
  return { acoes, porque };
}

/** "as outras 3 sextas", "as 4 que vendem pouco", "todas as 12": o que dá para juntar ao toque de uma vez. */
export function juntarAoToque(tocadas: readonly SessaoTocavel[], todas: readonly SessaoTocavel[]): { rotulo: string; ids: string[] }[] {
  if (!tocadas.length || tocadas.some(s => s.situacao !== "agendada")) return [];
  const dentro = new Set(tocadas.map(s => s.id)), fora = todas.filter(s => s.situacao === "agendada" && !dentro.has(s.id));
  const grupos: { rotulo: string; ids: string[] }[] = [], por = (rotulo: string, g: readonly SessaoTocavel[]) => { if (g.length && !grupos.some(x => x.ids.length === g.length && g.every(s => x.ids.includes(s.id)))) grupos.push({ rotulo, ids: g.map(s => s.id) }); };
  const dias = new Set(tocadas.map(semana));
  if (dias.size === 1) { const d = [...dias][0], g = fora.filter(s => semana(s) === d); por(g.length === 1 ? `${d === 0 || d === 6 ? "o outro" : "a outra"} ${DIAS[d]}` : `${d === 0 || d === 6 ? "os outros" : "as outras"} ${g.length} ${DIAS_NO_PLURAL[d]}`, g); }
  if (tocadas.every(s => s.direcao === "baixar")) { const g = fora.filter(s => s.direcao === "baixar"); por(g.length === 1 ? "a outra que vende pouco" : `as outras ${g.length} que vendem pouco`, g); }
  por(fora.length === 1 ? "a outra que vem" : `todas as outras ${fora.length}`, fora);
  return grupos;
}

export type AjusteDeQuando = { dias: number; minutos: number; local?: string; /** Minutos antes do início; null = sem hora de portas. */ portas?: number | null; /** Minutos de duração; null = sem hora de fim. */ duracao?: number | null };
export const AJUSTE_ZERADO: AjusteDeQuando = { dias: 0, minutos: 0 };
export const ajusteMexeu = (a: AjusteDeQuando) => a.dias !== 0 || a.minutos !== 0 || a.local !== undefined || a.portas !== undefined || a.duracao !== undefined;
/** A sessão depois do ajuste: as portas e o fim andam junto com o início, a menos que a pessoa os troque. */
export function ajustarQuando(s: Pick<SessaoTocavel, "inicio" | "fim" | "abertura_portas">, a: AjusteDeQuando): Pick<SessaoNova, "inicio" | "fim" | "abertura_portas"> {
  const delta = a.dias * DIA_MS + a.minutos * MINUTO_MS, inicio = Date.parse(s.inicio) + delta, iso = (ms: number) => new Date(ms).toISOString();
  return {
    inicio: iso(inicio),
    fim: a.duracao === undefined ? (s.fim ? iso(Date.parse(s.fim) + delta) : null) : a.duracao === null ? null : iso(inicio + a.duracao * MINUTO_MS),
    abertura_portas: a.portas === undefined ? (s.abertura_portas ? iso(Date.parse(s.abertura_portas) + delta) : null) : a.portas === null ? null : iso(inicio - a.portas * MINUTO_MS),
  };
}

/** Quem é afetado por mudar ou cancelar: pede confirmação quando há venda ou quando não se sabe se há. Null: ninguém comprou, vale na hora. */
export function quemJaComprou(tocadas: readonly SessaoTocavel[], situacaoDoEvento: SituacaoDoEvento): string | null {
  const vendidos = tocadas.reduce((n, s) => n + (s.vendidos ?? 0), 0);
  if (vendidos > 0) return `${vendidos.toLocaleString("pt-BR")} ${vendidos === 1 ? "ingresso já foi vendido" : "ingressos já foram vendidos"}. O Jards ainda não avisa quem comprou: avise você.`;
  if (situacaoDoEvento !== "rascunho" && tocadas.some(s => s.vendidos === null)) return "Se já houve venda, avise quem comprou: o Jards ainda não faz isso.";
  return null;
}

/** O que a comparação com eventos parecidos diz da sessão inteira: só quando os setores dela não se contradizem. */
export function direcaoDaSessao(linhas: readonly { sugestao: { direcao: DirecaoDoPreco; motivo: string } }[]): { direcao: DirecaoDoPreco | null; motivo: string | null } {
  const lidas = linhas.filter(l => l.sugestao.direcao !== "sem_comparacao");
  return lidas.length > 0 && lidas.every(l => l.sugestao.direcao === lidas[0].sugestao.direcao) ? { direcao: lidas[0].sugestao.direcao, motivo: lidas[0].sugestao.motivo } : { direcao: null, motivo: null };
}

/** Sessões novas nos dias tocados, à mesma hora. `repetidas`: quantas já existem nesse lugar, dia e hora, e ficam de fora; `passadas`: as que já começaram. */
export function montarNovas({ dias, hora, local, sala, fuso, portas, duracao, todas, agora }: {
  dias: readonly string[]; hora: string; local: string; sala: string | null; fuso: string; /** Minutos antes do início. */ portas: number | null; /** Minutos. */ duracao: number | null;
  todas: readonly Pick<SessaoTocavel, "local_id" | "sala_id" | "inicio" | "situacao">[]; agora: number;
}): { novas: SessaoNova[]; repetidas: number; passadas: number } {
  const ocupado = new Set(todas.filter(s => s.situacao !== "cancelada").map(s => `${s.local_id}|${s.sala_id}|${Date.parse(s.inicio)}`));
  let repetidas = 0, passadas = 0;
  const novas = [...dias].sort().flatMap(dia => {
    const inicio = instanteNoFuso(dia, hora, fuso);
    if (!inicio) return [];
    if (Date.parse(inicio) <= agora) { passadas++; return []; }
    if (ocupado.has(`${local}|${sala}|${Date.parse(inicio)}`)) { repetidas++; return []; }
    return [{ local_id: local, sala_id: sala, ...ajustarQuando({ inicio, fim: null, abertura_portas: null }, { dias: 0, minutos: 0, portas, duracao }) }];
  });
  return { novas, repetidas, passadas };
}

/** A hora mais comum das sessões do evento, para a nova já nascer nela; "20:00" quando não há nenhuma. */
export function horaDeSempre(sessoes: readonly Pick<SessaoTocavel, "inicio" | "fuso">[]): string {
  const conta = new Map<string, number>();
  for (const s of sessoes) { const h = partesNoFuso(s.inicio, s.fuso).hora; conta.set(h, (conta.get(h) ?? 0) + 1); }
  return [...conta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "20:00";
}
/** As próximas `quantas` semanas no mesmo dia da semana de `dia` (AAAA-MM-DD). */
export const semanasSeguintes = (dia: string, quantas: number): string[] => Array.from({ length: quantas }, (_, i) => new Date(Date.parse(`${dia}T12:00:00Z`) + (i + 1) * 7 * 86_400_000).toISOString().slice(0, 10));
export function somarNaHora(hora: string, minutos: number): string {
  const [h, m] = hora.split(":").map(Number), total = (((h * 60 + m + minutos) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** A sessão a mais que a casa mais tende a encher: a primeira opção livre, no lugar da sessão que esgotou e com as portas e a duração dela. */
export function sessaoAMais(opcoes: readonly { dia: string; hora: string; baixo: number; alto: number; lugares: number }[], todas: readonly SessaoTocavel[], agora: number): (SessaoNova & { fuso: string; previsao: string }) | null {
  const base = todas.filter(s => s.esgotou && s.situacao === "agendada").at(-1);
  if (!base) return null;
  const minutos = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / MINUTO_MS);
  for (const o of opcoes) {
    if (base.lugares !== null && o.lugares !== base.lugares) continue;
    const { novas } = montarNovas({ dias: [o.dia], hora: o.hora, local: base.local_id, sala: base.sala_id, fuso: base.fuso, portas: base.abertura_portas ? minutos(base.abertura_portas, base.inicio) : null, duracao: base.fim ? minutos(base.inicio, base.fim) : null, todas, agora });
    if (novas.length) return { ...novas[0], fuso: base.fuso, previsao: previsaoDeVenda(o) };
  }
  return null;
}
export const previsaoDeVenda = (o: { baixo: number; alto: number; lugares: number }) => `${o.baixo === o.alto ? o.alto : `${o.baixo} a ${o.alto}`} de ${o.lugares} lugares`;

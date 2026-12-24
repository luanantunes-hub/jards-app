// O que a casa já fez vira o ponto de partida do que vem (Luan, 24/12/2026: "evitar que usuários tenham que dar muitos inputs de informações seguidas"): a hora, o lugar
// e os preços de sempre já vêm postos, e a pessoa só troca o que for diferente. Nada aqui é inventado: todo valor saiu de um evento da própria casa, e a tela diz de qual.
// Quem lê a casa é components/ticketeria/useCasa.ts; quem grava os ingressos é components/ticketeria/por-ingressos.ts.

import { nomeDaMeia, precoParaMostrar, semPreco } from "@/lib/ticketeria/catalogo";
import type { CategoriaDoIngresso, SituacaoDoEvento } from "@/lib/ticketeria/estados";
import { partesNoFuso } from "@/lib/ticketeria/eventos";
import type { EventoExtraido } from "@/lib/ticketeria/extrair-evento";
import { normalizar } from "@/lib/ticketeria/local-do-evento";
import { salaDaSessao, type SalaDoEspaco } from "@/lib/ticketeria/salas";

export type SetorDaCasa = { id: string; local_id: string; sala_id: string | null; nome: string; lugares: number; arquivado: boolean };
type Sessao = { evento_id: string; local_id: string; sala_id: string | null; inicio: string; fim: string | null; abertura_portas: string | null };
type Ingresso = { id: string; setor_id: string; nome: string; categoria: CategoriaDoIngresso; limite_por_pedido: number; publico: boolean; ordem: number; arquivado: boolean; meia_de: string | null };
type Lote = { id: string; ingresso_id: string; nome: string; ordem: number; preco_centavos: number; quantidade: number; vendas_inicio: string | null; vendas_fim: string | null };
/** O que a casa fez por último: o mais recente vem primeiro nas sessões e nos ingressos. */
export type Casa = { eventos: readonly { id: string; titulo: string }[]; locais: readonly { id: string; nome: string; fuso: string; arquivado: boolean }[]; salas: readonly SalaDoEspaco[]; setores: readonly SetorDaCasa[]; sessoes: readonly Sessao[]; ingressos: readonly (Ingresso & { evento_id: string })[]; lotes: readonly Lote[] };

/** O que mais se repete; no empate, o que veio primeiro. */
function maisComum<T>(valores: readonly T[]): T | undefined {
  const conta = new Map<T, number>();
  for (const v of valores) conta.set(v, (conta.get(v) ?? 0) + 1);
  return [...conta].sort((a, b) => b[1] - a[1])[0]?.[0];
}
const minutos = (de: string, ate: string) => Math.round((Date.parse(ate) - Date.parse(de)) / 60_000);

export type Costume = { local: string; sala: string | null; hora: string; /** Minutos antes do início. */ portas: number | null; /** Minutos. */ duracao: number | null };
/** O jeito de sempre destas sessões (as mais recentes primeiro), ou null sem nenhuma. */
export function costumeDasSessoes(sessoes: readonly Omit<Sessao, "evento_id">[], fusoDe: (local: string) => string): Costume | null {
  if (!sessoes.length) return null;
  const local = maisComum(sessoes.map(s => s.local_id))!, la = sessoes.filter(s => s.local_id === local);
  return {
    local, sala: maisComum(la.map(s => s.sala_id)) ?? null, hora: maisComum(sessoes.map(s => partesNoFuso(s.inicio, fusoDe(s.local_id)).hora))!,
    portas: maisComum(sessoes.map(s => (s.abertura_portas ? minutos(s.abertura_portas, s.inicio) : null))) ?? null, duracao: maisComum(sessoes.map(s => (s.fim ? minutos(s.inicio, s.fim) : null))) ?? null,
  };
}
/** O jeito de sempre da casa: um voto por evento, para uma temporada longa não falar sozinha. */
export function costumeDaCasa(casa: Casa): Costume | null {
  const ativos = new Map(casa.locais.filter(l => !l.arquivado).map(l => [l.id, l.fuso])), fusoDe = (l: string) => ativos.get(l) ?? "America/Sao_Paulo", vivas = casa.sessoes.filter(s => ativos.has(s.local_id));
  const votos = [...new Set(vivas.map(s => s.evento_id))].slice(0, 8).map(e => costumeDasSessoes(vivas.filter(s => s.evento_id === e), fusoDe)!);
  const local = maisComum(votos.map(v => v.local));
  if (!local) return null;
  return { local, sala: maisComum(votos.filter(v => v.local === local).map(v => v.sala)) ?? null, hora: maisComum(votos.map(v => v.hora))!, portas: maisComum(votos.map(v => v.portas)) ?? null, duracao: maisComum(votos.map(v => v.duracao)) ?? null };
}

/** Um ingresso pronto para entrar num setor, com os lotes e a meia dele. `de`: o lote de onde este saiu. */
export type IngressoPronto = { setor_id: string; nome: string; categoria: CategoriaDoIngresso; limite_por_pedido: number; publico: boolean; meia: string | null; lotes: { de: string; nome: string; preco_centavos: number; quantidade: number; vendas_inicio: string | null; vendas_fim: string | null }[] };
type Catalogo = { setores: readonly SetorDaCasa[]; ingressos: readonly Ingresso[]; lotes: readonly Lote[] };

const setoresDoLugar = (setores: readonly SetorDaCasa[], local: string, sala: string | null) => setores.filter(s => s.local_id === local && !s.arquivado && (!sala || !s.sala_id || s.sala_id === sala));
/** Os setores do lugar que ainda não têm ingresso neste evento. Se algum já tem, a pessoa já escolheu o que vender ali. */
export function setoresSemIngresso(c: Catalogo, local: string, sala: string | null): SetorDaCasa[] {
  const la = setoresDoLugar(c.setores, local, sala), com = new Set(c.ingressos.filter(i => !i.arquivado).map(i => i.setor_id));
  return la.some(s => com.has(s.id)) ? [] : la;
}

/**
 * Os ingressos de um evento, postos nos setores de outro lugar: o setor de mesmo nome fica com os mesmos preços; quem cobra um preço só na casa inteira cobra igual em
 * todos; nos outros casos, cada setor na sua ordem. O setor que sobra não ganha preço chutado: volta em `faltam`. A quantidade acompanha o tamanho do setor novo.
 */
export function porNosSetores(c: Catalogo, alvo: readonly SetorDaCasa[], { local, janelas = false }: { /** Só os ingressos deste lugar. */ local?: string; /** Leva também o começo e o fim das vendas. */ janelas?: boolean } = {}): { prontos: IngressoPronto[]; faltam: SetorDaCasa[] } {
  const lotesDe = (id: string) => c.lotes.filter(l => l.ingresso_id === id).sort((a, b) => a.ordem - b.ordem);
  const donos = c.ingressos.filter(i => !i.arquivado && !i.meia_de && i.categoria !== "meia" && lotesDe(i.id).length).sort((a, b) => a.ordem - b.ordem);
  const comIngresso = c.setores.filter(s => donos.some(i => i.setor_id === s.id)), alvos = new Set(alvo.map(s => s.id));
  const lugar = local ?? comIngresso.find(s => alvos.has(s.id))?.local_id ?? comIngresso.find(s => s.id === donos[0]?.setor_id)?.local_id;
  const fontes = comIngresso.filter(s => s.local_id === lugar).sort((a, b) => donos.findIndex(i => i.setor_id === a.id) - donos.findIndex(i => i.setor_id === b.id));
  const par = new Map<string, SetorDaCasa>(), usados = new Set<string>();
  const casar = (s: SetorDaCasa, f: SetorDaCasa | undefined) => { if (f) { par.set(s.id, f); usados.add(f.id); } };
  for (const s of alvo) casar(s, fontes.find(f => f.id === s.id) ?? fontes.find(f => !usados.has(f.id) && normalizar(f.nome) === normalizar(s.nome)));
  const cobranca = (f: SetorDaCasa) => donos.filter(i => i.setor_id === f.id).map(i => `${i.categoria}:${lotesDe(i.id).map(l => l.preco_centavos).join("/")}`).join("|"), umPrecoSo = new Set(fontes.map(cobranca)).size === 1;
  for (const s of alvo) if (!par.has(s.id)) casar(s, fontes.find(f => !usados.has(f.id)) ?? (umPrecoSo ? fontes[0] : undefined));
  const prontos = alvo.flatMap(s => {
    const f = par.get(s.id);
    if (!f) return [];
    return donos.filter(i => i.setor_id === f.id).map((i): IngressoPronto => {
      const meia = c.ingressos.find(m => m.meia_de === i.id && !m.arquivado);
      return {
        setor_id: s.id, nome: i.nome, categoria: i.categoria, limite_por_pedido: i.limite_por_pedido, publico: i.publico, meia: meia ? meia.nome || nomeDaMeia(i.nome) : null,
        lotes: lotesDe(i.id).map(l => ({ de: l.id, nome: l.nome, preco_centavos: l.preco_centavos, quantidade: Math.max(1, Math.min(s.lugares, l.quantidade >= f.lugares ? s.lugares : Math.round((l.quantidade / f.lugares) * s.lugares))), vendas_inicio: janelas ? l.vendas_inicio : null, vendas_fim: janelas ? l.vendas_fim : null })),
      };
    });
  });
  return { prontos, faltam: alvo.filter(s => !par.has(s.id)) };
}

const juntar = (p: readonly string[]) => (p.length > 1 ? `${p.slice(0, -1).join(", ")} e ${p.at(-1)}` : p[0] ?? "");
const curto = (centavos: number) => precoParaMostrar(centavos).replace(/,00$/, "");
/** "R$ 60 com meia", "Plateia R$ 60 e Balcão R$ 40", "R$ 40 a R$ 90", "Grátis". A cortesia não é preço. */
export function textoDosPrecos(prontos: readonly IngressoPronto[], setores: readonly { id: string; nome: string }[]): string {
  const vendidos = prontos.filter(p => p.categoria !== "cortesia"), pagos = vendidos.filter(p => !semPreco(p.categoria));
  if (!pagos.length) return vendidos.length ? "Grátis" : "";
  const meia = pagos.every(p => p.meia) ? " com meia" : "", porSetor = [...new Set(pagos.map(p => p.setor_id))].map(id => ({ nome: setores.find(s => s.id === id)?.nome ?? "Setor", preco: pagos.find(p => p.setor_id === id)!.lotes[0].preco_centavos }));
  const precos = porSetor.map(s => s.preco), menor = Math.min(...precos), maior = Math.max(...precos);
  if (menor === maior) return `${curto(menor)}${meia}`;
  return porSetor.length > 3 ? `${curto(menor)} a ${curto(maior)}${meia}` : `${juntar(porSetor.map(s => `${s.nome} ${curto(s.preco)}`))}${meia}`;
}

export type SugestaoDePreco = { texto: string; /** De onde veio: "Macbeth". */ de: string; prontos: IngressoPronto[] };
/** Os preços que a casa já cobrou, prontos para estes setores: primeiro os do próprio evento em outro lugar, depois os de quem já se apresentou ali. Só entra o que preenche tudo. */
export function sugestoesDePreco(casa: Casa, alvo: readonly SetorDaCasa[], { evento, proprio, max = 3 }: { evento?: string; /** Os ingressos deste evento, quando a tela já os leu. */ proprio?: Catalogo | null; max?: number } = {}): SugestaoDePreco[] {
  if (!alvo.length) return [];
  const alvos = new Set(alvo.map(s => s.id)), doEvento = (e: string): Catalogo => ({ setores: casa.setores, lotes: casa.lotes, ingressos: casa.ingressos.filter(i => i.evento_id === e) });
  const outros = [...new Set(casa.ingressos.map(i => i.evento_id))].filter(e => e !== evento).map(e => ({ c: doEvento(e), de: casa.eventos.find(x => x.id === e)?.titulo })).filter((x): x is { c: Catalogo; de: string } => Boolean(x.de));
  const ali = outros.filter(o => o.c.ingressos.some(i => alvos.has(i.setor_id)));
  const fontes = [...(evento ? [{ c: proprio ?? doEvento(evento), de: "este evento" }] : []), ...ali, ...outros.filter(o => !ali.includes(o))];
  const sai: SugestaoDePreco[] = [];
  for (const f of fontes) {
    if (sai.length >= max) break;
    const { prontos, faltam } = porNosSetores(f.c, alvo), texto = textoDosPrecos(prontos, alvo);
    if (texto && !faltam.length && !sai.some(s => s.texto === texto)) sai.push({ texto, de: f.de, prontos });
  }
  return sai;
}

/** O que acontece com os ingressos quando as datas vão para outro lugar: vão junto (`prontos`), ou por que não (`aviso`). Tudo vazio quando nada precisa mudar. */
export function levarIngressos({ catalogo, sessoes, local, salas, situacao, setoresNovos = [] }: {
  catalogo: Catalogo | null; sessoes: readonly { local_id: string; sala_id: string | null; vendidos: number | null }[]; local: string; salas: readonly SalaDoEspaco[]; situacao: SituacaoDoEvento; /** Os do lugar que acabou de nascer. */ setoresNovos?: readonly SetorDaCasa[];
}): { prontos: IngressoPronto[]; texto: string; aviso: string | null } {
  const nada = { prontos: [], texto: "", aviso: null }, vao = sessoes.filter(s => s.local_id !== local);
  if (!catalogo || !vao.length) return nada;
  const c = { ...catalogo, setores: [...catalogo.setores, ...setoresNovos.filter(n => !catalogo.setores.some(s => s.id === n.id))] }, de = maisComum(vao.map(s => s.local_id))!;
  const daqui = new Set(c.setores.filter(s => s.local_id === de).map(s => s.id));
  if (!c.ingressos.some(i => !i.arquivado && daqui.has(i.setor_id))) return nada;
  const la = setoresDoLugar(c.setores, local, salaDaSessao(salas, local) || null);
  if (la.length && !setoresSemIngresso(c, local, salaDaSessao(salas, local) || null).length) return nada;
  // Quem já comprou ocupa lugar lá, e só a casa sabe onde: pôr a lotação inteira à venda venderia lugar a mais.
  if (situacao !== "rascunho" && vao.some(s => s.vendidos !== 0)) return { ...nada, aviso: "Quem já comprou vai ocupar lugar lá. Por isso os ingressos não vão junto: ponha os do lugar novo depois de mudar." };
  if (!la.length) return { ...nada, aviso: SEM_LOTACAO };
  const { prontos, faltam } = porNosSetores(c, la, { local: de, janelas: true }), precos = textoDosPrecos(prontos, la);
  return { prontos, texto: `${precos ? `, com ${precos}` : ""}${faltam.length ? `. Falta o preço em ${juntar(faltam.map(s => s.nome))}` : ""}`, aviso: null };
}
export const SEM_LOTACAO = "Ainda não se sabe quantas pessoas cabem lá, então os ingressos ficam para depois.";

export type CampoDoRascunho = "quando" | "hora" | "onde" | "preco";
export type RascunhoCompleto = { r: EventoExtraido; /** Os ingressos da casa, quando a pessoa não disse o preço. */ preco: SugestaoDePreco | null; /** O que veio da casa, e não da pessoa. */ daCasa: CampoDoRascunho[] };
/** O evento novo com o que faltou dizer posto pelo jeito de sempre da casa. O que a pessoa disse nunca muda; o dia, o Jards não chuta. */
export function completarComCasa(r: EventoExtraido, casa: Casa | null): RascunhoCompleto {
  const costume = casa && !r.evento ? costumeDaCasa(casa) : null;
  if (!casa || !costume) return { r, preco: null, daCasa: [] };
  const daCasa: CampoDoRascunho[] = [], cheio = { ...r };
  if (!r.horas.length) { cheio.horas = [costume.hora]; cheio.hora = costume.hora; cheio.duracao = r.duracao ?? costume.duracao; daCasa.push("hora"); }
  if (!r.espaco && !r.espacoNovo) { cheio.espaco = costume.local; daCasa.push("onde"); }
  const alvo = cheio.espaco && r.preco === null ? setoresDoLugar(casa.setores, cheio.espaco, salaDaSessao(casa.salas, cheio.espaco) || null) : [];
  const preco = sugestoesDePreco(casa, alvo, { max: 1 })[0] ?? null;
  if (preco) daCasa.push("preco");
  return { r: cheio, preco, daCasa };
}
/** As horas que a casa usa, da mais comum para a menos. */
export function horasDaCasa(casa: Casa): string[] {
  const conta = new Map<string, Set<string>>();
  for (const s of casa.sessoes) { const h = partesNoFuso(s.inicio, casa.locais.find(l => l.id === s.local_id)?.fuso ?? "America/Sao_Paulo").hora; conta.set(h, (conta.get(h) ?? new Set()).add(s.evento_id)); }
  return [...conta].sort((a, b) => b[1].size - a[1].size).map(([h]) => h);
}

// O evento que se muda na própria lista de Eventos (Luan, 24/12/2026): o que cada pedaço da linha mostra, o que ainda falta e o que perguntar antes de mudar.
// A tela é components/ticketeria/EventoNaLista.tsx.

import { formatarReais, semPreco } from "@/lib/ticketeria/catalogo";
import { partesNoFuso, situacaoDaSessao } from "@/lib/ticketeria/eventos";
import type { QuadroDoEvento } from "@/lib/ticketeria/precificacao";
import { temVariasSalas, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import { direcaoDaSessao, lotesDaSessao, precoProprio, type CatalogoDoToque, type SessaoTocavel } from "@/lib/ticketeria/toque-nas-sessoes";

export type LinhaDeSessao = SessaoTocavel & { cancelada_em: string | null; /** "Teatro Guaíra · portas às 19h". */ onde: string };
type SessaoLida = { id: string; local_id: string; sala_id: string | null; inicio: string; fim: string | null; abertura_portas: string | null; cancelada_em: string | null };

/** As sessões do banco com o que o toque precisa saber: situação, venda, lugar escrito e o que a comparação diz do preço. */
export function linhasDeSessao({ sessoes, locais, salas, vendas, quadro, agora }: {
  sessoes: readonly SessaoLida[]; locais: readonly { id: string; nome: string; fuso: string }[]; salas: readonly SalaDoEspaco[];
  vendas: readonly { id: string; vendidos: number; lugares: number; esgotou: boolean }[]; quadro: QuadroDoEvento | null; agora: number;
}): LinhaDeSessao[] {
  const daSessao = new Map(vendas.map(v => [v.id, v]));
  return sessoes.map(sessao => {
    const local = locais.find(item => item.id === sessao.local_id), venda = daSessao.get(sessao.id), fuso = local?.fuso ?? "America/Sao_Paulo";
    const sala = temVariasSalas(salas, sessao.local_id) ? salas.find(item => item.id === sessao.sala_id) : undefined;
    return {
      ...sessao, fuso, situacao: situacaoDaSessao(sessao, agora), vendidos: venda?.vendidos ?? null, lugares: venda?.lugares ?? null, esgotou: venda?.esgotou ?? false,
      ...direcaoDaSessao(quadro?.linhas.filter(l => l.sessaoId === sessao.id) ?? []),
      onde: [local?.nome ?? "Local", sala?.nome, sessao.abertura_portas ? `portas às ${partesNoFuso(sessao.abertura_portas, fuso).hora}` : null, sessao.fim ? `até ${partesNoFuso(sessao.fim, fuso).hora}` : null].filter(Boolean).join(" · "),
    };
  });
}

/** Numa linha curta, sem os centavos quando são zero: "R$ 60", "R$ 62,50". */
export const reaisCurtos = (centavos: number) => formatarReais(centavos).replace(/,00$/, "");

export type PrecoNaLista = { falta: boolean; texto: string };
type SessaoComLugar = Pick<SessaoTocavel, "id" | "local_id" | "sala_id">;
/** Os ingressos que valem para a sessão: os dos setores do lugar (e da sala) dela, sem a meia, que segue a inteira. */
const ingressosDaSessao = (s: SessaoComLugar, c: CatalogoDoToque) => {
  const setores = new Set(c.setores.filter(x => x.local_id === s.local_id && (!s.sala_id || x.sala_id === s.sala_id)).map(x => x.id));
  return c.ingressos.filter(i => setores.has(i.setor_id) && !i.arquivado && !i.meia_de);
};

/**
 * O preço do evento na linha dele, pelas sessões por vir: "R$ 60", "R$ 60 a R$ 90", "Grátis" ou "Vendas encerradas". `falta`: ainda não há o que vender em
 * alguma data (a que mudou de lugar também cai aqui, porque o ingresso é do setor do lugar). Null sem sessão por vir: ainda não há o que cobrar.
 */
export function precoNaLista(porVir: readonly SessaoComLugar[], c: CatalogoDoToque, agora: number): PrecoNaLista | null {
  if (!porVir.length) return null;
  const comLote = new Set(c.lotes.map(l => l.ingresso_id));
  const sem = porVir.filter(s => !ingressosDaSessao(s, c).some(i => comLote.has(i.id))).length;
  if (sem > 0) return { falta: true, texto: sem === porVir.length ? "Que preço?" : `Falta em ${sem} ${sem === 1 ? "data" : "datas"}` };
  const precos = porVir.flatMap(s => {
    const vistos = new Set<string>();
    return lotesDaSessao(s, c, agora).flatMap(l => (vistos.has(l.ingresso_id) ? [] : (vistos.add(l.ingresso_id), [precoProprio(c, s.id, l.id) ?? l.preco_centavos])));
  });
  if (precos.length) {
    const menor = Math.min(...precos), maior = Math.max(...precos);
    return { falta: false, texto: menor === maior ? reaisCurtos(menor) : `${reaisCurtos(menor)} a ${reaisCurtos(maior)}` };
  }
  return { falta: false, texto: porVir.some(s => ingressosDaSessao(s, c).some(i => semPreco(i.categoria) && comLote.has(i.id))) ? "Grátis" : "Vendas encerradas" };
}

/** O ingresso é do setor de um lugar: levado para outro onde não há nenhum, o evento fica sem o que vender. Diz isso antes, ou null. */
export function semIngressoLa(sessoes: readonly SessaoComLugar[], local: string, c: CatalogoDoToque | null): string | null {
  if (!c || !sessoes.some(s => s.local_id !== local && ingressosDaSessao(s, c).length > 0)) return null;
  return ingressosDaSessao({ id: "", local_id: local, sala_id: null }, c).length > 0 ? null : "Os ingressos são do lugar de hoje. No lugar novo, você põe os ingressos e os preços de novo.";
}

/** O que foi lido de todos os eventos juntos, só com os ingressos de um: vários eventos usam os mesmos setores, e o preço de um não é o do outro. */
export type PrecosDaLista = Omit<CatalogoDoToque, "ingressos"> & { ingressos: readonly (CatalogoDoToque["ingressos"][number] & { evento_id: string })[] };
export function catalogoDoEvento(todos: PrecosDaLista, evento: string): CatalogoDoToque {
  const ingressos = todos.ingressos.filter(i => i.evento_id === evento), ids = new Set(ingressos.map(i => i.id));
  return { ...todos, ingressos, lotes: todos.lotes.filter(l => ids.has(l.ingresso_id)) };
}

/** O que dá para publicar já: rascunho com data por vir e ingresso em todas elas. */
export const prontoParaPublicar = (situacao: string, preco: PrecoNaLista | null) => situacao === "rascunho" && preco !== null && !preco.falta;

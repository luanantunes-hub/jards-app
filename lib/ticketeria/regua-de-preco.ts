// A RÉGUA DE PREÇO (Luan, 24/12/2026): arrasta-se o preço e vê-se na hora quanto a sessão pode render. O Jards prevê quanto uma sessão vende (precificacao.ts), mas NÃO sabe quanto
// a venda muda quando o preço muda: as casas quase não variam o preço, e adivinhar seria inventar. Então a régua só diz o que se pode afirmar: quanto fecha se vender o previsto,
// quantas vendas dá para perder (ou é preciso ganhar) para render o mesmo de hoje, e quanto a casa lotou nas noites em que cobrou perto daquele preço.
// Só lógica: a tela é components/ticketeria/ReguaDePreco.tsx; os números vêm de precificacao-servidor.ts. Testes: tests/ticketeria-regua-de-preco.test.ts.

import { precoParaMostrar, situacaoDoLote } from "@/lib/ticketeria/catalogo";
import type { LinhaDoQuadro, NoiteDaCasa } from "@/lib/ticketeria/precificacao";
import { lotesDaSessao, precoProprio, type CatalogoDoToque, type MudancaDePreco, type SessaoTocavel } from "@/lib/ticketeria/toque-nas-sessoes";

/** Uma sessão que já vendeu isto tem a sua própria parte de meias e cortesias; com menos, vale a das outras noites do setor. */
export const MIN_VENDAS_DA_MEDIA = 10;
/** "Perto desse preço": até 10% para cada lado. */
const PERTO = 0.1;

/** De quanto em quanto a régua anda: R$ 0,50 até R$ 10, R$ 1 até R$ 200, R$ 5 daí em diante. */
export const passoDaRegua = (centavos: number) => (centavos < 1000 ? 50 : centavos < 20_000 ? 100 : 500);
/** Da metade ao dobro do preço de hoje, em passos inteiros; estica se a pessoa escreveu um valor fora disso. */
export function limitesDaRegua(de: number, valor: number = de): { min: number; max: number; passo: number } {
  const passo = passoDaRegua(de);
  return { min: Math.max(passo, Math.floor(Math.min(de / 2, valor) / passo) * passo), max: Math.ceil(Math.max(de * 2, valor) / passo) * passo, passo };
}

export type SetorDaRegua = { nome: string; ids: string[] };
export type AlvoDaRegua = {
  /** Os setores com ingresso pago nas sessões tocadas, juntos pelo nome (o "Balcão" de duas salas é um só). */ setores: SetorDaRegua[];
  /** O menor preço que vale hoje no que foi escolhido: é ele que a régua mostra. */ de: number;
  /** Os preços que valem hoje, sem repetir: com mais de um, a régua move todos na mesma proporção. */ precos: number[];
  /** Há lote seguinte com outro preço, que anda junto. */ proximos: number[];
};

/** O que a régua move nas sessões tocadas, num setor ou em todos (`setor` null). Null se não há ingresso pago à venda. */
export function alvoDaRegua(tocadas: readonly SessaoTocavel[], c: CatalogoDoToque, setor: string | null, agora: number): AlvoDaRegua | null {
  const setorDoIngresso = new Map(c.ingressos.map(i => [i.id, i.setor_id])), nomes = new Map(c.setores.map(s => [s.id, s.nome]));
  const setores = new Map<string, Set<string>>(), valem = new Set<number>(), depois = new Set<number>();
  for (const s of tocadas) {
    const vistos = new Set<string>();
    for (const l of lotesDaSessao(s, c, agora)) {
      const id = setorDoIngresso.get(l.ingresso_id)!, nome = nomes.get(id) ?? "Setor";
      setores.set(nome, (setores.get(nome) ?? new Set()).add(id));
      if (setor !== null && nome !== setor) continue;
      (vistos.has(l.ingresso_id) ? depois : valem).add(precoProprio(c, s.id, l.id) ?? l.preco_centavos);
      vistos.add(l.ingresso_id);
    }
  }
  if (!valem.size) return null;
  const precos = [...valem].sort((a, b) => a - b);
  return { setores: [...setores].map(([nome, ids]) => ({ nome, ids: [...ids] })), de: precos[0], precos, proximos: [...depois].filter(p => !valem.has(p)).sort((a, b) => a - b) };
}

/** O preço que acompanha a régua: o igual ao de hoje vai exatamente para o escolhido; os outros, na mesma proporção, em valores redondos. */
export function precoNaProporcao(centavos: number, de: number, para: number): number {
  if (centavos === de) return para;
  if (de === para) return centavos;
  const passo = passoDaRegua(centavos);
  return Math.max(passo, Math.round((centavos * para) / de / passo) * passo);
}
export function mudancasDaRegua(tocadas: readonly SessaoTocavel[], c: CatalogoDoToque, setor: string | null, de: number, para: number, agora: number): MudancaDePreco[] {
  const setorDoIngresso = new Map(c.ingressos.map(i => [i.id, i.setor_id])), nomes = new Map(c.setores.map(s => [s.id, s.nome]));
  return tocadas.flatMap(s => lotesDaSessao(s, c, agora).filter(l => setor === null || nomes.get(setorDoIngresso.get(l.ingresso_id)!) === setor).map(l => {
    const antes = precoProprio(c, s.id, l.id), vale = antes ?? l.preco_centavos;
    return { sessao: s.id, lote: l.id, antes, de: vale, para: precoNaProporcao(vale, de, para) };
  })).filter(m => m.para !== m.de);
}
/** "R$ 80,00 vira R$ 96,00", para os preços que andam junto. */
export const quemAndaJunto = (precos: readonly number[], de: number, para: number) => precos.map(p => `${precoParaMostrar(p)} vira ${precoParaMostrar(precoNaProporcao(p, de, para))}`).join(", ");

export type ParteDaLeitura = Pick<LinhaDoQuadro, "sessaoId" | "lugares" | "vendidos" | "faixaBaixo" | "faixaAlto" | "previsaoPorcento" | "arrecadadoCentavos" | "rendePorIngressoCentavos">;
export type LeituraDaRegua = {
  /** Sessões na conta e as que ficaram de fora por ainda não terem previsão. */ comPrevisao: number; semPrevisao: number;
  vendidos: number; lugares: number; /** Quantos ingressos ao todo, na faixa e no meio dela. */ baixo: number; alto: number; previsto: number;
  /** Quanto fecha, com o que já entrou, se vender o previsto: no preço da régua e no de hoje. */ fecha: { baixo: number; alto: number }; hoje: { baixo: number; alto: number };
  /** Quantos ingressos ao todo rendem, no preço da régua, o mesmo que o previsto rende hoje. */ empata: number; /** Nem cheia rende o mesmo. */ naoCabe: boolean;
};
const daSessao = (p: ParteDaLeitura) => p.faixaBaixo !== null && p.faixaAlto !== null && p.previsaoPorcento !== null && p.rendePorIngressoCentavos !== null && p.lugares > 0;

/** A conta do preço `para` no lugar de `de`. Null quando nenhuma das sessões tem previsão. */
export function lerRegua(partes: readonly ParteDaLeitura[], de: number, para: number): LeituraDaRegua | null {
  const boas = partes.filter(daSessao);
  if (!boas.length || de <= 0) return null;
  const k = para / de, soma = (f: (p: ParteDaLeitura) => number) => boas.reduce((n, p) => n + f(p), 0);
  // O que já foi vendido não volta atrás: a previsão nunca fica abaixo disso, nem acima dos lugares.
  const dentro = (p: ParteDaLeitura, n: number) => Math.min(Math.max(p.lugares, p.vendidos), Math.max(p.vendidos, Math.round(n)));
  const baixoDe = (p: ParteDaLeitura) => dentro(p, p.faixaBaixo!), altoDe = (p: ParteDaLeitura) => dentro(p, p.faixaAlto!), meioDe = (p: ParteDaLeitura) => dentro(p, (p.previsaoPorcento! * p.lugares) / 100);
  const fecha = (de: (p: ParteDaLeitura) => number, x: number) => Math.round(soma(p => p.arrecadadoCentavos + (de(p) - p.vendidos) * p.rendePorIngressoCentavos! * x));
  const vendidos = soma(p => p.vendidos), lugares = soma(p => p.lugares), previsto = soma(meioDe), faltam = previsto - vendidos, precisa = Math.ceil(faltam / k - 1e-9);
  const comPrevisao = new Set(boas.map(p => p.sessaoId)), todas = new Set(partes.map(p => p.sessaoId));
  return {
    comPrevisao: comPrevisao.size, semPrevisao: todas.size - comPrevisao.size, vendidos, lugares, baixo: soma(baixoDe), alto: soma(altoDe), previsto,
    fecha: { baixo: fecha(baixoDe, k), alto: fecha(altoDe, k) }, hoje: { baixo: fecha(baixoDe, 1), alto: fecha(altoDe, 1) },
    empata: vendidos + precisa, naoCabe: vendidos + precisa > Math.max(lugares, vendidos),
  };
}

/** Com todos os lugares vendidos a preço cheio: o teto, que se sabe mesmo sem previsão. Null sem os números. */
export function casaCheia(partes: readonly Pick<LinhaDoQuadro, "lugares" | "vendidos" | "arrecadadoCentavos" | "precoVigenteCentavos">[], de: number, para: number): number | null {
  if (!partes.length || de <= 0 || partes.some(p => p.precoVigenteCentavos === null)) return null;
  return Math.round(partes.reduce((n, p) => n + p.arrecadadoCentavos + Math.max(0, p.lugares - p.vendidos) * p.precoVigenteCentavos! * (para / de), 0));
}

/** Reais inteiros: é previsão, centavo aqui seria falsa precisão. */
export const reaisInteiros = (centavos: number) => `R$\u00a0${Math.round(centavos / 100).toLocaleString("pt-BR")}`;
const vendas = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "venda" : "vendas"}`;
/** Quando o preço novo compensa. Null no preço de hoje, ou quando a previsão já não espera mais venda. */
export function quandoCompensa(l: LeituraDaRegua, de: number, para: number): string | null {
  const devemVir = l.previsto - l.vendidos;
  if (de === para || devemVir <= 0) return null;
  if (para > de) {
    const folga = l.previsto - l.empata;
    return folga > 0 ? `Compensa se você perder até ${folga.toLocaleString("pt-BR")} das ${vendas(devemVir)} que ainda devem vir` : "Só compensa se você não perder nenhuma venda";
  }
  return l.naoCabe ? "Nem com a casa cheia rende o que deve render hoje" : `Só compensa se vender ${(l.empata - l.previsto).toLocaleString("pt-BR")} a mais que o previsto`;
}

/** As noites da casa com preço perto do escolhido. */
export const noitesPerto = (noites: readonly NoiteDaCasa[], preco: number) => noites.filter(n => Math.abs(n.precoCentavos - preco) <= preco * PERTO);
export const lotacaoDaNoite = (n: NoiteDaCasa) => (n.lugares > 0 ? Math.min(100, Math.round((n.vendidos / n.lugares) * 100)) : 0);
/** "Perto desse preço, 3 sessões suas venderam de 62% a 91% dos lugares". Null sem noite perto. */
export function oQueACasaJaViu(noites: readonly NoiteDaCasa[], preco: number): string | null {
  const l = noitesPerto(noites, preco).map(lotacaoDaNoite);
  if (!l.length) return null;
  const menor = Math.min(...l), maior = Math.max(...l);
  if (l.length === 1) return `Perto desse preço, uma sessão sua vendeu ${maior}% dos lugares`;
  return `Perto desse preço, ${l.length} sessões suas venderam ${menor === maior ? `${maior}%` : `de ${menor}% a ${maior}%`} dos lugares`;
}

/** As linhas do quadro que dependem do preço de um lote: o setor dele, nas sessões sem preço próprio. Vazio se o lote não é o que está à venda. */
export function partesDoLote(lote: { id: string; ingresso_id: string; vendas_inicio: string | null; vendas_fim: string | null; ordem: number }, c: CatalogoDoToque, linhas: readonly LinhaDoQuadro[], agora: number): LinhaDoQuadro[] {
  const ingresso = c.ingressos.find(i => i.id === lote.ingresso_id);
  const daVez = c.lotes.filter(l => l.ingresso_id === lote.ingresso_id && situacaoDoLote(l, agora) !== "encerrado").sort((a, b) => a.ordem - b.ordem)[0];
  // Com dois ingressos pagos no setor não se sabe quanto da venda é de cada um: a conta seria do setor inteiro, não deste preço.
  const outros = c.ingressos.filter(i => i.setor_id === ingresso?.setor_id && !i.arquivado && !i.meia_de && c.lotes.some(l => l.ingresso_id === i.id && l.preco_centavos > 0)).length;
  if (!ingresso || daVez?.id !== lote.id || outros > 1) return [];
  return linhas.filter(l => l.setorId === ingresso.setor_id && !c.precos.some(p => p.lote_id === lote.id && p.sessao_id === l.sessaoId));
}

/** Quanto rende, em média, cada ingresso que sai: conta a meia pela metade e a cortesia como zero. Null com venda de menos. */
export function rendeCadaIngresso(itens: readonly { quantidade: number; centavos: number }[], minimo: number = MIN_VENDAS_DA_MEDIA): number | null {
  const n = itens.reduce((s, i) => s + i.quantidade, 0);
  return n >= minimo ? itens.reduce((s, i) => s + i.quantidade * i.centavos, 0) / n : null;
}
/** O preço cheio que a noite cobrou: o mais vendido entre as inteiras; só com meias, o dobro da mais vendida. Null sem ingresso pago. */
export function precoCheioDaNoite(itens: readonly { quantidade: number; centavos: number; meia: boolean }[]): number | null {
  const conta = (meia: boolean) => { const m = new Map<number, number>(); for (const i of itens) if (i.meia === meia && i.centavos > 0) m.set(i.centavos, (m.get(i.centavos) ?? 0) + i.quantidade); return [...m].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null; };
  const inteira = conta(false), meia = conta(true);
  return inteira ?? (meia !== null ? meia * 2 : null);
}

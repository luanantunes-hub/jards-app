// O preço de cada setor, do jeito que a pessoa vê e muda (Luan, 24/12/2026: "mais compreensível, mais simples, mais gostoso de usar"): um valor por setor, igual ao de um
// evento da casa ou trocado ali mesmo. Quem mostra é components/ticketeria/PrecosDosSetores.tsx; quem grava, components/ticketeria/por-ingressos.ts.

import { NOME_PADRAO, nomeDaMeia, nomeDoProximoLote, podeTerMeia, semPreco } from "@/lib/ticketeria/catalogo";
import type { IngressoPronto } from "@/lib/ticketeria/costume-da-casa";
import { reaisCurtos } from "@/lib/ticketeria/evento-na-lista";

type Setor = { id: string; nome: string; lugares: number };
/** O que a pessoa trocou: o preço de cada setor (0 é de graça) e a meia. */
export type AjusteDePreco = { precos: Readonly<Record<string, number>>; meia?: boolean };
export const SEM_AJUSTE: AjusteDePreco = { precos: {} };
/** O mesmo que o banco aceita: de graça, ou de R$ 0,50 a R$ 100 mil. */
export const precoAceito = (centavos: number) => centavos === 0 || (centavos >= 50 && centavos <= 10_000_000);

/** O ingresso que dá o preço do setor: o primeiro que se vende; sem nenhum, a entrada gratuita. A cortesia não é preço. */
const principal = (prontos: readonly IngressoPronto[], setor: string) => { const daqui = prontos.filter(p => p.setor_id === setor && p.categoria !== "cortesia"); return daqui.find(p => !semPreco(p.categoria)) ?? daqui[0] ?? null; };
const novo = (s: Setor, centavos: number): IngressoPronto => {
  const categoria = centavos ? "inteira" : "gratuito", nome = NOME_PADRAO[categoria];
  return { setor_id: s.id, nome, categoria, limite_por_pedido: 10, publico: true, meia: centavos ? nomeDaMeia(nome) : null, lotes: [{ de: "", nome: nomeDoProximoLote(0), preco_centavos: centavos, quantidade: s.lugares, vendas_inicio: null, vendas_fim: null }] };
};

/** Os ingressos com o que a pessoa trocou. O setor sem preço nenhum fica em `faltam`: nunca ganha um valor chutado. */
export function ajustarPrecos(setores: readonly Setor[], base: readonly IngressoPronto[], { precos, meia }: AjusteDePreco): { prontos: IngressoPronto[]; faltam: Setor[] } {
  const prontos = setores.flatMap((s): IngressoPronto[] => {
    const daqui = base.filter(p => p.setor_id === s.id), dono = principal(base, s.id), quer = precos[s.id];
    if (quer === undefined || (dono && dono.lotes[0].preco_centavos === quer)) return daqui;
    if (!quer || !dono || semPreco(dono.categoria)) return [novo(s, quer)];
    // Um preço dito vale para a venda toda: os lotes seguintes eram de outro preço.
    const { vendas_fim } = dono.lotes.at(-1)!, quantidade = Math.min(s.lugares, dono.lotes.reduce((n, l) => n + l.quantidade, 0));
    return daqui.map(p => (p === dono ? { ...p, lotes: [{ ...p.lotes[0], preco_centavos: quer, quantidade, vendas_fim }] } : p));
  });
  return {
    prontos: meia === undefined ? prontos : prontos.map(p => (podeTerMeia(p.categoria) && !semPreco(p.categoria) ? { ...p, meia: meia ? p.meia ?? nomeDaMeia(p.nome) : null } : p)),
    faltam: setores.filter(s => !prontos.some(p => p.setor_id === s.id)),
  };
}

export type LinhaDePreco = { id: string; nome: string; lugares: number; /** Null: ainda sem preço. */ preco: number | null; /** Os lotes seguintes. */ depois: number[] };
export const linhasDePreco = (setores: readonly Setor[], prontos: readonly IngressoPronto[]): LinhaDePreco[] => setores.map(s => { const lotes = principal(prontos, s.id)?.lotes ?? []; return { id: s.id, nome: s.nome, lugares: s.lugares, preco: lotes[0]?.preco_centavos ?? null, depois: lotes.slice(1).map(l => l.preco_centavos) }; });
/** Todos os setores custam o mesmo (ou nenhum tem preço ainda): cabe numa linha só. */
export const mesmoPreco = (linhas: readonly LinhaDePreco[]) => linhas.length > 1 && new Set(linhas.map(l => `${l.preco}|${l.depois.join()}`)).size === 1;

export const textoDoValor = (centavos: number) => (centavos ? reaisCurtos(centavos) : "Grátis");
/** "R$ 60 a R$ 90": o resumo que cabe num botão. */
export function faixaDePreco(prontos: readonly IngressoPronto[]): string {
  const p = prontos.filter(x => x.categoria !== "cortesia").map(x => x.lotes[0].preco_centavos), menor = Math.min(...p), maior = Math.max(...p);
  return !p.length ? "" : menor === maior ? textoDoValor(menor) : `${textoDoValor(menor)} a ${textoDoValor(maior)}`;
}

/** O próximo valor redondo no mais e menos: de 5 em 5 até R$ 100, de 10 em 10 até R$ 500, de 50 em 50 daí para cima. Abaixo de R$ 5, de graça. */
export function passoDoPreco(centavos: number | null, para: 1 | -1): number {
  if (centavos === null) return para > 0 ? 1000 : 0;
  const ref = para > 0 ? centavos : centavos - 1, passo = ref < 10_000 ? 500 : ref < 50_000 ? 1000 : 5000;
  return Math.min(10_000_000, Math.max(0, para > 0 ? (Math.floor(centavos / passo) + 1) * passo : (Math.ceil(centavos / passo) - 1) * passo));
}

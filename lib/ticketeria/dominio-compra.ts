// A compra do domínio .com pelo Jards (17/12/2026): as regras sem rede nem banco, para a tela e para o servidor.
//
// O produtor paga ao Jards pela Stripe (R$ 67 por ano, no cartão da assinatura) e o Jards compra o .com na Vercel, no cartão
// do Jards. A renovação é anual: o Jards cobra o produtor um mês antes de o domínio vencer e só então renova. O .com.br não é
// vendido aqui (a Vercel não vende e os revendedores registram no nome de um procurador): quem tem domínio próprio liga pelo
// DNS, como antes.

import type { SituacaoDaCompraDeDominio } from "@/lib/ticketeria/estados";

/** O que o produtor paga por ano pelo .com, em centavos (o preço da Vercel, sem margem, a R$ 5,67 por dólar em 17/12/2026). */
export const PRECO_DO_COM_CENTAVOS = 6700;

/** O teto do preço da Vercel, em dólar, para o Jards comprar: acima disso é domínio "premium" (revendido), e a busca não oferece. */
export const PRECO_MAXIMO_NA_VERCEL_USD = 12.5;

/** Quantos dias antes do vencimento o Jards cobra a renovação, e até quantos dias antes ainda tenta. */
export const DIAS_ANTES_DE_COBRAR_A_RENOVACAO = 30;
export const DIAS_ANTES_DE_DESISTIR_DA_RENOVACAO = 5;

/** Quantos endereços a busca mostra, no máximo. */
export const MAXIMO_DE_SUGESTOES = 5;

export const precoEmReais = (centavos: number) => `R$ ${(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: centavos % 100 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;

/**
 * O nome que a pessoa digitou, pronto para virar `nome.com`: sem acento, sem espaço, sem "www." nem final (.com, .com.br),
 * só letras, números e hífen no meio. Vazio ou curto demais (menos de 2 letras) dá null.
 */
export function nomeDoEndereco(texto: string): string | null {
  let nome = texto.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  nome = nome.replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  nome = nome.replace(/\.(com\.br|com|net\.br|art\.br|org\.br|br|net|org|art|show|live|events)$/, "");
  nome = nome.replace(/&/g, "e").replace(/[\s_.]+/g, "-").replace(/[^a-z0-9-]/g, "").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "");
  if (nome.length < 2) return null;
  return nome.slice(0, 63).replace(/-+$/, "");
}

/** Os endereços .com que a busca confere para um nome: o próprio e variações comuns de casa de espetáculo, sem repetir. */
export function enderecosParaBuscar(nome: string): string[] {
  const sem = nome.replace(/-/g, "");
  const candidatos = [nome, sem, `${sem}oficial`, `${sem}ingressos`, `teatro${sem}`, `${sem}online`, `${sem}cultural`, `casa${sem}`];
  return [...new Set(candidatos)].filter(c => c.length >= 2 && c.length <= 63).map(c => `${c}.com`);
}

/** O domínio é um .com que o Jards vende? (a mesma regra do banco: minúsculo, letras, números e hífen no meio). */
export function ehComVendavel(dominio: string): boolean {
  return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.com$/.test(dominio);
}

/** O preço da Vercel (número ou texto) em dólar; null quando não dá para ler. */
export function precoDaVercel(valor: unknown): number | null {
  const numero = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
  return Number.isFinite(numero) && numero > 0 ? numero : null;
}

/** O preço é o do .com comum (não premium)? Compra e renovação abaixo do teto. */
export function precoComum(compra: number | null, renovacao: number | null): boolean {
  return compra !== null && renovacao !== null && compra <= PRECO_MAXIMO_NA_VERCEL_USD && renovacao <= PRECO_MAXIMO_NA_VERCEL_USD;
}

export type ResultadoDaBusca = { dominio: string; livre: boolean };

/** A lista da busca: o nome pedido primeiro (livre ou não, para a pessoa saber), depois as variações livres, até o máximo. */
export function listaDaBusca(nome: string, resultados: ResultadoDaBusca[]): ResultadoDaBusca[] {
  const pedido = `${nome}.com`;
  const primeiro = resultados.find(r => r.dominio === pedido) ?? { dominio: pedido, livre: false };
  const livres = resultados.filter(r => r.dominio !== pedido && r.livre);
  return [primeiro, ...livres].slice(0, MAXIMO_DE_SUGESTOES);
}

/** A data de vencimento um ano depois (a Vercel compra por um ano). */
export function umAnoDepois(data: Date): Date {
  const d = new Date(data);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d;
}

const DIA = 86_400_000;

/** Dias inteiros que faltam até o vencimento (negativo quando já venceu). */
export function diasAte(expiraEm: string | Date, agora: Date = new Date()): number {
  return Math.floor((new Date(expiraEm).getTime() - agora.getTime()) / DIA);
}

export type Renovacao = { acao: "esperar" } | { acao: "cobrar" } | { acao: "desistir" };

/**
 * O que fazer com a renovação de uma compra ativa hoje: cobrar a partir de 30 dias antes (uma tentativa por dia), desistir a
 * 5 dias do vencimento se ainda não pagou (o domínio vence e o Jards não paga por ele), e esperar no resto.
 */
export function proximaRenovacao(compra: { renovar: boolean; expira_em: string | null; renovacao_tentada_em: string | null }, agora: Date = new Date()): Renovacao {
  if (!compra.renovar || !compra.expira_em) return { acao: "esperar" };
  const faltam = diasAte(compra.expira_em, agora);
  if (faltam > DIAS_ANTES_DE_COBRAR_A_RENOVACAO) return { acao: "esperar" };
  if (faltam < DIAS_ANTES_DE_DESISTIR_DA_RENOVACAO) return { acao: "desistir" };
  if (compra.renovacao_tentada_em && agora.getTime() - new Date(compra.renovacao_tentada_em).getTime() < DIA - 3_600_000) return { acao: "esperar" };
  return { acao: "cobrar" };
}

/** A data no jeito brasileiro (dd/mm/aaaa), em UTC, para não pular de dia por fuso. */
export function dataCurta(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

/** O que a tela mostra sobre a compra, em uma linha. */
export function rotuloDaCompra(compra: { situacao: SituacaoDaCompraDeDominio; expira_em: string | null; renovar: boolean; preco_centavos: number; renovacao_tentativas: number }): string {
  switch (compra.situacao) {
    case "cobrando": return "Esperando o pagamento";
    case "registrando": return "Comprando o domínio. Leva alguns minutos.";
    case "falhou": return "A compra não deu certo. O valor foi devolvido no cartão.";
    case "cancelado": return "O pagamento não foi concluído.";
    case "expirado": return "O domínio venceu e não foi renovado.";
    case "ativo": {
      if (!compra.expira_em) return "Comprado pelo Jards";
      if (!compra.renovar) return `Vence em ${dataCurta(compra.expira_em)} e não será renovado`;
      if (compra.renovacao_tentativas > 0) return `Não conseguimos cobrar a renovação. Confira o cartão em Meu plano até ${dataCurta(compra.expira_em)}.`;
      return `Renova em ${dataCurta(compra.expira_em)} por ${precoEmReais(compra.preco_centavos)}`;
    }
  }
}

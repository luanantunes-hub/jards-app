import "server-only";
import { configDaVercel, type ConfigDaVercel } from "@/lib/ticketeria/vercel-dominios";
import { precoDaVercel } from "@/lib/ticketeria/dominio-compra";

// A Vercel como registradora (compra do .com pelo Jards, 17/12/2026): disponibilidade, preço, compra, andamento do pedido,
// renovação e vencimento. Usa o mesmo VERCEL_API_TOKEN e VERCEL_TEAM_ID dos domínios do site; a Vercel cobra a compra no
// cartão do time do Jards. O contato do dono do registro é o do Jards (TICKETERIA_DOMINIO_CONTATO, JSON), porque o domínio
// fica na conta do Jards; se o produtor sair, o Jards transfere.

const API = "https://api.vercel.com";

export type ContatoDoRegistro = {
  firstName: string; lastName: string; email: string; phone: string; address1: string; city: string; state: string; zip: string; country: string; companyName?: string;
};

/** O contato do registro, lido de TICKETERIA_DOMINIO_CONTATO; null quando falta ou está incompleto. */
export function contatoDoRegistro(): ContatoDoRegistro | null {
  const texto = process.env.TICKETERIA_DOMINIO_CONTATO;
  if (!texto) return null;
  try {
    const c = JSON.parse(texto) as Partial<ContatoDoRegistro>;
    const obrigatorios = ["firstName", "lastName", "email", "phone", "address1", "city", "state", "zip", "country"] as const;
    if (obrigatorios.some(campo => typeof c[campo] !== "string" || c[campo].trim() === "")) return null;
    return c as ContatoDoRegistro;
  } catch {
    return null;
  }
}

/** A compra de domínio está ligada no servidor? (Vercel e contato do registro). */
export function compraConfigurada(): { vercel: ConfigDaVercel; contato: ContatoDoRegistro } | null {
  const vercel = configDaVercel();
  const contato = contatoDoRegistro();
  return vercel && contato ? { vercel, contato } : null;
}

type Resposta = { status: number; corpo: Record<string, unknown> };

async function chamar(config: ConfigDaVercel, metodo: "GET" | "POST" | "PATCH", caminho: string, corpo?: object): Promise<Resposta> {
  const url = new URL(`${API}${caminho}`);
  if (config.time) url.searchParams.set("teamId", config.time);
  const resposta = await fetch(url, {
    method: metodo,
    headers: { authorization: `Bearer ${config.token}`, ...(corpo ? { "content-type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const json: unknown = await resposta.json().catch(() => ({}));
  return { status: resposta.status, corpo: json && typeof json === "object" && !Array.isArray(json) ? (json as Record<string, unknown>) : {} };
}

const codigoDoErro = (r: Resposta) => String((r.corpo.code ?? (r.corpo.error as { code?: unknown } | undefined)?.code) ?? "");

export type OfertaDaVercel = { dominio: string; livre: boolean; compra: number | null; renovacao: number | null };

/** Disponibilidade e preço de vários domínios de uma vez (até 50). Lança erro quando a Vercel não responde. */
export async function ofertasDaVercel(config: ConfigDaVercel, dominios: string[]): Promise<OfertaDaVercel[]> {
  if (dominios.length === 0) return [];
  const [livres, precos] = await Promise.all([
    chamar(config, "POST", "/v1/registrar/domains/availability", { domains: dominios }),
    chamar(config, "POST", "/v1/registrar/domains/price", { domains: dominios, years: 1 }),
  ]);
  if (livres.status !== 200) throw new Error(`disponibilidade: ${livres.status} ${codigoDoErro(livres)}`);
  const disponivel = new Map(((livres.corpo.results as { domain: string; available: boolean }[] | undefined) ?? []).map(r => [r.domain, r.available === true]));
  const preco = new Map(((precos.status === 200 ? (precos.corpo.results as { domain: string; purchasePrice: unknown; renewalPrice: unknown }[] | undefined) : undefined) ?? [])
    .map(r => [r.domain, { compra: precoDaVercel(r.purchasePrice), renovacao: precoDaVercel(r.renewalPrice) }]));
  return dominios.map(dominio => ({ dominio, livre: disponivel.get(dominio) === true, compra: preco.get(dominio)?.compra ?? null, renovacao: preco.get(dominio)?.renovacao ?? null }));
}

/** Preço de um domínio só (compra e renovação), para conferir logo antes de comprar ou renovar. */
export async function precoNaVercel(config: ConfigDaVercel, dominio: string): Promise<{ compra: number | null; renovacao: number | null }> {
  const r = await chamar(config, "GET", `/v1/registrar/domains/${encodeURIComponent(dominio)}/price?years=1`);
  if (r.status !== 200) throw new Error(`preço: ${r.status} ${codigoDoErro(r)}`);
  return { compra: precoDaVercel(r.corpo.purchasePrice), renovacao: precoDaVercel(r.corpo.renewalPrice) };
}

export async function livreNaVercel(config: ConfigDaVercel, dominio: string): Promise<boolean> {
  const r = await chamar(config, "GET", `/v1/registrar/domains/${encodeURIComponent(dominio)}/availability`);
  if (r.status !== 200) throw new Error(`disponibilidade: ${r.status} ${codigoDoErro(r)}`);
  return r.corpo.available === true;
}

export type PedidoFeito = { ok: true; pedido: string } | { ok: false; erro: string; definitivo: boolean };

/** Compra o domínio por um ano, sem renovação automática (quem renova é o Jards, depois de cobrar o produtor). */
export async function comprarNaVercel(config: ConfigDaVercel, contato: ContatoDoRegistro, dominio: string, precoEsperado: number): Promise<PedidoFeito> {
  const r = await chamar(config, "POST", `/v1/registrar/domains/${encodeURIComponent(dominio)}/buy`, { autoRenew: false, years: 1, expectedPrice: precoEsperado, contactInformation: contato });
  if (r.status === 200 && typeof r.corpo.orderId === "string") return { ok: true, pedido: r.corpo.orderId };
  // 4xx é recusa da Vercel (domínio tomado, preço mudou, dado do contato): não adianta repetir. 5xx e 429 podem passar.
  return { ok: false, erro: `compra: ${r.status} ${codigoDoErro(r)}`.slice(0, 200), definitivo: r.status >= 400 && r.status < 500 && r.status !== 429 };
}

/** Renova por mais um ano. */
export async function renovarNaVercel(config: ConfigDaVercel, dominio: string, precoEsperado: number): Promise<PedidoFeito> {
  const r = await chamar(config, "POST", `/v1/registrar/domains/${encodeURIComponent(dominio)}/renew`, { years: 1, expectedPrice: precoEsperado });
  if (r.status === 200 && typeof r.corpo.orderId === "string") return { ok: true, pedido: r.corpo.orderId };
  return { ok: false, erro: `renovação: ${r.status} ${codigoDoErro(r)}`.slice(0, 200), definitivo: r.status >= 400 && r.status < 500 && r.status !== 429 };
}

export type AndamentoDoPedido = "pendente" | "concluido" | "falhou";

/** Em que pé está o pedido de compra ou renovação (a Vercel conclui em segundos ou minutos). */
export async function andamentoDoPedido(config: ConfigDaVercel, pedido: string): Promise<AndamentoDoPedido> {
  const r = await chamar(config, "GET", `/v1/registrar/orders/${encodeURIComponent(pedido)}`);
  if (r.status !== 200) return "pendente";
  const dominios = (r.corpo.domains as { status?: string }[] | undefined) ?? [];
  const situacoes = dominios.map(d => d.status ?? "pending");
  if (situacoes.length > 0 && situacoes.every(s => s === "completed")) return "concluido";
  if (situacoes.some(s => s === "failed" || s === "refunded" || s === "refund-failed")) return "falhou";
  return "pendente";
}

/** Quando o domínio vence, pela Vercel; null quando não dá para ler. */
export async function vencimentoNaVercel(config: ConfigDaVercel, dominio: string): Promise<string | null> {
  const r = await chamar(config, "GET", `/v5/domains/${encodeURIComponent(dominio)}`);
  const expira = (r.corpo.domain as { expiresAt?: unknown } | undefined)?.expiresAt;
  return r.status === 200 && typeof expira === "number" && expira > 0 ? new Date(expira).toISOString() : null;
}

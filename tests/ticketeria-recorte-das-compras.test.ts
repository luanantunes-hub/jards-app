import assert from "node:assert/strict";
import Module from "node:module";
import test from "node:test";
import { SEM_RECORTE, lerRecorteRecebido, type RecorteDosPedidos } from "../lib/ticketeria/chat-dos-pedidos";

// A busca de compras lê um banco de mentira (nenhum dado real). "server-only" só existe dentro do Next: aqui vira um módulo vazio.
const M = Module as unknown as { _load: (id: string, ...r: unknown[]) => unknown };
const original = M._load;
M._load = function (id: string, ...r: unknown[]) { return id === "server-only" ? {} : original.call(this, id, ...r); };

type Linha = Record<string, unknown>;
/** O bastante do cliente do Supabase para as consultas da busca; como o de verdade, nunca devolve mais de 1.000 linhas. */
function bancoDeMentira(tabelas: Record<string, Linha[]>) {
  const leituras: string[] = [];
  const from = (tabela: string) => {
    let linhas = [...(tabelas[tabela] ?? [])];
    leituras.push(tabela);
    const valor = (l: Linha, c: string) => l[c] as string;
    const instante = (v: string) => new Date(v).getTime();
    const q: Record<string, unknown> = {
      select: () => q, eq: (c: string, v: unknown) => { linhas = linhas.filter(l => l[c] === v); return q; }, in: (c: string, v: unknown[]) => { linhas = linhas.filter(l => v.includes(l[c])); return q; },
      gte: (c: string, v: string) => { linhas = linhas.filter(l => l[c] && instante(valor(l, c)) >= instante(v)); return q; }, lt: (c: string, v: string) => { linhas = linhas.filter(l => l[c] && instante(valor(l, c)) < instante(v)); return q; },
      order: (c: string, o?: { ascending?: boolean }) => { if (c === "created_at") linhas.sort((a, b) => (o?.ascending === false ? -1 : 1) * valor(a, c).localeCompare(valor(b, c))); return q; },
      range: (a: number, b: number) => { linhas = linhas.slice(a, b + 1); return q; }, limit: (n: number) => { linhas = linhas.slice(0, n); return q; },
      maybeSingle: async () => ({ data: linhas[0] ?? null, error: null }),
      then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: linhas.slice(0, 1000), error: null }).then(ok),
    };
    return q;
  };
  return { cliente: { from, schema: () => ({ from }) }, leituras };
}

const pedido = (n: number, x: Linha = {}): Linha => ({
  id: `p${n}`, loja_id: "minha", codigo: `COD${String(n).padStart(5, "0")}`, comprador_nome: `Pessoa ${n}`, comprador_email: `p${n}@example.com`, sessao_id: "s1", situacao: "pago", total_centavos: 1000, taxa_centavos: 25,
  produtor_centavos: 975, custo_meio_centavos: 0, custo_meio_real_centavos: 0, pago_em: "2026-12-10T15:00:00Z", created_at: new Date(Date.UTC(2026, 11, 1) - n * 1000).toISOString(), respostas: null, ...x,
});
const pedidos = [
  ...Array.from({ length: 2300 }, (_, i) => pedido(i + 10)),
  pedido(1, { comprador_nome: "Ana Júlia Souza", codigo: "ABCD2345", created_at: "2025-01-01T12:00:00Z", pago_em: "2025-01-01T12:00:00Z", total_centavos: 7000 }),
  // Comprada às 23h30 do dia 21, em Brasília (já 22 em Londres), e paga no dia 22.
  pedido(2, { comprador_nome: "Bia Rocha", sessao_id: "s2", created_at: "2026-12-22T02:30:00Z", pago_em: "2026-12-22T13:00:00Z", total_centavos: 5000 }),
  pedido(3, { comprador_nome: "Caio Dias", situacao: "cancelado" }),
  pedido(4, { loja_id: "outra", comprador_nome: "Ana de Outra Loja" }),
];
const tabelas = {
  ticketeria_pedidos: pedidos, ticketeria_itens_pedido: [], ticketeria_ingressos_emitidos: [{ id: "i1", pedido_id: "p1", codigo: "ABCDE23456", situacao: "valido", nome: "Inteira" }, { id: "i4", pedido_id: "p4", codigo: "ZZZZZ23456", situacao: "valido", nome: "Inteira" }],
  ticketeria_sessoes: [{ id: "s1", evento_id: "mac", local_id: "l", inicio: "2026-12-25T23:00:00Z" }, { id: "s2", evento_id: "ham", local_id: "l", inicio: "2026-12-26T23:00:00Z" }],
  ticketeria_eventos: [{ id: "mac", titulo: "Macbeth" }, { id: "ham", titulo: "Hamlet" }], ticketeria_locais: [{ id: "l", fuso: "America/Sao_Paulo" }],
};
async function buscar(r: Partial<RecorteDosPedidos>, pagina = 0) {
  const { comprasDoRecorte } = await import("../lib/ticketeria/vendas-servidor");
  return comprasDoRecorte(bancoDeMentira(tabelas).cliente as never, "minha", { ...SEM_RECORTE, ...r }, pagina);
}
const ids = (p: Awaited<ReturnType<typeof buscar>>) => p.compras.map(c => c.id);

test("acha a compra antiga, depois das primeiras 1.000, pelo nome sem acento, e-mail, código e código do ingresso", async () => {
  for (const busca of ["ana julia", "p1@example.com", "ABCD2345", "ABCDE23456"]) assert.deepEqual(ids(await buscar({ busca })), ["p1"], busca);
  assert.deepEqual((await buscar({ busca: "Zulmira" })).soma, { compras: 0, valor_centavos: 0, cortada: false });
});

test("nunca traz compra de outra loja, nem pelo código do ingresso dela", async () => {
  assert.deepEqual(ids(await buscar({ busca: "ZZZZZ23456" })), []);
  assert.deepEqual(ids(await buscar({ busca: "ana" })), ["p1"]);
});

test("a soma é do recorte inteiro, e as páginas não repetem compra", async () => {
  const primeira = await buscar({ evento: "mac", situacao: "pagas" }), segunda = await buscar({ evento: "mac", situacao: "pagas" }, 1);
  assert.equal(primeira.soma?.compras, 2301);
  assert.equal(primeira.soma?.valor_centavos, 2300 * 1000 + 7000);
  assert.ok(primeira.ha_mais && primeira.compras.length === 50 && segunda.compras.length === 50);
  assert.equal(new Set([...ids(primeira), ...ids(segunda)]).size, 100);
});

test("o dia é o de Brasília: o da compra, ou o do pagamento quando se pede as pagas", async () => {
  assert.deepEqual(ids(await buscar({ de: "2026-12-21", ate: "2026-12-21" })), ["p2"]);
  assert.deepEqual(ids(await buscar({ de: "2026-12-22", ate: "2026-12-22" })), []);
  assert.deepEqual(ids(await buscar({ situacao: "pagas", de: "2026-12-22", ate: "2026-12-22" })), ["p2"]);
  assert.deepEqual(ids(await buscar({ situacao: "canceladas" })), ["p3"]);
  assert.deepEqual(ids(await buscar({ sessao: "s2" })), ["p2"]);
});

test("o recorte que vem do navegador é conferido campo a campo", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.deepEqual(lerRecorteRecebido({ situacao: "pagas", evento: id }), { ...SEM_RECORTE, situacao: "pagas", evento: id });
  for (const ruim of [null, "x", {}, { situacao: "tudo" }, { situacao: "todas", evento: "mac" }, { situacao: "todas", de: "2026-02-31" }, { situacao: "todas", busca: "x".repeat(81) }, { situacao: "todas", busca: 3 }]) assert.equal(lerRecorteRecebido(ruim), null, JSON.stringify(ruim));
});

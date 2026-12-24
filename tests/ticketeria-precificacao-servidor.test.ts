import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

// O quadro lido do banco, com um banco inventado em memória: o que a régua de preço recebe (quanto já entrou, quanto rende cada ingresso, as noites passadas).
const pedir = createRequire(import.meta.url), M = pedir("node:module") as { _load: (id: string, ...r: unknown[]) => unknown }, original = M._load;
M._load = function (id: string, ...r: unknown[]) { return id === "server-only" ? {} : original.call(this, id, ...r); };
const { quadroDoEvento } = pedir("../lib/ticketeria/precificacao-servidor") as typeof import("@/lib/ticketeria/precificacao-servidor");

const AGORA = Date.parse("2026-12-24T12:00:00Z"), dia = (d: string) => `${d}T23:00:00.000Z`;
type Linha = Record<string, unknown>;
function banco(T: Record<string, Linha[]>) {
  const consulta = (linhas: Linha[]) => {
    const q = {
      select: () => q, order: () => q,
      eq: (k: string, v: unknown) => consulta(linhas.filter(l => l[k] === v)), in: (k: string, v: unknown[]) => consulta(linhas.filter(l => v.includes(l[k]))),
      range: (de: number, ate: number) => consulta(linhas.slice(de, ate + 1)),
      then: (ok: (r: { data: Linha[]; error: null }) => unknown) => Promise.resolve({ data: linhas, error: null }).then(ok),
    };
    return q;
  };
  return { from: (t: string) => consulta(T[t] ?? []) } as unknown as Parameters<typeof quadroDoEvento>[0];
}
/** Duas noites passadas que cobraram R$ 50 e R$ 60 e uma sessão por vir a R$ 60, com metade de meias em todas. */
function casa(vendaDeHoje: number) {
  const T: Record<string, Linha[]> = {
    ticketeria_eventos: [{ id: "ev", loja_id: "loja", titulo: "Macbeth" }, { id: "velho", loja_id: "loja", titulo: "Hamlet" }],
    ticketeria_sessoes: [["p1", "velho", "2026-10-10"], ["p2", "velho", "2026-10-17"], ["f1", "ev", "2027-01-08"]].map(([id, evento_id, d]) => ({ id, evento_id, local_id: "t", sala_id: "a", inicio: dia(d), cancelada_em: null })),
    ticketeria_locais: [{ id: "t", nome: "Teatro", fuso: "America/Sao_Paulo" }], ticketeria_setores: [{ id: "pl", nome: "Plateia", sala_id: "a", local_id: "t", lugares: 200, arquivado: false }],
    ticketeria_ingressos: ["ev", "velho"].flatMap(e => [{ id: `${e}-i`, evento_id: e, setor_id: "pl", categoria: "inteira", publico: true, arquivado: false, meia_de: null }, { id: `${e}-m`, evento_id: e, setor_id: "pl", categoria: "meia", publico: true, arquivado: false, meia_de: `${e}-i` }]),
    ticketeria_lotes: [{ id: "l", ingresso_id: "ev-i", ordem: 0, preco_centavos: 6000, espelho_de: null, vendas_inicio: null, vendas_fim: null }], ticketeria_precos_da_sessao: [], ticketeria_pedidos: [], ticketeria_pedido_itens: [],
  };
  let n = 0;
  const vender = (sessao: string, e: string, quando: string, quantos: number, preco: number) => {
    const id = `ped${++n}`;
    T.ticketeria_pedidos.push({ id, loja_id: "loja", sessao_id: sessao, pago_em: dia(quando), situacao: "pago", created_at: dia(quando) });
    T.ticketeria_pedido_itens.push({ pedido_id: id, ingresso_id: `${e}-i`, quantidade: quantos / 2, preco_centavos: preco }, { pedido_id: id, ingresso_id: `${e}-m`, quantidade: quantos / 2, preco_centavos: preco / 2 });
  };
  vender("p1", "velho", "2026-09-20", 60, 5000); vender("p1", "velho", "2026-10-08", 100, 5000);
  vender("p2", "velho", "2026-09-27", 50, 6000); vender("p2", "velho", "2026-10-15", 70, 6000);
  if (vendaDeHoje) vender("f1", "ev", "2026-12-20", vendaDeHoje, 4000);
  return banco(T);
}

test("a régua recebe quanto já entrou, quanto rende cada ingresso ao preço de hoje e as noites passadas com o preço cheio", async () => {
  const q = (await quadroDoEvento(casa(40), "loja", "ev", AGORA))!, [l] = q.linhas;
  assert.equal(q.linhas.length, 1);
  // 20 inteiras a R$ 40 e 20 meias a R$ 20: entrou R$ 1.200; hoje, a R$ 60 com metade de meias, cada uma rende R$ 45.
  assert.deepEqual([l.vendidos, l.arrecadadoCentavos, l.rendePorIngressoCentavos], [40, 120_000, 4500]);
  assert.ok(l.faixaBaixo !== null && l.faixaAlto !== null && l.previsaoPorcento !== null);
  assert.deepEqual(q.noites, [{ setorId: "pl", precoCentavos: 5000, vendidos: 160, lugares: 200 }, { setorId: "pl", precoCentavos: 6000, vendidos: 120, lugares: 200 }]);
});

test("com pouca venda na sessão, a parte de meias vem das noites passadas; sem nenhuma, não se inventa previsão", async () => {
  assert.equal((await quadroDoEvento(casa(4), "loja", "ev", AGORA))!.linhas[0].rendePorIngressoCentavos, 4500);
  const [l] = (await quadroDoEvento(casa(0), "loja", "ev", AGORA))!.linhas;
  assert.deepEqual([l.vendidos, l.arrecadadoCentavos, l.previsaoPorcento, l.rendePorIngressoCentavos], [0, 0, null, 4500]);
});

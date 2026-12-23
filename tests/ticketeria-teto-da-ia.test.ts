import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PLANOS, REAIS_POR_DOLAR, RESERVA_EM_DOLARES, custoEmReais, datasDoTeto, mesDoTeto, porcentagemUsada } from "../lib/ticketeria/teto-da-ia";
import { dadosDoContrato, moduloDaAssinatura } from "../supabase/functions/_shared/cobranca-modulo";

// O teto de IA do mês (Luan, 23/12/2026): ninguém gasta com IA mais do que paga; quem chega lá é convidado ao plano de R$ 160.

test("o teto de cada plano é o preço dele", () => {
  assert.deepEqual(PLANOS, { base: { preco: 92.8, teto: 92.8 }, mais: { preco: 160, teto: 160 } });
});

test("o custo soma texto lido, texto escrito, cache e buscas, em reais", () => {
  const uso = { input_tokens: 1_000_000, output_tokens: 100_000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, server_tool_use: { web_search_requests: 2 } };
  assert.equal(custoEmReais("claude-sonnet-5-6", uso, 1).toFixed(4), "3.0200", "US$ 2 + US$ 1 + 2 buscas de US$ 0,01");
  assert.equal(custoEmReais("claude-haiku-5-5", { input_tokens: 1_000_000, output_tokens: 1_000_000 }, 1).toFixed(4), "0.6000");
  assert.equal(custoEmReais("claude-sonnet-5-6", { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 1_000_000, cache_read_input_tokens: 1_000_000 }, 1).toFixed(4), "2.7000");
  assert.equal(custoEmReais("claude-haiku-5-5-20261001", { input_tokens: 1_000_000, output_tokens: 0 }, 1).toFixed(4), "0.1000", "o nome com data é o mesmo modelo");
  assert.ok(custoEmReais("claude-novo", { input_tokens: 1000, output_tokens: 1000 }) > custoEmReais("claude-sonnet-5-6", { input_tokens: 1000, output_tokens: 1000 }), "modelo desconhecido conta pelo mais caro");
});

test("a reserva cobre a resposta mais cara já medida e cabe no teto", () => {
  assert.ok(RESERVA_EM_DOLARES.conversa > 0.16);
  assert.ok(RESERVA_EM_DOLARES.conversa * REAIS_POR_DOLAR < PLANOS.base.teto / 10);
});

test("o mês é o de Brasília, e a volta é no dia 1º do seguinte", () => {
  assert.equal(mesDoTeto(new Date("2027-01-01T02:00:00Z")), "2026-12-01", "ainda é 31 de dezembro em Brasília");
  assert.equal(mesDoTeto(new Date("2027-01-01T03:00:00Z")), "2027-01-01");
  assert.deepEqual(datasDoTeto(new Date("2026-12-23T12:00:00Z")), { mes: "dezembro", volta: "1º de janeiro" });
  assert.deepEqual(datasDoTeto(new Date("2027-01-31T12:00:00Z")), { mes: "janeiro", volta: "1º de fevereiro" });
});

test("100% só quando acabou", () => {
  assert.equal(porcentagemUsada(0, 92.8), 0);
  assert.equal(porcentagemUsada(46.4, 92.8), 50);
  assert.equal(porcentagemUsada(92.7, 92.8), 99);
  assert.equal(porcentagemUsada(92.8, 92.8), 100);
});

test("toda chamada de IA da Ticketeria passa pelo teto", async () => {
  const arquivos = (await readdir("lib/ticketeria")).filter(f => f.endsWith(".ts"));
  const comIA: string[] = [];
  for (const f of arquivos) {
    const fonte = await readFile(`lib/ticketeria/${f}`, "utf8");
    const chamadas = [...fonte.matchAll(/messages\.(?:parse|stream|create)\(/g)].length;
    if (!chamadas) continue;
    comIA.push(f);
    for (const parte of ["await abrirGasto(", "gasto.somar(", "gasto.falhou(", "await gasto.fechar()"]) assert.equal(fonte.split(parte).length - 1, chamadas, `${f}: ${parte} em cada chamada`);
  }
  assert.ok(comIA.length >= 7, "as sete leituras conhecidas");
  for (const pasta of ["app/api/ticketeria", "components/ticketeria"]) {
    for (const f of (await readdir(pasta, { recursive: true })).filter(n => /\.tsx?$/.test(n))) assert.doesNotMatch(await readFile(`${pasta}/${f}`, "utf8"), /new Anthropic\(/, `${f} fala com a IA fora do teto`);
  }
});

test("o plano de R$ 160 continua sendo a assinatura da Ticketeria", () => {
  const precos = { modulo: "p_prestacao", vaga: "p_vaga", ticketeria: "p_base", ticketeriaMais: "p_mais" };
  const assinatura = { id: "sub", status: "active", customer: "cus", metadata: { organization_id: "8b0e7a52-1f7c-4a59-9a3d-2f6c1b0d4e11" }, items: { data: [{ id: "si", price: "p_mais", current_period_end: 1_800_000_000 }] } };
  assert.equal(moduloDaAssinatura(assinatura, precos), "ticketeria");
  const lido = dadosDoContrato(assinatura, precos);
  assert.ok(lido.ok && lido.dados.itemModuloId === "si" && lido.dados.modulo === "ticketeria");
});

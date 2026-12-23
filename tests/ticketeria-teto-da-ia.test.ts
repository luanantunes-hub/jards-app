import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PLANOS, REAIS_POR_DOLAR, RESERVA_EM_DOLARES, custoEmReais, limiteEmReais, mesDoTeto, porcentagemUsada, semanaDoTeto, situacaoDosLimites, type GastosDaCasa } from "../lib/ticketeria/teto-da-ia";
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

test("o mês e a semana são os de Brasília", () => {
  assert.equal(mesDoTeto(new Date("2027-01-01T02:00:00Z")), "2026-12-01", "ainda é 31 de dezembro em Brasília");
  assert.equal(mesDoTeto(new Date("2027-01-01T03:00:00Z")), "2027-01-01");
  assert.equal(semanaDoTeto(new Date("2026-12-23T12:00:00Z")), "2026-12-21", "quarta conta na semana da segunda");
  assert.equal(semanaDoTeto(new Date("2026-12-28T02:00:00Z")), "2026-12-21", "ainda é domingo em Brasília");
  assert.equal(semanaDoTeto(new Date("2026-12-28T03:00:00Z")), "2026-12-28");
});

const AGORA = new Date("2026-12-23T15:00:00Z"); // quarta, 12h em Brasília
const gastos = (janela: number, semana: number, mes: number, inicio = "2026-12-23T12:39:20Z"): GastosDaCasa => ({ mes, semana: { inicio: "2026-12-21", gasto: semana }, janela: { inicio, gasto: janela } });

test("a janela e a semana são folgadas e crescem com o plano", () => {
  assert.deepEqual((["janela", "semana", "mes"] as const).map(q => limiteEmReais("base", q)), [23.2, 46.4, 92.8]);
  assert.deepEqual((["janela", "semana", "mes"] as const).map(q => limiteEmReais("mais", q)), [40, 80, 160]);
  assert.ok(RESERVA_EM_DOLARES.conversa * REAIS_POR_DOLAR * 10 < limiteEmReais("base", "janela"), "cabem dez conversas ao mesmo tempo na janela");
});

test("diz qual limite acabou e quando volta", () => {
  const livre = situacaoDosLimites(gastos(5.8, 11.6, 23.2), "base", AGORA);
  assert.equal(livre.acabou, null);
  assert.deepEqual(livre.limites, [
    { qual: "janela", nome: "Janela de 6 horas", usado: 25, volta: "às 15h40" },
    { qual: "semana", nome: "Esta semana", usado: 25, volta: "na segunda, 28 de dezembro" },
    { qual: "mes", nome: "Dezembro", usado: 25, volta: "em 1º de janeiro" },
  ]);
  assert.equal(situacaoDosLimites(gastos(23.2, 30, 40), "base", AGORA).acabou, "janela");
  assert.equal(situacaoDosLimites(gastos(23.2, 46.4, 50), "base", AGORA).acabou, "semana", "com a janela e a semana no fim, vale a que demora mais");
  const mes = situacaoDosLimites(gastos(1, 20, 92), "base", AGORA);
  assert.equal(mes.acabou, "mes", "o que sobra não paga uma resposta");
  assert.equal(mes.limites[2].usado, 100);
  assert.equal(situacaoDosLimites(gastos(23.2, 46.4, 92.8), "mais", AGORA).acabou, null, "no plano de R$ 160 a IA volta na hora");
  assert.equal(situacaoDosLimites({ mes: 92, semana: { inicio: "2026-12-28", gasto: 46.4 }, janela: { inicio: null, gasto: 0 } }, "base", new Date("2026-12-30T15:00:00Z")).acabou, "semana", "o mês vira na sexta, a semana só na segunda");
});

test("janela vencida e semana passada contam do zero", () => {
  const r = situacaoDosLimites({ mes: 10, semana: { inicio: "2026-12-14", gasto: 46.4 }, janela: { inicio: "2026-12-23T08:00:00Z", gasto: 23.2 } }, "base", AGORA);
  assert.equal(r.acabou, null);
  assert.deepEqual(r.limites.slice(0, 2).map(l => [l.usado, l.volta]), [[0, ""], [0, "na segunda, 28 de dezembro"]]);
});

test("a hora da volta sai como se fala", () => {
  const volta = (inicio: string, agora: string) => situacaoDosLimites(gastos(1, 1, 1, inicio), "base", new Date(agora)).limites[0].volta;
  assert.equal(volta("2026-12-23T12:00:00Z", "2026-12-23T12:10:00Z"), "às 15h");
  assert.equal(volta("2026-12-23T22:05:00Z", "2026-12-23T23:00:00Z"), "amanhã à 1h05");
  assert.equal(volta("2026-12-24T00:00:00Z", "2026-12-24T01:00:00Z"), "amanhã às 3h");
  assert.equal(volta("2026-12-24T00:00:00Z", "2026-12-24T04:00:00Z"), "às 3h", "passou da meia-noite, já é hoje");
});

test("o plano de R$ 160 só é oferecido quando o mês acaba", async () => {
  const cartao = await readFile("components/ticketeria/TetoDaIA.tsx", "utf8");
  assert.match(cartao, /noMes = s\?\.acabou === "mes"/);
  assert.match(cartao, /\{noMes && s && organizacao && s\.plano === "base" && <SubirDePlano/);
  assert.match(await readFile("components/ticketeria/AssinaturaDaTicketeria.tsx", "utf8"), /plano\.acabou === "mes" && plano\.subir === "trocar"/);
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

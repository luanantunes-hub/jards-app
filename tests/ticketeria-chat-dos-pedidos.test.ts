import assert from "node:assert/strict";
import test from "node:test";
import { SEM_RECORTE, casaComABusca, daIADosPedidos, entenderNosPedidos, impedimentoDoReembolso, impedimentoDoReenvio, lerPeriodo, recorteEmTexto, sessoesDosPedidos, type AcaoNoPedido, type ContextoDosPedidos, type RecorteDosPedidos, type RespostaDaIADosPedidos } from "../lib/ticketeria/chat-dos-pedidos";

// Quarta-feira, 23/12/2026.
const hoje = "2026-12-23";
const base: ContextoDosPedidos = {
  eventos: [{ id: "mac", titulo: "Macbeth" }, { id: "ham", titulo: "Hamlet 2027" }, { id: "jm", titulo: "João e Maria" }],
  sessoes: sessoesDosPedidos([{ id: "s1", evento_id: "mac", quando: "Sexta-feira, 25/12/2026 às 20:00" }, { id: "s2", evento_id: "mac", quando: "Sábado, 26/12/2026 às 18:00" }, { id: "s3", evento_id: "ham", quando: "Sábado, 26/12/2026 às 21:00" }, { id: "s4", evento_id: "mac", quando: "Sexta-feira, 18/12/2026 às 20:00" }]),
  recorte: SEM_RECORTE, hoje, aberta: false, confirmando: false, espera: null,
};
const e = (frase: string, x: Partial<ContextoDosPedidos> = {}) => entenderNosPedidos(frase, { ...base, ...x });

test("achar uma compra pelo nome, e-mail ou código", () => {
  const casos: [string, string][] = [["a compra da Ana Souza", "ana souza"], ["Ana Souza", "ana souza"], ["cadê o pedido do João?", "joao"], ["abre o pedido ABCD2345", "ABCD2345"], ["procure ana.souza@gmail.com", "ana.souza@gmail.com"], ["acha o ingresso ABCDE23456", "ABCDE23456"], ["o reembolso da Ana já saiu?", "ana"], ["quero ver a compra do Zé Pedro", "ze pedro"]];
  for (const [frase, busca] of casos) { const r = e(frase); assert.ok(r?.tipo === "compra" && r.acao === "abrir" && r.busca === busca, `${frase}: ${JSON.stringify(r)}`); }
});

test("reenviar e reembolsar: de quem, ou da compra aberta; sem dizer de quem, pergunta e a próxima frase responde", () => {
  const casos: [string, AcaoNoPedido, string][] = [
    ["reenvie os ingressos da Ana Souza", "reenviar", "ana souza"], ["manda de novo o ingresso pra Ana", "reenviar", "ana"], ["a Ana não recebeu o ingresso", "reenviar", "ana"], ["reenvia ABCD2345", "reenviar", "ABCD2345"], ["enviar os ingressos novamente para ana@x.com", "reenviar", "ana@x.com"], ["reenvie todos os ingressos da Ana", "reenviar", "ana"],
    ["reembolse a Ana Souza", "reembolsar", "ana souza"], ["quero o reembolso do pedido ABCD2345", "reembolsar", "ABCD2345"], ["devolve o dinheiro do João", "reembolsar", "joao"], ["cancele a compra da Ana", "reembolsar", "ana"], ["estorna a ana@x.com", "reembolsar", "ana@x.com"],
  ];
  for (const [frase, acao, busca] of casos) { const r = e(frase); assert.ok(r?.tipo === "compra" && r.acao === acao && r.busca === busca && r.sobra === "", `${frase}: ${JSON.stringify(r)}`); }
  for (const [frase, acao] of [["reenvie os ingressos", "reenviar"], ["peça o reembolso", "reembolsar"], ["reembolsar", "reembolsar"], ["manda o e-mail de novo", "reenviar"]] as [string, AcaoNoPedido][]) {
    assert.deepEqual(e(frase, { aberta: true }), { tipo: "compra", acao, busca: null, onde: SEM_RECORTE, sobra: "" }, frase);
    assert.deepEqual(e(frase), { tipo: "qual", acao }, frase);
  }
  const resposta = e("Ana Souza", { espera: "reembolsar" });
  assert.ok(resposta?.tipo === "compra" && resposta.acao === "reembolsar");
  const noEvento = e("reembolse a Ana no Macbeth");
  assert.ok(noEvento?.tipo === "compra" && noEvento.busca === "ana" && noEvento.onde.evento === "mac");
});

test("o que não dá para fazer é dito: em lote, em parte, trocar o e-mail", () => {
  for (const frase of ["reembolse todo mundo do Macbeth", "reembolse todos", "reenvie para todos"]) { const r = e(frase); assert.ok(r?.tipo === "duvida" && /por vez/.test(r.pergunta), `${frase}: ${JSON.stringify(r)}`); }
  for (const [frase, parte] of [["reembolse metade da compra da Ana", /metade/], ["devolva R$ 20 para a Ana", /20/], ["reembolse só um ingresso da Ana", /um ingresso/], ["devolve 50% pra Ana", /50%/]] as [string, RegExp][]) { const r = e(frase); assert.ok(r?.tipo === "compra" && r.acao === "reembolsar" && r.busca === "ana" && parte.test(r.sobra), `${frase}: ${JSON.stringify(r)}`); }
  for (const frase of ["troque o e-mail da Ana para ana@x.com", "o e-mail da Ana está errado"]) assert.equal(e(frase)?.tipo, "duvida", frase);
  for (const frase of ["quero que o sistema me explique essa história toda direitinho", "", "exporte 300 planilhas"]) assert.equal(e(frase), null, frase);
});

test("palavras soltas não viram nome: a frase vai para a IA", () => {
  for (const frase of ["me diz como foi o faturamento do Macbeth na primeira quinzena de dezembro", "tem uma cliente reclamando que sumiu o bilhete, é a Beatriz Rocha", "quem comprou pro dia de Natal?", "compras feitas de noite"]) assert.equal(e(frase), null, frase);
  for (const [frase, busca] of [["a compra da Maria de Fátima dos Santos", "maria fatima santos"], ["compras do Conceição e Silva", "conceicao silva"], ["reenvie pra Ana-Clara D'Ávila", "ana-clara d'avila"]]) { const r = e(frase); assert.equal(r?.tipo === "compra" ? r.busca : r?.tipo === "recorte" ? r.recorte.busca : null, busca, frase); }
  for (const frase of ["muda o lugar da Ana Souza para a fileira B", "troque a sessão da Ana"]) { const r = e(frase); assert.ok(r?.tipo === "duvida" && /não mudam/.test(r.pergunta), frase); }
});

test("a confirmação: sim executa, não volta; outra frase não confirma nada", () => {
  for (const frase of ["sim", "ok", "pode", "pode mandar", "sim, pode enviar", "confirma", "reenviar"]) assert.equal(e(frase, { aberta: true, confirmando: true })?.tipo, "sim", frase);
  for (const frase of ["não", "volta", "cancela", "deixa", "esquece"]) assert.equal(e(frase, { aberta: true, confirmando: true })?.tipo, "nao", frase);
  for (const frase of ["Ana Souza", "reembolse a Bia", "compras de ontem", "sim senhor João"]) assert.notEqual(e(frase, { aberta: true, confirmando: true })?.tipo, "sim", frase);
  assert.notEqual(e("sim")?.tipo, "sim", "sem cartão pedindo confirmação, “sim” não faz nada");
});

test("recortar a lista: situação, evento, sessão, período e pessoa", () => {
  const casos: [string, Partial<RecorteDosPedidos>][] = [
    ["compras de ontem", { de: "2026-12-22", ate: "2026-12-22" }], ["só as pagas", { situacao: "pagas" }], ["quem não pagou", { situacao: "aguardando" }], ["pedidos cancelados", { situacao: "canceladas" }], ["compras do Macbeth", { evento: "mac" }], ["vendas do Hamlet", { evento: "ham" }],
    ["compras pagas do Macbeth esta semana", { situacao: "pagas", evento: "mac", de: "2026-12-21", ate: hoje }], ["quanto vendi ontem?", { situacao: "pagas", de: "2026-12-22", ate: "2026-12-22" }], ["quanto vendi do Macbeth", { situacao: "pagas", evento: "mac" }], ["pedidos dos últimos 7 dias", { de: "2026-12-17", ate: hoje }],
    ["compras de sexta", { de: "2026-12-18", ate: "2026-12-18" }], ["compras da sessão de sexta", { sessao: "s1" }], ["compras da sessão do dia 18", { sessao: "s4" }], ["pedidos da sessão de sábado do Macbeth", { evento: "mac", sessao: "s2" }], ["compras da Ana", { busca: "ana" }], ["pagas de 10/12 a 15/12", { situacao: "pagas", de: "2026-12-10", ate: "2026-12-15" }],
    ["compras do mês passado", { de: "2026-11-01", ate: "2026-11-30" }], ["vendas em novembro", { de: "2026-11-01", ate: "2026-11-30" }],
  ];
  for (const [frase, esperado] of casos) assert.deepEqual(e(frase), { tipo: "recorte", recorte: { ...SEM_RECORTE, ...esperado } }, frase);
  const atual = { ...SEM_RECORTE, evento: "mac" };
  assert.deepEqual(e("só as pagas", { recorte: atual }), { tipo: "recorte", recorte: { ...atual, situacao: "pagas" } }, "a situação recorta em cima do que está na tela");
  assert.deepEqual(e("mostre todas", { recorte: atual }), { tipo: "recorte", recorte: SEM_RECORTE });
  const duas = e("compras da sessão de sábado");
  assert.ok(duas?.tipo === "duvida" && duas.opcoes.length === 2);
  if (duas?.tipo === "duvida") assert.deepEqual(e(duas.opcoes[1].frase), { tipo: "recorte", recorte: { ...SEM_RECORTE, evento: "ham", sessao: "s3" } }, "a resposta pronta resolve");
  assert.equal(e("compras de 31/02")?.tipo, "duvida");
  assert.deepEqual(e("quanto vendi?"), { tipo: "secao", secao: "resumo" });
  assert.deepEqual(e("mostre os reembolsos"), { tipo: "secao", secao: "reembolsos" });
});

test("as datas são do passado, também na virada do ano", () => {
  const p = (t: string, h = hoje) => { const r = lerPeriodo(t, h); return r && "de" in r ? [r.de, r.ate] : r; };
  assert.deepEqual(p("dia 28"), ["2026-11-28", "2026-11-28"]);
  assert.deepEqual(p("28/12", "2027-01-03"), ["2026-12-28", "2026-12-28"]);
  assert.deepEqual(p("mes passado", "2027-01-03"), ["2026-12-01", "2026-12-31"]);
  assert.deepEqual(p("quarta passada"), ["2026-12-16", "2026-12-16"]);
  assert.deepEqual(p("semana passada"), ["2026-12-14", "2026-12-20"]);
  assert.deepEqual(p("fim de semana"), ["2026-12-19", "2026-12-20"]);
  assert.deepEqual(p("desde segunda"), ["2026-12-21", hoje]);
});

test("a busca acha pelo nome sem acento, pelo e-mail e pelo código, sem confundir gente", () => {
  const c = { codigo: "ABCD2345", comprador_nome: "Ana Júlia de Souza", comprador_email: "anaj@gmail.com" };
  for (const b of ["ana", "Julia", "ana sou", "ABCD2345", "abcd-2345", "anaj@gmail.com", "anaj", "José Ana".slice(5)]) assert.ok(casaComABusca(c, b), b);
  assert.ok(casaComABusca({ ...c, comprador_nome: "Ana-Clara D'Ávila" }, "ana-clara d'avila"));
  assert.ok(!casaComABusca(c, "--"), "só sinais não acham todo mundo");
  for (const b of ["mariana", "ana lima", "li", "ABCD2346", "bia@gmail.com"]) assert.ok(!casaComABusca(c, b), b);
});

test("a compra aberta: quando o reembolso e o reenvio não saem, diz por quê", () => {
  const i = { usado: false, cancelado: false };
  const c = { situacao: "pago", total_centavos: 12000, email: "a@x.com", ingressos: [i, i], reembolsoFalhou: null };
  assert.equal(impedimentoDoReembolso(c), null); assert.equal(impedimentoDoReenvio(c), null);
  assert.match(impedimentoDoReembolso({ ...c, ingressos: [i, { ...i, usado: true }] })!, /usado/);
  assert.match(impedimentoDoReembolso({ ...c, ingressos: [{ ...i, titular: "Bia" }] })!, /passado/);
  assert.match(impedimentoDoReenvio({ ...c, ingressos: [{ ...i, titular: "Bia" }] })!, /passados/);
  for (const situacao of ["cancelado", "aguardando_pagamento"]) { assert.ok(impedimentoDoReembolso({ ...c, situacao })); assert.ok(impedimentoDoReenvio({ ...c, situacao })); }
});

test("a resposta da IA só passa conferida; ação nenhuma sai sem confirmação", () => {
  const nada: RespostaDaIADosPedidos = { acao: "fora", busca: null, evento: null, sessao: null, situacao: "todas", de: null, ate: null, nao_da: null };
  assert.equal(daIADosPedidos(nada, base), null);
  assert.equal(daIADosPedidos({ ...nada, acao: "recorte", evento: "inventado", de: "2030-01-01" }, base), null);
  assert.deepEqual(daIADosPedidos({ ...nada, acao: "reembolsar" }, base), { tipo: "qual", acao: "reembolsar" });
  const r = daIADosPedidos({ ...nada, acao: "reembolsar", busca: "Ana", nao_da: "só metade" }, base);
  assert.deepEqual(r, { tipo: "compra", acao: "reembolsar", busca: "Ana", onde: { ...SEM_RECORTE, busca: "Ana" }, sobra: "só metade" });
});

test("a etiqueta do recorte", () => {
  assert.equal(recorteEmTexto({ ...SEM_RECORTE, situacao: "pagas", sessao: "s1" }, base), "Pagas · Macbeth · sessão 25/12 às 20:00");
  assert.equal(recorteEmTexto({ ...SEM_RECORTE, de: "2026-12-10", ate: "2026-12-15", busca: "ana" }, base), "10/12 a 15/12 · “ana”");
  assert.equal(recorteEmTexto(SEM_RECORTE, base), null);
});

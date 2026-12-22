import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { conferirPerguntaDigitada, conferirRespostas, idDaPergunta, lerPerguntas, lerRespostasBrutas, lerRespostasDoPedido, type Pergunta } from "../lib/ticketeria/perguntas";
import { ErroDaCompra, iniciarCompra, lerCorpoDaCompra, type PortasDaCompra } from "../lib/ticketeria/pagamento/compra";
import type { ProvedorDePagamento } from "../lib/ticketeria/pagamento/provedor";
import { VERSAO_DOS_TERMOS_DE_COMPRA } from "../lib/ticketeria/termos-de-compra";
import { TelaDados } from "../components/ticketeria/CompraView";
import { DetalheDaCompraSheet } from "../components/ticketeria/VendasView";

// As perguntas que produtores de verdade fazem na compra.
const CAMISETA: Pergunta = { id: "cam123", texto: "Qual o tamanho da sua camiseta?", tipo: "escolha", opcoes: ["P", "M", "G", "GG"], obrigatoria: true };
const RESTRICAO: Pergunta = { id: "res456", texto: "Você tem alguma restrição alimentar?", tipo: "texto", opcoes: [], obrigatoria: false };
const PRIMEIRA: Pergunta = { id: "pri789", texto: "É a sua primeira vez no festival?", tipo: "sim_nao", opcoes: [], obrigatoria: true };
const COMO_SOUBE: Pergunta = { id: "com000", texto: "Como você soube do evento?", tipo: "escolha", opcoes: ["Instagram", "Amigos", "Rádio", "Outro"], obrigatoria: false };
const TODAS = [CAMISETA, RESTRICAO, PRIMEIRA, COMO_SOUBE];

test("perguntas: a lista do banco só aceita perguntas inteiras, sem repetir, até 8", () => {
  assert.deepEqual(lerPerguntas(TODAS), TODAS);
  assert.deepEqual(lerPerguntas([{ ...CAMISETA, opcoes: ["P"] }]), [], "escolha com uma opção só não vale");
  assert.deepEqual(lerPerguntas([{ ...RESTRICAO, texto: "   " }]), []);
  assert.deepEqual(lerPerguntas([{ ...RESTRICAO, tipo: "data" }]), []);
  assert.deepEqual(lerPerguntas([CAMISETA, CAMISETA]), [CAMISETA]);
  assert.equal(lerPerguntas(Array.from({ length: 12 }, (_, i) => ({ ...RESTRICAO, id: `id${String(i).padStart(4, "0")}` }))).length, 8);
  assert.deepEqual(lerPerguntas(null), []);
  assert.deepEqual(lerPerguntas([{ ...COMO_SOUBE, opcoes: ["Instagram", "instagram ", "Amigos"] }])[0].opcoes, ["Instagram", "Amigos"], "opção repetida some");
});

test("perguntas: a folha do produtor explica o que falta", () => {
  assert.equal(conferirPerguntaDigitada({ texto: "", tipo: "texto", opcoes: [] }), "Escreva a pergunta.");
  assert.equal(conferirPerguntaDigitada({ texto: "Tamanho?", tipo: "escolha", opcoes: ["P", "p"] }), "Escreva pelo menos duas opções diferentes.");
  assert.equal(conferirPerguntaDigitada({ texto: "Tamanho?", tipo: "escolha", opcoes: ["P", "M"] }), null);
  assert.equal(conferirPerguntaDigitada({ texto: "Você vem de carro?", tipo: "sim_nao", opcoes: [] }), null);
});

test("perguntas: o id novo é curto e não repete", () => {
  const sorteios = [0.123456789, 0.123456789, 0.987654321];
  const id = idDaPergunta([{ ...RESTRICAO, id: (0.123456789).toString(36).slice(2, 10) }], () => sorteios.shift()!);
  assert.equal(id, (0.987654321).toString(36).slice(2, 10));
});

test("respostas: toda obrigatória respondida, escolha só entre as opções", () => {
  assert.deepEqual(conferirRespostas(TODAS, { cam123: "M", pri789: "Sim" }), { ok: true, respostas: [
    { id: "cam123", pergunta: "Qual o tamanho da sua camiseta?", resposta: "M" },
    { id: "pri789", pergunta: "É a sua primeira vez no festival?", resposta: "Sim" },
  ] });
  assert.deepEqual(conferirRespostas(TODAS, { pri789: "Sim" }), { ok: false, erro: "Responda: Qual o tamanho da sua camiseta?" });
  assert.deepEqual(conferirRespostas(TODAS, { cam123: "XG", pri789: "Sim" }), { ok: false, erro: "Escolha uma das opções em: Qual o tamanho da sua camiseta?" });
  assert.deepEqual(conferirRespostas(TODAS, { cam123: "G", pri789: "Talvez" }), { ok: false, erro: "Escolha uma das opções em: É a sua primeira vez no festival?" });
  const comTexto = conferirRespostas(TODAS, { cam123: "G", pri789: "Não", res456: "Sou vegetariana e alérgica a amendoim", com000: "Amigos", inventada: "x" });
  assert.ok(comTexto.ok);
  assert.deepEqual(comTexto.ok && comTexto.respostas.map(r => r.resposta), ["G", "Sou vegetariana e alérgica a amendoim", "Não", "Amigos"], "na ordem das perguntas, sem a que não existe");
  assert.deepEqual(conferirRespostas([], { qualquer: "x" }), { ok: true, respostas: [] }, "evento sem perguntas aceita qualquer compra");
});

test("respostas: o que o navegador manda é aparado e limitado", () => {
  assert.deepEqual(lerRespostasBrutas({ cam123: "  M ", res456: "a".repeat(400), "nao vale!": "x", pri789: 3 }), { cam123: "M", res456: "a".repeat(300) });
  assert.deepEqual(lerRespostasBrutas("texto"), {});
  assert.deepEqual(lerRespostasDoPedido([{ id: "cam123", pergunta: "Tamanho?", resposta: "M" }, { pergunta: "", resposta: "x" }]), [{ id: "cam123", pergunta: "Tamanho?", resposta: "M" }]);
});

test("a compra leva as respostas no corpo, e só quando há alguma", () => {
  const base = { sessao_id: "0d760000-0000-4000-8000-000000000081", itens: [{ ingresso_id: "0d760000-0000-4000-8000-000000000031", quantidade: 1 }], nome: "Rita Teste", email: "rita@teste.com", documento: "529.982.247-25", termos: VERSAO_DOS_TERMOS_DE_COMPRA };
  const com = lerCorpoDaCompra({ ...base, respostas: { cam123: "M" } });
  assert.ok(com.ok && com.corpo.respostas?.cam123 === "M");
  const sem = lerCorpoDaCompra({ ...base, respostas: {} });
  assert.ok(sem.ok && !("respostas" in sem.corpo));
});

function portasDeTeste(perguntas: Pergunta[]) {
  const chamadas = { reservas: 0, respostas: [] as unknown[] };
  const provedor: ProvedorDePagamento = {
    nome: "asaas",
    async criarCobranca(p) { return { ref: "pay_1", pix_copia_e_cola: "00020126-PIX", url: null, expira_em: p.expira_em }; },
    async estornar() { return { ok: true }; },
    lerAviso() { return { ok: false, motivo: "evento_irrelevante" }; },
  };
  const portas: PortasDaCompra = {
    async contaDaSessao() { return { chave: "chave-da-subconta-0123456789", aprovada: true }; },
    async reservar() { chamadas.reservas++; return { pedido_id: "0d760000-0000-4000-8000-0000000000e1", codigo: "ABCD2345", situacao: "aguardando_pagamento", reservado_ate: "2026-12-20T12:15:00.000Z", total_centavos: 5000, taxa_centavos: 125, produtor_centavos: 4875 }; },
    async registrarAceite() {},
    async definirMeio() {},
    async perguntasDaSessao() { return perguntas; },
    async registrarRespostas(_pedido, respostas) { chamadas.respostas.push(respostas); },
    provedor: () => provedor,
    carteiraDoJards: "carteira-do-jards",
  };
  return { portas, chamadas };
}

test("a compra sem a resposta obrigatória é recusada ANTES de reservar (nenhum lugar fica preso)", async () => {
  const { portas, chamadas } = portasDeTeste([CAMISETA]);
  const l = lerCorpoDaCompra({ sessao_id: "0d760000-0000-4000-8000-000000000081", itens: [{ ingresso_id: "0d760000-0000-4000-8000-000000000031", quantidade: 1 }], nome: "Rita Teste", email: "rita@teste.com", documento: "529.982.247-25", termos: VERSAO_DOS_TERMOS_DE_COMPRA });
  assert.ok(l.ok);
  await assert.rejects(iniciarCompra(l.corpo, portas), (e: unknown) => e instanceof ErroDaCompra && e.codigo === "respostas_faltando" && /camiseta/.test(e.mensagem));
  assert.equal(chamadas.reservas, 0);
});

test("a compra com as respostas reserva e grava as respostas no pedido", async () => {
  const { portas, chamadas } = portasDeTeste([CAMISETA, RESTRICAO]);
  const l = lerCorpoDaCompra({ sessao_id: "0d760000-0000-4000-8000-000000000081", itens: [{ ingresso_id: "0d760000-0000-4000-8000-000000000031", quantidade: 1 }], nome: "Rita Teste", email: "rita@teste.com", documento: "529.982.247-25", termos: VERSAO_DOS_TERMOS_DE_COMPRA, respostas: { cam123: "GG" } });
  assert.ok(l.ok);
  const r = await iniciarCompra(l.corpo, portas);
  assert.equal(r.situacao, "aguardando_pagamento");
  assert.deepEqual(chamadas.respostas, [[{ id: "cam123", pergunta: "Qual o tamanho da sua camiseta?", resposta: "GG" }]]);
});

test("a tela do comprador mostra as perguntas: escrita num campo, escolha em botões (nunca a lista do sistema)", () => {
  const html = renderToStaticMarkup(createElement(TelaDados, {
    site: { titulo: "Cia" }, evento: { titulo: "Hamlet", quando: "sáb., 29 nov. · 20h", local: "Teatro" }, resumo: { linhas: [], total_centavos: 0 },
    valores: { nome: "", email: "", documento: "" }, perguntas: [CAMISETA, RESTRICAO], respostas: { cam123: "M" },
  }));
  assert.match(html, /Qual o tamanho da sua camiseta\?/);
  assert.match(html, /role="radio" aria-checked="true"[^>]*>M</);
  assert.match(html, /Você tem alguma restrição alimentar\?<span[^>]*>\(opcional\)/);
  assert.doesNotMatch(html, /<select/);
});

test("o detalhe da compra em Vendas mostra as respostas", () => {
  const html = renderToStaticMarkup(createElement(DetalheDaCompraSheet, { onClose: () => {}, compra: {
    codigo: "ABCD2345", comprador: "Rita Teste", email: "rita@teste.com", evento: "Hamlet", quando: "Sáb., 29 nov. · 20h", situacao: "pago", pago_em: null,
    ingressos: [], total_centavos: 5000, taxa_centavos: 125, custo_do_pix_centavos: null, repasse_centavos: 4875, endereco_do_pedido: "/pedido/x",
    respostas: [{ pergunta: "Qual o tamanho da sua camiseta?", resposta: "GG" }],
  } }));
  assert.match(html, /Respostas/);
  assert.match(html, /Qual o tamanho da sua camiseta\?<\/dt><dd[^>]*>GG</);
});

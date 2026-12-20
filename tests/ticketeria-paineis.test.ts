import assert from "node:assert/strict";
import test from "node:test";
import { CATALOGO, acharLocal, painelPronto, validarBloco, validarReceita } from "../lib/ticketeria/paineis";
import { calcularPainel, destaqueDoPainel, type DadosDosPaineis, type PedidoDoPainel } from "../lib/ticketeria/paineis-calculo";

// 18/12/2026, 15:00 em Brasília (18:00 UTC), uma sexta.
const AGORA = Date.parse("2026-12-18T18:00:00.000Z");
const EVENTOS = [{ id: "e1", titulo: "Hamlet" }, { id: "e2", titulo: "A Gaivota" }];
const pedido = (id: string, o: Partial<PedidoDoPainel> & { quando: string }): PedidoDoPainel => ({
  id, codigo: `C${id}`.padEnd(8, "X"), comprador_nome: `Pessoa ${id}`, comprador_email: `${id}@exemplo.com`, sessao_id: "s1",
  situacao: "pago", total_centavos: 10000, pago_em: o.situacao && o.situacao !== "pago" ? null : o.quando, created_at: o.quando,
  meio: "pix", origem_canal: null, cupom_codigo: null, ...o,
});

function dados(): DadosDosPaineis {
  return {
    agora: AGORA,
    tituloDoEvento: { e1: "Hamlet", e2: "A Gaivota" },
    lugaresDaSala: { sala: 100 },
    sessoes: [
      { id: "s1", evento_id: "e1", sala_id: "sala", inicio: "2026-12-20T23:00:00.000Z", cancelada_em: null },
      { id: "s2", evento_id: "e2", sala_id: "sala", inicio: "2026-12-10T23:00:00.000Z", cancelada_em: null },
    ],
    pedidos: [
      pedido("a", { quando: "2026-12-18T13:00:00.000Z", total_centavos: 12000 }), // hoje, 10h
      pedido("b", { quando: "2026-12-18T16:30:00.000Z", total_centavos: 6000, meio: "cartao", origem_canal: "instagram" }), // hoje, 13h30
      pedido("c", { quando: "2026-12-17T14:00:00.000Z", total_centavos: 9000 }), // ontem, 11h
      pedido("d", { quando: "2026-12-17T20:00:00.000Z", total_centavos: 5000 }), // ontem, 17h (depois desta hora)
      pedido("e", { quando: "2026-12-18T17:00:00.000Z", situacao: "aguardando_pagamento" }),
      pedido("f", { quando: "2026-12-05T17:00:00.000Z", sessao_id: "s2", total_centavos: 20000, comprador_email: "A@exemplo.com" }),
      pedido("g", { quando: "2026-12-06T17:00:00.000Z", situacao: "cancelado", sessao_id: "s2" }),
    ],
    itens: [
      { pedido_id: "a", quantidade: 1, preco_centavos: 8000, categoria: "inteira" },
      { pedido_id: "a", quantidade: 1, preco_centavos: 4000, categoria: "meia" },
      { pedido_id: "b", quantidade: 1, preco_centavos: 6000, categoria: "meia" },
      { pedido_id: "c", quantidade: 2, preco_centavos: 4500, categoria: "inteira" },
      { pedido_id: "d", quantidade: 1, preco_centavos: 5000, categoria: "inteira" },
      { pedido_id: "e", quantidade: 1, preco_centavos: 10000, categoria: "inteira" },
      { pedido_id: "f", quantidade: 4, preco_centavos: 5000, categoria: "inteira" },
      { pedido_id: "g", quantidade: 1, preco_centavos: 10000, categoria: "inteira" },
    ],
  };
}

test("atalho local: nome de evento, raiz e período abrem o painel sem IA", () => {
  assert.deepEqual(acharLocal("Como está o Hamlet?", EVENTOS), { id: "evento", evento: "e1" });
  assert.deepEqual(acharLocal("pix parados", EVENTOS), { id: "pagamentos" });
  assert.deepEqual(acharLocal("Lotação das sessões", EVENTOS), { id: "sessoes" });
  assert.deepEqual(acharLocal("vendas da semana", EVENTOS), { id: "vendas", periodo: "7d" });
  assert.equal(acharLocal("vendas por canal no mês", EVENTOS), null, "recorte vai para a IA");
  assert.equal(acharLocal("qual sessão vende mais?", EVENTOS), null);
  assert.equal(acharLocal("bom dia", EVENTOS), null);
});

test("atalho local: só responde quando entende a frase inteira; o resto vai para a IA (nunca outra coisa no lugar da pergunta)", () => {
  // O erro de 18/12/2026: o nome do evento abria o painel geral, e o resto da pergunta era ignorado.
  for (const pergunta of [
    "Quanto falta para esgotar Hamlet", "quando o Hamlet esgota", "Hamlet está vendendo bem?",
    "põe a lotação no começo", "tira o gráfico de meia", "quanto vendi de Hamlet ontem", "o Hamlet vendeu mais que semana passada?",
    "previsão de vendas do Hamlet", "Hamlet precisa de divulgação?", "quem comprou Hamlet e não foi", "vendas em reais",
  ]) assert.equal(acharLocal(pergunta, EVENTOS), null, pergunta);
  // Evento junto de um assunto: o painel do assunto, só daquele evento.
  assert.deepEqual(acharLocal("lotação do Hamlet", EVENTOS), { id: "sessoes", evento: "e1" });
  assert.deepEqual(acharLocal("Hamlet vai esgotar?", EVENTOS), { id: "sessoes", evento: "e1" }, "o painel de lotação abre com os lugares que faltam vender no topo");
  assert.deepEqual(acharLocal("lugares do Hamlet", EVENTOS), { id: "sessoes", evento: "e1" });
  assert.deepEqual(acharLocal("Cancelamentos do Hamlet", EVENTOS), { id: "cancelamentos", evento: "e1" });
  assert.deepEqual(acharLocal("Hamlet", EVENTOS), { id: "evento", evento: "e1" });
  assert.deepEqual(acharLocal("mostra o Hamlet", EVENTOS), { id: "evento", evento: "e1" });
  assert.deepEqual(acharLocal("Hamlet hoje", EVENTOS), { id: "hoje", evento: "e1", periodo: "hoje" });
  assert.deepEqual(acharLocal("hoje", EVENTOS), { id: "hoje", periodo: "hoje" });
});

test("lugares que faltam vender: lugares das sessões por vir menos os pagos, contando as que não venderam nada; só cabe em número", () => {
  assert.equal(validarBloco({ tipo: "barras", medida: "lugares_livres", por: "evento" }), null);
  assert.equal(validarBloco({ tipo: "linha", medida: "lugares_livres" }), null);
  assert.equal(validarBloco({ tipo: "grafico", visual: "rosca", medida: "lugares_livres", por: "sessao" }), null);
  assert.deepEqual(validarBloco({ tipo: "grafico", visual: "numero", medida: "lugares_livres", filtros: [{ campo: "evento", valor: "Hamlet" }] }), { tipo: "numero", medida: "lugares_livres", comparar: false }, "o número montado pela IA vira o bloco que sabe contar os lugares");
  assert.deepEqual(validarBloco({ tipo: "numero", medida: "lugares_livres" }), { tipo: "numero", medida: "lugares_livres", comparar: true });
  const agora = Date.parse("2026-12-18T12:00:00Z");
  const d = {
    pedidos: [{ id: "p1", codigo: "A", situacao: "pago", total_centavos: 5000, comprador_nome: "Rita", comprador_email: "r@x.com", created_at: "2026-12-10T10:00:00Z", pago_em: "2026-12-10T10:00:00Z", meio: "pix", canal: null, sessao_id: "s1" }],
    itens: [{ pedido_id: "p1", quantidade: 30, preco_centavos: 5000, categoria: "inteira" }],
    sessoes: [
      { id: "s1", evento_id: "e1", sala_id: "sala", inicio: "2026-12-20T23:00:00Z", cancelada_em: null },
      { id: "s2", evento_id: "e1", sala_id: "sala", inicio: "2026-12-21T23:00:00Z", cancelada_em: null },
      { id: "s3", evento_id: "e1", sala_id: "sala", inicio: "2026-12-22T23:00:00Z", cancelada_em: "2026-12-01T00:00:00Z" },
      { id: "s4", evento_id: "e1", sala_id: "sala", inicio: "2026-12-01T23:00:00Z", cancelada_em: null },
      { id: "s5", evento_id: "e2", sala_id: "sala", inicio: "2026-12-20T23:00:00Z", cancelada_em: null },
    ],
    tituloDoEvento: { e1: "Hamlet", e2: "Macbeth" }, lugaresDaSala: { sala: 100 }, agora,
  } as unknown as Parameters<typeof calcularPainel>[0];
  const numero = (evento: string | null) => {
    const b = calcularPainel(d, { titulo: "T", periodo: "futuro", evento, blocos: [{ tipo: "numero", medida: "lugares_livres", comparar: false }] }).blocos[0];
    return b.tipo === "numero" ? b.valor : NaN;
  };
  assert.equal(numero("e1"), 170, "s1: 100 − 30; s2: 100 (sem venda); cancelada e passada não contam");
  assert.equal(numero(null), 270, "sem evento, todas as sessões por vir da loja");
});

test("receita: o que não está no vocabulário fica de fora", () => {
  const r = validarReceita({ titulo: "  Teste  ", periodo: "ontem", evento: "e9", blocos: [{ tipo: "numero", medida: "vendido" }, { tipo: "barras", medida: "vendido", por: "cidade" }, { tipo: "barras", medida: "ingressos", por: "canal", limite: 99 }, { tipo: "grafico" }] }, ["e1"]);
  assert.ok(r);
  assert.equal(r.titulo, "Teste");
  assert.equal(r.periodo, "30d");
  assert.equal(r.evento, null);
  assert.equal(r.blocos.length, 2);
  assert.deepEqual(r.blocos[1], { tipo: "barras", medida: "ingressos", por: "canal", limite: 24 });
  assert.equal(validarReceita({ blocos: [{ tipo: "linha" }] }), null);
  for (const p of CATALOGO) assert.deepEqual(validarReceita(p.receita, ["e1"]), p.receita, `painel pronto ${p.id} passa na própria validação`);
});

test("hoje: números pagos, comparação com ontem até esta hora e linha acumulada", () => {
  const p = calcularPainel(dados(), painelPronto("hoje")!.receita);
  const [vendido, ingressos, compras, aguardando, linha, lista] = p.blocos;
  assert.deepEqual(vendido, { tipo: "numero", rotulo: "Vendido", formato: "moeda", valor: 18000, anterior: 9000, sobre: "ontem até esta hora" });
  assert.equal(ingressos.tipo === "numero" && ingressos.valor, 3);
  assert.equal(compras.tipo === "numero" && compras.valor, 2);
  assert.equal(aguardando.tipo === "numero" && aguardando.valor, 1);
  assert.ok(linha.tipo === "linha");
  assert.equal(linha.valores.length, 16, "de 0h até 15h");
  assert.equal(linha.valores[9], 0);
  assert.equal(linha.valores[10], 12000);
  assert.equal(linha.valores[15], 18000);
  assert.equal(linha.anteriores?.[23], 14000, "ontem inteiro");
  assert.ok(lista.tipo === "pedidos");
  assert.deepEqual(lista.itens.map(i => i.codigo[1]), ["e", "b", "a"]);
});

test("barras: meia e inteira repartem o valor da compra pelo preço; pagamento e canal", () => {
  const d = dados();
  const p = calcularPainel(d, { titulo: "x", periodo: "30d", evento: null, blocos: [
    { tipo: "barras", medida: "vendido", por: "tipo_ingresso", limite: 8 },
    { tipo: "barras", medida: "pedidos", por: "pagamento", limite: 2 },
    { tipo: "barras", medida: "pedidos", por: "canal", limite: 8 },
  ] });
  const [tipo, pagamento, canal] = p.blocos;
  assert.ok(tipo.tipo === "barras" && pagamento.tipo === "barras" && canal.tipo === "barras");
  assert.deepEqual(tipo.itens, [{ rotulo: "Inteira", valor: 42000 }, { rotulo: "Meia", valor: 10000 }]);
  assert.deepEqual(pagamento.itens, [{ rotulo: "Pix", valor: 4 }, { rotulo: "Cartão", valor: 1 }]);
  assert.deepEqual(canal.itens, [{ rotulo: "Direto", valor: 4 }, { rotulo: "Instagram", valor: 1 }]);
});

test("evento escolhido filtra tudo; próximas sessões mostram a ocupação", () => {
  const p = calcularPainel(dados(), painelPronto("evento")!.receita, { evento: "e2" });
  assert.equal(p.titulo, "A Gaivota");
  const [vendido] = p.blocos;
  assert.equal(vendido.tipo === "numero" && vendido.valor, 20000);
  const s = calcularPainel(dados(), painelPronto("sessoes")!.receita).blocos.find(b => b.tipo === "sessoes")!;
  assert.ok(s.tipo === "sessoes");
  assert.deepEqual(s.itens, [{ id: "s1", evento: "Hamlet", inicio: "2026-12-20T23:00:00.000Z", vendidos: 6, lugares: 100 }]);
});

test("destaque do catálogo é o primeiro número do painel", () => {
  assert.deepEqual(destaqueDoPainel(dados(), painelPronto("cancelamentos")!.receita), { valor: 1, formato: "inteiro", rotulo: "Canceladas, 90 dias" });
  assert.equal(destaqueDoPainel(dados(), painelPronto("quando")!.receita), null);
});

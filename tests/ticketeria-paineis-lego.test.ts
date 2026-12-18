import assert from "node:assert/strict";
import test from "node:test";
import { faltaLocal, validarBloco, validarReceita, type Bloco } from "../lib/ticketeria/paineis";
import { calcularPainel, type DadosDosPaineis, type GraficoCalculado, type PedidoDoPainel } from "../lib/ticketeria/paineis-calculo";

// O Lego dos painéis (18/12/2026): o bloco montado (medida × separação × segunda separação × filtro × desenho), as medidas de
// lugares, porta e público, e o reconhecimento das perguntas sobre anúncio (que viram acompanhamento, não painel).

// 18/12/2026, 15:00 em Brasília (18:00 UTC), uma sexta.
const AGORA = Date.parse("2026-12-18T18:00:00.000Z");
const pedido = (id: string, o: Partial<PedidoDoPainel> & { quando: string }): PedidoDoPainel => ({
  id, codigo: `C${id}`.padEnd(8, "X"), comprador_nome: `Pessoa ${id}`, comprador_email: `${id}@exemplo.com`, sessao_id: "s1",
  situacao: "pago", total_centavos: 10000, pago_em: o.situacao && o.situacao !== "pago" ? null : o.quando, created_at: o.quando,
  meio: "pix", origem_canal: null, cupom_codigo: null, ...o,
});

function loja(): DadosDosPaineis {
  return {
    agora: AGORA,
    tituloDoEvento: { e1: "Hamlet", e2: "A Gaivota" },
    lugaresDaSala: { sala: 10 },
    sessoes: [
      { id: "s1", evento_id: "e1", sala_id: "sala", inicio: "2026-12-20T23:00:00.000Z", cancelada_em: null }, // por vir
      { id: "s2", evento_id: "e2", sala_id: "sala", inicio: "2026-12-10T23:00:00.000Z", cancelada_em: null }, // já foi
    ],
    pedidos: [
      pedido("a", { quando: "2026-12-16T13:00:00.000Z", total_centavos: 6000, origem_canal: "instagram" }),
      pedido("b", { quando: "2026-12-17T13:00:00.000Z", total_centavos: 4000, meio: "cartao", origem_canal: "instagram", comprador_email: "x@exemplo.com" }),
      pedido("c", { quando: "2026-12-08T13:00:00.000Z", total_centavos: 10000, sessao_id: "s2", comprador_email: "x@exemplo.com" }),
      pedido("d", { quando: "2026-12-09T13:00:00.000Z", total_centavos: 5000, sessao_id: "s2", origem_canal: "google" }),
      pedido("e", { quando: "2026-12-17T15:00:00.000Z", situacao: "aguardando_pagamento" }),
    ],
    itens: [
      { id: "ia", pedido_id: "a", quantidade: 2, preco_centavos: 3000, categoria: "inteira" },
      { id: "ib", pedido_id: "b", quantidade: 1, preco_centavos: 4000, categoria: "meia" },
      { id: "ic", pedido_id: "c", quantidade: 2, preco_centavos: 5000, categoria: "inteira" },
      { id: "id", pedido_id: "d", quantidade: 1, preco_centavos: 5000, categoria: "meia" },
      { id: "ie", pedido_id: "e", quantidade: 1, preco_centavos: 5000, categoria: "inteira" },
    ],
    entradas: { ic: 2 }, // os dois de "c" entraram; o de "d" não
  };
}

const bloco = (b: Partial<Extract<Bloco, { tipo: "grafico" }>>): Bloco => validarBloco({ tipo: "grafico", visual: "barras", medida: "vendido", por: null, serie: null, filtros: [], limite: 10, titulo: null, ...b })!;
const montar = (b: Bloco, periodo: "30d" | "tudo" = "30d") => calcularPainel(loja(), { titulo: "T", periodo, evento: null, blocos: [b] }).blocos[0] as GraficoCalculado;

test("a validação monta o bloco pelo desenho: o que não serve ao desenho sai, o que falta recusa", () => {
  assert.equal(validarBloco({ tipo: "grafico", visual: "barras", medida: "vendido" }), null, "barras sem por");
  assert.equal(validarBloco({ tipo: "grafico", visual: "calor", medida: "pedidos", por: "dia_da_semana" }), null, "calor sem a segunda separação");
  assert.equal(validarBloco({ tipo: "grafico", visual: "pizza", medida: "vendido", por: "canal" }), null, "desenho que não existe");
  const numero = validarBloco({ tipo: "grafico", visual: "numero", medida: "vendido", por: "canal", serie: "evento" });
  assert.deepEqual(numero && numero.tipo === "grafico" && [numero.por, numero.serie], [null, null], "número não separa");
  const linha = validarBloco({ tipo: "grafico", visual: "linha", medida: "vendido", por: "canal" });
  assert.deepEqual(linha && linha.tipo === "grafico" && [linha.por, linha.serie], ["dia", "canal"], "linha por canal anda no tempo, uma linha por canal");
  const filtros = validarBloco({ tipo: "grafico", visual: "barras", medida: "vendido", por: "evento", filtros: [{ campo: "canal", valor: "Instagram" }, { campo: "idade", valor: "30" }, { campo: "pagamento", valor: "" }] });
  assert.deepEqual(filtros && filtros.tipo === "grafico" && filtros.filtros, [{ campo: "canal", valor: "Instagram" }]);
  // Receita salva antes do Lego continua valendo, junto com os blocos novos.
  const receita = validarReceita({ titulo: "Misto", periodo: "30d", blocos: [{ tipo: "numero", medida: "vendido" }, { tipo: "grafico", visual: "rosca", medida: "ingressos", por: "canal" }] });
  assert.deepEqual(receita?.blocos.map(b => b.tipo), ["numero", "grafico"]);
});

test("barras separam, filtram e somam só o que foi pago", () => {
  const porCanal = montar(bloco({ por: "canal" }));
  assert.deepEqual(porCanal.categorias, ["Instagram", "Direto", "Google"]);
  assert.deepEqual(porCanal.series[0].valores, [10000, 10000, 5000]);
  assert.equal(porCanal.total, 25000);
  const soInstagram = montar(bloco({ por: "evento", filtros: [{ campo: "canal", valor: "instagram" }] }));
  assert.deepEqual([soInstagram.categorias, soInstagram.series[0].valores, soInstagram.filtros], [["Hamlet"], [10000], ["instagram"]]);
});

test("a linha anda dia a dia com os dias vazios, e a segunda separação vira uma linha por valor", () => {
  const linha = montar(bloco({ visual: "linha", medida: "pedidos", por: "dia", serie: "pagamento" }), "30d");
  assert.equal(linha.categorias.length, 31, "os 30 dias e o de hoje, mesmo sem compra");
  assert.equal(linha.categorias.at(-1), "18/12");
  assert.deepEqual(linha.series.map(s => s.rotulo), ["Pix", "Cartão"]);
  const dia17 = linha.categorias.indexOf("17/12");
  assert.deepEqual(linha.series.map(s => s.valores[dia17]), [0, 1]);
});

test("empilhadas e mapa de calor cruzam as duas separações; rosca de média vira barras", () => {
  const pilha = montar(bloco({ visual: "empilhadas", medida: "ingressos", por: "evento", serie: "tipo_ingresso" }));
  assert.deepEqual(pilha.categorias, ["Hamlet", "A Gaivota"]);
  assert.deepEqual(Object.fromEntries(pilha.series.map(s => [s.rotulo, s.valores])), { Inteira: [2, 2], Meia: [1, 1] });
  const calor = montar(bloco({ visual: "calor", medida: "pedidos", por: "dia_da_semana", serie: "hora" }));
  assert.equal(calor.categorias.length, 7, "a semana inteira");
  assert.equal(calor.series.length, 24, "as 24 horas");
  assert.equal(montar(bloco({ visual: "rosca", medida: "ticket_medio", por: "canal" })).visual, "barras");
  assert.equal(montar(bloco({ visual: "rosca", medida: "vendido", por: "canal", limite: 1 })).categorias.at(-1), "Outros", "na rosca o resto vira Outros");
});

test("lotação, porta e público: lugares vendidos, quem entrou e quem volta", () => {
  const n = (medida: Extract<Bloco, { tipo: "grafico" }>["medida"]) => montar(bloco({ visual: "numero", medida }), "tudo").total;
  assert.equal(n("ocupacao"), 30, "6 ingressos em 2 sessões de 10 lugares");
  assert.equal(n("presentes"), 2);
  assert.equal(n("comparecimento"), 67, "das sessões que já foram: 2 de 3 entraram");
  assert.equal(n("novos"), 3, "a, d e x na primeira compra");
  assert.equal(n("voltaram"), 1, "x voltou");
  const fidelidade = montar(bloco({ medida: "pedidos", por: "fidelidade" }), "tudo");
  assert.deepEqual(Object.fromEntries(fidelidade.categorias.map((c, i) => [c, fidelidade.series[0].valores[i]])), { "Primeira compra": 3, Voltou: 1 });
});

test("perguntas de anúncio viram acompanhamento; gasto do comprador não", () => {
  assert.equal(faltaLocal("quanto gastei no Instagram?")?.fonte, "meta");
  assert.equal(faltaLocal("cliques das campanhas do Google")?.fonte, "google_ads");
  assert.equal(faltaLocal("custo por ingresso dos anúncios")?.fonte, "anuncios");
  assert.equal(faltaLocal("quem gastou mais"), null);
  assert.equal(faltaLocal("vendas por canal no mês"), null);
});

test("arrastar e tirar blocos mexem só na ordem da receita; o último bloco não sai", async () => {
  const { reordenarBlocos } = await import("../lib/ticketeria/paineis");
  const receita = validarReceita({ titulo: "Meu", periodo: "7d", blocos: [{ tipo: "numero", medida: "vendido" }, { tipo: "grafico", visual: "rosca", medida: "ingressos", por: "canal" }, { tipo: "sessoes", limite: 4 }] })!;
  assert.deepEqual(reordenarBlocos(receita, [2, 0, 1])?.blocos.map(b => b.tipo), ["sessoes", "numero", "grafico"]);
  assert.deepEqual(reordenarBlocos(receita, [0, 2])?.blocos.map(b => b.tipo), ["numero", "sessoes"], "tirar o do meio");
  assert.deepEqual(reordenarBlocos(receita, [1, 1, 7, -1])?.blocos.map(b => b.tipo), ["grafico"], "índice repetido ou fora não entra");
  assert.equal(reordenarBlocos(receita, []), null, "sem bloco não há painel");
  assert.equal(reordenarBlocos(receita, [2, 0, 1])?.titulo, "Meu");
});

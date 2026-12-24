import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { acharIntencao } from "@/lib/ticketeria/assistente";
import { catalogoDoEvento, linhasDeSessao, precoNaLista, prontoParaPublicar, type PrecosDaLista } from "@/lib/ticketeria/evento-na-lista";
import { emPaginas, porIds } from "@/lib/ticketeria/paginas";

const AGORA = Date.parse("2026-12-24T12:00:00Z");
const ing = (id: string, evento_id: string, setor_id = "plateia", mais = {}) => ({ id, evento_id, setor_id, categoria: "inteira" as const, arquivado: false, meia_de: null, ...mais });
const lote = (id: string, ingresso_id: string, preco_centavos: number, mais = {}) => ({ id, ingresso_id, ordem: 0, preco_centavos, vendas_inicio: null, vendas_fim: null, ...mais });
const TODOS: PrecosDaLista = {
  setores: [{ id: "plateia", local_id: "t", sala_id: "s", nome: "Plateia" }, { id: "balcao", local_id: "t", sala_id: "s", nome: "Balcão" }, { id: "galpao", local_id: "g", sala_id: "gs", nome: "Pista" }],
  ingressos: [ing("mi", "macbeth"), ing("mm", "macbeth", "plateia", { categoria: "meia", meia_de: "mi" }), ing("mb", "macbeth", "balcao"), ing("ji", "jazz"), ing("fi", "feira", "plateia", { categoria: "gratuito" }), ing("vi", "velho"), ing("si", "semlote")],
  lotes: [lote("l1", "mi", 6000), lote("l2", "mm", 3000), lote("l3", "mb", 9000), lote("l4", "ji", 4550), lote("l5", "fi", 0), lote("l6", "vi", 5000, { vendas_fim: "2026-12-01T00:00:00Z" })],
  precos: [{ sessao_id: "caro", lote_id: "l4", preco_centavos: 7000 }],
};
const data = (id: string, local_id = "t", sala_id: string | null = "s") => ({ id, local_id, sala_id });
const preco = (evento: string, porVir = [data("a")]) => { const p = precoNaLista(porVir, catalogoDoEvento(TODOS, evento), AGORA); return p && [p.falta, p.texto.replace(/\s/g, " ")]; };

test("o preço da linha é só o dos ingressos do próprio evento, sem a meia", () => {
  assert.deepEqual(preco("macbeth"), [false, "R$ 60 a R$ 90"]);
  assert.deepEqual(preco("jazz"), [false, "R$ 45,50"]);
  assert.deepEqual(preco("jazz", [data("a"), data("caro")]), [false, "R$ 45,50 a R$ 70"], "o preço próprio da data entra");
});

test("o que falta fica dito: sem ingresso, sem lote ou numa data que mudou de lugar", () => {
  assert.deepEqual(preco("oficina"), [true, "Que preço?"]);
  assert.deepEqual(preco("semlote"), [true, "Que preço?"]);
  assert.deepEqual(preco("macbeth", [data("a"), data("b", "g", "gs")]), [true, "Falta em 1 data"]);
  assert.equal(preco("oficina", []), null, "sem data ainda não há o que cobrar");
});

test("grátis e vendas encerradas não são falta de preço", () => {
  assert.deepEqual(preco("feira"), [false, "Grátis"]);
  assert.deepEqual(preco("velho"), [false, "Vendas encerradas"]);
});

test("publicar só aparece no rascunho com data e ingresso", () => {
  assert.equal(prontoParaPublicar("rascunho", { falta: false, texto: "R$ 60" }), true);
  assert.equal(prontoParaPublicar("rascunho", { falta: true, texto: "Que preço?" }), false);
  assert.equal(prontoParaPublicar("rascunho", null), false, "ainda lendo, ou sem data");
  assert.equal(prontoParaPublicar("publicado", { falta: false, texto: "R$ 60" }), false);
});

test("sem saber a venda, a sessão fica sem número, e não com zero", () => {
  const [l] = linhasDeSessao({ sessoes: [{ id: "a", local_id: "t", sala_id: "s", inicio: "2027-01-14T23:00:00Z", fim: null, abertura_portas: "2027-01-14T22:00:00Z", cancelada_em: null }], locais: [{ id: "t", nome: "Teatro do Porto", fuso: "America/Sao_Paulo" }], salas: [], vendas: [], quadro: null, agora: AGORA });
  assert.deepEqual([l.vendidos, l.situacao, l.onde], [null, "agendada", "Teatro do Porto · portas às 19:00"]);
});

test("a leitura passa de 1.000 linhas e para no erro", async () => {
  const banco = Array.from({ length: 2300 }, (_, i) => i);
  assert.equal((await emPaginas(async (de, ate) => ({ data: banco.slice(de, ate + 1), error: null }))).data.length, 2300);
  assert.equal((await emPaginas(async () => ({ data: null, error: { message: "x" } }))).error?.message, "x");
  const pedidos: number[] = [];
  await porIds(Array.from({ length: 250 }, (_, i) => String(i)), async ids => { pedidos.push(ids.length); return { data: ids, error: null }; });
  assert.deepEqual(pedidos, [100, 100, 50]);
});

test("o preço também é coluna que se pede no chat", () => {
  const eventos = [{ id: "e", titulo: "Hamlet" }];
  for (const [frase, mostrar, tirar] of [["mostra o preço", ["preco"], []], ["tira os preços", [], ["preco"]], ["põe a coluna de valor", ["preco"], []]] as const) {
    const i = acharIntencao(frase, eventos as never, "2026-12-24");
    assert.ok(i?.acao === "colunas", frase);
    assert.deepEqual([i.colunas.mostrar, i.colunas.tirar], [mostrar, tirar], frase);
  }
});

test("a lista: cada parte se toca, \"Abrir\" leva ao evento, e quem só lê fica com a linha inteira", () => {
  const lista = readFileSync("components/ticketeria/EventosDaProgramacao.tsx", "utf8"), faixa = readFileSync("components/ticketeria/EventoNaLista.tsx", "utf8");
  for (const rotulo of ["Trocar o nome", "Mudar a data", "Mudar o lugar", "Mudar o preço", "Pôr o preço"]) assert.ok(lista.includes(rotulo), rotulo);
  assert.match(lista, /const editavel = podeEditar && evento\.situacao !== "cancelado"/);
  assert.match(lista, /aria-label=\{`Abrir \$\{evento\.titulo\}`\}/);
  assert.doesNotMatch(faixa, /role="dialog"|createPortal|<select/);
  assert.match(faixa, /Mudar mesmo assim/);
});

test("cores quase neutras: o roxo só contorna o escolhido e pinta o botão de confirmar, nunca o fundo", () => {
  for (const f of ["EventosDaProgramacao", "EventoNaLista", "LugarNovo", "PlantaViva", "DuvidaDoChat", "EspacosDaProgramacao", "SessoesPorToque", "NovasSessoes", "IngressosPorToque", "PecasDoToque", "DadosDoEvento", "CatalogoDoEvento", "FraseComLacunas", "CartazLido", "RascunhoDoEvento", "PrecosDosSetores", "EscolhaDoLugar", "CartaoDeConferencia"]) {
    const fundo = readFileSync(`components/ticketeria/${f}.tsx`, "utf8").match(/bg-\[#(?:FAF8FE|FAF9FC)\]|bg-\[#7259B5\]\/\S+/g);
    assert.equal(fundo, null, `${f}: ${fundo?.join(" ")}`);
  }
});

test("sem botão que sobra: o lugar não manda para outra tela, o x é o único jeito de fechar, e nada se chama só \"Depois\"", () => {
  const ler = (f: string) => readFileSync(`components/ticketeria/${f}.tsx`, "utf8"), faixa = ler("EventoNaLista"), datas = ler("NovasSessoes");
  assert.doesNotMatch(faixa, /Meus espaços|>Fechar</);
  assert.doesNotMatch(ler("IngressosPorToque"), />Fechar</);
  assert.doesNotMatch(datas, /"Depois"/);
  // Deixar o preço para outra hora diz o que acontece com a venda.
  assert.match(datas, /A venda só abre quando tiver preço/);
  // A mesma peça de preço e a mesma escolha de lugar nas duas telas.
  for (const t of [faixa, datas]) { assert.match(t, /<PrecosDosSetores/); assert.match(t, /<EscolhaDoLugar/); }
});

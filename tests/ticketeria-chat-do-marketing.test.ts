import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConfirmarAqui } from "../components/ticketeria/ConfirmarAqui";
import { FraseComLacunas, textoDaLacuna, type Lacuna } from "../components/ticketeria/FraseComLacunas";
import { entenderNoMarketing, pareceFato, type AbertoNoMarketing } from "../lib/ticketeria/chat-do-marketing";
import { abreNaPagina } from "../lib/ticketeria/chat-do-evento";

// O leitor de frases do Marketing (lib/ticketeria/chat-do-marketing.ts), com frases como as pessoas escrevem. Hoje é quarta, 23/12/2026.
const sessoes = [
  { id: "s1", evento: "Hamlet", evento_id: "e1", quando: "sex., 25 dez. · 20h · Teatro", a_venda: true }, { id: "s2", evento: "Hamlet", evento_id: "e1", quando: "sáb., 26 dez. · 20h · Teatro", a_venda: true },
  { id: "s3", evento: "Festival de Jazz", evento_id: "e2", quando: "sex., 15 jan. · 21h · Praça", a_venda: true },
] as unknown as Parameters<typeof entenderNoMarketing>[1]["sessoes"];
const acoes = [{ id: "a1", nome: "Stories do lote 2" }, { id: "a2", nome: "Panfletagem" }, { id: "a3", nome: "TV Tem · agenda", veiculo: "TV Tem" }];
const ler = (frase: string, aberto: AbertoNoMarketing = null) => entenderNoMarketing(frase, { acoes, sessoes, hoje: "2026-12-23", aberto });
const confere = (casos: [string, object | null, AbertoNoMarketing?][]) => { for (const [f, esperado, aberto] of casos) { const r = ler(f, aberto ?? null); if (esperado === null) assert.equal(r, null, f); else assert.deepEqual(r, esperado, f); } };

test("registrar uma ação contada como fato: valor, dias, canal e nome", () => {
  confere([
    ["registre stories do lote 2 no instagram, de 10 a 12/12, 150 reais", { tipo: "registrar", campos: { gasto: "150", inicio: "2026-12-10", fim: "2026-12-12", canal: "instagram", nome: "Stories do lote 2" } }],
    ["gastei 200 reais em um anúncio no instagram ontem", { tipo: "registrar", campos: { gasto: "200", inicio: "2026-12-22", fim: "2026-12-22", canal: "anuncio-pago", nome: "Anúncio no instagram" } }],
    ["Gastei R$ 1.250,50 com influenciadora Maria Souza de 1 a 5 de dezembro", { tipo: "registrar", campos: { gasto: "1250,50", inicio: "2026-12-01", fim: "2026-12-05", canal: "parceiro", nome: "Influenciadora Maria Souza" } }],
    ["anote 300 de panfleto na sexta", { tipo: "registrar", campos: { gasto: "300", inicio: "2026-12-18", fim: "2026-12-18", canal: "outro", nome: "Panfleto" } }],
    ["impulsionei um post por 1,5 mil", { tipo: "registrar", campos: { gasto: "1500", canal: "anuncio-pago", nome: "Post" } }],
  ]);
});

test("mexer numa ação que existe: mudar, abrir e apagar, que sempre passa pela pessoa", () => {
  confere([
    ["mude o gasto de Stories do lote 2 para 200", { tipo: "mudar_acao", id: "a1", campos: { gasto: "200" } }],
    ["mude o canal da ação Panfletagem para WhatsApp", { tipo: "mudar_acao", id: "a2", campos: { canal: "whatsapp" } }],
    ["mude o nome da ação Panfletagem para Folhetos no centro", { tipo: "mudar_acao", id: "a2", campos: { nome: "Folhetos no centro" } }],
    ["mude o fim da ação Panfletagem para 20/12", { tipo: "mudar_acao", id: "a2", campos: { fim: "2026-12-20" } }],
    ["a ação Panfletagem", { tipo: "abrir_acao", id: "a2" }], ["abra a ação Panfletagem", { tipo: "abrir_acao", id: "a2" }],
    ["apague a ação Panfletagem", { tipo: "apagar_acao", id: "a2", certo: false }], ["sim, apague a ação Panfletagem", { tipo: "apagar_acao", id: "a2", certo: true }],
  ]);
  const duvida = ler("apague a ação");
  assert.ok(duvida?.tipo === "duvida" && duvida.opcoes.every(o => ler(o.frase)?.tipo === "apagar_acao"), "toda resposta pronta resolve");
});

test("com uma ação nova aberta, as frases curtas completam as lacunas", () => {
  confere([
    ["no whatsapp", { tipo: "completar", campos: { canal: "whatsapp" } }, "acao_nova"], ["200", { tipo: "completar", campos: { gasto: "200" } }, "acao_nova"], ["foi 200 reais", { tipo: "completar", campos: { gasto: "200" } }, "acao_nova"],
    ["terminou dia 20", { tipo: "completar", campos: { fim: "2026-12-20" } }, "acao_nova"], ["não foi no Instagram, foi no WhatsApp", { tipo: "completar", campos: { canal: "whatsapp" } }, "acao_nova"],
    ["o nome é Reels do elenco", { tipo: "completar", campos: { nome: "Reels do elenco" } }, "acao_nova"],
    ["pode registrar", { tipo: "sim" }, "acao_nova"], ["sim", { tipo: "sim" }, "acao_nova"], ["cancelar", { tipo: "fechar" }, "acao_nova"],
  ]);
});

test("conexões, datas de pico e o que é pergunta sobre os dados", () => {
  confere([
    ["conecte o Meta Ads", { tipo: "conexao", provedor: "meta", fazer: "conectar", certo: false }], ["desconecte o Facebook", { tipo: "conexao", provedor: "meta", fazer: "desconectar", certo: false }], ["conecte meu instagram", { tipo: "conexao", provedor: "meta", fazer: "conectar", certo: false }], ["troque a conta do Meta Ads", { tipo: "conexao", provedor: "meta", fazer: "conta", certo: false }],
    ["desconecte o Google Ads", { tipo: "conexao", provedor: "google_ads", fazer: "desconectar", certo: false }], ["sim, desconecte o Google Ads", { tipo: "conexao", provedor: "google_ads", fazer: "desconectar", certo: true }],
    ["dia 25 de janeiro é aniversário da cidade, sempre muda o movimento", { tipo: "data", dia: "2027-01-25", nome: "Aniversário da cidade" }],
    ["paguei 80 num carro de som sábado passado", { tipo: "registrar", campos: { gasto: "80", inicio: "2026-12-19", fim: "2026-12-19", canal: "outro", nome: "Carro de som" } }],
    ["é a Festa da cidade", { tipo: "data", nome: "Festa da cidade" }, "data"],
    ["quanto gastei no instagram?", null], ["qual canal vende mais?", null], ["vendas por dia", null], ["bom dia", null], ["traga as sessões de Pedidos", null],
  ]);
  for (const f of ["espalhei cartaz no bairro", "me arruma um endereço pra eu colar no zap do Hamlet", "some com aquela ação da panfletagem", "tenho um excel com tudo que vendi no Sympla ano passado", "acho que vou vender umas 140 entradas", "escreva um post para o Hamlet"]) assert.ok(pareceFato(f), `é para a IA: ${f}`);
  for (const f of ["quanto gastei no instagram?", "ingressos por canal no mês", "vendas por dia", "custo por ingresso", "mostre as vendas de dezembro", "qual canal vende mais"]) assert.ok(!pareceFato(f), `é gráfico: ${f}`);
});

test("na página do evento: abrir uma pergunta para quem compra ou o preço dinâmico", () => {
  const casos: [string, unknown][] = [
    ["pergunte o tamanho da camiseta", { tipo: "pergunta", texto: "O tamanho da camiseta" }], ["Pergunte a quem compra qual o tamanho da camiseta", { tipo: "pergunta", texto: "Qual o tamanho da camiseta?" }],
    ["crie uma pergunta: como você soube do evento?", { tipo: "pergunta", texto: "Como você soube do evento?" }], ["nova pergunta", { tipo: "pergunta", texto: "" }],
    ["ligue o preço dinâmico", { tipo: "preco-dinamico" }], ["o que é preço dinâmico?", null], ["ponha perguntas frequentes", null], ["sessão sábado 20h", null],
  ];
  for (const [f, esperado] of casos) assert.deepEqual(abreNaPagina(f), esperado, f);
});

test("a frase com lacunas: o que cada tipo de lacuna mostra", () => {
  const l = (x: Partial<Lacuna>): Lacuna => ({ chave: "x", rotulo: "X", valor: "", vazio: "o quê", opcoes: [], ...x });
  assert.equal(textoDaLacuna(l({ valor: "2026-12-20", campo: { tipo: "data" } })), "20/12/2026");
  assert.equal(textoDaLacuna(l({ valor: "150", campo: { tipo: "dinheiro" } })), "R$ 150");
  assert.equal(textoDaLacuna(l({ valor: "10", campo: { tipo: "decimal", depois: "%" } })), "10%");
  assert.equal(textoDaLacuna(l({ opcoes: [{ value: "a", label: "Ana" }, { value: "b", label: "Bia" }, { value: "c", label: "Caco" }], marcadas: ["a", "c"] })), "Ana e Caco");
  assert.equal(textoDaLacuna(l({ campo: { tipo: "texto" } })), undefined);
  const h = renderToStaticMarkup(createElement(FraseComLacunas, { partes: ["Divulguei ", l({}), "."], aoMudar: () => {} }));
  assert.ok(h.includes("o quê") && h.includes("aria-expanded") && !h.includes("<select"));
});

test("confirmar no lugar: o botão ainda não pergunta nada, e a ação só vem depois do sim", () => {
  const h = renderToStaticMarkup(createElement(ConfirmarAqui, { rotulo: "Apagar", pergunta: "Apagar mesmo?", sim: "Apagar", onSim: () => assert.fail("não pode agir sozinho"), className: "" }));
  assert.ok(h.includes("Apagar") && !h.includes("Apagar mesmo?") && !h.includes('role="dialog"'));
});

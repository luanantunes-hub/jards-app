import assert from "node:assert/strict";
import { test } from "node:test";
import { abreNaPagina } from "@/lib/ticketeria/chat-do-evento";
import {
  baseDosFatos, comecoInteiro, completar, conferirTexto, datasEscritas, envioDaPeca, fichaDaPeca, hashtags, lerEnvioTrazido, lerPecas, linhaDasPecas, linkDaPeca, marcaDoCadastro, pecaDoCadastro, pecaInteira,
  pedeDivulgacao, precoEscrito, type FatosDoEvento, type Peca,
} from "@/lib/ticketeria/divulgar";
import { JEITO_PADRAO, TRACOS, jeitoAprendido, jeitoParaIA, lerJeito, medirJeito, separarTextos, trocarTraco } from "@/lib/ticketeria/jeito-da-casa";

// “Divulgar”: um evento vira as peças de divulgação. O que é fato sai do cadastro; o que a IA escreve passa pela conferência.

const s = (id: string, dia: string, hora: string, x = {}) => ({ id, dia, hora, local: "Teatro do Porto", endereco: "Rua das Flores, 120", cidade: "Sorocaba/SP", aVenda: true, ...x });
const F: FatosDoEvento = {
  casa: "Casa Laranja", titulo: "Macbeth", artista: "Cia. Atores de Mar", descricao: "Um general ouve de três bruxas que será rei e decide não esperar. Sete atores fazem todos os papéis.", classificacao: "14 anos",
  sessoes: [s("s1", "2027-01-16", "20:00"), s("s2", "2027-01-17", "19:30")], preco: { menor: 4000, unico: false }, site: null, origem: "https://app.exemplo", ano: 2026,
};
const texto: Peca = { peca: "whatsapp", titulo: "", texto: "Tem Macbeth no sábado.", de: "ia" };

test("as datas: por extenso, juntando as horas do mesmo dia; ano só quando é outro", () => {
  assert.deepEqual(datasEscritas([s("a", "2026-12-27", "20:00"), s("b", "2026-12-27", "17:00")], 2026), ["Domingo, 27 de dezembro, às 17h e 20h"]);
  assert.deepEqual(datasEscritas(F.sessoes, 2026), ["Sábado, 16 de janeiro de 2027, às 20h", "Domingo, 17 de janeiro de 2027, às 19h30"]);
  assert.deepEqual(datasEscritas([s("a", "2027-01-01", "20:00")], 2027), ["Sexta-feira, 1º de janeiro, às 20h"]);
  assert.deepEqual(datasEscritas([], 2026), []);
});

test("a temporada: só diz os dias da semana se for toda semana mesmo", () => {
  const quintas = ["07", "14", "21", "28"].map((d, i) => s(`q${i}`, `2027-01-${d}`, "20:00")), sextas = ["08", "15", "22", "29"].map((d, i) => s(`x${i}`, `2027-01-${d}`, "20:00"));
  assert.deepEqual(datasEscritas([...sextas, ...quintas], 2027), ["De 7 de janeiro a 29 de janeiro", "Quintas e sextas, às 20h"]);
  assert.deepEqual(datasEscritas([...quintas, ...sextas.filter((_, i) => i !== 1)], 2027), ["De 7 de janeiro a 29 de janeiro, em 7 sessões"], "faltou uma sexta no meio");
});

test("o preço vem do menor à venda", () => {
  assert.equal(precoEscrito({ menor: 4000, unico: false }), "Ingressos a partir de R$ 40");
  assert.equal(precoEscrito({ menor: 4050, unico: true }), "Ingressos: R$ 40,50");
  assert.equal(precoEscrito({ menor: 0, unico: true }), "Entrada gratuita");
  assert.equal(precoEscrito({ menor: 0, unico: false }), "Há ingressos gratuitos");
  assert.equal(precoEscrito(null), null);
});

test("o link leva o canal da peça e diz de que sessão é", () => {
  assert.deepEqual(linkDaPeca(F, "whatsapp"), { url: "https://app.exemplo/comprar/s1?canal=whatsapp", rotulo: "Ingressos para 16/1/2027, às 20h" });
  assert.deepEqual(linkDaPeca({ ...F, sessoes: F.sessoes.slice(0, 1) }, "imprensa"), { url: "https://app.exemplo/comprar/s1?canal=imprensa", rotulo: "Ingressos" });
  assert.deepEqual(linkDaPeca({ ...F, site: "https://teatro.com.br/e/macbeth" }, "email"), { url: "https://teatro.com.br/e/macbeth?canal=email", rotulo: "Ingressos" });
  assert.equal(linkDaPeca({ ...F, sessoes: [s("s1", "2027-01-16", "20:00", { aVenda: false }), F.sessoes[1]] }, "email")!.url, "https://app.exemplo/comprar/s2?canal=email", "a primeira não vende: vai para a próxima");
  assert.equal(linkDaPeca({ ...F, sessoes: F.sessoes.map(x => ({ ...x, aVenda: false })) }, "email"), null);
});

test("a ficha de cada peça", () => {
  assert.deepEqual(fichaDaPeca(F, "instagram"), ["Macbeth, Cia. Atores de Mar", "Sábado, 16 de janeiro de 2027, às 20h", "Domingo, 17 de janeiro de 2027, às 19h30", "Teatro do Porto, Sorocaba/SP", "Ingressos a partir de R$ 40", "Classificação: 14 anos", "Ingressos no link da bio"]);
  const imprensa = fichaDaPeca(F, "imprensa");
  assert.equal(imprensa[0], "Serviço");
  assert.ok(imprensa.includes("Teatro do Porto, Rua das Flores, 120, Sorocaba/SP"));
  assert.ok(pecaInteira(texto, F, JEITO_PADRAO).startsWith("Tem Macbeth no sábado.\n\n*Macbeth, Cia. Atores de Mar*\n"));
  const rascunho = { ...F, preco: null, sessoes: F.sessoes.map(x => ({ ...x, aVenda: false })) };
  assert.ok(!fichaDaPeca(rascunho, "whatsapp").join().match(/http|R\$/), "sem venda, nem preço nem link");
  assert.equal(hashtags({ ...F, titulo: "Macbeth, a tragédia escocesa em três atos" }), "#Macbeth #CiaAtoresDeMar #Sorocaba #CasaLaranja");
});

test("sem a IA, o texto sai da descrição, em frases inteiras", () => {
  assert.equal(pecaDoCadastro("instagram", F).texto, F.descricao);
  assert.equal(pecaDoCadastro("instagram", { ...F, descricao: "" }).texto, "Os ingressos para Macbeth estão à venda.");
  assert.equal(pecaDoCadastro("imprensa", F).titulo, "Macbeth em Sorocaba");
  assert.equal(comecoInteiro("Uma frase aqui. Outra frase bem mais comprida que não cabe.", 30), "Uma frase aqui.");
  assert.equal(comecoInteiro("palavra ".repeat(20), 20).endsWith("…"), true);
  assert.deepEqual(completar([texto], F).map(p => p.de), ["cadastro", "ia", "cadastro", "cadastro"]);
});

test("a conferência: o que não está no cadastro não passa", () => {
  const base = baseDosFatos(F), ruim = (t: string) => { const c = conferirTexto(t, base, 1500); return c.ok ? [] : c.sobra; };
  for (const t of [
    "Três bruxas dizem a um general que ele será rei, e ele decide não esperar.\n\nEm Macbeth, da Cia. Atores de Mar, sete atores fazem todos os papéis.",
    "A Cia. Atores de Mar apresenta Macbeth no Teatro do Porto, em Sorocaba (SP).", "Vizinhança, tem teatro. Venham ver de perto!", "“Macbeth” conta a história de um general. No palco, sete atores.",
  ]) assert.deepEqual(ruim(t), [], t);
  assert.deepEqual(ruim("Macbeth, com Fernanda Souza no papel principal."), ["Fernanda", "Souza"]);
  assert.deepEqual(ruim("A tragédia de Shakespeare chega ao palco."), ["Shakespeare"]);
  for (const [t, sobra] of [["Venha neste sábado.", "sabado"], ["São 90 minutos de teatro.", "90"], ["Ingressos com desconto.", "desconto"], ["Restam poucos lugares.", "poucos lugares"], ["Garanta em https://outro.com", "https://outro.com"],
    ["O premiado espetáculo está de volta.", "premiado"], ["Estreia em janeiro.", "janeiro"], ["Últimos ingressos à venda.", "ultimos ingressos"], ["Teatro bom. #Teatro", "#Teatro"], ["Entrada gratuita para todos.", "gratuita"]]) assert.ok(ruim(t).includes(sobra), `${t} → ${ruim(t)}`);
  assert.equal(conferirTexto("", base, 100).ok, false);
  assert.equal(conferirTexto("a".repeat(101), base, 100).ok, false);
  assert.equal(conferirTexto("Tem bar aberto até as 23.", baseDosFatos(F, "diga que tem bar aberto até as 23"), 200).ok, true, "o que a pessoa pediu pode entrar");
  assert.equal(conferirTexto("Venha no domingo.", baseDosFatos({ ...F, descricao: "Roda de samba de domingo." }), 200).ok, true, "a casa escreveu");
});

test("o que se guarda é lido com conferência", () => {
  assert.deepEqual(lerPecas([{ marca: "x" }, { peca: "email", titulo: "A\nB", texto: " oi ", de: "ia", outra: 1 }, { peca: "whatsapp", texto: "" }, { peca: "fax", texto: "x" }, null]), [{ peca: "email", titulo: "A B", texto: "oi", de: "ia" }]);
  assert.deepEqual(lerPecas("x"), []);
  assert.ok(linhaDasPecas("11111111-1111-4111-8111-111111111111").length <= 40, "a coluna tela aceita até 40");
  assert.notEqual(marcaDoCadastro(F), marcaDoCadastro({ ...F, descricao: "Outra" }));
  assert.equal(marcaDoCadastro(F), marcaDoCadastro({ ...F, preco: null, sessoes: [] } as FatosDoEvento), "data e preço se atualizam sozinhos");
});

test("levar ao Público: saudação com o nome, sem link no texto, na sessão à venda", () => {
  const e = envioDaPeca({ peca: "email", titulo: "Macbeth em cena", texto: "Texto.", de: "ia" }, F)!;
  assert.equal(e.sessao, "s1");
  assert.ok(e.mensagem.startsWith("Oi, {nome}!\n\nTexto.\n\nMacbeth"));
  assert.ok(!e.mensagem.includes("http"));
  assert.deepEqual(lerEnvioTrazido(JSON.stringify(e)), e);
  for (const x of [null, "", "{", "{}", "[]", '{"canal":"fax"}']) assert.equal(lerEnvioTrazido(x), null);
  assert.equal(envioDaPeca({ ...texto, peca: "instagram" }, F), null);
});

test("o chat da página do evento abre a divulgação", () => {
  const casos: [string, unknown][] = [
    ["divulgue o evento", {}], ["quero divulgar", {}], ["Escreva a legenda do Instagram mais curta", { peca: "instagram", ajuste: "curto" }], ["legenda do insta", { peca: "instagram" }], ["refaça o e-mail", { peca: "email", ajuste: "outra" }],
    ["faz um release pra imprensa", { peca: "imprensa" }], ["texto para a imprensa falando do elenco", { peca: "imprensa", pedido: "texto para a imprensa falando do elenco" }],
    ["mensagem de whatsapp dizendo que tem bar", { peca: "whatsapp", pedido: "mensagem de whatsapp dizendo que tem bar" }], ["deixe o whats mais caloroso", { peca: "whatsapp", ajuste: "caloroso" }],
    ["sessão sábado 20h", null], ["publique", null], ["como divulgar?", null], ["quanto vendi pelo instagram?", null], ["descrição: divulgue a peça", null], ["aviso: não entra comida", null], ["ingresso inteira R$ 50", null], ["renomeie para Carta ao jornal", null], ["cancele", null],
  ];
  for (const [f, esperado] of casos) assert.deepEqual(pedeDivulgacao(f), esperado, f);
  assert.deepEqual(abreNaPagina("divulgue o evento"), { tipo: "divulgar", quer: {} });
  assert.equal((abreNaPagina("pergunte se quer receber a divulgação") as { tipo: string }).tipo, "pergunta");
});

const VIZINHA = ["Vizinhança, abrimos as portas mais uma vez! 🍊 Cheguem cedo e tragam a canga!", "Bora, vizinhança! O cinema no quintal voltou. Cheguem junto! 🍊"];
test("o jeito da casa: o que o código conta nos textos", () => {
  assert.deepEqual(medirJeito(VIZINHA), { frases: "curtas", trata: "voces", exclama: true, emoji: true, hashtags: false });
  const serio = ["O espetáculo reúne, em um único ato, os textos que o grupo escreveu durante os três anos de pesquisa sobre a memória das fábricas da região, sob direção coletiva."];
  assert.deepEqual(medirJeito(serio), { frases: "longas", trata: "ninguem", exclama: false, emoji: false, hashtags: false });
  assert.equal(medirJeito(["Garanta o seu lugar na plateia com a gente. #teatro"]).trata, "voce");
  assert.equal(medirJeito(["Garanta o seu lugar na plateia com a gente. #teatro"]).hashtags, true);
});

test("o jeito da casa: expressão que a casa não escreveu não entra, e o toque corrige", () => {
  const j = jeitoAprendido(VIZINHA, { tom: "divertido", resumo: "Chama a vizinhança.", expressoes: ["Vizinhança", "Imperdível", "sessão das 20"] });
  assert.deepEqual(j.expressoes, ["Vizinhança"]);
  assert.equal(j.tom, "divertido");
  assert.equal(jeitoAprendido(VIZINHA, null).tom, "proximo", "sem a IA, fica o que se contou");
  for (const t of TRACOS) { let x = j; const vistos = new Set<unknown>(); for (let i = 0; i < 3; i++) { x = trocarTraco(x, t); vistos.add(x[t]); } assert.ok(vistos.has(j[t]) && vistos.size >= 2, t); }
  assert.deepEqual(lerJeito({ frases: "x", emoji: "sim", expressoes: [1, "", "oi"], exemplos: ["curto"] }), { ...JEITO_PADRAO, expressoes: ["oi"] });
  assert.deepEqual(lerJeito(null), JEITO_PADRAO);
  assert.equal(jeitoParaIA(JEITO_PADRAO), "", "sem nada ensinado, cada escritor segue a regra dele");
  assert.match(jeitoParaIA(j), /vocês[\s\S]*Vizinhança[\s\S]*<exemplo>/);
  assert.doesNotMatch(jeitoParaIA(j, false), /<exemplo>/);
});

test("vários textos colados de uma vez", () => {
  const a = "Um texto antigo da casa, com mais de quarenta letras.", c = "Outro texto antigo da casa, também com mais de quarenta.";
  assert.deepEqual(separarTextos(`${a}\n\n\n${c}`), [a, c]);
  assert.deepEqual(separarTextos(`${a}\n---\n${c}`), [a, c]);
  assert.equal(separarTextos(`${a}\n\n${c}`).length, 1, "parágrafo não separa");
  assert.deepEqual(separarTextos("curto"), []);
});

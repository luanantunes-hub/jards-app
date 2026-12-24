import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { MODELOS, RASCUNHO, TODOS_OS_MODELOS, conferirProposta, lerNaTelaNova, lerPedidoDeTela, montar, mostra, paraPor, propostasDaqui, rotularPropostas, somarNaTela } from "../lib/ticketeria/telas-proprias";
import { entenderMontagem, idDoItem } from "../lib/ticketeria/montagem";

test("o pedido vira propostas na hora, sem IA, quando cabe nos modelos e blocos", () => {
  for (const f of ["para o dia do show", "para o fechamento do mês", "com as sessões, os reembolsos e vendas por canal", "que mostre vendas por dia e a fila de espera", "para a reunião com os sócios", "com ingressos por hora"]) { const p = lerPedidoDeTela(f), l = propostasDaqui(p); assert.ok(l.length && !p.falta, `${f}: ${JSON.stringify(p)}`); for (const x of l) assert.ok(x.montagem.length && x.nome && x.mostra, f); assert.equal(new Set(l.map(x => JSON.stringify(x.montagem))).size, l.length, `${f}: propostas iguais`); }
  assert.ok(lerPedidoDeTela("com o resumo das vendas e o clima").falta, "o que não se entende vai para a IA, nunca some");
  assert.equal(lerPedidoDeTela("chamada Caixa com o resumo e os reembolsos").nome, "Caixa");
});

test("os modelos são inteiros e o que falta pôr não repete o que já está", () => {
  assert.ok(Object.keys(MODELOS).length >= 5);
  for (const m of TODOS_OS_MODELOS) { assert.ok(m.montagem.length && mostra(m.montagem), m.nome); const cabe = paraPor(m.montagem); for (const p of cabe.pecas) assert.ok(!m.montagem.some(i => idDoItem(i) === p.id), `${m.nome}: ${p.id}`); }
});

test("na tela nova: criar, desistir, nome, lugar e escolha", () => {
  const propostas = propostasDaqui(lerPedidoDeTela("com as sessões e vendas por canal")), l = (f: string) => lerNaTelaNova(f, { propostas, aberta: true });
  assert.ok(propostas.length >= 2);
  for (const f of ["pode criar", "sim", "criar tela", "crie a tela", "ficou ótimo", "salvar", "é essa"]) assert.equal(l(f)?.tipo, "criar", f);
  for (const f of ["não", "desistir", "deixa pra lá", "descarta", "cancela"]) assert.equal(l(f)?.tipo, "desistir", f);
  for (const [f, n] of [["chame de Caixa", "Caixa"], ["o nome é Noite de estreia", "Noite de estreia"], ["muda o nome para Sócios", "Sócios"], ["chama ela de contador", "Contador"]]) { const r = l(f); assert.ok(r?.tipo === "nome" && r.nome === n, `${f}: ${JSON.stringify(r)}`); }
  for (const [f, o] of [["no topo do menu", "alto"], ["deixa fora do menu", "fora"], ["põe no menu", "menu"]]) { const r = l(f); assert.ok(r?.tipo === "onde" && r.onde === o, `${f}: ${JSON.stringify(r)}`); }
  for (const [f, n] of [["a segunda", 1], ["2", 1], ["quero a primeira", 0], ["a opção 2", 1], ["prefiro a segunda opção", 1], ["fico com a primeira", 0], ["a última", propostas.length - 1]] as const) { const r = l(f); assert.ok(r?.tipo === "escolher" && r.proposta === propostas[n], `${f}: ${JSON.stringify(r)}`); }
  assert.ok(l("a mais completa")?.tipo === "escolher"); assert.ok(l("modelo Fechamento do mês") === null || l("modelo Fechamento do mês")?.tipo === "escolher");
  for (const m of TODOS_OS_MODELOS) { const r = l(`modelo ${m.nome}`); assert.ok(r?.tipo === "escolher" && r.proposta.id === m.id, m.nome); }
  for (const f of ["tira os reembolsos", "ponha as vendas por hora", "com as 2 sessões de hoje", "leve as sessões para o topo", "para o dia do show", "primeiro as sessões"]) assert.equal(l(f), null, f);
});

test("a proposta da IA é conferida: só blocos conhecidos", () => {
  assert.equal(conferirProposta({ nome: "X", itens: ["inventada"] } as never, 0), null);
  const p = (itens: string[], n: number) => conferirProposta({ nome: "Hoje", itens }, n)!;
  const l = rotularPropostas([p(["resumo", "sessoes"], 0), p(["sessoes"], 1), p(["resumo", "sessoes", "fila"], 2), p(["sessoes"], 3)]);
  assert.deepEqual(l.map(x => x.rotulo), ["Como você pediu", "Mais enxuta", "Mais completa"], "três cartões com o mesmo nome não se escolhem");
  const atual = montar(["resumo", "sessoes"]);
  assert.deepEqual(somarNaTela(atual, montar(["fila", "resumo"])).map(idDoItem), ["resumo", "sessoes", "fila"], "pedir mais não tira o que estava");
  assert.equal(somarNaTela(atual, montar(["sessoes"])), atual);
});

test("a tela própria se arruma como as outras, e a última peça não some sozinha", () => {
  const m = propostasDaqui(lerPedidoDeTela("com as sessões e os reembolsos"))[0].montagem;
  const r = entenderMontagem("tire os reembolsos", RASCUNHO, m); assert.ok(r?.tipo === "montagem");
  const so = r?.tipo === "montagem" ? r.montagem : [], v = entenderMontagem("tire as sessões", RASCUNHO, so);
  assert.ok(so.length > 1 || (v?.tipo === "duvida" && /vazia/.test(v.pergunta)), JSON.stringify(v));
});

test("a rota que propõe telas não recebe pessoas nem vendas", async () => {
  const ia = await readFile("lib/ticketeria/telas-proprias-ia.ts", "utf8");
  assert.match(ia, /claude-haiku-5-5/); assert.match(ia, /abrirGasto\(organizacao/); assert.doesNotMatch(ia, /comprador|email|telefone/);
});

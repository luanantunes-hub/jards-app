import { test } from "node:test";
import assert from "node:assert/strict";
import { acharPedido } from "@/lib/ticketeria/assistente-programacao";
import { duvidaDoChat } from "@/lib/ticketeria/duvida-do-chat";
import { diasPulados, emendarEvento, extrairEvento, lerNovoNome, lerPeriodo, lerPulos, lerSemanas } from "@/lib/ticketeria/extrair-evento";
import { proximoPasso } from "@/components/ticketeria/RascunhoDoEvento";

const hoje = "2026-12-18";
const esp = [{ id: "l1", titulo: "Teatro Guaíra", cidade: null, uf: null }];
const locais = esp.map(e => ({ ...e, arquivado: false, salas: [] })) as never;
const SHAPIRO = "Shapiro na casa norte mudou de nome para Shapiro, again. Vai acontecer no Shopping São Pedro. Sessões ao sábados e domingo as 18h30. Vai ter sete semanas. A partir da primeira semana de fevereiro. Pulando carnaval e feriados.";

test("nome novo de um evento que já existe", () => {
  assert.equal(lerNovoNome(SHAPIRO), "Shapiro, again");
  assert.equal(lerNovoNome("Hamlet agora se chama Hamlet 2027"), "Hamlet 2027");
  assert.equal(lerNovoNome("Hamlet no Teatro Guaíra dia 20"), null);
});

test("semanas, pulos e começo sem dia exato", () => {
  assert.equal(lerSemanas("vai ter sete semanas"), 7);
  assert.equal(lerSemanas("por 4 fins de semana"), 4);
  assert.deepEqual(lerPulos("pulando carnaval e feriados"), ["carnaval", "feriados"]);
  assert.deepEqual(lerPulos("sem o carnaval"), ["carnaval"]);
  assert.deepEqual(lerPulos("carnaval no clube"), []);
  const p = lerPeriodo("a partir da primeira semana de fevereiro, sete semanas", hoje).periodo!;
  assert.equal(p.de, "2027-02-01");
  assert.equal(p.ate, "2027-03-21");
  assert.equal(lerPeriodo("a partir de março", hoje).periodo!.ate, null, "sem fim dito: o acompanhamento pergunta");
});

test("carnaval de 2027 é de 6 a 10 de fevereiro", () => {
  const fora = diasPulados(["carnaval"], "2027-01-01", "2027-12-31");
  for (const d of ["2027-02-06", "2027-02-07", "2027-02-08", "2027-02-09", "2027-02-10"]) assert.ok(fora.has(d), d);
  assert.ok(!fora.has("2027-02-13"));
});

test("a frase do Shapiro vira rascunho completo e o acompanhamento pergunta o que o pulo tirou", () => {
  const x = extrairEvento(SHAPIRO, esp, hoje);
  assert.equal(x.titulo, "Shapiro, again");
  assert.equal(x.espacoNovo, "Shopping São Pedro");
  assert.deepEqual(x.horas, ["18:30"]);
  assert.deepEqual(x.periodo?.semana, [0, 6]);
  assert.equal(x.datas.length, 12);
  assert.ok(!x.datas.includes("2027-02-06"), "sábado de carnaval fica fora");
  const r = { ...x, evento: { id: "e1", titulo: "Shapiro na casa norte" } };
  const passo = proximoPasso(r, locais, hoje);
  assert.match(passo.pergunta, /^Sem carnaval e feriados, saem 2 dias/);
  const estendido = emendarEvento(r, passo.opcoes[0].frase, esp, hoje).rascunho;
  assert.equal(estendido.datas.length, 14);
  assert.equal(proximoPasso(estendido, locais, hoje).pergunta, "Tudo certo. Aplico as mudanças?");
  const igual = emendarEvento(r, "assim está bom", esp, hoje).rascunho;
  assert.equal(igual.datas.length, 12);
  assert.equal(proximoPasso(igual, locais, hoje).pergunta, "Tudo certo. Aplico as mudanças?");
});

test("temporada sem fim pergunta por quanto tempo e aceita a resposta", () => {
  const x = extrairEvento("Hamlet no Teatro Guaíra a partir de março, sábados às 20h", esp, hoje);
  const passo = proximoPasso(x, locais, hoje);
  assert.match(passo.pergunta, /^A partir de 1 mar, por quanto tempo\?/);
  const r = emendarEvento(x, passo.opcoes[0].frase, esp, hoje).rascunho;
  assert.equal(r.datas.length, 4);
});

test("o que o chat não entendeu vira acompanhamento com respostas que ele entende", () => {
  const d = duvidaDoChat("blablá do teatro", "Não entendi.", "eventos");
  assert.match(d.pergunta, /^Não entendi “blablá do teatro”/);
  for (const o of d.opcoes) assert.ok(acharPedido(o.frase, [], [], hoje, "eventos", null), o.frase);
  const e = duvidaDoChat("qualquer coisa", "Não entendi.", "espacos");
  for (const o of e.opcoes) assert.ok(acharPedido(o.frase, [], [], hoje, "espacos", null), o.frase);
  assert.deepEqual(duvidaDoChat("x", "Sem conexão. Tente de novo.", "eventos").opcoes, [{ rotulo: "Tentar de novo", frase: "x" }]);
});

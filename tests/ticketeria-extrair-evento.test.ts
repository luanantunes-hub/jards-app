import { test } from "node:test";
import assert from "node:assert/strict";
import { emendarEvento, extrairEvento } from "../lib/ticketeria/extrair-evento";

const HOJE = "2026-12-18"; // sexta-feira
const ESPACOS = [
  { id: "l1", titulo: "Teatro Guaíra", cidade: "Curitiba", uf: "PR" },
  { id: "l2", titulo: "Sala Brasil Cultural", cidade: "Campinas", uf: "SP" },
];

test("evento numa frase: espaço cadastrado, datas, hora, lugares, preço e meia", () => {
  const e = extrairEvento("Hamlet no Teatro Guaíra, 20 e 21/12 às 20h, 300 lugares, R$ 50 com meia", ESPACOS, HOJE);
  assert.equal(e.titulo, "Hamlet");
  assert.equal(e.espaco, "l1");
  assert.equal(e.espacoNovo, null);
  assert.deepEqual(e.datas, ["2026-12-20", "2026-12-21"]);
  assert.equal(e.hora, "20:00");
  assert.equal(e.lugares, 300);
  assert.equal(e.preco, 5000);
  assert.equal(e.meia, true);
});

test("evento numa frase: espaço novo com cidade e estado", () => {
  const e = extrairEvento("Show da Banda Mar Aberto no Bar do Zé em Florianópolis/SC dia 10 de janeiro às 22h30, ingresso 35 reais, sem meia", ESPACOS, HOJE);
  assert.equal(e.titulo, "Show da Banda Mar Aberto");
  assert.equal(e.espaco, null);
  assert.equal(e.espacoNovo, "Bar do Zé");
  assert.equal(e.cidade, "Florianópolis");
  assert.equal(e.uf, "SC");
  assert.deepEqual(e.datas, ["2027-01-10"]);
  assert.equal(e.hora, "22:30");
  assert.equal(e.preco, 3500);
  assert.equal(e.meia, false);
});

test("evento numa frase: gratuito, faixa de dias, dia da semana", () => {
  const g = extrairEvento("Festival de Inverno, de 5 a 7 de julho, entrada franca, capacidade de 1.200", ESPACOS, HOJE);
  assert.equal(g.titulo, "Festival de Inverno");
  assert.deepEqual(g.datas, ["2027-07-05", "2027-07-06", "2027-07-07"]);
  assert.equal(g.preco, 0);
  assert.equal(g.lugares, 1200);
  const s = extrairEvento("Noite na Taverna sábado 21h na Sala Brasil Cultural", ESPACOS, HOJE);
  assert.equal(s.titulo, "Noite na Taverna", "'na' do título não corta");
  assert.equal(s.espaco, "l2");
  assert.deepEqual(s.datas, ["2026-12-19"]);
  assert.equal(s.hora, "21:00");
  assert.equal(extrairEvento("criar evento Auto de Natal", ESPACOS, HOJE).titulo, "Auto de Natal");
  assert.deepEqual(extrairEvento("", ESPACOS, HOJE).datas, []);
});

test("rascunho pelo chat: a frase corrige, cria ou descarta", async () => {
  const { emendarEvento, comandoDoRascunho, NADA_EXTRAIDO } = await import("../lib/ticketeria/extrair-evento");
  let r = emendarEvento(NADA_EXTRAIDO, "Hamlet no Teatro Guaíra, 20 e 21/12 às 20h, R$ 50", ESPACOS, HOJE).rascunho;
  assert.equal(r.titulo, "Hamlet");
  r = emendarEvento(r, "às 21h", ESPACOS, HOJE).rascunho;
  assert.equal(r.hora, "21:00");
  assert.equal(r.titulo, "Hamlet", "corrigir a hora não mexe no nome");
  r = emendarEvento(r, "e dia 22/12", ESPACOS, HOJE).rascunho;
  assert.deepEqual(r.datas, ["2026-12-20", "2026-12-21", "2026-12-22"]);
  r = emendarEvento(r, "tira o dia 21/12", ESPACOS, HOJE).rascunho;
  assert.deepEqual(r.datas, ["2026-12-20", "2026-12-22"]);
  r = emendarEvento(r, "na Sala Brasil Cultural, com meia", ESPACOS, HOJE).rascunho;
  assert.equal(r.espaco, "l2");
  assert.equal(r.meia, true);
  r = emendarEvento(r, "o nome é Hamlet 2027", ESPACOS, HOJE).rascunho;
  assert.equal(r.titulo, "Hamlet 2027");
  assert.equal(emendarEvento(r, "blá blá", ESPACOS, HOJE).mudou, false);
  assert.equal(comandoDoRascunho("Pode criar"), "criar");
  assert.equal(comandoDoRascunho("ok"), "criar");
  assert.equal(comandoDoRascunho("descarta"), "descartar");
  assert.equal(comandoDoRascunho("crie Hamlet"), null);
});

test("temporada numa frase: de… até…, várias horas, duração e dias da semana (Luan, 18/12/2026)", () => {
  const hoje = "2026-12-18";
  const e = extrairEvento("Cabaré das sombras estreia dia 7 de janeiro e vai ate 13 de maio, sessões as 15h e as 16h, duração de uma hora e meia.", [], hoje);
  assert.equal(e.titulo, "Cabaré das sombras");
  assert.deepEqual(e.periodo, { de: "2027-01-07", ate: "2027-05-13", semana: null, semanas: null, pular: [], conferido: false });
  assert.equal(e.datas.length, 127);
  assert.deepEqual(e.horas, ["15:00", "16:00"]);
  assert.equal(e.duracao, 90);
  assert.equal(e.meia, null, "a meia de \"hora e meia\" não é meia-entrada");
  const quintaADomingo = emendarEvento(e, "só de quinta a domingo", [], hoje).rascunho;
  assert.deepEqual(quintaADomingo.periodo?.semana, [0, 4, 5, 6]);
  assert.ok(quintaADomingo.datas.every(d => [0, 4, 5, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())));
  assert.deepEqual(emendarEvento(e, "tira as 16h", [], hoje).rascunho.horas, ["15:00"]);
  const romeu = extrairEvento("Crie Romeu de 8/1 a 28/2, de quinta a domingo às 20h, 1h30 de duração", [], hoje);
  assert.equal(romeu.titulo, "Romeu");
  assert.deepEqual(romeu.horas, ["20:00"]);
  assert.equal(romeu.duracao, 90);
  assert.deepEqual(romeu.periodo?.semana, [0, 4, 5, 6]);
});

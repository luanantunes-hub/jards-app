import assert from "node:assert/strict";
import test from "node:test";
import { acharEspaco, arrumarSessoes, conferirCartaz, fusoDoEstado, lerDataEscrita, mudarEvento, planoDoEvento, rotuloDeCriar, textoDasFaltas, tipoDaImagem, type Casa, type EventoLido } from "@/lib/ticketeria/cartaz";
import type { CartazDaIA } from "@/lib/ticketeria/cartaz-formato";

const HOJE = "2026-12-24";
const espaco = (id: string, nome: string, cidade: string | null = null, arquivado = false) => ({ id, nome, cidade, fuso: "America/Sao_Paulo", arquivado });
const setor = (id: string, local_id: string, nome: string, lugares: number, sala_id: string | null = null) => ({ id, local_id, sala_id, nome, lugares, arquivado: false });
const CASA: Casa = { espacos: [espaco("g", "Teatro Guaíra", "Curitiba"), espaco("u", "Galpão Azul")], salas: [], setores: [setor("p", "g", "Plateia", 200), setor("b", "g", "Balcão", 80), setor("x", "u", "Pista", 500)] };
const NADA: Casa = { espacos: [], salas: [], setores: [] };
type Lido = CartazDaIA["eventos"][number];
const lido = (x: Partial<Lido>): Lido => ({ titulo: "Macbeth", artista: "", sinopse: "", classificacao: "nao_diz", duracao_minutos: 0, lugar: "", endereco: "", cidade: "", uf: "", lugares: 0, datas: [], temporadas: [], dias_sem_sessao: [], precos: [], outros_precos: "", ...x });
const ler = (x: Partial<Lido>, casa = CASA, hoje = HOJE): EventoLido => conferirCartaz({ e_arte_do_evento: true, eventos: [lido(x)] }, casa, hoje)[0];
const d = (dia: number, mes: number, ano = 0) => ({ dia, mes, ano });
const sessoes = (e: EventoLido) => e.sessoes.map(s => `${s.dia} ${s.hora}`);

test("a data sem ano é a próxima vez que ela chega", () => {
  assert.deepEqual(lerDataEscrita(d(16, 1), "sab", HOJE), { dia: "2027-01-16", passou: false, trocado: false });
  assert.deepEqual(lerDataEscrita(d(30, 12), "nao_diz", HOJE), { dia: "2026-12-30", passou: false, trocado: false });
  assert.deepEqual(lerDataEscrita(d(24, 12), "nao_diz", HOJE), { dia: "2026-12-24", passou: false, trocado: false }, "hoje ainda vale");
  assert.equal(lerDataEscrita(d(31, 2), "nao_diz", HOJE), null, "dia que não existe");
  assert.equal(lerDataEscrita(d(29, 2), "nao_diz", HOJE), null);
});

test("o dia da semana escrito desmascara o cartaz antigo e a data trocada", () => {
  // 12/11 caiu numa quinta em 2026; em 2027 cai numa sexta.
  assert.deepEqual(lerDataEscrita(d(12, 11), "qui", HOJE), { dia: "2026-11-12", passou: true, trocado: false });
  assert.deepEqual(lerDataEscrita(d(16, 1), "dom", HOJE), { dia: "2027-01-16", passou: false, trocado: true });
  const antigo = ler({ datas: [{ data: d(12, 11, 2026), dia_da_semana: "qui", horas: ["20:30"] }] });
  assert.deepEqual(antigo.sessoes, []);
  assert.deepEqual(antigo.avisos, ["As datas do cartaz já passaram"]);
  assert.deepEqual(ler({ datas: [{ data: d(16, 1), dia_da_semana: "dom", horas: ["20:00"] }] }).avisos, ["O cartaz diz domingo, mas 16/01 cai num sábado"]);
  assert.deepEqual(ler({ datas: [{ data: d(15, 1), dia_da_semana: "dom", horas: ["20:00"] }] }).avisos, ["O cartaz diz domingo, mas 15/01 cai numa sexta"]);
});

test("a temporada abre as sessões, cada dia com a sua hora, e pula o que já passou", () => {
  const p = { de: d(8, 1), ate: d(31, 1) };
  const e = ler({ temporadas: [{ ...p, dias_da_semana: ["sex", "sab"], horas: ["20:00"] }, { ...p, dias_da_semana: ["dom"], horas: ["18:00"] }] });
  assert.equal(e.sessoes.length, 12);
  assert.deepEqual(sessoes(e).slice(0, 3), ["2027-01-08 20:00", "2027-01-09 20:00", "2027-01-10 18:00"]);
  // Em cartaz desde novembro até 10 de janeiro: só o que falta.
  assert.deepEqual(sessoes(ler({ temporadas: [{ de: d(20, 11), ate: d(10, 1), dias_da_semana: ["dom"], horas: ["19:00"] }] })), ["2026-12-27 19:00", "2027-01-03 19:00", "2027-01-10 19:00"]);
  // "Até 3 de janeiro", sem começo.
  assert.deepEqual(sessoes(ler({ temporadas: [{ de: d(0, 0), ate: d(3, 1), dias_da_semana: ["sab"], horas: ["20:00", "22:00"] }] })), ["2026-12-26 20:00", "2026-12-26 22:00", "2027-01-02 20:00", "2027-01-02 22:00"]);
  // "8 a 31 de janeiro": o começo sem mês herda o do fim.
  assert.equal(sessoes(ler({ temporadas: [{ de: d(8, 0), ate: d(31, 1), dias_da_semana: ["sex"], horas: ["20:00"] }] }))[0], "2027-01-08 20:00");
  assert.deepEqual(ler({ temporadas: [{ de: d(0, 0), ate: d(0, 0), dias_da_semana: ["sex"], horas: ["20:00"] }] }).avisos, ["O cartaz não diz de quando até quando"]);
  assert.deepEqual(ler({ temporadas: [{ de: d(8, 1), ate: d(10, 1), dias_da_semana: [], horas: ["20:00"] }] }).avisos, ["O cartaz não diz os dias da semana: marquei todos do período"]);
});

// Lido de um cartaz inventado em 24/12/2026: "não haverá sessões de 11 a 14/02" sumia, e os quatro dias seriam criados.
test("os dias em que o cartaz diz que não há sessão ficam de fora", () => {
  const e = ler({ temporadas: [{ de: d(4, 2), ate: d(21, 2), dias_da_semana: ["qui", "sex", "sab"], horas: ["20:00"] }], dias_sem_sessao: [11, 12, 13, 14].map(n => d(n, 2)) });
  assert.deepEqual(e.sessoes.map(s => s.dia.slice(8)), ["04", "05", "06", "18", "19", "20"]);
});

test("hora que falta vira pergunta; repetida some", () => {
  const e = ler({ datas: [{ data: d(16, 1), dia_da_semana: "sab", horas: ["9:30", "25:00", "09:30"] }, { data: d(17, 1), dia_da_semana: "dom", horas: [] }] });
  assert.deepEqual(sessoes(e), ["2027-01-16 09:30", "2027-01-17 null"]);
  assert.ok(planoDoEvento({ ...e, lugar: { ...e.lugar, nome: "Casa" } }, CASA).faltas.includes("a hora de 1 sessão"));
  assert.deepEqual(arrumarSessoes([{ dia: "2027-01-02", hora: null }, { dia: "2027-01-02", hora: "20:00" }]).map(s => s.hora), ["20:00"]);
});

test("acha o espaço já cadastrado, sem confundir cidade nem nome parecido", () => {
  assert.equal(acharEspaco("TEATRO GUAIRA", "Curitiba", CASA.espacos), "g");
  assert.equal(acharEspaco("Teatro Guaíra, Auditório Bento", "", CASA.espacos), "g");
  assert.equal(acharEspaco("Teatro Guaíra", "Recife", CASA.espacos), null, "outra cidade");
  assert.equal(acharEspaco("", "", CASA.espacos), null);
  assert.equal(acharEspaco("Teatro", "", [espaco("1", "Teatro A"), espaco("2", "Teatro B")]), null, "dois servem: pergunta");
  assert.equal(acharEspaco("Galpão Azul", "", [espaco("1", "Galpão Azul", null, true)]), null, "arquivado não");
});

test("os preços vão para os setores do espaço; o que não casa vira pergunta", () => {
  const precos = [{ setor: "PLATEIA", inteira_reais: 120, tem_meia: true }, { setor: "Camarote", inteira_reais: 200, tem_meia: false }];
  const e = ler({ lugar: "Teatro Guaíra", precos });
  assert.deepEqual(e.precos.map(p => p.alvo), ["p", null]);
  assert.deepEqual(planoDoEvento(e, CASA).ingressos, [{ setor: { id: "p" }, lugares: 200, centavos: 12000, meia: true }]);
  assert.ok(planoDoEvento(e, CASA).faltas.includes("o setor de Camarote"));
  // Um preço só, sem setor: a casa toda.
  const um = ler({ lugar: "Teatro Guaíra", precos: [{ setor: "", inteira_reais: 50, tem_meia: true }] });
  assert.deepEqual(planoDoEvento(um, CASA).ingressos.map(i => [i.setor, i.lugares]), [[{ id: "p" }, 200], [{ id: "b" }, 80]]);
  assert.equal(ler({ lugar: "Galpão Azul", precos: [{ setor: "Inteira", inteira_reais: 50, tem_meia: true }] }).precos[0].alvo, "x", "um preço e um setor");
});

test("espaço novo pergunta quantos lugares, e a lotação do cartaz responde", () => {
  const precos = [{ setor: "", inteira_reais: 50, tem_meia: true }];
  const e = ler({ lugar: "Casa do Rio", precos });
  assert.deepEqual([e.precos[0].alvo, e.precos[0].nome], ["novo", "Geral"]);
  assert.ok(planoDoEvento(e, CASA).faltas.includes("quantos lugares há"));
  assert.deepEqual(planoDoEvento(ler({ lugar: "Casa do Rio", precos, lugares: 300 }), CASA).ingressos[0], { setor: { nome: "Geral", lugares: 300 }, lugares: 300, centavos: 5000, meia: true });
  const dois = ler({ lugar: "Casa do Rio", lugares: 300, precos: [{ setor: "Pista", inteira_reais: 50, tem_meia: true }, { setor: "Camarote", inteira_reais: 90, tem_meia: true }] });
  assert.deepEqual(dois.precos.map(p => p.lugares), [null, null], "a lotação da casa não diz a de cada setor");
});

test("gratuito não tem meia, e preço repetido do mesmo setor não vira dois", () => {
  assert.deepEqual(ler({ precos: [{ setor: "", inteira_reais: 0, tem_meia: true }] }, NADA).precos.map(p => [p.centavos, p.meia]), [[0, false]]);
  assert.equal(ler({ precos: [{ setor: "Pista", inteira_reais: 40, tem_meia: false }, { setor: "pista", inteira_reais: 60, tem_meia: false }] }, NADA).precos.length, 1);
});

test("sem lugar não há sessão nem ingresso: o evento nasce só com o que dá", () => {
  const e = ler({ datas: [{ data: d(16, 1), dia_da_semana: "sab", horas: ["20:00"] }], precos: [{ setor: "", inteira_reais: 50, tem_meia: true }] }, NADA);
  const p = planoDoEvento(e, NADA);
  assert.deepEqual([p.sessoes, p.ingressos], [[], []]);
  assert.ok(p.faltas.includes("o lugar"));
});

test("sessão deixada de fora não é criada", () => {
  const e = ler({ lugar: "Teatro Guaíra", datas: [15, 16].map(n => ({ data: d(n, 1), dia_da_semana: "nao_diz" as const, horas: ["20:00"] })) });
  const sem = { ...e, sessoes: e.sessoes.map((s, i) => (i ? s : { ...s, fora: true as const })) };
  assert.deepEqual(planoDoEvento(sem, CASA).sessoes, [{ dia: "2027-01-16", hora: "20:00" }]);
  assert.equal(rotuloDeCriar([e], CASA), "Criar com 2 sessões");
  assert.equal(rotuloDeCriar([sem], CASA), "Criar com 1 sessão");
  assert.equal(rotuloDeCriar([e, e], CASA), "Criar os 2 eventos");
});

test("a programação do mês: uma resposta sobre a casa vale para todos os eventos dela", () => {
  const precos = [{ setor: "", inteira_reais: 50, tem_meia: true }];
  const lista = conferirCartaz({ e_arte_do_evento: false, eventos: [lido({ titulo: "Jazz", lugar: "Casa do Rio", precos }), lido({ titulo: "Slam", lugar: "Casa do Rio", precos }), lido({ titulo: "Fora", lugar: "Outro Lugar", precos })] }, CASA, HOJE);
  const comLugares = mudarEvento(lista, 0, { ...lista[0], precos: [{ ...lista[0].precos[0], lugares: 90 }] }, CASA);
  assert.deepEqual(comLugares.map(e => e.precos[0].lugares), [90, 90, null]);
  const noGuaira = mudarEvento(lista, 1, { ...lista[1], lugar: { ...lista[1].lugar, id: "g", nome: "Teatro Guaíra" } }, CASA);
  assert.deepEqual(noGuaira.map(e => [e.lugar.id, e.precos[0].alvo]), [["g", "todos"], ["g", "todos"], [null, "novo"]]);
  const soONome = mudarEvento(lista, 0, { ...lista[0], titulo: "Jazz na Varanda" }, CASA);
  assert.deepEqual(soONome.map(e => e.titulo), ["Jazz na Varanda", "Slam", "Fora"]);
});

test("o que falta sai numa frase; o fuso vem do estado", () => {
  assert.equal(textoDasFaltas([]), null);
  assert.equal(textoDasFaltas(["a hora"]), "Falta dizer a hora");
  assert.equal(textoDasFaltas(["o lugar", "a hora", "o preço"]), "Falta dizer o lugar, a hora e o preço");
  assert.deepEqual(["AC", "AM", "PE", ""].map(fusoDoEstado), ["America/Rio_Branco", "America/Manaus", "America/Sao_Paulo", "America/Sao_Paulo"]);
});

test("o tipo do arquivo vem dos bytes", () => {
  const b = (...n: number[]) => new Uint8Array([...n, ...Array(12).fill(0)]);
  assert.equal(tipoDaImagem(b(0xff, 0xd8, 0xff)), "image/jpeg");
  assert.equal(tipoDaImagem(b(0x89, 0x50, 0x4e, 0x47)), "image/png");
  assert.equal(tipoDaImagem(new TextEncoder().encode("RIFFxxxxWEBP")), "image/webp");
  assert.equal(tipoDaImagem(new TextEncoder().encode("RIFFxxxxWAVE")), null);
  assert.equal(tipoDaImagem(new TextEncoder().encode("<svg onload=")), null);
});

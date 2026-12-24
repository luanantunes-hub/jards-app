import assert from "node:assert/strict";
import test from "node:test";
import { proximoPasso } from "@/components/ticketeria/RascunhoDoEvento";
import { SEM_LOTACAO, completarComCasa, costumeDaCasa, costumeDasSessoes, levarIngressos, porNosSetores, sugestoesDePreco, textoDosPrecos, type Casa, type SetorDaCasa } from "@/lib/ticketeria/costume-da-casa";
import { NADA_EXTRAIDO, emendarEvento } from "@/lib/ticketeria/extrair-evento";
import { semanasSeguintes } from "@/lib/ticketeria/toque-nas-sessoes";

// Luan, 24/12/2026: a pessoa não dá informação seguida, não clica muito e não digita o que o Jards já sabe.
const setor = (id: string, local_id: string, nome: string, lugares: number): SetorDaCasa => ({ id, local_id, sala_id: `sala-${local_id}`, nome, lugares, arquivado: false });
const ing = (id: string, evento_id: string, setor_id: string, x = {}) => ({ id, evento_id, setor_id, nome: "Inteira", categoria: "inteira" as const, limite_por_pedido: 6, publico: true, ordem: 0, arquivado: false, meia_de: null as string | null, ...x });
const lote = (id: string, ingresso_id: string, preco_centavos: number, quantidade: number, ordem = 0) => ({ id, ingresso_id, nome: `Lote ${ordem + 1}`, ordem, preco_centavos, quantidade, vendas_inicio: null, vendas_fim: "2027-01-10T00:00:00Z" });
const ses = (evento_id: string, local_id: string, inicio: string, x = {}) => ({ evento_id, local_id, sala_id: `sala-${local_id}`, inicio, fim: null as string | null, abertura_portas: null as string | null, ...x });
const CASA: Casa = {
  eventos: [{ id: "macbeth", titulo: "Macbeth" }, { id: "jazz", titulo: "Noite de jazz" }, { id: "coro", titulo: "Coro" }],
  locais: [{ id: "t", nome: "Teatro", fuso: "America/Sao_Paulo", arquivado: false }, { id: "g", nome: "Galpão", fuso: "America/Sao_Paulo", arquivado: false }, { id: "vazio", nome: "Praça", fuso: "America/Sao_Paulo", arquivado: false }],
  salas: ["t", "g", "vazio"].map(l => ({ id: `sala-${l}`, local_id: l, nome: "Sala única", ordem: 0, arquivado: false })),
  setores: [setor("tp", "t", "Plateia", 200), setor("tb", "t", "Balcão", 80), setor("gp", "g", "Pista", 500)],
  sessoes: [...Array.from({ length: 12 }, (_, i) => ses("macbeth", "g", `2027-02-${10 + i}T00:00:00Z`)), ses("jazz", "t", "2027-01-15T23:00:00Z", { abertura_portas: "2027-01-15T22:15:00Z", fim: "2027-01-16T00:30:00Z" }), ses("coro", "t", "2027-01-10T23:00:00Z", { abertura_portas: "2027-01-10T22:15:00Z", fim: "2027-01-11T00:30:00Z" })],
  ingressos: [ing("m1", "macbeth", "gp"), ing("j1", "jazz", "tp"), ing("j1m", "jazz", "tp", { nome: "Meia-entrada", categoria: "meia", meia_de: "j1", ordem: 1 }), ing("j2", "jazz", "tb", { ordem: 2 }), ing("c1", "coro", "tp"), ing("c2", "coro", "tb", { ordem: 1 })],
  lotes: [lote("lm", "m1", 7000, 500), lote("l1", "j1", 6000, 100), lote("l1b", "j1", 8000, 100, 1), lote("l1m", "j1m", 3000, 100), lote("l2", "j2", 4000, 80), lote("lc1", "c1", 3000, 200), lote("lc2", "c2", 3000, 80)],
};
const doEvento = (e: string) => ({ setores: CASA.setores, lotes: CASA.lotes, ingressos: CASA.ingressos.filter(i => i.evento_id === e) }), do_ = (l: string) => CASA.setores.filter(s => s.local_id === l);

test("o jeito de sempre: uma temporada longa não fala pela casa, e portas e duração vêm junto", () => {
  assert.deepEqual(costumeDaCasa(CASA), { local: "t", sala: "sala-t", hora: "20:00", portas: 45, duracao: 90 });
  assert.equal(costumeDasSessoes([], () => "America/Sao_Paulo"), null);
  assert.equal(costumeDaCasa({ ...CASA, sessoes: [] }), null, "casa nova: pergunta, não chuta");
});

test("evento novo: com o nome e o dia já dá para criar, e o que a pessoa disse nunca muda", () => {
  const hoje = "2026-12-24", locais = CASA.locais.map(l => ({ id: l.id, titulo: l.nome, cidade: null, uf: null, fuso: l.fuso, arquivado: false }));
  const passo = (r: typeof NADA_EXTRAIDO) => { const c = completarComCasa(r, CASA); return { c, passo: proximoPasso(c.r, locais, hoje, { casa: CASA, temPreco: c.preco !== null }) }; };
  assert.equal(passo({ ...NADA_EXTRAIDO, titulo: "Hamlet" }).passo.pergunta, "Quando vai ser?");
  const pronto = passo({ ...NADA_EXTRAIDO, titulo: "Hamlet", datas: ["2027-03-05"] });
  assert.equal(pronto.passo.pergunta, "Tudo certo. Pode criar?");
  assert.deepEqual([pronto.c.r.espaco, pronto.c.r.horas, pronto.c.r.duracao, pronto.c.preco?.texto, pronto.c.preco?.de], ["t", ["20:00"], 90, "Plateia R$ 60 e Balcão R$ 40", "Noite de jazz"]);
  const dito = completarComCasa({ ...NADA_EXTRAIDO, titulo: "Hamlet", horas: ["18:00"], hora: "18:00", espaco: "g", preco: 2500 }, CASA);
  assert.deepEqual([dito.r.horas, dito.r.espaco, dito.r.preco, dito.preco, dito.daCasa], [["18:00"], "g", 2500, null, []]);
  assert.equal(completarComCasa({ ...NADA_EXTRAIDO, evento: { id: "macbeth", titulo: "Macbeth" } }, CASA).r.espaco, null, "mudar um evento que existe não troca nada sozinho");
  assert.equal(completarComCasa(NADA_EXTRAIDO, null).daCasa.length, 0);
  // Toda resposta pronta da casa é uma frase que o chat entende.
  for (const r of [{ ...NADA_EXTRAIDO, titulo: "Hamlet", datas: ["2027-03-05"] }, { ...NADA_EXTRAIDO, titulo: "Hamlet", datas: ["2027-03-05"], espaco: "g" }, { ...NADA_EXTRAIDO, titulo: "Hamlet", datas: ["2027-03-05"], espaco: "g", horas: ["18:00"], hora: "18:00" }])
    for (const o of proximoPasso(r, locais, hoje, { casa: CASA }).opcoes) assert.ok(emendarEvento(r, o.frase, locais, hoje).mudou, o.frase);
});

test("os ingressos vão com o evento: mesmo nome fica com o mesmo preço, e a parte dos lotes acompanha o tamanho", () => {
  const novo = [setor("n1", "n", "Balcão", 40), setor("n2", "n", "Plateia", 300)], { prontos, faltam } = porNosSetores(doEvento("jazz"), novo, { local: "t", janelas: true });
  assert.equal(faltam.length, 0);
  assert.equal(textoDosPrecos(prontos, novo), "Balcão R$ 40 e Plateia R$ 60");
  const plateia = prontos.find(p => p.setor_id === "n2")!;
  assert.deepEqual(plateia.lotes.map(l => [l.preco_centavos, l.quantidade, l.vendas_fim]), [[6000, 150, "2027-01-10T00:00:00Z"], [8000, 150, "2027-01-10T00:00:00Z"]]);
  assert.equal(plateia.meia, "Meia-entrada");
  assert.equal(prontos.find(p => p.setor_id === "n1")!.meia, null);
});

test("um preço só vale para todos os setores; com vários preços, o setor que sobra fica sem preço em vez de ganhar um chute", () => {
  const tres = [setor("a", "n", "Pista", 100), setor("b", "n", "Mesas", 50), setor("c", "n", "Camarotes", 20)];
  assert.equal(textoDosPrecos(porNosSetores(doEvento("coro"), tres).prontos, tres), "R$ 30");
  const r = porNosSetores(doEvento("jazz"), tres);
  assert.deepEqual([r.prontos.length, r.faltam.map(s => s.nome)], [2, ["Camarotes"]]);
  assert.ok(!sugestoesDePreco(CASA, tres).some(s => s.de === "Noite de jazz"), "sugestão que não preenche tudo não aparece");
});

test("os preços sugeridos são os que a casa cobrou, primeiro os daquele lugar, sem repetir", () => {
  assert.deepEqual(sugestoesDePreco(CASA, do_("t")).map(s => [s.texto, s.de]), [["Plateia R$ 60 e Balcão R$ 40", "Noite de jazz"], ["R$ 30", "Coro"], ["R$ 70", "Macbeth"]]);
  assert.ok(!sugestoesDePreco(CASA, do_("t"), { evento: "jazz" }).some(s => s.de === "Noite de jazz"));
  assert.deepEqual(sugestoesDePreco({ ...CASA, ingressos: [], eventos: [] }, do_("t")), []);
});

test("mudar de lugar: rascunho leva os ingressos sem perguntar; com venda, não põe lugar a mais à venda", () => {
  const base = { catalogo: doEvento("jazz"), local: "g", salas: CASA.salas }, data = (vendidos: number | null) => [{ local_id: "t", sala_id: "sala-t", vendidos }];
  const r = levarIngressos({ ...base, sessoes: data(null), situacao: "rascunho" });
  assert.deepEqual([r.prontos.length, r.texto, r.aviso], [1, ", com R$ 60 com meia", null]);
  assert.equal(levarIngressos({ ...base, sessoes: data(0), situacao: "publicado" }).prontos.length, 1);
  for (const vendidos of [34, null]) { const v = levarIngressos({ ...base, sessoes: data(vendidos), situacao: "publicado" }); assert.equal(v.prontos.length, 0); assert.match(v.aviso ?? "", /ingressos não vão junto/); }
  assert.equal(levarIngressos({ ...base, local: "vazio", sessoes: data(0), situacao: "rascunho" }).aviso, SEM_LOTACAO);
  assert.deepEqual(levarIngressos({ ...base, local: "t", sessoes: data(0), situacao: "rascunho" }), { prontos: [], texto: "", aviso: null });
  // O lugar que acabou de nascer ainda não está na lista de salas da tela.
  assert.equal(levarIngressos({ ...base, local: "n", setoresNovos: [setor("n1", "n", "Plateia", 50), setor("n2", "n", "Balcão", 10)], sessoes: data(0), situacao: "rascunho" }).texto, ", com Plateia R$ 60 e Balcão R$ 40");
});

test("a temporada semanal sai de um dia só", () => assert.deepEqual(semanasSeguintes("2026-12-24", 3), ["2026-12-31", "2027-01-07", "2027-01-14"]));

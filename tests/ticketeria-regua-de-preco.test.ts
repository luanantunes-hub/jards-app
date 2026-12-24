import assert from "node:assert/strict";
import test from "node:test";
import { alvoDaRegua, casaCheia, lerRegua, limitesDaRegua, mudancasDaRegua, oQueACasaJaViu, partesDoLote, precoCheioDaNoite, precoNaProporcao, quandoCompensa, rendeCadaIngresso, type ParteDaLeitura } from "@/lib/ticketeria/regua-de-preco";
import type { LinhaDoQuadro } from "@/lib/ticketeria/precificacao";
import type { CatalogoDoToque, SessaoTocavel } from "@/lib/ticketeria/toque-nas-sessoes";

const AGORA = Date.parse("2026-12-24T12:00:00Z");
const s = (id: string): SessaoTocavel => ({ id, local_id: "t", sala_id: "a", inicio: "2027-01-14T23:00:00Z", fim: null, abertura_portas: null, fuso: "America/Sao_Paulo", situacao: "agendada", vendidos: 0, lugares: 200, esgotou: false, direcao: null, motivo: null });
const lote = (id: string, ingresso_id: string, preco_centavos: number, ordem = 0) => ({ id, ingresso_id, ordem, preco_centavos, vendas_inicio: null, vendas_fim: null });
const C: CatalogoDoToque = {
  setores: [{ id: "pl", local_id: "t", sala_id: "a", nome: "Plateia" }, { id: "vip", local_id: "t", sala_id: "a", nome: "VIP" }],
  ingressos: [{ id: "i", setor_id: "pl", categoria: "inteira", arquivado: false, meia_de: null }, { id: "m", setor_id: "pl", categoria: "meia", arquivado: false, meia_de: "i" }, { id: "v", setor_id: "vip", categoria: "inteira", arquivado: false, meia_de: null }],
  lotes: [lote("l1", "i", 6000), lote("l2", "i", 8000, 1), lote("lm", "m", 3000), lote("lv", "v", 12000)], precos: [{ sessao_id: "s2", lote_id: "l1", preco_centavos: 5000 }],
};
const parte = (mais: Partial<ParteDaLeitura> = {}): ParteDaLeitura => ({ sessaoId: "s1", lugares: 200, vendidos: 50, faixaBaixo: 120, faixaAlto: 180, previsaoPorcento: 75, arrecadadoCentavos: 250_000, rendePorIngressoCentavos: 5000, ...mais });

test("a régua mostra o preço à venda do setor escolhido; com preços diferentes, move todos na mesma proporção", () => {
  assert.deepEqual(alvoDaRegua([s("s1")], C, "Plateia", AGORA), { setores: [{ nome: "Plateia", ids: ["pl"] }, { nome: "VIP", ids: ["vip"] }], de: 6000, precos: [6000], proximos: [8000] });
  assert.deepEqual(alvoDaRegua([s("s1"), s("s2")], C, null, AGORA)?.precos, [5000, 6000, 12000]);
  assert.equal(alvoDaRegua([{ ...s("s1"), local_id: "outro" }], C, null, AGORA), null);
  const m = mudancasDaRegua([s("s1")], C, null, 6000, 7200, AGORA);
  assert.deepEqual(m.map(x => [x.lote, x.antes, x.de, x.para]), [["l1", null, 6000, 7200], ["lv", null, 12000, 14400], ["l2", null, 8000, 9600]]);
  assert.deepEqual(mudancasDaRegua([s("s2")], C, "Plateia", 5000, 5500, AGORA).map(x => [x.lote, x.antes, x.para]), [["l1", 5000, 5500], ["l2", null, 8800]]);
  assert.deepEqual(mudancasDaRegua([s("s1")], C, null, 6000, 6000, AGORA), []);
});

test("a régua vai da metade ao dobro e estica até o valor escrito; o preço nunca chega a zero", () => {
  assert.deepEqual([limitesDaRegua(6000), limitesDaRegua(6000, 30000), limitesDaRegua(50)], [{ min: 3000, max: 12000, passo: 100 }, { min: 3000, max: 30000, passo: 100 }, { min: 50, max: 100, passo: 50 }]);
  assert.equal(limitesDaRegua(6090).min % 100, 0);
  assert.equal(precoNaProporcao(100, 6000, 3000), 50);
});

test("quanto fecha: o que já entrou mais o que falta vender, no preço novo", () => {
  const l = lerRegua([parte()], 6000, 7500)!;
  assert.deepEqual([l.hoje, l.fecha], [{ baixo: 600_000, alto: 900_000 }, { baixo: 687_500, alto: 1_062_500 }]);
  // Faltam 100 vendas para o previsto (150); a 25% mais caro, 80 rendem o mesmo.
  assert.deepEqual([l.previsto, l.empata, l.naoCabe], [150, 130, false]);
  assert.equal(quandoCompensa(l, 6000, 7500), "Compensa se você perder até 20 das 100 vendas que ainda devem vir");
});

test("mais barato: quantas vendas a mais empatam, e quando nem a casa cheia empata", () => {
  const l = lerRegua([parte()], 6000, 5000)!;
  assert.equal(l.empata, 170);
  assert.equal(quandoCompensa(l, 6000, 5000), "Só compensa se vender 20 a mais que o previsto");
  const demais = lerRegua([parte()], 6000, 3000)!;
  assert.equal(demais.naoCabe, true);
  assert.equal(quandoCompensa(demais, 6000, 3000), "Nem com a casa cheia rende o que deve render hoje");
  assert.equal(quandoCompensa(l, 6000, 6000), null);
});

test("sem previsão não há número inventado: a leitura é nula, e a sessão sem previsão fica fora da conta e é contada à parte", () => {
  const sem = parte({ sessaoId: "s2", faixaBaixo: null, faixaAlto: null });
  assert.equal(lerRegua([sem], 6000, 7000), null);
  assert.equal(lerRegua([parte({ rendePorIngressoCentavos: null })], 6000, 7000), null);
  const l = lerRegua([parte(), sem], 6000, 6000)!;
  assert.deepEqual([l.comPrevisao, l.semPrevisao, l.lugares], [1, 1, 200]);
  assert.equal(casaCheia([{ lugares: 200, vendidos: 50, arrecadadoCentavos: 250_000, precoVigenteCentavos: 6000 }], 6000, 7000), 250_000 + 150 * 7000);
  assert.equal(casaCheia([], 6000, 7000), null);
});

test("a previsão nunca fica abaixo do vendido nem acima dos lugares; sem venda por vir, não há o que compensar", () => {
  const l = lerRegua([parte({ vendidos: 160, faixaBaixo: 120, faixaAlto: 240, previsaoPorcento: 70 })], 6000, 9000)!;
  assert.deepEqual([l.baixo, l.alto, l.previsto], [160, 200, 160]);
  assert.equal(quandoCompensa(l, 6000, 9000), null);
  const uma = lerRegua([parte({ vendidos: 149 })], 6000, 6100)!;
  assert.equal(quandoCompensa(uma, 6000, 6100), "Só compensa se você não perder nenhuma venda");
});

test("o que a casa já viu perto do preço, sem dizer que o preço foi a causa", () => {
  const n = (precoCentavos: number, vendidos: number) => ({ setorId: "pl", precoCentavos, vendidos, lugares: 200 });
  const noites = [n(6000, 124), n(6500, 182), n(9000, 60)];
  assert.equal(oQueACasaJaViu(noites, 6200), "Perto desse preço, 2 sessões suas venderam de 62% a 91% dos lugares");
  assert.equal(oQueACasaJaViu(noites, 9000), "Perto desse preço, uma sessão sua vendeu 30% dos lugares");
  assert.equal(oQueACasaJaViu(noites, 12000), null);
});

test("cada ingresso rende menos que o preço cheio quando há meia e cortesia; com pouca venda, não se sabe", () => {
  assert.equal(rendeCadaIngresso([{ quantidade: 5, centavos: 6000 }, { quantidade: 4, centavos: 3000 }, { quantidade: 1, centavos: 0 }]), 4200);
  assert.equal(rendeCadaIngresso([{ quantidade: 3, centavos: 6000 }]), null);
  assert.equal(precoCheioDaNoite([{ quantidade: 5, centavos: 6000, meia: false }, { quantidade: 9, centavos: 8000, meia: false }, { quantidade: 30, centavos: 4000, meia: true }]), 8000);
  assert.equal(precoCheioDaNoite([{ quantidade: 3, centavos: 4000, meia: true }, { quantidade: 1, centavos: 0, meia: false }]), 8000);
  assert.equal(precoCheioDaNoite([{ quantidade: 3, centavos: 0, meia: false }]), null);
});

test("no lote, a conta é das sessões que seguem o preço dele, e só quando ele é o único à venda no setor", () => {
  const linha = (sessaoId: string, setorId: string) => ({ sessaoId, setorId }) as LinhaDoQuadro, linhas = [linha("s1", "pl"), linha("s2", "pl"), linha("s1", "vip")];
  const l = (id: string) => C.lotes.find(x => x.id === id)!;
  assert.deepEqual(partesDoLote(l("l1"), C, linhas, AGORA).map(x => x.sessaoId), ["s1"]);
  assert.deepEqual(partesDoLote(l("l2"), C, linhas, AGORA), []);
  const dois = { ...C, ingressos: [...C.ingressos, { id: "o", setor_id: "pl", categoria: "outra" as const, arquivado: false, meia_de: null }], lotes: [...C.lotes, lote("lo", "o", 9000)] };
  assert.deepEqual(partesDoLote(l("l1"), dois, linhas, AGORA), []);
});

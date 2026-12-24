import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { AJUSTE_ZERADO, acoesDoToque, ajustarQuando, ajusteMexeu, direcaoDaSessao, horaDeSempre, juntarAoToque, montarNovas, mudancasDePreco, sessaoAMais, somarNaHora, nomeDoToque, precoComPasso, precoDaSessao, quemJaComprou, repetirNaOutraSemana, type AcaoDoToque, type CatalogoDoToque, type SessaoTocavel } from "../lib/ticketeria/toque-nas-sessoes";

const AGORA = Date.parse("2026-12-24T12:00:00Z"), F = "America/Sao_Paulo";
const s = (id: string, dia: string, mais: Partial<SessaoTocavel> = {}): SessaoTocavel => ({ id, local_id: "t", sala_id: "sala", inicio: `${dia}T23:00:00.000Z`, fim: null, abertura_portas: null, fuso: F, situacao: "agendada", vendidos: 0, lugares: 200, esgotou: false, direcao: null, motivo: null, ...mais });
const lote = (id: string, ingresso_id: string, preco_centavos: number, ordem = 0, mais = {}) => ({ id, ingresso_id, ordem, preco_centavos, vendas_inicio: null, vendas_fim: null, ...mais });
const C: CatalogoDoToque = {
  setores: [{ id: "plateia", local_id: "t", sala_id: "sala", nome: "Plateia" }, { id: "outro", local_id: "x", sala_id: "y", nome: "Outro" }],
  ingressos: [{ id: "i", setor_id: "plateia", categoria: "inteira", arquivado: false, meia_de: null }, { id: "m", setor_id: "plateia", categoria: "meia", arquivado: false, meia_de: "i" }, { id: "c", setor_id: "plateia", categoria: "cortesia", arquivado: false, meia_de: null }, { id: "longe", setor_id: "outro", categoria: "inteira", arquivado: false, meia_de: null }],
  lotes: [lote("l0", "i", 4000, 0, { vendas_fim: "2026-12-01T00:00:00Z" }), lote("l1", "i", 6000, 1), lote("lm", "m", 3000, 1), lote("lc", "c", 0), lote("lx", "longe", 9000)],
  precos: [{ sessao_id: "sab", lote_id: "l1", preco_centavos: 8000 }],
};
const [qui, sex, sab, dom, sex2] = [s("qui", "2027-01-14"), s("sex", "2027-01-15"), s("sab", "2027-01-16"), s("dom", "2027-01-17"), s("sex2", "2027-01-22")];
const TODAS = [qui, sex, sab, dom, sex2];
const pede = (tocadas: SessaoTocavel[], mais = {}) => acoesDoToque({ tocadas, todas: TODAS, catalogo: C, situacaoDoEvento: "publicado", extra: null, agora: AGORA, ...mais });
const nomes = (a: AcaoDoToque[]) => a.map(x => x.rotulo);

test("o preço muda só nos lotes que a sessão cobra: sem meia, cortesia, lote encerrado nem ingresso de outro espaço", () => {
  assert.deepEqual(mudancasDePreco([sex, sab], C, -10, AGORA), [{ sessao: "sex", lote: "l1", antes: null, de: 6000, para: 5400 }, { sessao: "sab", lote: "l1", antes: 8000, de: 8000, para: 7200 }]);
  assert.equal(precoDaSessao(sab, C, AGORA), "R$ 80,00".replace(" ", precoDaSessao(sab, C, AGORA)!.charAt(2)));
  assert.equal(precoDaSessao({ ...sex, local_id: "sem" }, C, AGORA), null);
});

test("o passo do preço é em reais inteiros, nunca zero nem de graça", () => {
  assert.deepEqual([precoComPasso(6000, -10), precoComPasso(2500, 10), precoComPasso(500, 10), precoComPasso(20, -10), precoComPasso(10, -10)], [5400, 2800, 550, 10, 10]);
});

test("a ação que os números pedem vem primeiro e em destaque; sem comparação, nenhuma se destaca", () => {
  const fraca = { ...qui, direcao: "baixar" as const, motivo: "Vende abaixo." }, forte = { ...sex, direcao: "subir" as const };
  const a = pede([fraca]);
  assert.deepEqual(nomes(a.acoes), ["Baixar 10%", "Subir 10%", "Mudar dia, hora ou lugar", "Repetir em outra semana", "Cancelar a sessão"]);
  assert.deepEqual([a.porque, (a.acoes[0] as { forte: boolean }).forte, (a.acoes[1] as { forte: boolean }).forte], ["Vende abaixo.", true, false]);
  assert.equal(nomes(pede([forte]).acoes)[0], "Subir 10%");
  const mistas = pede([fraca, forte]);
  assert.ok(mistas.acoes.every(x => !("forte" in x) || !x.forte));
  assert.equal(mistas.porque, null);
});

test("esgotada: sem preço, com a sessão a mais só quando há procura medida", () => {
  const cheia = { ...sab, esgotou: true, vendidos: 200 };
  const extra = { local_id: "t", sala_id: "sala", inicio: "2027-01-17T21:00:00.000Z", fim: null, abertura_portas: null, fuso: F, previsao: "140 a 180 de 200 lugares" };
  assert.deepEqual(nomes(pede([cheia], { extra }).acoes).slice(0, 2), ["Abrir outra dom. 17/01, 18h", "Mudar dia, hora ou lugar"]);
  assert.ok(!nomes(pede([cheia]).acoes).some(n => /%|Abrir/.test(n)));
  assert.ok(!nomes(pede([sex], { extra }).acoes).some(n => /Abrir/.test(n)));
});

test("rascunho apaga, publicado cancela, cancelada volta, passada só se repete", () => {
  assert.ok(nomes(pede([sex, sab], { situacaoDoEvento: "rascunho" }).acoes).includes("Apagar todas"));
  assert.deepEqual(nomes(pede([{ ...sex, situacao: "cancelada" }]).acoes), ["Desfazer o cancelamento"]);
  assert.deepEqual(nomes(pede([s("v", "2026-12-18", { situacao: "realizada" })]).acoes), ["Repetir em outra semana"]);
  assert.deepEqual(pede([{ ...sex, situacao: "cancelada" }, sab]).acoes, []);
  assert.deepEqual(pede([sex], { situacaoDoEvento: "cancelado" }).acoes, []);
});

test("repetir pula a semana que já tem sessão e as que já passaram", () => {
  assert.equal(repetirNaOutraSemana([sex], TODAS, AGORA)![0].inicio.slice(0, 10), "2027-01-29");
  assert.equal(repetirNaOutraSemana([s("v", "2026-12-04")], TODAS, AGORA)![0].inicio.slice(0, 10), "2026-12-25");
  assert.deepEqual(repetirNaOutraSemana([qui, sab], TODAS, AGORA)!.map(n => n.inicio.slice(0, 10)), ["2027-01-21", "2027-01-23"]);
});

test("juntar: as outras do mesmo dia, as que vendem pouco e todas, sem grupo repetido", () => {
  assert.deepEqual(juntarAoToque([sex], TODAS), [{ rotulo: "a outra sexta", ids: ["sex2"] }, { rotulo: "todas as outras 4", ids: ["qui", "sab", "dom", "sex2"] }]);
  const fracas = TODAS.map(x => (x.id === "qui" || x.id === "dom" ? { ...x, direcao: "baixar" as const } : x));
  assert.deepEqual(juntarAoToque([fracas[0]], fracas)[0], { rotulo: "a outra que vende pouco", ids: ["dom"] });
  assert.deepEqual(juntarAoToque([sex], [sex, sex2]).length, 1);
  assert.deepEqual(juntarAoToque(TODAS, TODAS), []);
});

test("mudar o quando leva as portas e o fim junto, e deixa trocar cada um", () => {
  const x = { inicio: "2027-01-15T23:00:00.000Z", fim: "2027-01-16T01:00:00.000Z", abertura_portas: "2027-01-15T22:00:00.000Z" };
  assert.deepEqual(ajustarQuando(x, { dias: 1, minutos: -30 }), { inicio: "2027-01-16T22:30:00.000Z", fim: "2027-01-17T00:30:00.000Z", abertura_portas: "2027-01-16T21:30:00.000Z" });
  assert.deepEqual(ajustarQuando(x, { dias: 0, minutos: 0, portas: 30, duracao: null }), { inicio: x.inicio, fim: null, abertura_portas: "2027-01-15T22:30:00.000Z" });
  assert.equal(ajusteMexeu(AJUSTE_ZERADO), false);
  assert.equal(ajusteMexeu({ ...AJUSTE_ZERADO, portas: null }), true);
});

test("mudar ou cancelar avisa quantos já compraram, e não finge saber quando não sabe", () => {
  assert.match(quemJaComprou([{ ...sex, vendidos: 34 }, sab], "publicado")!, /^34 ingressos já foram vendidos/);
  assert.match(quemJaComprou([{ ...sex, vendidos: null }], "publicado")!, /^Se já houve venda/);
  assert.equal(quemJaComprou([sex], "publicado"), null);
  assert.equal(quemJaComprou([{ ...sex, vendidos: null }], "rascunho"), null);
  assert.deepEqual([nomeDoToque([sex]), nomeDoToque([sex, sab])], ["sex. 15/01, 20h", "2 sessões"]);
});

test("sessões novas: pula a repetida e a que já passou, e leva portas e duração", () => {
  const r = montarNovas({ dias: ["2027-01-20", "2027-01-15", "2026-12-24"], hora: "20:00", local: "t", sala: "sala", fuso: F, portas: 60, duracao: 90, todas: TODAS, agora: Date.parse("2026-12-24T23:30:00Z") });
  assert.deepEqual([r.novas, r.repetidas, r.passadas], [[{ local_id: "t", sala_id: "sala", inicio: "2027-01-20T23:00:00.000Z", fim: "2027-01-21T00:30:00.000Z", abertura_portas: "2027-01-20T22:00:00.000Z" }], 1, 1]);
  assert.deepEqual([horaDeSempre(TODAS), horaDeSempre([]), somarNaHora("23:30", 60), somarNaHora("00:00", -30)], ["20:00", "20:00", "00:30", "23:30"]);
});

test("a sessão a mais sai da primeira opção livre, só quando alguma esgotou; direções que se contradizem não viram conselho", () => {
  const opcoes = [{ dia: "2027-01-17", hora: "20:00", baixo: 140, alto: 180, lugares: 200 }, { dia: "2027-01-17", hora: "17:00", baixo: 120, alto: 160, lugares: 200 }];
  assert.equal(sessaoAMais(opcoes, TODAS, AGORA), null);
  const extra = sessaoAMais(opcoes, TODAS.map(x => (x.id === "sab" ? { ...x, esgotou: true } : x)), AGORA);
  assert.deepEqual([extra?.inicio, extra?.previsao], ["2027-01-17T20:00:00.000Z", "120 a 160 de 200 lugares"]);
  const l = (direcao: "subir" | "baixar" | "sem_comparacao") => ({ sugestao: { direcao, motivo: direcao } });
  assert.deepEqual([direcaoDaSessao([l("subir"), l("sem_comparacao")]).direcao, direcaoDaSessao([l("subir"), l("baixar")]).direcao, direcaoDaSessao([]).direcao], ["subir", null, null]);
});

test("a página do evento se usa tocando: a conversa nasce recolhida e os botões não mandam para ela", () => {
  const pagina = readFileSync("app/(dashboard)/ingressos/eventos/[id]/page.tsx", "utf8"), chat = readFileSync("components/ticketeria/ChatDoEvento.tsx", "utf8");
  assert.match(pagina, /\[conversa, setConversa\] = useState\(false\)/);
  assert.doesNotMatch(chat, /abrir-conversa/, "sem botão próprio");
  for (const f of ["SessoesPorToque", "IngressosPorToque"]) assert.match(readFileSync(`components/ticketeria/${f}.tsx`, "utf8"), /Pedir de outro jeito/);
  assert.doesNotMatch(pagina, /onClick=\{\(\) => pedirAoChat/);
});

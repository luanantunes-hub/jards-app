import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { DIAS_DE_SOSSEGO, lerDepois, montarDecisoes, parDaEspera, pedeDecisoes, precoMudou, sossegarAte, type CasaParaDecidir, type Decisao, type EventoParaDecidir } from "@/lib/ticketeria/decisoes";
import type { LinhaDoQuadro } from "@/lib/ticketeria/precificacao";
import type { SessaoTocavel } from "@/lib/ticketeria/toque-nas-sessoes";

const AGORA = Date.parse("2026-12-24T12:00:00Z"), DIA = 86_400_000, F = "America/Sao_Paulo";
const claro = (t: string | null | undefined) => (t ?? "").replace(/\u00a0/g, " ");
const sessao = (id: string, d: string, m: Partial<SessaoTocavel> = {}): SessaoTocavel => ({ id, local_id: "t", sala_id: "a", inicio: `${d}T23:00:00.000Z`, fim: null, abertura_portas: null, fuso: F, situacao: "agendada", vendidos: 40, lugares: 200, esgotou: false, direcao: null, motivo: null, ...m });
const linha = (sessaoId: string, direcao: LinhaDoQuadro["sugestao"]["direcao"], m: Partial<LinhaDoQuadro> = {}): LinhaDoQuadro => ({
  sessaoId, setorId: "pl", setor: "Plateia", inicio: "", fuso: F, lugares: 200, vendidos: 40, diasAteASessao: 15, precoBaseCentavos: 6000, precoVigenteCentavos: 6000, precoProprio: false,
  previsaoPorcento: 45, faixaBaixo: 70, faixaAlto: 110, parecidos: 3, selo: null, sugestao: { direcao, motivo: "" }, arrecadadoCentavos: 200_000, rendePorIngressoCentavos: 4500, ...m,
});
const evento = (m: Partial<EventoParaDecidir> = {}): EventoParaDecidir => ({
  id: "ev", titulo: "Macbeth", situacao: "publicado", criadoEm: "2026-11-01T12:00:00Z", sessoes: [sessao("s1", "2027-01-08")],
  catalogo: { setores: [{ id: "pl", local_id: "t", sala_id: "a", nome: "Plateia" }], ingressos: [{ id: "i", setor_id: "pl", categoria: "inteira", arquivado: false, meia_de: null }], lotes: [{ id: "l", ingresso_id: "i", ordem: 0, preco_centavos: 6000, vendas_inicio: null, vendas_fim: null }], precos: [] },
  precoRecente: new Set(), ultimaSessaoCriadaEm: "2026-11-01T12:00:00Z", quadro: null, procura: null, ...m,
});
const casa = (eventos: EventoParaDecidir[], m: Partial<CasaParaDecidir> = {}): CasaParaDecidir => ({ eventos, espera: { sessoes: [] }, inicioDaSessao: new Map(), avisouHoje: new Set(), contaAprovada: true, ...m });
const quadro = (...linhas: LinhaDoQuadro[]) => ({ linhas, referencia: null, noites: [] });
const uma = (e: EventoParaDecidir): Decisao | undefined => montarDecisoes(casa([e]), AGORA)[0];

test("vendendo pouco: a pergunta traz o preço pronto, o porquê em números da casa e o que a conta não sabe", () => {
  const d = uma(evento({ quadro: quadro(linha("s1", "baixar")) }));
  assert.ok(d?.tipo === "preco");
  assert.match(claro(d.pergunta), /^Baixar o ingresso de Macbeth para R\$ 54(,00)?\?$/);
  assert.match(claro(d.sim), /^Baixar para R\$ 54/);
  assert.equal(d.porque, "Vendeu 40 de 200 lugares e faltam 15 dias. No cenário mais forte, chega a 55% da casa, pelo que sessões parecidas suas venderam.");
  assert.match(claro(d.conta), /^Só compensa se vender 6 a mais que o previsto\. O Jards não sabe quantas vendas o preço menor traz\.$/);
  assert.deepEqual(d.mudancas, [{ sessao: "s1", lote: "l", antes: null, de: 6000, para: 5400 }]);
});

test("vendendo muito: sugere subir, e diz até quantas vendas dá para perder", () => {
  const d = uma(evento({ sessoes: [sessao("s1", "2027-01-08", { vendidos: 150 })], quadro: quadro(linha("s1", "subir", { vendidos: 150, previsaoPorcento: 98, faixaBaixo: 188, faixaAlto: 200 })) }));
  assert.ok(d?.tipo === "preco");
  assert.match(claro(d.pergunta), /^Subir o ingresso de Macbeth para R\$ 66/);
  assert.match(d.porque, /No cenário mais fraco, chega a 94% da casa/);
  assert.match(claro(d.conta), /^Compensa se você perder até 4 das 46 vendas/);
});

test("várias sessões do mesmo evento viram uma pergunta só, no plural", () => {
  const d = uma(evento({ sessoes: [sessao("s1", "2027-01-08"), sessao("s2", "2027-01-09")], quadro: quadro(linha("s1", "baixar"), linha("s2", "baixar")) }));
  assert.ok(d?.tipo === "preco");
  assert.match(claro(d.pergunta), /em 2 sessões\?$/);
  assert.match(d.porque, /^Venderam 80 de 400 lugares e faltam 15 dias para a primeira\. No cenário mais forte, chegam a 55%/);
  assert.equal(d.mudancas.length, 2);
  assert.deepEqual(d.sessoes, [{ quando: "sex. 08/01, 20h", venda: { vendidos: 40, lugares: 200 } }, { quando: "sáb. 09/01, 20h", venda: { vendidos: 40, lugares: 200 } }]);
});

test("preços diferentes andam em proporção, e a pergunta fala em porcentagem", () => {
  const e = evento({ quadro: quadro(linha("s1", "baixar")) });
  e.catalogo = { ...e.catalogo, ingressos: [...e.catalogo.ingressos, { id: "v", setor_id: "pl", categoria: "inteira", arquivado: false, meia_de: null }], lotes: [...e.catalogo.lotes, { id: "lv", ingresso_id: "v", ordem: 0, preco_centavos: 9000, vendas_inicio: null, vendas_fim: null }] };
  const d = uma(e);
  assert.equal(d?.pergunta, "Baixar 10% nos ingressos de Macbeth?");
  assert.equal(d?.sim, "Baixar 10%");
});

test("não sugere preço sem conta que sustente", () => {
  const nada = (e: Partial<EventoParaDecidir>) => assert.equal(uma(evento(e)), undefined);
  nada({ quadro: null }); // preço dinâmico ligado, ou sem leitura
  nada({ quadro: quadro(linha("s1", "manter")) });
  nada({ quadro: quadro(linha("s1", "sem_comparacao")) });
  nada({ quadro: quadro(linha("s1", "baixar"), linha("s1", "sem_comparacao", { setorId: "ca" })) }); // um setor sem comparação
  nada({ quadro: quadro(linha("s1", "baixar")), precoRecente: new Set(["s1"]) }); // alguém já decidiu esta semana
  nada({ sessoes: [sessao("s1", "2027-01-08", { esgotou: true })], quadro: quadro(linha("s1", "baixar")) });
  nada({ sessoes: [sessao("s1", "2026-12-24")], quadro: quadro(linha("s1", "baixar")) }); // é hoje
  nada({ sessoes: [sessao("s1", "2027-01-08", { situacao: "cancelada" })], quadro: quadro(linha("s1", "baixar")) });
  nada({ sessoes: [sessao("s1", "2027-01-08", { lugares: 100 })], quadro: quadro(linha("s1", "baixar", { lugares: 100, previsaoPorcento: 98, faixaBaixo: 90, faixaAlto: 100 })) }); // nem cheia rende o mesmo
  nada({ quadro: quadro(linha("s1", "subir", { previsaoPorcento: 20, faixaBaixo: 40, faixaAlto: 40 })) }); // já não se espera venda
});

test("à noite, a sessão do dia seguinte é amanhã", () => {
  const d = montarDecisoes(casa([evento({ sessoes: [sessao("s1", "2026-12-25")], quadro: quadro(linha("s1", "baixar")) })]), Date.parse("2026-12-25T01:30:00Z"))[0];
  assert.match(d?.porque ?? "", /falta 1 dia/);
});

const procura = { procura: { esgotadas: 1, sessoes: 2, naEspera: 12 }, opcoes: [{ dia: "2027-01-10", hora: "18:00", baixo: 90, alto: 130, lugares: 200 }, { dia: "2027-01-09", hora: "20:00", baixo: 110, alto: 160, lugares: 200 }] as never };
test("esgotou e há procura: propõe a sessão que mais deve vender, com as outras à mão", () => {
  const cheia = [sessao("s1", "2027-01-08", { esgotou: true, vendidos: 200 })];
  const d = uma(evento({ sessoes: cheia, procura }));
  assert.ok(d?.tipo === "sessao");
  assert.equal(d.pergunta, "Abrir mais uma sessão de Macbeth?");
  assert.equal(d.porque, "1 sessão esgotou e 12 pessoas estão na lista de espera.");
  assert.deepEqual(d.opcoes.map(o => [o.rotulo, o.previsao]), [["sáb. 09/01, 20h", "110 a 160 de 200 lugares"], ["dom. 10/01, 18h", "90 a 130 de 200 lugares"]]);
  assert.deepEqual(d.opcoes[0].nova, { local_id: "t", sala_id: "a", inicio: "2027-01-09T23:00:00.000Z", fim: null, abertura_portas: null });
  assert.equal(uma(evento({ sessoes: cheia, procura, ultimaSessaoCriadaEm: "2026-12-22T12:00:00Z" })), undefined, "acabou de abrir uma");
});

test("rascunho pronto e perto da estreia: propõe abrir as vendas; faltando algo, não", () => {
  const r = (m: Partial<EventoParaDecidir> = {}, c: Partial<CasaParaDecidir> = {}) => montarDecisoes(casa([evento({ situacao: "rascunho", ...m })], c), AGORA)[0];
  const d = r();
  assert.equal(d?.pergunta, "Abrir as vendas de Macbeth?");
  assert.equal(d?.porque, "A sessão e os ingressos estão prontos, e faltam 15 dias. O evento segue em rascunho: ninguém consegue comprar.");
  assert.equal(r({ criadoEm: "2026-12-24T09:00:00Z" }), undefined, "ainda está montando");
  assert.equal(r({ sessoes: [sessao("s1", "2027-06-08")] }), undefined, "longe demais");
  assert.equal(r({ sessoes: [] }), undefined);
  assert.equal(r({ sessoes: [sessao("s1", "2027-01-08"), sessao("s2", "2027-01-09", { sala_id: "b" })] }), undefined, "uma sessão sem ingresso");
  assert.equal(r({}, { contaAprovada: false }), undefined, "sem conta, a venda paga não acontece");
});

const espera = (livres: number) => ({ sessoes: [{ id: "s1", titulo: "Macbeth", quando: "8 de janeiro", ingressos: [{ id: "i", nome: "Plateia inteira", livres, pessoas: [["Ana", 2, null], ["Beto", 1, null], ["Caio", 4, null], ["Duda", 1, "23/12"]].map(([nome, quantidade, avisado_em], n) => ({ id: `p${n}`, nome, email: "", quantidade, entrou: "", avisado_em })) as never }] }] });
test("voltou lugar e há fila: propõe avisar só quem cabe, na ordem, e uma vez por dia", () => {
  const com = (livres: number, m: Partial<CasaParaDecidir> = {}) => montarDecisoes(casa([evento()], { espera: espera(livres), inicioDaSessao: new Map([["s1", "2027-01-08T23:00:00Z"]]), ...m }), AGORA)[0];
  const d = com(3);
  assert.ok(d?.tipo === "espera");
  assert.deepEqual([d.quantas, d.quem, d.sim], [2, ["Ana", "Beto"], "Enviar para 2 pessoas"]);
  assert.equal(d.porque, "Há 3 lugares livres (Plateia inteira) e 3 pessoas esperando.");
  assert.match(d.aviso ?? "", /não dá para voltar atrás/);
  assert.equal(com(0), undefined);
  assert.equal(com(3, { avisouHoje: new Set([parDaEspera("s1", "i")]) }), undefined);
  assert.equal(com(3, { inicioDaSessao: new Map([["s1", "2026-12-23T23:00:00Z"]]) }), undefined, "já começou");
});

test("a que perde mais com a demora vem primeiro", () => {
  const eventos = [evento({ id: "longe", quadro: quadro(linha("s1", "baixar")) }), evento({ id: "perto", sessoes: [sessao("p1", "2026-12-26")], quadro: quadro(linha("p1", "baixar")) })];
  const ds = montarDecisoes(casa(eventos, { espera: espera(3), inicioDaSessao: new Map([["s1", "2027-01-08T23:00:00Z"]]) }), AGORA);
  assert.deepEqual(ds.map(d => d.id.split("|").slice(0, 2).join("|")), ["espera|s1", "preco|perto", "preco|longe"]);
});

test("antes de gravar, percebe que alguém mexeu no preço", () => {
  const m = [{ sessao: "s1", lote: "l", antes: null, de: 6000, para: 5400 }], lote = [{ id: "l", preco_centavos: 6000 }];
  assert.equal(precoMudou(m, [], lote), false);
  assert.equal(precoMudou(m, [{ sessao_id: "s1", lote_id: "l", preco_centavos: 5000 }], lote), true);
  assert.equal(precoMudou(m, [], [{ id: "l", preco_centavos: 7000 }]), true);
  assert.equal(precoMudou(m, [], []), true);
  assert.equal(precoMudou([{ ...m[0], antes: 5000, de: 5000 }], [{ sessao_id: "s1", lote_id: "l", preco_centavos: 5000 }], [{ id: "l", preco_centavos: 7000 }]), false, "a sessão tem preço próprio: o do lote não importa");
});

test("o 'agora não' vence em uma semana, e o que está estragado no navegador não atrapalha", () => {
  const g = JSON.stringify({ a: sossegarAte(AGORA), b: AGORA - 1, c: "x" });
  assert.deepEqual(Object.keys(lerDepois(g, AGORA)), ["a"]);
  assert.deepEqual(lerDepois(g, AGORA + (DIAS_DE_SOSSEGO + 1) * DIA), {});
  for (const ruim of [null, "", "{", "[1]", "null", "3"]) assert.deepEqual(lerDepois(ruim, AGORA), {});
});

test("o chat reconhece quem pede as decisões, e só isso", () => {
  for (const f of ["O que eu tenho para decidir?", "o que tenho pra decidir hoje", "tem alguma decisão pendente?", "me mostra as decisões", "decisões", "quais são as decisões de hoje?", "o que falta decidir", "q eu preciso resolver hoje?", "o que preciso decidir"]) assert.equal(pedeDecisoes(f), true, f);
  for (const f of ["quanto vendeu o Macbeth?", "ajude a decidir o preço do Macbeth", "decida por mim", "vendas da semana", "crie o evento Decisão sábado às 20h", "evento Decisões", ""]) assert.equal(pedeDecisoes(f), false, f);
});

// ─── Lido do banco ──────────────────────────────────────────────────────────
const pedir = createRequire(import.meta.url), M = pedir("node:module") as { _load: (id: string, ...r: unknown[]) => unknown }, original = M._load;
M._load = function (id: string, ...r: unknown[]) { return id === "server-only" ? {} : original.call(this, id, ...r); };
const { decisoesDaLoja } = pedir("../lib/ticketeria/decisoes-servidor") as typeof import("@/lib/ticketeria/decisoes-servidor");
type L = Record<string, unknown>;
function banco(T: Record<string, L[]>, quebra?: string) {
  const consulta = (tabela: string, linhas: L[], um = false) => {
    const f = (g: (l: L) => boolean) => consulta(tabela, linhas.filter(g));
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (k: string, v: unknown) => f(l => l[k] === v), in: (k: string, v: unknown[]) => f(l => v.includes(l[k])), is: (k: string, v: unknown) => f(l => (l[k] ?? null) === v), gt: (k: string, v: string) => f(l => String(l[k] ?? "") > v),
      range: (de: number, ate: number) => consulta(tabela, linhas.slice(de, ate + 1)), maybeSingle: () => consulta(tabela, linhas, true),
      then: (ok: (r: unknown) => unknown) => Promise.resolve(tabela === quebra ? { data: null, error: { message: "caiu" } } : { data: um ? linhas[0] ?? null : linhas, error: null, count: linhas.length }).then(ok),
    };
    return q;
  };
  return { from: (t: string) => consulta(t, T[t] ?? []), rpc: async () => ({ data: 5, error: null }) } as unknown as Parameters<typeof decisoesDaLoja>[0];
}
/** Uma casa inventada: noites passadas que venderam no fim, e uma sessão por vir que vende pouco. */
function tabelas(vendaDeHoje: number) {
  const dia = (d: string) => `${d}T23:00:00.000Z`, T: Record<string, L[]> = {
    ticketeria_eventos: [{ id: "ev", loja_id: "loja", titulo: "Macbeth", situacao: "publicado", created_at: dia("2026-11-01") }, { id: "velho", loja_id: "loja", titulo: "Hamlet", situacao: "publicado", created_at: dia("2026-08-01") }, { id: "outra", loja_id: "alheia", titulo: "De outra casa", situacao: "rascunho", created_at: dia("2026-08-01") }],
    ticketeria_sessoes: [["p1", "velho", "2026-10-10"], ["p2", "velho", "2026-10-17"], ["f1", "ev", "2027-01-08"], ["x1", "outra", "2027-01-08"]].map(([id, evento_id, d]) => ({ id, evento_id, local_id: "t", sala_id: "a", inicio: dia(d), fim: null, abertura_portas: null, cancelada_em: null, created_at: dia("2026-08-01") })),
    ticketeria_locais: [{ id: "t", loja_id: "loja", nome: "Teatro", fuso: F }], ticketeria_setores: [{ id: "pl", nome: "Plateia", sala_id: "a", local_id: "t", lugares: 200, arquivado: false }],
    ticketeria_ingressos: ["ev", "velho"].map(e => ({ id: `${e}-i`, evento_id: e, setor_id: "pl", categoria: "inteira", publico: true, arquivado: false, meia_de: null })),
    ticketeria_lotes: [{ id: "l", ingresso_id: "ev-i", ordem: 0, preco_centavos: 6000, espelho_de: null, vendas_inicio: null, vendas_fim: null }], ticketeria_precos_da_sessao: [], ticketeria_preco_dinamico: [], ticketeria_espera: [], ticketeria_contas_asaas: [{ loja_id: "loja", situacao: "aprovada" }], ticketeria_pedidos: [], ticketeria_pedido_itens: [],
  };
  let n = 0;
  const vender = (s: string, e: string, quando: string, quantos: number, preco: number) => { const id = `ped${++n}`; T.ticketeria_pedidos.push({ id, loja_id: "loja", sessao_id: s, pago_em: dia(quando), situacao: "pago", created_at: dia(quando) }); T.ticketeria_pedido_itens.push({ pedido_id: id, ingresso_id: `${e}-i`, quantidade: quantos, preco_centavos: preco }); };
  vender("p1", "velho", "2026-09-20", 60, 6000); vender("p1", "velho", "2026-10-08", 90, 6000); vender("p2", "velho", "2026-09-27", 50, 6000); vender("p2", "velho", "2026-10-15", 70, 6000);
  if (vendaDeHoje) vender("f1", "ev", "2026-12-20", vendaDeHoje, 6000);
  return T;
}

test("do banco à decisão: a sessão que vende pouco vira a pergunta de baixar, só com o que é da casa", async () => {
  const ds = await decisoesDaLoja(banco(tabelas(20)), "loja", AGORA);
  assert.deepEqual(ds.map(d => d.id), ["preco|ev|baixar"]);
  assert.deepEqual((ds[0] as { mudancas: unknown }).mudancas, [{ sessao: "f1", lote: "l", antes: null, de: 6000, para: 5400 }]);
});
test("do banco: preço dinâmico ligado, preço mexido há pouco e casa sem evento não geram pergunta", async () => {
  const d = tabelas(20), p = tabelas(20);
  d.ticketeria_preco_dinamico.push({ evento_id: "ev", ativo: true });
  p.ticketeria_precos_da_sessao.push({ sessao_id: "f1", lote_id: "l", preco_centavos: 5500, updated_at: "2026-12-22T10:00:00Z" });
  assert.deepEqual(await decisoesDaLoja(banco(d), "loja", AGORA), []);
  assert.deepEqual(await decisoesDaLoja(banco(p), "loja", AGORA), []);
  assert.deepEqual(await decisoesDaLoja(banco(tabelas(20)), "vazia", AGORA), []);
});
test("do banco: há lugar e fila, e propõe avisar", async () => {
  const T = tabelas(0);
  T.ticketeria_espera.push({ id: "e1", sessao_id: "f1", ingresso_id: "ev-i", nome: "Ana Lima", email: "ana@exemplo.com", quantidade: 2, avisado_em: null, created_at: "2026-12-20T10:00:00Z" });
  const [d] = await decisoesDaLoja(banco(T), "loja", AGORA);
  assert.ok(d?.tipo === "espera");
  assert.deepEqual(d.quem, ["Ana Lima"]);
  assert.ok(!JSON.stringify(d).includes("ana@exemplo.com"), "o e-mail de quem espera não precisa sair do servidor");
});
test("do banco: se uma leitura falha, erra alto em vez de decidir com metade dos números", async () => {
  for (const t of ["ticketeria_eventos", "ticketeria_sessoes", "ticketeria_lotes", "ticketeria_precos_da_sessao", "ticketeria_preco_dinamico"]) await assert.rejects(decisoesDaLoja(banco(tabelas(20), t), "loja", AGORA), /caiu/, t);
});

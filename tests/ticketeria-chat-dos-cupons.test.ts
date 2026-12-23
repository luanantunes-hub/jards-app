import assert from "node:assert/strict";
import test from "node:test";
import {
  RASCUNHO_VAZIO, camposDoCartao, codigoSugerido, completar, daIA, entenderNosCupons, impedimento, lerCampoDoCartao, mudancaEmTexto, mudancaReal, proximaPergunta,
  type ContextoDosCupons, type CupomDoChat, type Entendido, type MudancaNoCupom, type RascunhoDoCupom, type RespostaDaIA,
} from "../lib/ticketeria/chat-dos-cupons";

// Quarta-feira, 23/12/2026.
const eventos = [{ id: "mac", titulo: "Macbeth" }, { id: "ham", titulo: "Hamlet 2027" }, { id: "aut", titulo: "O Auto da Compadecida" }];
const ingressos = [
  { id: "mi", evento: "mac", nome: "Inteira" }, { id: "mm", evento: "mac", nome: "Meia-entrada" },
  { id: "hp", evento: "ham", nome: "Inteira · Plateia" }, { id: "hb", evento: "ham", nome: "Inteira · Balcão" },
];
const cupons: CupomDoChat[] = [
  { id: "c1", codigo: "AMIGOS20", evento: "mac", ingresso: null, tipo: "percentual", valor: 20, limite: 50, ate: null, ativo: true },
  { id: "c2", codigo: "ESCOLA", evento: "ham", ingresso: null, tipo: "valor", valor: 1000, limite: null, ate: "2026-12-30", ativo: false },
  { id: "c3", codigo: "NATAL", evento: "mac", ingresso: null, tipo: "percentual", valor: 10, limite: null, ate: null, ativo: true },
  { id: "c4", codigo: "NATAL", evento: "ham", ingresso: null, tipo: "percentual", valor: 15, limite: null, ate: null, ativo: true },
];
const base: ContextoDosCupons = { cupons, eventos, ingressos, rascunho: null, foco: null, hoje: "2026-12-23" };
const um: ContextoDosCupons = { ...base, eventos: [eventos[0]], ingressos: ingressos.slice(0, 2), cupons: [cupons[0]] };
const p = (valor: number) => ({ tipo: "percentual" as const, valor });
const r$ = (reais: number) => ({ tipo: "valor" as const, valor: Math.round(reais * 100) });
const rascunhoDe = (e: Entendido | null, frase: string): RascunhoDoCupom => { assert.ok(e?.tipo === "rascunho", `${frase}: ${JSON.stringify(e)}`); assert.equal(e.sobra, "", `sobrou em “${frase}”`); return e.rascunho; };

test("um cupom novo numa frase, do jeito que as pessoas escrevem", () => {
  const casos: [string, Partial<RascunhoDoCupom>][] = [
    ["20% para estudante até sexta, 50 usos", { desconto: p(20), tema: "estudante", ate: "2026-12-25", limite: 50 }],
    ["Crie um cupom de 20% no Macbeth", { desconto: p(20), evento: "mac" }],
    ["cupom de R$ 10 pro Hamlet 2027 até 30/12", { desconto: r$(10), evento: "ham", ate: "2026-12-30" }],
    ["quero um cupom de 7,50 reais no macbeth, só para a inteira", { desconto: r$(7.5), evento: "mac", ingresso: "mi" }],
    ["cria AMIGOS15 com 15% de desconto no Auto da Compadecida", { codigo: "AMIGOS15", desconto: p(15), evento: "aut" }],
    ["cupom volta10 de 10% no Macbeth sem prazo", { codigo: "VOLTA10", desconto: p(10), evento: "mac", ate: null }],
    ["metade do preço para professores do Macbeth por 7 dias", { desconto: p(50), evento: "mac", ate: "2026-12-30" }],
    ["vinte por cento, os 100 primeiros, no Macbeth", { desconto: p(20), limite: 100, evento: "mac" }],
    ["novo cupom código FAMILIA 30% macbeth até o fim do mês", { codigo: "FAMILIA", desconto: p(30), evento: "mac", ate: "2026-12-31" }],
    ["25% off no Macbeth, uma vez só", { desconto: p(25), evento: "mac", limite: 1 }],
    ["cupom 10% do hamlet até dia 28 limite de 30", { desconto: p(10), evento: "ham", ate: "2026-12-28", limite: 30 }],
    ["100% no Macbeth para imprensa, 20 usos, vence 5 de janeiro", { desconto: p(100), evento: "mac", tema: "imprensa", limite: 20, ate: "2027-01-05" }],
    ["cupom de 15% para a inteira da plateia do Hamlet 2027", { desconto: p(15), evento: "ham", ingresso: "hp" }],
    ["crie um cupom de 1.000 usos com 5% no Macbeth", { limite: 1000, desconto: p(5), evento: "mac" }],
    ["novo cupom", {}],
    ["cupom de 10% para meus amigos do Macbeth", { desconto: p(10), evento: "mac", tema: "amigos" }],
    ["cupom amigos 10% macbeth", { desconto: p(10), evento: "mac", tema: "amigos" }],
    ["20% no Macbeth SEM limite", { desconto: p(20), codigo: null, limite: null }],
  ];
  for (const [frase, esperado] of casos) {
    const r = rascunhoDe(entenderNosCupons(frase, base), frase);
    for (const [k, v] of Object.entries(esperado)) assert.deepEqual(r[k as keyof RascunhoDoCupom], v, `${frase} → ${k}: ${JSON.stringify(r)}`);
  }
  assert.equal(rascunhoDe(entenderNosCupons("10% de desconto", um), "10%").evento, "mac", "com um evento só, é ele");
});

test("condição que o cupom não faz e frase que não se entende sobram à vista: nada é feito pela metade em silêncio", () => {
  for (const [frase, trecho] of [["20% no Macbeth para compras acima de 3 ingressos", /^compras acima de 3 ingressos$/], ["10% no Macbeth 1 por pessoa", /1|pessoa/], ["20% no Macbeth só na sessão de estreia", /estreia/], ["15% no macbeth até a estreia", /estreia/], ["agrado de 20% pra galera da faculdade que for no Macbeth", /^agrado de … .*faculdade/]] as [string, RegExp][]) {
    const e = entenderNosCupons(frase, base);
    assert.ok(e?.tipo === "rascunho" && trecho.test(e.sobra), `${frase}: ${JSON.stringify(e)}`);
  }
  for (const frase of ["bom dia", "quanto vendi ontem?", "galera da faculdade", "", "Macbeth"]) assert.equal(entenderNosCupons(frase, base), null, frase);
  for (const frase of ["cupom de 150% no Macbeth", "cupom de 0% no Macbeth"]) assert.equal(entenderNosCupons(frase, base)?.tipo, "duvida", frase);
  const passou = entenderNosCupons("20% no Macbeth até 31/02", base);
  assert.ok(passou?.tipo !== "rascunho" || passou.rascunho.ate === null);
});

test("as frases seguintes corrigem o rascunho; “pode criar” grava e “descarta” desiste", () => {
  let r = rascunhoDe(entenderNosCupons("20% para estudante", base), "20%");
  for (const [frase, k, v] of [["Macbeth", "evento", "mac"], ["30%", "desconto", p(30)], ["R$ 5", "desconto", r$(5)], ["100 usos", "limite", 100], ["sem limite", "limite", null], ["até 30/12", "ate", "2026-12-30"], ["por 7 dias", "ate", "2026-12-30"], ["sem prazo", "ate", null],
    ["só para a meia-entrada", "ingresso", "mm"], ["todos os ingressos", "ingresso", null], ["código TURMA", "codigo", "TURMA"], ["muda para 15%", "desconto", p(15)], ["Hamlet 2027", "evento", "ham"]] as [string, keyof RascunhoDoCupom, unknown][]) {
    r = rascunhoDe(entenderNosCupons(frase, { ...base, rascunho: r }), frase);
    assert.deepEqual(r[k], v, frase);
  }
  for (const frase of ["pode criar", "criar o cupom", "ok", "sim"]) assert.equal(entenderNosCupons(frase, { ...base, rascunho: r })?.tipo, "criar", frase);
  for (const frase of ["descarta", "cancelar", "esquece o cupom"]) assert.equal(entenderNosCupons(frase, { ...base, rascunho: r })?.tipo, "descartar", frase);
  assert.equal(entenderNosCupons("blá blá", { ...base, rascunho: r }), null, "o que não se entende vai à IA, sem mexer no rascunho");
});

test("mudar um cupom que existe, pelo código ou com ele aberto", () => {
  const casos: [string, string | null, string, MudancaNoCupom][] = [
    ["AMIGOS20 vale até 30/12", null, "c1", { ate: "2026-12-30" }], ["desative o amigos20", null, "c1", { ativo: false }], ["pausa o AMIGOS20", null, "c1", { ativo: false }], ["reativa o ESCOLA", null, "c2", { ativo: true }],
    ["aumente o limite do AMIGOS20 para 100", null, "c1", { limite: 100 }], ["AMIGOS20 agora é 25%", null, "c1", { desconto: p(25) }], ["AMIGOS20 só para a inteira", null, "c1", { ingresso: "mi" }],
    ["até sexta e 80 usos", "c1", "c1", { ate: "2026-12-25", limite: 80 }], ["desativar", "c1", "c1", { ativo: false }], ["sem limite", "c1", "c1", { limite: null }], ["NATAL do Macbeth para 12%", null, "c3", { desconto: p(12) }], ["reativar e até 10/01", "c2", "c2", { ativo: true, ate: "2027-01-10" }],
  ];
  for (const [frase, foco, cupom, muda] of casos) {
    const e = entenderNosCupons(frase, { ...base, foco });
    assert.deepEqual(e, { tipo: "mudar", cupom, muda, sobra: "" }, `${frase}: ${JSON.stringify(e)}`);
  }
  for (const frase of ["AMIGOS20", "mostre o AMIGOS20", "como está o AMIGOS20?"]) assert.deepEqual(entenderNosCupons(frase, base), { tipo: "abrir", cupom: "c1" }, frase);
  const dois = entenderNosCupons("desative o NATAL", base);
  assert.ok(dois?.tipo === "duvida" && dois.opcoes.length === 2, "o mesmo código em dois eventos: pergunta qual");
  if (dois?.tipo === "duvida") assert.deepEqual(entenderNosCupons(dois.opcoes[1].frase, base), { tipo: "mudar", cupom: "c4", muda: { ativo: false }, sobra: "" }, "a resposta pronta resolve");
  const apagar = entenderNosCupons("apague o AMIGOS20", base);
  assert.ok(apagar?.tipo === "duvida" && entenderNosCupons(apagar.opcoes[0].frase, base)?.tipo === "mudar", "cupom não se apaga: oferece desativar");
  const novo = entenderNosCupons("crie o cupom AMIGOS20 no Hamlet 2027 com 20%", base);
  assert.ok(novo?.tipo === "rascunho" && novo.rascunho.codigo === "AMIGOS20" && novo.rascunho.evento === "ham", "criar com código usado em outro evento é cupom novo");
});

test("o que um cupom criado não muda vira pergunta com saída, nunca silêncio", () => {
  const duvida = (frase: string, foco: string | null = null) => { const e = entenderNosCupons(frase, { ...base, foco }); assert.ok(e?.tipo === "duvida" && e.opcoes.length, `${frase}: ${JSON.stringify(e)}`); return e; };
  for (const frase of ["mude o código do AMIGOS20 para TURMA", "mude o código do AMIGOS20 para turma", "AMIGOS20 agora se chama TURMA"]) {
    const r = rascunhoDe(entenderNosCupons(duvida(frase).opcoes[0].frase, base), frase);
    assert.deepEqual({ ...r, tema: null }, { codigo: "TURMA", tema: null, desconto: p(20), evento: "mac", ingresso: null, limite: 50, ate: null }, frase);
  }
  const outro = rascunhoDe(entenderNosCupons(duvida("AMIGOS20 no Hamlet 2027").opcoes[0].frase, base), "outro evento");
  assert.ok(outro.evento === "ham" && outro.codigo === "AMIGOS20" && outro.limite === 50);
  const restrito = { ...base, cupons: [{ ...cupons[0], ingresso: "mi" }] };
  const copia = entenderNosCupons("mude o código do AMIGOS20 para TURMA", restrito);
  assert.ok(copia?.tipo === "duvida" && rascunhoDe(entenderNosCupons(copia.opcoes[0].frase, restrito), "cópia").ingresso === "mi", "a cópia mantém o ingresso");
  const dois = duvida("desative o AMIGOS20 e o ESCOLA");
  assert.deepEqual(dois.opcoes.map(o => entenderNosCupons(o.frase, base)), [{ tipo: "mudar", cupom: "c1", muda: { ativo: false }, sobra: "" }, { tipo: "mudar", cupom: "c2", muda: { ativo: false }, sobra: "" }]);
  const e = entenderNosCupons("AMIGOS20 25% só para estudantes", base);
  assert.ok(e?.tipo === "mudar" && /estudantes/.test(e.sobra), "o público não é regra do cupom: sobra à vista");
  const tres = entenderNosCupons("crie 3 cupons de 10%", base);
  assert.ok(tres?.tipo === "rascunho" && tres.rascunho.limite === null && /3/.test(tres.sobra));
  for (const frase of ["todos os cupons com 30%", "desative todos os cupons", "apaga todos os cupons vencidos", "quantas vezes o AMIGOS20 foi usado?"]) assert.equal(entenderNosCupons(frase, base), null, frase);
});

test("a mudança dita de volta é uma frase que o chat entende igual", () => {
  for (const muda of [{ ativo: false }, { desconto: p(30), limite: 80 }, { ate: "2026-12-30", limite: null }, { ate: null, limite: 1 }, { ingresso: "mi", desconto: r$(7.5) }, { ingresso: null }, { ativo: true, ate: "2027-01-10" }] as MudancaNoCupom[]) {
    const frase = mudancaEmTexto(muda, ingressos);
    assert.deepEqual(entenderNosCupons(frase, { ...base, foco: "c1" }), { tipo: "mudar", cupom: "c1", muda, sobra: "" }, frase);
  }
  assert.deepEqual(mudancaReal(cupons[0], { desconto: p(20), limite: 80, ativo: true }), { limite: 80 });
});

test("recorte da lista", () => {
  const de = (frase: string) => { const e = entenderNosCupons(frase, base); return e?.tipo === "recorte" ? e.recorte : e; };
  assert.deepEqual(de("só os ativos"), { situacao: "ativo", evento: null });
  assert.deepEqual(de("vencidos"), { situacao: "vencido", evento: null });
  assert.deepEqual(de("mostre os cupons do Macbeth"), { situacao: null, evento: "mac" });
  assert.deepEqual(de("quais estão esgotados?"), { situacao: "esgotado", evento: null });
  assert.deepEqual(de("cupons desativados do Hamlet 2027"), { situacao: "desativado", evento: "ham" });
  assert.deepEqual(de("mostre todos"), { situacao: null, evento: null });
});

test("o código sugerido acompanha para quem é, o evento e o desconto, e não repete", () => {
  const r = (x: Partial<RascunhoDoCupom>) => ({ ...RASCUNHO_VAZIO, ...x });
  assert.equal(codigoSugerido(r({ tema: "estudante", desconto: p(20) }), base), "ESTUDANTE20");
  assert.equal(codigoSugerido(r({ tema: "Educação", desconto: r$(10) }), base), "EDUCACAO10");
  assert.equal(codigoSugerido(r({ evento: "aut", desconto: p(20) }), base), "AUTO20");
  assert.equal(codigoSugerido(r({ desconto: p(20) }), base), "CUPOM20");
  assert.equal(codigoSugerido(r({ tema: "amigos", desconto: p(20), evento: "mac" }), base), "AMIGOS20B");
  assert.equal(codigoSugerido(r({ tema: "amigos", desconto: p(20), evento: "ham" }), base), "AMIGOS20", "em outro evento o código está livre");
});

test("a pergunta do próximo passo: o que falta, e cada resposta pronta é entendida", () => {
  let r = RASCUNHO_VAZIO;
  const perguntas: string[] = [];
  for (let i = 0; i < 4; i++) {
    const q = proximaPergunta(r, base);
    if (!q?.opcoes.length) break;
    perguntas.push(q.pergunta);
    for (const o of q.opcoes) rascunhoDe(entenderNosCupons(o.frase, { ...base, rascunho: r }), o.frase);
    r = rascunhoDe(entenderNosCupons(q.opcoes[0].frase, { ...base, rascunho: r }), q.opcoes[0].frase);
  }
  assert.deepEqual(perguntas, ["Qual o desconto?", "Vale para qual evento?", "Sem prazo e sem limite de usos. Quer pôr um?"]);
  assert.equal(impedimento(r, base), null);
  assert.match(proximaPergunta({ ...RASCUNHO_VAZIO, desconto: p(100), evento: "mac" }, base)!.pergunta, /de graça/);
  const repetido = { ...RASCUNHO_VAZIO, codigo: "AMIGOS20", desconto: p(20), evento: "mac" };
  assert.match(impedimento(repetido, base)!, /já existe/);
  const saida = entenderNosCupons(proximaPergunta(repetido, base)!.opcoes[0].frase, { ...base, rascunho: repetido });
  assert.equal(impedimento(rascunhoDe(saida, "saída"), base), null);
});

test("os campos do cartão: o que se corrige e o que é conferido", () => {
  const novo = camposDoCartao({ ...RASCUNHO_VAZIO, tema: "estudante", desconto: p(20) }, base);
  assert.deepEqual(novo.map(c => c.texto), ["ESTUDANTE20", "20%", null, "Todos os ingressos", "Sem limite", "Sem prazo"]);
  assert.ok(novo[0].sugerido && novo.filter(c => c.editor).length === 5, "sem evento, ainda não há ingresso para escolher");
  const existente = camposDoCartao({ ...RASCUNHO_VAZIO, codigo: "AMIGOS20", desconto: p(20), evento: "mac", limite: 1 }, base, true);
  assert.deepEqual(existente.filter(c => !c.editor).map(c => c.chave), ["evento"], "o evento não muda depois de criado; o código é o título");
  assert.equal(existente.find(c => c.chave === "limite")!.texto, "1 uso");
  const le = (chave: string, texto: string, r = RASCUNHO_VAZIO) => lerCampoDoCartao(chave, texto, r);
  assert.deepEqual(le("desconto", "R$ 7,50"), { campos: { desconto: r$(7.5) } });
  assert.deepEqual(le("desconto", "30"), { campos: { desconto: p(30) } });
  assert.deepEqual(le("desconto", "30", { ...RASCUNHO_VAZIO, desconto: r$(10) }), { campos: { desconto: r$(30) } }, "número solto fica no tipo de agora");
  assert.deepEqual(le("codigo", " turma7 "), { campos: { codigo: "TURMA7" } });
  assert.deepEqual(le("limite", ""), { campos: { limite: null } });
  for (const [k, v] of [["desconto", "0"], ["desconto", "101%"], ["desconto", "abc"], ["codigo", "a b"], ["limite", "0"], ["limite", "2,5"], ["ate", "2026-02-31"], ["evento", ""]]) assert.ok("erro" in le(k, v), `${k}=${v}`);
});

test("a resposta da IA só passa conferida e completa o que o leitor não achou", () => {
  const nada: RespostaDaIA = { acao: "fora", cupom: null, codigo: null, para_quem: null, percentual: null, reais: null, evento: null, ingresso: null, todos_os_ingressos: false, limite: null, sem_limite: false, ate: null, sem_prazo: false, situacao: null, ligar: "nada", nao_da: null };
  assert.equal(daIA(nada, base), null);
  const e = daIA({ ...nada, acao: "criar", percentual: 20, evento: "inventado", ate: "2020-01-01", limite: -3, para_quem: "faculdade", nao_da: "mínimo de 3 ingressos" }, base);
  assert.deepEqual(e, { tipo: "rascunho", rascunho: { ...RASCUNHO_VAZIO, desconto: p(20), tema: "faculdade" }, sobra: "mínimo de 3 ingressos" });
  assert.equal(daIA({ ...nada, acao: "criar", percentual: 900 }, base)?.tipo, "rascunho");
  assert.equal(daIA({ ...nada, acao: "mudar", cupom: "nao-existe", limite: 5 }, base), null);
  assert.deepEqual(daIA({ ...nada, acao: "mudar", cupom: "c1", ingresso: "hp", limite: 5 }, base), { tipo: "mudar", cupom: "c1", muda: { limite: 5 }, sobra: "" }, "ingresso de outro evento não passa");
  const local = { ...RASCUNHO_VAZIO, desconto: p(20) };
  assert.deepEqual(completar(RASCUNHO_VAZIO, local, { ...RASCUNHO_VAZIO, desconto: p(99), evento: "mac", ate: "2026-12-30" }, base), { ...local, evento: "mac", ate: "2026-12-30" });
});

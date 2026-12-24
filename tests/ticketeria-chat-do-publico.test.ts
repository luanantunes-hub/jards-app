import assert from "node:assert/strict";
import { test } from "node:test";
import { acharPessoas, daIADoPublico, entenderNoPublico, quemRecebe, rascunhoNovo, trocarCanal, type ContextoDoPublico, type EntendidoNoPublico, type LidoPelaIA } from "../lib/ticketeria/chat-do-publico";

const H = "11111111-1111-4111-8111-111111111111", M = "22222222-2222-4222-8222-222222222222", A = "33333333-3333-4333-8333-333333333333";
const todos = { id: "aceitaram", rotulo: "Todos que aceitaram novidades" };
const ctx: ContextoDoPublico = {
  segmentos: [{ ...todos, total: 842 }, { id: `evento:${H}`, rotulo: "Compraram Hamlet e aceitaram", total: 312 }, { id: `evento:${M}`, rotulo: "Compraram Macbeth e aceitaram", total: 120 }, { id: `evento:${A}`, rotulo: "Compraram O Auto da Compadecida e aceitaram", total: 90 }],
  segmentosWhatsapp: [{ ...todos, total: 301 }, { id: `evento:${H}`, rotulo: "Compraram Hamlet e aceitaram", total: 88 }],
  sessoes: [{ id: "s1", evento: "Macbeth", quando: "06/01 às 20:00" }, { id: "s2", evento: "Macbeth", quando: "10/01 às 20:00" }, { id: "s3", evento: "Samba da Casa", quando: "12/01 às 21:00" }],
  rascunho: null, confirmando: false,
};
const com = (m: Partial<ContextoDoPublico> = {}): ContextoDoPublico => ({ ...ctx, rascunho: { ...rascunhoNovo(ctx), assunto: "Últimas vagas" }, ...m });
const envio = (frase: string, c = ctx) => { const e = entenderNoPublico(frase, c); assert.equal(e?.tipo, "envio", `${frase} → ${JSON.stringify(e)}`); return e as Extract<EntendidoNoPublico, { tipo: "envio" }>; };
const tipo = (frase: string, c = ctx) => entenderNoPublico(frase, c)?.tipo ?? null;

test("um envio pela frase: canal, para quem e sessão, sem sobrar nada", () => {
  const casos: [string, string, string, string][] = [
    ["Mande um e-mail para quem foi a Hamlet", "email", `evento:${H}`, "s1"], ["avisar quem foi a Hamlet por e-mail", "email", `evento:${H}`, "s1"], ["Avise quem comprou Hamlet sobre Macbeth", "email", `evento:${H}`, "s1"],
    ["mande um whatsapp para todos que aceitaram novidades", "whatsapp", "aceitaram", "s1"], ["Novo envio", "email", "aceitaram", "s1"], ["envie uma mensagem para todo mundo sobre Samba da Casa", "email", "aceitaram", "s3"],
    ["mande e-mail para quem foi a Hamlet e não comprou Macbeth", "email", `evento:${H}:sem:${M}`, "s1"], ["escreva um e-mail para o público de Hamlet sobre Macbeth do dia 10/01", "email", `evento:${H}`, "s2"],
    ["avise quem foi ao Auto da Compadecida", "email", `evento:${A}`, "s1"], ["quero mandar um zap para quem comprou Hamlet", "whatsapp", `evento:${H}`, "s1"], ["divulgar Samba da Casa por e-mail", "email", "aceitaram", "s3"],
  ];
  for (const [frase, canal, segmento, sessao] of casos) {
    const { rascunho: r, sobra } = envio(frase);
    assert.deepEqual([r.canal, r.segmento?.id, r.sessao, sobra], [canal, segmento, sessao, ""], frase);
  }
});

test("o que a mensagem deve dizer sobra, para a IA escrever; dia e hora não somem em silêncio", () => {
  assert.match(envio("avise quem foi a Hamlet que abrimos lote novo").sobra, /lote/);
  assert.equal(envio("avisar quem foi a Hamlet por e-mail na sexta").agendar, true);
  assert.equal(envio("mande para todos amanhã às 10h por e-mail").agendar, true);
  assert.equal(envio("mande um e-mail para todos").agendar, false);
  assert.equal(envio("escreva um e-mail para quem foi a Hamlet").escrever, true);
  for (const f of ["escreva o texto para mim", "deixe mais curto", "reescreva mais animado", "melhore o assunto"]) assert.equal(tipo(f, com()), null, `${f}: com o rascunho aberto, é com a IA`);
});

test("grupo sem gente e evento sem sessão viram pergunta com saída, nunca meia ação", () => {
  const semGente = entenderNoPublico("mande um e-mail para quem foi a Samba da Casa", ctx);
  assert.ok(semGente?.tipo === "duvida" && /Ninguém que comprou Samba da Casa/.test(semGente.pergunta) && semGente.opcoes.length > 0);
  assert.equal(tipo(semGente.opcoes[0].frase), "envio", "a resposta pronta funciona");
  const semSessao = entenderNoPublico("mande um e-mail sobre Hamlet", ctx);
  assert.ok(semSessao?.tipo === "duvida" && /não tem sessão à venda/.test(semSessao.pergunta));
  for (const o of semSessao.opcoes) assert.equal(tipo(o.frase), "envio", o.frase);
});

test("com o rascunho aberto, a frase corrige o que está lá", () => {
  const c = com();
  assert.equal(envio("troque para WhatsApp", c).rascunho.canal, "whatsapp");
  assert.equal(envio("mude para quem foi a Hamlet", c).rascunho.segmento?.id, `evento:${H}`);
  assert.equal(envio("assunto: Hoje tem Macbeth", c).rascunho.assunto, "Hoje tem Macbeth");
  assert.equal(envio("mude o assunto para Últimos lugares", c).rascunho.assunto, "Últimos lugares");
  assert.equal(envio("Mensagem: Oi, {nome}! Vem?", c).rascunho.mensagem, "Oi, {nome}! Vem?");
  assert.equal(envio("ponha o nome no assunto", c).rascunho.assunto, "{nome}, Últimas vagas");
  assert.equal(envio("sem grupo de comparação", c).rascunho.comparacao, false);
  assert.equal(envio("só quem comprou no último ano", c).rascunho.soUltimoAno, true);
  assert.equal(tipo("manda um teste para mim", c), "teste");
  assert.equal(tipo("cancelar", c), "fechar");
});

test("enviar pelo chat só abre o plano; o sim só vale com o plano na tela", () => {
  assert.equal(tipo("envie", com()), "enviar");
  assert.equal(tipo("pode mandar agora", com()), "enviar");
  assert.equal(tipo("sim", com()), null, "sem o plano, sim não é nada");
  assert.equal(tipo("sim", com({ confirmando: true })), "sim");
  assert.equal(tipo("pode enviar", com({ confirmando: true })), "sim");
  assert.equal(tipo("espera", com({ confirmando: true })), "nao");
  assert.notEqual(tipo("sim, mas troque para quem foi a Hamlet", com({ confirmando: true })), "sim", "um sim com condição não envia");
});

test("os contatos: filtrar, procurar, contar e importar", () => {
  const recorte = (frase: string, filtro: string, busca = "") => assert.deepEqual(entenderNoPublico(frase, ctx), { tipo: "recorte", filtro, busca }, frase);
  recorte("só quem aceitou", "aceitaram"); recorte("mostre os importados", "importados"); recorte("lista de espera", "espera"); recorte("quem comprou", "compraram"); recorte("mostre todos os contatos", "todos");
  recorte("Procure a Ana Souza", "todos", "Ana Souza"); recorte("busque por Márcio", "todos", "Márcio"); recorte("rita@email.com", "todos", "rita@email.com");
  for (const f of ["importar planilha", "Suba uma planilha de contatos", "quero importar meus contatos", "planilha", "traga os contatos do excel"]) assert.equal(tipo(f), "importar", f);
  assert.equal(tipo("quantas pessoas aceitaram novidades?"), "numeros");
});

test("apagar os dados de alguém só diz de quem; quem confirma é a pessoa", () => {
  assert.deepEqual(entenderNoPublico("Apague os dados da Ana Souza", ctx), { tipo: "apagar", busca: "Ana Souza" });
  assert.deepEqual(entenderNoPublico("excluir o cadastro de rita@email.com", ctx), { tipo: "apagar", busca: "rita@email.com" });
  assert.equal(tipo("apague os dados"), "duvida");
  assert.equal(tipo("tire os contatos da tela"), null, "isso é montar a tela");
  const c = (nome: string, email: string) => ({ nome, email, whatsapp: null, veio_de: "compra" as const, evento: "", ingressos: 1, ultima_compra: null, atividade_em: "", novidades: "aceitou" as const });
  const base = [c("Ana Souza", "ana@x.com"), c("Ana Lima", "lima@x.com"), c("Juliana Reis", "ju@x.com")];
  assert.equal(acharPessoas(base, "ana").length, 2, "Juliana não é Ana");
  assert.deepEqual(acharPessoas(base, "ana souza").map(x => x.email), ["ana@x.com"]);
  assert.deepEqual(acharPessoas(base, "lima@x.com").map(x => x.nome), ["Ana Lima"]);
});

test("o limite da semana, o domínio e o e-mail da casa", () => {
  assert.deepEqual(entenderNoPublico("limite de 2 e-mails por semana", ctx), { tipo: "limite", n: 2 });
  assert.deepEqual(entenderNoPublico("no máximo dois por semana", ctx), { tipo: "limite", n: 2 });
  assert.equal(tipo("limite de 40 por semana"), "duvida");
  assert.deepEqual(entenderNoPublico("trocar o domínio", ctx), { tipo: "email", o: "dominio" });
  assert.deepEqual(entenderNoPublico("verifique o domínio", ctx), { tipo: "email", o: "verificar" });
  assert.deepEqual(entenderNoPublico("ativar o e-mail", ctx), { tipo: "email", o: "ver" });
  assert.deepEqual(entenderNoPublico("mande um e-mail de teste", ctx), { tipo: "email", o: "teste" });
});

test("o que é de montar a tela ou de conversar não vira envio", () => {
  for (const f of ["tire os envios", "ponha os envios no topo", "abra os envios", "leve os envios para o Marketing", "traga as sessões", "ingressos por canal no mês", "desfaz"]) assert.equal(tipo(f), null, f);
});

test("trocar de canal leva o grupo com a contagem do canal novo", () => {
  const r = rascunhoNovo(ctx, { segmento: ctx.segmentos[1] });
  assert.deepEqual(trocarCanal(r, "whatsapp", ctx).segmento?.total, 88);
  assert.equal(trocarCanal(rascunhoNovo(ctx, { segmento: ctx.segmentos[2] }), "whatsapp", ctx).segmento?.id, "aceitaram", "sem gente no WhatsApp: todos");
  assert.equal(quemRecebe("Compraram Hamlet e aceitaram"), "quem comprou Hamlet e aceitou novidades");
});

test("a resposta da IA é conferida: id inventado cai fora, o texto entra no rascunho e nada é enviado", () => {
  const l = (m: Partial<LidoPelaIA>): LidoPelaIA => ({ acao: "envio", canal: null, todos: false, evento: null, sem_evento: null, sessao: null, assunto: "", mensagem: "", filtro: null, busca: "", limite: null, nao_da: "", ...m });
  const ev = [{ id: H, titulo: "Hamlet" }, { id: "44444444-4444-4444-8444-444444444444", titulo: "Otelo" }];
  const r = daIADoPublico(l({ evento: H, sessao: "s2", assunto: " Lote  novo ", mensagem: "Oi, {nome}!" }), ev, ctx, "avise quem foi a Hamlet sobre Macbeth");
  assert.ok(r?.tipo === "envio" && r.rascunho.segmento?.id === `evento:${H}` && r.rascunho.sessao === "s2" && r.rascunho.assunto === "Lote novo");
  assert.equal(daIADoPublico(l({ evento: ev[1].id }), ev, ctx, "avise quem foi a Hamlet sobre Macbeth")?.tipo, "duvida", "ninguém de Otelo aceitou");
  const comMacbeth = [...ev, { id: M, titulo: "Macbeth" }], quem = (frase: string) => { const x = daIADoPublico(l({ evento: H, sem_evento: M }), comMacbeth, ctx, frase); return x?.tipo === "envio" ? x.rascunho.segmento?.id : null; };
  assert.equal(quem("avise quem foi a Hamlet que abrimos lote novo de Macbeth"), `evento:${H}`, "ninguém pediu para tirar quem já tem Macbeth");
  assert.equal(quem("avise quem foi a Hamlet e ainda não tem Macbeth"), `evento:${H}:sem:${M}`);
  const inventado = daIADoPublico(l({ evento: "x", sessao: "y" }), ev, ctx, "avise quem foi a Hamlet sobre Macbeth");
  assert.ok(inventado?.tipo === "envio" && inventado.rascunho.segmento?.id === "aceitaram" && inventado.rascunho.sessao === "s1");
  assert.equal(daIADoPublico(l({ acao: "limite", limite: 99 }), ev, ctx, "avise quem foi a Hamlet sobre Macbeth"), null);
  assert.equal(daIADoPublico(l({ acao: "fora" }), ev, ctx, "avise quem foi a Hamlet sobre Macbeth"), null);
});

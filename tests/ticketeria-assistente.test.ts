import { test } from "node:test";
import assert from "node:assert/strict";
import { acharIntencao, lerDia, lerHora, normalizar, validarIntencao } from "../lib/ticketeria/assistente";

const EVENTOS = [
  { id: "e1", titulo: "Hamlet", situacao: "publicado" as const },
  { id: "e2", titulo: "O Auto da Compadecida", situacao: "publicado" as const },
  { id: "e3", titulo: "Noite de Sábado", situacao: "rascunho" as const },
  { id: "e4", titulo: "s", situacao: "rascunho" as const },
  { id: "e5", titulo: "Ham", situacao: "rascunho" as const },
];
const HOJE = "2026-12-18"; // sexta-feira

test("normalizar mantém o comprimento e tira acento", () => {
  assert.equal(normalizar("Sessão ÀS 20h 🎭"), "sessao as 20h 🎭");
  assert.equal(normalizar("Sessão ÀS 20h 🎭").length, "Sessão ÀS 20h 🎭".length);
});

test("dia e hora por extenso", () => {
  assert.equal(lerDia("domingo", HOJE), "2026-12-20");
  assert.equal(lerDia("sexta", HOJE), "2026-12-25");
  assert.equal(lerDia("sáb", HOJE), "2026-12-19");
  assert.equal(lerDia("amanhã", HOJE), "2026-12-19");
  assert.equal(lerDia("22/03", HOJE), "2027-03-22");
  assert.equal(lerDia("31/02", HOJE), null);
  assert.equal(lerDia("dia 5", HOJE), "2027-01-05");
  assert.equal(lerHora("às 21"), "21:00");
  assert.equal(lerHora("20h30"), "20:30");
  assert.equal(lerHora("18:00"), "18:00");
  assert.equal(lerHora("sem hora"), null);
});

test("sessão nova de um evento", () => {
  assert.deepEqual(acharIntencao("sessão extra de Hamlet domingo 18h", EVENTOS, HOJE), { acao: "sessao", evento: "e1", dia: "2026-12-20", hora: "18:00" });
  assert.deepEqual(acharIntencao("nova sessão do auto da compadecida 22/03", EVENTOS, HOJE), { acao: "sessao", evento: "e2", dia: "2027-03-22", hora: null });
  // O sábado do título não é o dia da sessão.
  assert.deepEqual(acharIntencao("sessão de Noite de Sábado amanhã às 21", EVENTOS, HOJE), { acao: "sessao", evento: "e3", dia: "2026-12-19", hora: "21:00" });
  assert.equal(acharIntencao("sessão de Hamlet", EVENTOS, HOJE), null);
});

test("criar, renomear, filtrar e informar", () => {
  assert.deepEqual(acharIntencao("criar evento chamado Bodas de Sangue", EVENTOS, HOJE), { acao: "criar", titulo: "Bodas de Sangue" });
  assert.deepEqual(acharIntencao("Novo evento: “Bodas de Sangue”", EVENTOS, HOJE), { acao: "criar", titulo: "Bodas de Sangue" });
  assert.deepEqual(acharIntencao("renomear Hamlet para Hamlet, o príncipe", EVENTOS, HOJE), { acao: "renomear", evento: "e1", titulo: "Hamlet, o príncipe" });
  assert.deepEqual(acharIntencao("rascunhos", EVENTOS, HOJE), { acao: "filtrar", recorte: { situacao: "rascunho", quando: null, ordem: null } });
  assert.deepEqual(acharIntencao("como está hamlet?", EVENTOS, HOJE), { acao: "informar", evento: "e1" });
  assert.deepEqual(acharIntencao("compadecida", EVENTOS, HOJE), { acao: "informar", evento: "e2" });
  assert.equal(acharIntencao("qual a previsão do tempo", EVENTOS, HOJE), null);
  // Título curto não aparece dentro de outras palavras.
  assert.deepEqual(acharIntencao("como está hamlet", EVENTOS, HOJE), { acao: "informar", evento: "e1" });
  assert.deepEqual(acharIntencao("s", EVENTOS, HOJE), { acao: "informar", evento: "e4" });
});

test("recorte da lista: situação, quando e ordem", () => {
  assert.deepEqual(acharIntencao("o que tem sessão esta semana, do mais vendido", EVENTOS, HOJE), { acao: "filtrar", recorte: { situacao: null, quando: "semana", ordem: "vendas" } });
  assert.deepEqual(acharIntencao("publicados sem sessão", EVENTOS, HOJE), { acao: "filtrar", recorte: { situacao: "publicado", quando: "sem_sessao", ordem: null } });
  assert.deepEqual(acharIntencao("eventos de hoje", EVENTOS, HOJE), { acao: "filtrar", recorte: { situacao: null, quando: "hoje", ordem: null } });
  assert.deepEqual(acharIntencao("rascunhos de A a Z", EVENTOS, HOJE), { acao: "filtrar", recorte: { situacao: "rascunho", quando: null, ordem: "nome" } });
  assert.deepEqual(acharIntencao("os mais próximos este mês", EVENTOS, HOJE), { acao: "filtrar", recorte: { situacao: null, quando: "mes", ordem: "data" } });
  // Com evento citado, "sessão" continua sendo criar sessão.
  assert.deepEqual(acharIntencao("sessão de Hamlet hoje às 20h", EVENTOS, HOJE), { acao: "sessao", evento: "e1", dia: HOJE, hora: "20:00" });
  assert.deepEqual(validarIntencao({ acao: "filtrar", quando: "semana", ordem: "vendas", situacao: null }, EVENTOS, HOJE), { acao: "filtrar", recorte: { situacao: null, quando: "semana", ordem: "vendas" } });
  assert.equal(validarIntencao({ acao: "filtrar", situacao: null, quando: "ontem" }, EVENTOS, HOJE), null);
});

test("validar o que vem de fora", () => {
  assert.deepEqual(validarIntencao({ acao: "sessao", evento: "e1", dia: "2026-12-20", hora: "18:00" }, EVENTOS, HOJE), { acao: "sessao", evento: "e1", dia: "2026-12-20", hora: "18:00" });
  assert.equal(validarIntencao({ acao: "sessao", evento: "e1", dia: "2026-12-01", hora: "18:00" }, EVENTOS, HOJE), null);
  assert.equal(validarIntencao({ acao: "renomear", evento: "outro", titulo: "X" }, EVENTOS, HOJE), null);
  assert.deepEqual(validarIntencao({ acao: "criar", titulo: "  “Bodas”  " }, EVENTOS, HOJE), { acao: "criar", titulo: "Bodas" });
});

import { acharIntencaoDeEspaco, validarIntencaoDeEspaco } from "../lib/ticketeria/assistente-espacos";

const ESPACOS = [
  { id: "l1", titulo: "Teatro Guaíra", arquivado: false, salas: [{ id: "s1", titulo: "Sala única" }] },
  { id: "l2", titulo: "Galpão Cultural", arquivado: false, salas: [{ id: "s2", titulo: "Palco Grande" }, { id: "s3", titulo: "Sala Pequena" }] },
];

test("espaços: criar, renomear, setor, arquivados e informar", () => {
  assert.deepEqual(acharIntencaoDeEspaco("criar espaço Casa Hoffmann em Curitiba, PR", ESPACOS), { acao: "criar", nome: "Casa Hoffmann", cidade: "Curitiba", uf: "PR" });
  assert.deepEqual(acharIntencaoDeEspaco("novo local Cine Passeio", ESPACOS), { acao: "criar", nome: "Cine Passeio", cidade: null, uf: null });
  assert.deepEqual(acharIntencaoDeEspaco("renomear galpão cultural para Galpão do Centro", ESPACOS), { acao: "renomear", espaco: "l2", nome: "Galpão do Centro" });
  assert.deepEqual(acharIntencaoDeEspaco("setor Plateia com 1.200 lugares no Teatro Guaíra", ESPACOS), { acao: "setor", espaco: "l1", sala: null, nome: "Plateia", lugares: 1200 });
  assert.deepEqual(acharIntencaoDeEspaco("criar setor Pista de 500 lugares no Galpão Cultural, palco grande", ESPACOS), { acao: "setor", espaco: "l2", sala: "s2", nome: "Pista", lugares: 500 });
  assert.deepEqual(acharIntencaoDeEspaco("arquivados", ESPACOS), { acao: "arquivados" });
  assert.deepEqual(acharIntencaoDeEspaco("teatro guaira", ESPACOS), { acao: "informar", espaco: "l1" });
  assert.equal(acharIntencaoDeEspaco("setor Plateia no Teatro Guaíra", ESPACOS), null);
  assert.equal(validarIntencaoDeEspaco({ acao: "setor", espaco: "l1", nome: "Frisa", lugares: 0 }, ESPACOS), null);
  assert.deepEqual(validarIntencaoDeEspaco({ acao: "criar", nome: "Ópera de Arame", cidade: "Curitiba", uf: "pr" }, ESPACOS), { acao: "criar", nome: "Ópera de Arame", cidade: "Curitiba", uf: "PR" });
});

import { acharPedido, acharTela } from "../lib/ticketeria/assistente-programacao";

test("programação: a frase vai à tela, ao evento ou ao espaço", () => {
  assert.equal(acharTela("espaços"), "espacos");
  assert.equal(acharTela("ver os eventos"), "eventos");
  assert.equal(acharTela("Vendas por dia"), "vendas", "leva ao Início");
  assert.equal(acharTela("teatro guaíra"), null);
  const EVENTOS = [{ id: "e1", titulo: "Hamlet", situacao: "publicado" as const }];
  const hoje = "2026-12-18";
  assert.deepEqual(acharPedido("mostra os espaços", EVENTOS, ESPACOS, hoje), { alvo: "tela", tela: "espacos" });
  assert.equal(acharPedido("teatro guaíra", EVENTOS, ESPACOS, hoje)?.alvo, "espacos");
  assert.equal(acharPedido("hamlet", EVENTOS, ESPACOS, hoje)?.alvo, "eventos");
  assert.equal(acharPedido("sessão de Hamlet no Teatro Guaíra domingo 20h", EVENTOS, ESPACOS, hoje)?.alvo, "eventos");
  assert.equal(acharPedido("criar espaço Casa Hoffmann", EVENTOS, ESPACOS, hoje)?.alvo, "espacos");
  assert.equal(acharPedido("criar teatro Novo Horizonte", EVENTOS, ESPACOS, hoje)?.alvo, "espacos");
  assert.equal(acharPedido("criar evento Teatro Mágico", EVENTOS, ESPACOS, hoje)?.alvo, "eventos");
  assert.equal(acharPedido("setor Plateia com 300 lugares no Teatro Guaíra", EVENTOS, ESPACOS, hoje)?.alvo, "espacos");
  assert.equal(acharPedido("rascunhos", EVENTOS, ESPACOS, hoje)?.alvo, "eventos");
  assert.equal(acharPedido("arquivados", EVENTOS, ESPACOS, hoje)?.alvo, "espacos");
});

import { aplicarColunas } from "../lib/ticketeria/assistente";

test("colunas da lista pelo chat: pôr, tirar e deixar só", () => {
  const col = (frase: string) => { const i = acharIntencao(frase, EVENTOS, HOJE); return i?.acao === "colunas" ? i.colunas : i; };
  assert.deepEqual(col("mostra quantas sessões"), { mostrar: ["sessoes"], tirar: [], so: false });
  assert.deepEqual(col("tira o onde"), { mostrar: [], tirar: ["onde"], so: false });
  assert.deepEqual(col("põe a coluna de vendidos e a situação"), { mostrar: ["vendidos", "situacao"], tirar: [], so: false });
  assert.deepEqual(col("adiciona a coluna cidade"), { mostrar: ["onde"], tirar: [], so: false }, "não é evento novo");
  assert.deepEqual(col("deixa só a data"), { mostrar: ["quando"], tirar: [], so: true });
  assert.deepEqual(col("tira a data e põe as sessões"), { mostrar: ["sessoes"], tirar: ["quando"], so: false });
  assert.deepEqual(col("põe a coluna próxima sessão"), { mostrar: ["quando"], tirar: [], so: false }, "próxima sessão é a data");
  // Não é coluna:
  assert.equal(acharIntencao("mostra os mais vendidos", EVENTOS, HOJE)?.acao, "filtrar");
  assert.equal(acharIntencao("o que tem sessão esta semana", EVENTOS, HOJE)?.acao, "filtrar");
  assert.equal(acharIntencao("sem sessão por vir", EVENTOS, HOJE)?.acao, "filtrar");
  assert.equal(acharIntencao("mostra as sessões de hoje", EVENTOS, HOJE)?.acao, "filtrar");
  assert.equal(acharIntencao("sessão de Hamlet sábado 20h", EVENTOS, HOJE)?.acao, "sessao");
  assert.equal(acharIntencao("criar evento Festa Junina", EVENTOS, HOJE)?.acao, "criar");
  // Aplicar:
  assert.deepEqual(aplicarColunas(["quando", "onde"], { mostrar: ["sessoes"], tirar: [], so: false }), ["quando", "onde", "sessoes"]);
  assert.deepEqual(aplicarColunas(["quando", "onde"], { mostrar: [], tirar: ["onde"], so: false }), ["quando"]);
  assert.deepEqual(aplicarColunas(["quando", "onde", "sessoes"], { mostrar: ["quando"], tirar: [], so: true }), ["quando"]);
  // Vindo da IA:
  assert.deepEqual(validarIntencao({ acao: "colunas", mostrar: ["sessoes", "x"], tirar: null, so: null }, EVENTOS, HOJE), { acao: "colunas", colunas: { mostrar: ["sessoes"], tirar: [], so: false } });
  assert.equal(validarIntencao({ acao: "colunas", mostrar: [], tirar: [] }, EVENTOS, HOJE), null);
});

import { lerColunasDoEspaco } from "../lib/ticketeria/assistente-espacos";

test("colunas dos espaços: a tela aberta decide", () => {
  const n = normalizar;
  assert.deepEqual(lerColunasDoEspaco(n("mostra os setores"), false), { mostrar: ["setores"], tirar: [], so: false });
  assert.deepEqual(lerColunasDoEspaco(n("tira a cidade e põe a capacidade"), false), { mostrar: ["lugares"], tirar: ["cidade"], so: false });
  assert.deepEqual(lerColunasDoEspaco(n("deixa só as salas"), false), { mostrar: ["salas"], tirar: [], so: true });
  assert.equal(lerColunasDoEspaco(n("adiciona setor Pista com 200 lugares"), false), null, "setor novo, não coluna");
  assert.equal(lerColunasDoEspaco(n("mostra os arquivados"), false), null);
  const EVENTOS = [{ id: "e1", titulo: "Hamlet", situacao: "publicado" as const }];
  const hoje = "2026-12-18";
  const nosEspacos = acharPedido("mostra quantas sessões", EVENTOS, ESPACOS, hoje, "espacos");
  assert.deepEqual(nosEspacos, { alvo: "espacos", intencao: { acao: "colunas", colunas: { mostrar: ["sessoes"], tirar: [], so: false } } });
  assert.equal(acharPedido("mostra quantas sessões", EVENTOS, ESPACOS, hoje, "eventos")?.alvo, "eventos");
  assert.equal(acharPedido("mostra os setores", EVENTOS, ESPACOS, hoje, "eventos")?.alvo, "espacos", "coluna só de espaço leva aos espaços");
  assert.deepEqual(acharPedido("mostra os arquivados", EVENTOS, ESPACOS, hoje, "espacos"), { alvo: "espacos", intencao: { acao: "arquivados" } });
  const setor = acharPedido("setor Plateia com 300 lugares no Teatro Guaíra", EVENTOS, ESPACOS, hoje, "espacos");
  assert.equal(setor && "intencao" in setor ? setor.intencao.acao : null, "setor", "setor novo, não coluna");
});

test("espaços pelo chat, sem janelas: cidade, endereço, fuso, arquivar, sala e o espaço em foco", async () => {
  const { acharIntencaoDeEspaco } = await import("../lib/ticketeria/assistente-espacos");
  const E = [
    { id: "g", titulo: "Teatro Guaíra", arquivado: false, salas: [{ id: "s1", titulo: "Sala única" }] },
    { id: "z", titulo: "Galpão Zé", arquivado: true, salas: [] },
  ];
  assert.deepEqual(acharIntencaoDeEspaco("O Teatro Guaíra fica em Curitiba/PR", E), { acao: "editar", espaco: "g", cidade: "Curitiba", uf: "PR", endereco: null, fuso: null });
  assert.deepEqual(acharIntencaoDeEspaco("fica em São José dos Pinhais, PR", E, "g"), { acao: "editar", espaco: "g", cidade: "São José dos Pinhais", uf: "PR", endereco: null, fuso: null });
  assert.deepEqual(acharIntencaoDeEspaco("endereço Rua XV de Novembro, 100", E, "g"), { acao: "editar", espaco: "g", cidade: null, uf: null, endereco: "Rua XV de Novembro, 100", fuso: null });
  assert.deepEqual(acharIntencaoDeEspaco("fuso do Acre", E, "g"), { acao: "editar", espaco: "g", cidade: null, uf: null, endereco: null, fuso: "America/Rio_Branco" });
  assert.deepEqual(acharIntencaoDeEspaco("arquive o Teatro Guaíra", E), { acao: "arquivar", espaco: "g", arquivar: true });
  assert.deepEqual(acharIntencaoDeEspaco("arquive", E, "g"), { acao: "arquivar", espaco: "g", arquivar: true });
  assert.deepEqual(acharIntencaoDeEspaco("tire do arquivo o Galpão Zé", E), { acao: "arquivar", espaco: "z", arquivar: false });
  assert.deepEqual(acharIntencaoDeEspaco("mostre os arquivados", E), { acao: "arquivados" });
  assert.deepEqual(acharIntencaoDeEspaco("sala Mezanino no Teatro Guaíra", E), { acao: "sala", espaco: "g", nome: "Mezanino" });
  assert.deepEqual(acharIntencaoDeEspaco("crie a sala 2", E, "g"), { acao: "sala", espaco: "g", nome: "2" });
  assert.deepEqual(acharIntencaoDeEspaco("Esse espaço tem outra sala, o Guairinha", E, "g"), { acao: "sala", espaco: "g", nome: "Guairinha" });
  assert.deepEqual(acharIntencaoDeEspaco("tem outra sala chamada Mini no Teatro Guaíra", E), { acao: "sala", espaco: "g", nome: "Mini" });
  assert.deepEqual(acharIntencaoDeEspaco("renomeie para Guaíra", E, "g"), { acao: "renomear", espaco: "g", nome: "Guaíra" });
  assert.equal(acharIntencaoDeEspaco("renomeie Hamlet para Hamlet 2", E, "g"), null, "nome que não é espaço vai para os eventos");
  assert.deepEqual(acharIntencaoDeEspaco("Plateia com 350 lugares", E, "g"), { acao: "setor", espaco: "g", sala: null, nome: "Plateia", lugares: 350 });
});

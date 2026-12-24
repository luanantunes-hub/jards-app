import { entenderNosConteudos } from "../lib/ticketeria/chat-dos-conteudos";
import { MODELOS } from "../lib/ticketeria/conteudos";
import { test } from "node:test";
import { entenderNoSite, type ContextoDoSite } from "../lib/ticketeria/chat-do-site";
import type { Bloco } from "../lib/ticketeria/site";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { entenderNaBilheteria, type ContextoDaBilheteria } from "../lib/ticketeria/chat-da-bilheteria";
import { entenderNaEspera, type ContextoDaEspera } from "../lib/ticketeria/chat-da-espera";
import { entenderNaPorta, type ContextoDaPorta } from "../lib/ticketeria/chat-da-porta";
import { entenderNoMarketing } from "../lib/ticketeria/chat-do-marketing";
import { COMANDOS, bateComTracos, formasDe, lerTracos } from "../lib/ticketeria/chat-de-tela";
import { entenderNoApp } from "../lib/ticketeria/chat-do-app";
import { lerPedidoDeVersao } from "../lib/ticketeria/meu-espaco";
import { entenderNasIntegracoes, temEndereco, type ContextoDasIntegracoes } from "../lib/ticketeria/chat-das-integracoes";
import { lerDescricaoDaSala } from "../lib/ticketeria/descrever-sala";
import { reconhecerPixels } from "../lib/ticketeria/pixels";
import type { WebhookDaLista } from "../lib/ticketeria/webhooks-tela";
import { entenderNosRecebimentos, temDadoDeConta, type SituacaoDosRecebimentos } from "../lib/ticketeria/chat-dos-recebimentos";

// O chat de Recebimentos, Bilheteria, Lista de espera e Controle de entrada: frases como as pessoas escrevem. O que o leitor não entende (null) vai para a IA.

const conta: SituacaoDosRecebimentos = { conta: "aprovada", troca: null, minha: false, aberto: null, cancelando: false };
const ler = (f: string, s: Partial<SituacaoDosRecebimentos> = {}) => entenderNosRecebimentos(f, { ...conta, ...s });

test("Recebimentos: o parcelamento em várias falas", () => {
  for (const [f, n] of [["parcele em até 3x", 3], ["quero dividir em 4 vezes", 4], ["Parcelar no cartão até seis vezes", 6], ["muda o parcelamento para 2x", 2], ["só à vista", 1], ["não quero parcelar", 1], ["pare de parcelar", 1], ["5x", 5], ["deixe parcelar em 2 vezes", 2]] as const) assert.deepEqual(ler(f), { tipo: "parcelas", n }, f);
  assert.equal(ler("parcele em 12x")?.tipo, "duvida");
  assert.equal(ler("mudar o parcelamento")?.tipo, "ver_parcelas");
  assert.equal(ler("tire o parcelamento")?.tipo, "duvida", "parar de parcelar ou tirar o bloco: pergunta");
  for (const f of ["tire o bloco do parcelamento", "suba o parcelamento para o topo", "quanto custa parcelar em 3x"]) assert.notEqual(ler(f)?.tipo, "parcelas", f);
});

test("Recebimentos: a conta, a troca, o código e o dinheiro", () => {
  assert.equal(ler("trocar a conta")?.tipo, "trocar");
  assert.equal(ler("quero mudar o banco")?.tipo, "trocar");
  assert.equal(ler("cadastrar a conta", { conta: null })?.tipo, "cadastrar");
  assert.equal(ler("quero receber o dinheiro", { conta: null })?.tipo, "cadastrar");
  assert.equal(ler("cancele a troca", { troca: "sem_codigo" })?.tipo, "cancelar_troca");
  assert.equal(ler("digitar o código", { troca: "sem_codigo", minha: true })?.tipo, "codigo");
  assert.equal(ler("quando o dinheiro cai?")?.tipo, "quando");
  assert.equal(ler("que dia eu recebo?")?.tipo, "quando");
  assert.equal(ler("quanto tenho a receber")?.tipo, "vendas");
  assert.equal(ler("em que conta eu recebo? quero ver a conta")?.tipo, "ver_conta");
  assert.equal(ler("sim", { cancelando: true })?.tipo, "sim");
  assert.equal(ler("voltar", { aberto: "conta" })?.tipo, "fechar");
  assert.equal(ler("sim"), null, "um sim solto não faz nada");
});

test("Recebimentos: número de conta, documento e código nunca seguem; abre os campos", () => {
  for (const f of ["minha conta é 12345-6 agência 0001", "agencia 1234", "cpf 123.456.789-09", "o código é 482913", "banco 237", "cnpj 12.345.678/0001-95", "(31) 99999-1234", "conta 98", "ag: 12", "4 8 2 9 1 3", "conta 2024-1"]) {
    assert.ok(temDadoDeConta(f), f);
    assert.equal(ler(f)?.tipo, "seguro", f);
  }
  for (const f of ["parcele em até 3x", "quanto vendi em 2026", "vendas de 12/11/2026", "vendi R$ 12.500,00", "quando cai o evento de 29/11", "parcelar em 6 vezes", "quanto rendeu 1500 ingressos", "sessão das 20:00"]) assert.ok(!temDadoDeConta(f), f);
  assert.deepEqual(ler("482913", { troca: "sem_codigo", minha: true }), { tipo: "seguro", abrir: "codigo" });
  assert.deepEqual(ler("banco 237 agencia 1234 conta 98765-0", { conta: null }), { tipo: "seguro", abrir: "cadastro" });
});

const p = (id: string, nome: string, email: string | null, ativo = true) => ({ id, nome, email, ativo, criadoEm: "2026-11-20T15:00:00Z" });
const equipe = [p("1", "Ana Souza", "ana@x.co"), p("2", "Carlos Dias", "carlos@x.co"), p("3", "Marina Lopes", "marina@x.co", false), p("4", "Ana Prado", "prado@x.co"), p("5", "Tiago das Neves", null)];
const bil = (f: string, c: Partial<ContextoDaBilheteria> = {}) => entenderNaBilheteria(f, { pessoas: equipe, novas: null, ...c });
const cadastra = (f: string) => { const e = bil(f); assert.equal(e?.tipo, "cadastrar", f); return e?.tipo === "cadastrar" ? e.pessoas : []; };
const acesso = (f: string) => { const e = bil(f); assert.equal(e?.tipo, "acesso", `${f}: ${JSON.stringify(e)}`); return e?.tipo === "acesso" ? [e.ligar, ...e.quem.map(q => q.id)] : []; };

test("Bilheteria: cadastrar uma ou várias pessoas, com o nome como foi escrito", () => {
  const joao = [{ nome: "João Pedro Lima", email: "joao@casa.com.br" }];
  for (const f of ["cadastre João Pedro Lima, joao@casa.com.br", "João Pedro Lima, joao@casa.com.br", "Cadastra o João Pedro Lima com o e-mail joao@casa.com.br", "adicione João Pedro Lima <joao@casa.com.br> na bilheteria", "dê acesso para João Pedro Lima (joao@casa.com.br).", "joao@casa.com.br é o João Pedro Lima", "nova bilheteira chamada João Pedro Lima, e-mail joao@casa.com.br"]) assert.deepEqual(cadastra(f), joao, f);
  assert.deepEqual(cadastra("cadastre Bia Reis, bia@x.com; Léo Cruz, leo@x.com e Maria das Dores maria@x.com"), [{ nome: "Bia Reis", email: "bia@x.com" }, { nome: "Léo Cruz", email: "leo@x.com" }, { nome: "Maria das Dores", email: "maria@x.com" }]);
  assert.deepEqual(cadastra("cadastre a Bia Reis"), [{ nome: "Bia Reis", email: "" }]);
  assert.deepEqual(cadastra("nova bilheteira"), []);
  assert.equal(bil("não cadastre ninguém agora")?.tipo === "cadastrar", false);
});

test("Bilheteria: ligar e desligar o acesso", () => {
  for (const f of ["desligue o acesso de Carlos", "desliga o Carlos", "o Carlos não trabalha mais aqui", "o Carlos saiu", "tire o acesso do Carlos Dias", "bloqueie carlos@x.co", "remova o Carlos da equipe", "demiti o Carlos"]) assert.deepEqual(acesso(f), [false, "2"], f);
  for (const f of ["ligue o acesso de Marina", "a Marina voltou", "a Marina voltou a trabalhar na bilheteria", "reative a Marina", "libere a Marina"]) assert.deepEqual(acesso(f), [true, "3"], f);
  assert.deepEqual(acesso("desligue Carlos e Tiago"), [false, "2", "5"]);
  assert.deepEqual(acesso("desligue o acesso de todos"), [false, "1", "2", "4", "5"]);
  const ana = bil("desligue a Ana");
  assert.ok(ana?.tipo === "duvida" && ana.opcoes.length === 2, "duas Anas: pergunta qual");
  if (ana?.tipo === "duvida") assert.deepEqual(acesso(ana.opcoes[0].frase), [false, "1"], "a resposta pronta resolve");
  const falta = bil("desligue o acesso de Zeca");
  assert.ok(falta?.tipo === "duvida" && falta.pergunta.includes("zeca"));
  for (const f of ["não desligue o Carlos", "não tire o acesso do Carlos", "o Carlos está ligado?", "tire a coluna do e-mail", "tire o endereço", "ligue para o cliente"]) assert.notEqual(bil(f)?.tipo, "acesso", f);
  const apaga = bil("apague o Carlos");
  assert.ok(apaga?.tipo === "duvida" && apaga.opcoes[0].frase.startsWith("desligue"), "ninguém é apagado");
});

test("Bilheteria: nome, e-mail, endereço, busca e a confirmação", () => {
  assert.deepEqual(bil("troque o nome de Carlos para Carlos Eduardo Dias"), { tipo: "renomear", quem: equipe[1], nome: "Carlos Eduardo Dias" });
  assert.deepEqual(bil("Mude Tiago das Neves para Thiago das Neves"), { tipo: "renomear", quem: equipe[4], nome: "Thiago das Neves" });
  const email = bil("troque o e-mail do Carlos para carlos.dias@x.co");
  assert.ok(email?.tipo === "duvida" && email.opcoes.length === 2 && email.opcoes[0].frase === "cadastre Carlos Dias, carlos.dias@x.co");
  for (const f of ["copie o endereço", "qual o link da bilheteria?", "onde a equipe entra?"]) assert.equal(bil(f)?.tipo, "copiar", f);
  assert.deepEqual(bil("procure marina"), { tipo: "procurar", busca: "marina" });
  assert.deepEqual(bil("Carlos"), { tipo: "procurar", busca: "carlos" });
  assert.deepEqual(bil("quem está com o acesso desligado"), { tipo: "acessos", ativo: false });
  assert.deepEqual(bil("mostre todos"), { tipo: "todas" });
  const novas = [{ nome: "Bia", email: "bia@x.co" }];
  assert.deepEqual(bil("pode cadastrar", { novas }), { tipo: "sim" });
  assert.deepEqual(bil("cancelar", { novas }), { tipo: "fechar" });
  for (const f of ["ponha as vendas por canal", "reenvie o convite", "sim"]) assert.equal(bil(f), null, f);
});

const gente = (n: number, avisadas = 0) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nome: ["Marina Lopes", "Rafael Reis", "Lúcia Prado", "Beto Nunes"][i % 4], email: `p${i}@x.co`, quantidade: 1 + (i % 2), entrou: "18/11 · 21:04", avisado_em: i < avisadas ? "19/11" : null }));
const sessoes = [
  { id: "s1", titulo: "Hamlet", quando: "dom., 29 nov. · 20h · Teatro", ingressos: [{ id: "i1", nome: "Inteira", livres: 3, pessoas: gente(6, 1) }, { id: "i2", nome: "Camarote", livres: 0, pessoas: gente(2) }] },
  { id: "s2", titulo: "Macbeth", quando: "sex., 4 dez. · 21h30 · Teatro", ingressos: [{ id: "i3", nome: "Inteira", livres: 2, pessoas: gente(3) }] },
  { id: "s3", titulo: "Macbeth", quando: "sáb., 5 dez. · 21h30 · Teatro", ingressos: [{ id: "i4", nome: "Inteira", livres: 1, pessoas: gente(2) }] },
];
const esp = (f: string, c: Partial<ContextoDaEspera> = {}) => entenderNaEspera(f, { sessoes, aberto: null, hoje: "2026-11-28", ...c });
const avisa = (f: string, sessao: string, ingresso: string, quantas: number | null) => assert.deepEqual(esp(f), { tipo: "avisar", sessao, ingresso, quantas }, f);

test("Lista de espera: avisar acha a sessão, o ingresso e quantas pessoas", () => {
  avisa("avise quem espera Hamlet", "s1", "i1", null);
  avisa("Avise as 3 primeiras de Hamlet", "s1", "i1", 3);
  avisa("manda o e-mail para todo mundo de Hamlet", "s1", "i1", 5);
  avisa("chame a primeira pessoa da fila de Hamlet", "s1", "i1", 1);
  avisa("avise as duas primeiras de Macbeth de sexta", "s2", "i3", 2);
  avisa("avise quem espera Macbeth dia 5", "s3", "i4", null);
  avisa("avise quem espera Macbeth 05/12", "s3", "i4", null);
  avisa("avise todas de Macbeth no dia 4 de dezembro às 21h30", "s2", "i3", 3);
  avisa("avise quem espera Hamlet amanhã", "s1", "i1", null);
  avisa("avise 50 pessoas de Hamlet", "s1", "i1", 5);
});

test("Lista de espera: na dúvida pergunta, e toda resposta pronta resolve", () => {
  for (const f of ["avise quem espera Macbeth", "avise todas de Macbeth", "avise as 2 primeiras de Macbeth"]) {
    const e = esp(f);
    assert.ok(e?.tipo === "duvida" && e.opcoes.length === 2, f);
    if (e?.tipo === "duvida") for (const o of e.opcoes) assert.equal(esp(o.frase)?.tipo, "avisar", o.frase);
  }
  const camarote = esp("avise quem espera o Camarote de Hamlet");
  assert.ok(camarote?.tipo === "duvida" && camarote.pergunta.includes("não voltou lugar"), "sem lugar livre não avisa");
  assert.equal(esp("avise quem espera Macbeth dia 20")?.tipo, "duvida");
  assert.equal(esp("avise por whatsapp quem espera Hamlet")?.tipo, "duvida");
  assert.ok(entenderNaEspera("avise todo mundo", { sessoes: [], aberto: null, hoje: "2026-11-28" })?.tipo === "duvida");
  for (const f of ["não avise ninguém", "quem já foi avisado?", "mude o texto do aviso"]) assert.notEqual(esp(f)?.tipo, "avisar", f);
  const marcar = esp("avise o pessoal de Hamlet na sexta que vem");
  assert.ok(marcar?.tipo === "duvida" && /sem dia marcado/.test(marcar.pergunta) && esp(marcar.opcoes[0].frase)?.tipo === "avisar", "não marca dia: diz e oferece agora");
  for (const f of ["tem lugar sobrando no Hamlet, dá um toque no pessoal", "pode contar para os três primeiros do Macbeth que abriu vaga", "mude o texto do aviso de Hamlet"]) assert.equal(esp(f), null, `${f}: não é só ver a fila`);
});

test("Lista de espera: com o aviso aberto, muda a quantidade, manda ou desiste", () => {
  const aberto = { sessao: "s1", ingresso: "i1", esperando: 5 };
  for (const [f, n] of [["só 3", 3], ["as 2 primeiras", 2], ["todas", 5], ["só a primeira", 1], ["4", 4], ["manda para as 3 primeiras", 3], ["mande para 99 pessoas", 5]] as const) assert.deepEqual(esp(f, { aberto }), { tipo: "quantas", n }, f);
  for (const f of ["sim", "pode enviar", "envie", "manda"]) assert.deepEqual(esp(f, { aberto }), { tipo: "sim" }, f);
  assert.deepEqual(esp("cancelar", { aberto }), { tipo: "fechar" });
  assert.deepEqual(esp("avise as 2 primeiras de Macbeth de sexta", { aberto }), { tipo: "avisar", sessao: "s2", ingresso: "i3", quantas: 2 });
  assert.equal(esp("sim"), null);
});

test("Lista de espera: ver, procurar e contar", () => {
  assert.deepEqual(esp("mostre só Macbeth"), { tipo: "mostrar", titulo: "Macbeth" });
  for (const f of ["Hamlet", "a fila de Hamlet", "quem está esperando Hamlet?"]) assert.deepEqual(esp(f), { tipo: "mostrar", titulo: "Hamlet" }, f);
  assert.deepEqual(esp("procure Marina"), { tipo: "procurar", busca: "marina" });
  assert.deepEqual(esp("mostre todas"), { tipo: "todas" });
  assert.deepEqual(esp("quantas pessoas estão esperando?"), { tipo: "contagem" });
  for (const f of ["tire a coluna do e-mail", "ponha as vendas por dia", "tire a Marina da fila"]) assert.equal(esp(f), null, f);
});

const porta: ContextoDaPorta = { sessoes: [{ id: "a", rotulo: "Hamlet · Sáb, 28/11 às 20:00" }, { id: "b", rotulo: "Hamlet · Dom, 29/11 às 18:00" }, { id: "c", rotulo: "Festa Junina · Dom, 29/11 às 22:30" }], sessaoId: "a", recentes: [{ codigo: "AB2CD3EF4G", comprador: "Marina Lopes" }, { codigo: "ABCDEFGHJK", comprador: "Beto Nunes" }], esperando: false, linksAbertos: false, hoje: "2026-11-28" };
const na = (f: string, c: Partial<ContextoDaPorta> = {}) => entenderNaPorta(f, { ...porta, ...c });

test("Porta: um nome acha o ingresso; um código confere", () => {
  for (const [f, nome] of [["dê entrada para Ana Souza", "ana souza"], ["entrada da Ana Souza", "ana souza"], ["deixe a Ana Souza entrar", "ana souza"], ["libere a entrada de Ana Souza", "ana souza"], ["a Ana Souza chegou sem o celular", "ana souza"], ["procure por Ana Souza", "ana souza"], ["cadê a Ana", "ana"], ["Ana Souza", "ana souza"], ["João", "joao"], ["Maria das Dores Silva Reis", "maria das dores silva reis"], ["Alexsandra", "alexsandra"], ["a moça Ana Souza está aqui sem bateria no telefone", "ana souza"]] as const) assert.deepEqual(na(f), { tipo: "buscar", nome }, f);
  for (const f of ["AB2CD3EF4G", "ab2cd3ef4g", "AB2CD-3EF4G", "confira o AB2CD3EF4G", "dê entrada para AB2CD3EF4G", "ABCDEFGHJK"]) assert.equal(na(f)?.tipo, "conferir", f);
  assert.equal(na("dê entrada para todos")?.tipo, "duvida");
  assert.equal(na("dê entrada")?.tipo === "buscar", false);
  for (const f of ["não deixe a Ana entrar", "quero reembolsar um ingresso", "vender ingresso", "qual o telefone da casa?", "bom dia"]) assert.equal(na(f), null, f);
});

test("Porta: desfazer uma entrada sempre passa pela pessoa", () => {
  assert.deepEqual(na("desfaça a entrada de Marina"), { tipo: "desfazer", nome: "marina", codigo: null });
  assert.deepEqual(na("cancele a entrada da Marina Lopes"), { tipo: "desfazer", nome: "marina lopes", codigo: null });
  assert.deepEqual(na("desfaça a última entrada"), { tipo: "desfazer", nome: null, codigo: "AB2CD3EF4G" });
  const quem = na("desfaça a entrada");
  assert.ok(quem?.tipo === "duvida" && quem.opcoes.length === 2);
  if (quem?.tipo === "duvida") quem.opcoes.forEach((o, i) => assert.deepEqual(na(o.frase), { tipo: "desfazer", nome: null, codigo: porta.recentes[i].codigo }, o.frase));
  assert.deepEqual(na("sim", { esperando: true }), { tipo: "sim" });
  assert.deepEqual(na("não", { esperando: true }), { tipo: "fechar" });
  assert.notEqual(na("sim")?.tipo, "sim");
});

test("Porta: sessão, contagem, câmera, links, relatório e o que a equipe vê", () => {
  for (const [f, id] of [["mude para a sessão de domingo às 18h", "b"], ["mude para a sessão Festa Junina", "c"], ["Festa Junina", "c"], ["próxima sessão", "b"], ["a sessão das 22h30", "c"], ["mude para a sessão Hamlet 29/11 18h", "b"], ["sessão de hoje", "a"]] as const) assert.deepEqual(na(f), { tipo: "sessao", id }, f);
  const qual = na("mude para a sessão de amanhã");
  assert.ok(qual?.tipo === "duvida" && qual.opcoes.length === 2);
  if (qual?.tipo === "duvida") for (const o of qual.opcoes) assert.equal(na(o.frase)?.tipo, "sessao", o.frase);
  for (const f of ["quantos entraram", "quantas pessoas faltam entrar?", "quantos já entraram na sessão", "como está a porta"]) assert.equal(na(f)?.tipo, "quantos", f);
  for (const f of ["abra a câmera", "ler o QR code"]) assert.equal(na(f)?.tipo, "camera", f);
  for (const f of ["crie um link para a equipe", "gere outro link", "novo link"]) assert.equal(na(f)?.tipo, "criar_link", f);
  for (const f of ["mostre os links da equipe", "copie o link da equipe"]) assert.equal(na(f)?.tipo, "ver_links", f);
  assert.deepEqual(na("desligue o link Porta 2"), { tipo: "desligar_link", nome: "porta 2" });
  assert.deepEqual(na("desligue o link da equipe"), { tipo: "desligar_link", nome: null });
  assert.notEqual(na("não desligue o link Porta 2")?.tipo, "desligar_link");
  for (const f of ["abra o relatório", "quem não veio?"]) assert.equal(na(f)?.tipo, "relatorio", f);
  for (const f of ["Lembre a equipe de pedir o documento da meia", "avise a equipe que as portas abrem às 19h30", "tire as últimas entradas", "monte a porta para um show"]) assert.deepEqual(na(f), { tipo: "ajustar", pedido: f }, f);
  for (const f of ["ninguém entra com guarda-chuva", "menor de 16 só com o responsável", "quem tem ingresso de estudante precisa mostrar a carteirinha", "não pode entrar com garrafa", "só entra maior de 18"]) assert.deepEqual(na(f), { tipo: "ajustar", pedido: `lembre a equipe: ${f}` }, f);
  for (const f of ["ninguém entrou ainda?", "o segurança faltou hoje", "quem precisa mostrar documento?", "não deixe o João entrar"]) assert.notEqual(na(f)?.tipo, "ajustar", f);
  assert.deepEqual(na("ajuste a porta: ponha um aviso de Revista de bolsas"), { tipo: "ajustar", pedido: "ponha um aviso de Revista de bolsas" });
});

test("o dia e a hora escritos de várias formas", () => {
  assert.deepEqual(lerTracos("dom., 29 nov. · 20h · Teatro"), { dia: 29, mes: 11, semana: 0, hora: 20, minuto: 0 });
  assert.deepEqual(lerTracos("Sáb, 28/11 às 20:30"), { dia: 28, mes: 11, semana: 6, hora: 20, minuto: 30 });
  assert.deepEqual(["domingo", "segunda", "terça", "quarta-feira", "quinta", "sexta feira", "sábado"].map(d => lerTracos(d).semana), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(lerTracos("amanhã às 21h30", "2026-11-30"), { dia: 1, mes: 12, hora: 21, minuto: 30 });
  for (const f of ["Domingos Reis", "Quarteto", "Sextante", "Segundo Ato", "Terceira margem"]) assert.equal(lerTracos(f).semana, undefined, f);
  assert.ok(bateComTracos({ dia: 29 }, { dia: 29, mes: 11 }) && !bateComTracos({ hora: 18 }, { hora: 20 }));
});

const WEBHOOKS = [{ id: "w1", url: "https://hooks.zapier.com/hooks/catch/123/segredo", eventos: ["pedido.pago"], ativo: true }, { id: "w2", url: "https://erp.minhacasa.com.br/api", eventos: ["pedido.pago", "ingresso.lido"], ativo: false }] as WebhookDaLista[];
const integ = (f: string, ctx: Partial<ContextoDasIntegracoes> = {}) => entenderNasIntegracoes(f, { webhooks: WEBHOOKS, pixels: { google: "G-ABC123XYZ" }, aberto: null, esperando: false, ...ctx });

test("Integrações: o código colado diz de que rede é", () => {
  const META = `<!-- Meta Pixel Code --><script>!function(f,b,e,v){n=f.fbq=function(){}}(window);fbq('init', '1234567890123456');fbq('track','PageView');</script><img src="https://www.facebook.com/tr?id=1234567890123456&ev=PageView"/>`;
  const TIK = `<script>!function (w, d, t) { w.TiktokAnalyticsObject=t; ttq.load('C4ABCDEFGHIJ1234KLMN'); ttq.page(); }(window, document, 'ttq');</script>`;
  const GOOGLE = `<script async src="https://www.googletagmanager.com/gtag/js?id=AW-987654321"></script><script>gtag('config', 'AW-987654321');</script>`;
  assert.deepEqual(reconhecerPixels(META), { meta: "1234567890123456" });
  assert.deepEqual(reconhecerPixels(TIK), { tiktok: "C4ABCDEFGHIJ1234KLMN" });
  assert.deepEqual(reconhecerPixels(GOOGLE), { google: "AW-987654321" });
  assert.deepEqual(reconhecerPixels(META + GOOGLE + TIK), { meta: "1234567890123456", tiktok: "C4ABCDEFGHIJ1234KLMN", google: "AW-987654321" }, "o cabeçalho inteiro do site");
  for (const [f, p] of [["1234567890123456", { meta: "1234567890123456" }], ["1234 5678 9012 3456", { meta: "1234567890123456" }], ["g-abc123xyz", { google: "G-ABC123XYZ" }], ["o pixel do tiktok é C4ABCDEFGHIJ1234KLMN", { tiktok: "C4ABCDEFGHIJ1234KLMN" }], ["meu pixel do face: 1234567890123456.", { meta: "1234567890123456" }], ["GTM-AB12CD", { google: "GTM-AB12CD" }]] as const) assert.deepEqual(integ(f), { tipo: "pixels", pixels: p }, f);
  for (const f of ["ligue o pixel", "avise o Zapier quando houver venda", "https://hooks.zapier.com/hooks/catch/123/x", "10 mil visitas", "41 99999-0000"]) assert.deepEqual(reconhecerPixels(f), {}, f);
});

test("Integrações: frases de verdade", () => {
  const casos: [string, unknown, Partial<ContextoDasIntegracoes>?][] = [
    ["ligue o pixel do Meta", { tipo: "pedir_pixel", rede: "meta" }], ["quero colocar o pixel do facebook", { tipo: "pedir_pixel", rede: "meta" }], ["tira o pixel do google", { tipo: "tirar_pixel", rede: "google" }], ["desligue o pixel", { tipo: "tirar_pixel", rede: "google" }],
    ["https://hook.make.com/abc123", { tipo: "novo_aviso", url: "https://hook.make.com/abc123", eventos: ["pedido.pago"] }], ["avise https://hook.make.com/abc quando tiver venda e reembolso.", { tipo: "novo_aviso", url: "https://hook.make.com/abc", eventos: ["pedido.pago", "pedido.reembolsado"] }],
    ["avise o make quando houver venda", { tipo: "novo_aviso", url: null, eventos: ["pedido.pago"] }], ["manda tudo pro meu erp novo", { tipo: "novo_aviso", url: null, eventos: ["pedido.pago", "pedido.reembolsado", "ingresso.lido", "sessao.cancelada"] }],
    ["teste o zapier", { tipo: "testar", id: "w1" }], ["mostre os últimos avisos do erp", { tipo: "ver_avisos", id: "w2" }], ["os avisos do zapier estão chegando?", { tipo: "ver_avisos", id: "w1" }], ["desligue o zapier", { tipo: "ligar_aviso", id: "w1", ligar: false }], ["ligue o erp", { tipo: "ligar_aviso", id: "w2", ligar: true }],
    ["apague o endereço do zapier", { tipo: "apagar_aviso", id: "w1" }], ["gere outro segredo do zapier", { tipo: "girar_segredo", id: "w1" }], ["o zapier também recebe reembolso", { tipo: "eventos", id: "w1", eventos: ["pedido.pago", "pedido.reembolsado"] }], ["o erp só recebe venda", { tipo: "eventos", id: "w2", eventos: ["pedido.pago"] }],
    ["desligue", null], ["desligue o endereço", { tipo: "ligar_aviso", id: "w1", ligar: false }, { aberto: "w1" }], ["copie o código dos ingressos", { tipo: "copiar_codigo" }], ["quero vender ingressos no meu site", { tipo: "copiar_codigo" }], ["gere outra chave", { tipo: "girar_chave" }], ["desligue a chave", { tipo: "ligar_chave", ligar: false }], ["ligue a chave da loja", { tipo: "ligar_chave", ligar: true }],
    ["não apague o zapier", null], ["sim", null], ["sim", { tipo: "sim" }, { esperando: true }], ["não", { tipo: "fechar" }, { esperando: true }], ["o que é um webhook?", null], ["como pego o código do pixel do Meta?", null],
  ];
  for (const [f, esperado, ctx] of casos) assert.deepEqual(integ(f, ctx), esperado, f);
  assert.equal(integ("teste o endereço")?.tipo, "duvida", "dois endereços: pergunta qual");
  assert.equal(integ("http://semtrava.com/x")?.tipo, "duvida", "sem https não entra");
  for (const f of ["https://hooks.zapier.com/hooks/catch/123/segredo", "fbq('init','1234567890123456')", "hook.make.com/abcdef12345", "1234567890123456"]) assert.ok(temEndereco(f), f);
  for (const f of ["ligue o pixel do Meta", "avise o zapier quando houver venda", "por que o zapier.com não recebe?"]) assert.ok(!temEndereco(f), f);
});

test("toda forma que a IA pode devolver é entendida pelo leitor da tela", () => {
  const trocar = (forma: string, pares: Record<string, string>) => Object.entries(pares).reduce((t, [de, para]) => t.replaceAll(de, para), forma);
  const leitores: Record<string, (f: string) => unknown> = {
    recebimentos: f => ler(trocar(f, { "até N": "até 3" }), f.includes("cadastrar") ? { conta: null } : {}),
    bilheteria: f => bil(trocar(f, { "NOVO NOME": "Caco Dias", "E-MAIL": "novo@x.co", NOME: "Carlos Dias" })),
    espera: f => esp(trocar(f, { "as N": "as 2", EVENTO: "Hamlet", NOME: "Marina" })),
    porta: f => na(trocar(f, { "NOME DO LINK": "Porta 1", NOME: "Marina Lopes", "EVENTO DD/MM HHh": "Hamlet 29/11 18h", PEDIDO: "tire as últimas entradas" })),
    divulgacao: f => entenderNoMarketing(trocar(f, { "NOME DA AÇÃO": "Panfletagem", "NOME DA DATA": "Festa da cidade", "com o nome NOME": "com o nome Grupo do bairro", CANAL: "Instagram", "DD/MM": "10/12", VALOR: "150", "VEÍCULO": "Jornal da Cidade", ASSUNTO: "a estreia", EVENTO: "Hamlet", PLATAFORMA: "Meta Ads", "vender N": "vender 140" }),
      { acoes: [{ id: "a2", nome: "Panfletagem", veiculo: null }], sessoes: [{ id: "s1", evento_id: "e1", evento: "Hamlet", quando: "26/12 20h", inicio: "2026-12-26T23:00:00Z", a_venda: true }] as never, hoje: "2026-12-23", aberto: null }),
  };
  leitores.sala = f => lerDescricaoDaSala(trocar(f, { SETOR: "Plateia", "N fileiras de L": "10 fileiras de 20", "N mesas de L": "8 mesas de 6", "N camarotes de L": "4 camarotes de 8", "para N": "para 500" }));
  leitores.integracoes = f => integ(trocar(f, { REDE: "Google", ACONTECIMENTO: "venda", NOME: "hooks.zapier.com" }));
  // O site: a mesma lista vale na tela dele e no editor; o que é de página, na tela, abre o editor com o pedido.
  const pagina: Bloco[] = [{ tipo: "titulo", texto: "Nossa casa" }, { tipo: "mapa", titulo: "", endereco: "Rua A, 1" }, { tipo: "texto", texto: "O Teatro Central abriu em 1987." }];
  const doSite: ContextoDoSite = { noEditor: true, paginas: [{ titulo: "Início", slug: "inicio" }, { titulo: "Elenco", slug: "elenco" }], atual: "elenco", blocos: pagina, aberto: null, esperando: false, eventos: [{ id: "e1", titulo: "Hamlet" }], espacos: [], conteudos: [{ id: "c1", nome: "Notícias", singular: "notícia", jeito: "cartoes", ordenar: "recentes" }] };
  leitores.site = f => {
    const frase = trocar(f.replace("PALAVRA por PALAVRA", "Teatro Central por Teatro Novo").replace("transforme PALAVRAS", "transforme o teatro central abriu em 1987").replace("PALAVRAS", "Teatro Central").replace("ENDERECO", "teatro.com.br").replace("as N últimas CONTEUDO", "as 3 últimas notícias").replace(/^acrescente BLOCO/, "acrescente uma galeria"), { TEMA: "noite", MENU: "duas camadas", RODAPE: "newsletter", DOMINIO: "www.teatro.com.br", POSICAO: "antes do título", BLOCO: "o mapa", JEITO: "caloroso", COR: "vinho", TEXTO: "Casa Nova", TITULO: "Elenco" });
    const [fora, dentro] = [false, true].map(noEditor => entenderNoSite(frase, { ...doSite, noEditor }));
    return fora && fora.tipo !== "duvida" ? dentro : fora;
  };
  const elenco = { ...MODELOS.find(m => m.id === "elenco")!.ficha, id: "c1", slug: "elenco", ordem: 0 };
  const pessoas = ["Maria Silva", "João Reis"].map((titulo, i) => ({ id: `i${i}`, slug: `i${i}`, titulo, valores: (i ? {} : { biografia: "Ganhou o prêmio Shell." }) as Record<string, string>, eventos: ["e1"], ordem: i, no_ar: i ? { titulo, valores: {}, eventos: [] } : null, no_ar_em: null, criado_em: "2026-12-01" }));
  leitores.conteudos = f => entenderNosConteudos(trocar(f, { PALAVRAS: "prêmio Shell", EVENTO: "Hamlet", "de NOME com CAMPO, CAMPO e CAMPO": "de prêmios com foto, ano e texto", "campo NOME de NOME": f.startsWith("tire") ? "campo papel" : "campo papel de Personagem", "tire o campo NOME": "tire o campo papel", "o campo NOME": "o campo Instagram", "abra NOME": "abra Maria Silva", "TÍTULO": "Ana Lima", CAMPO: "papel", "tire ITEM": "tire João Reis", ITEM: "Maria Silva", TEXTO: "Ofélia" }),
    { conteudos: [{ ...elenco, no_menu: f.startsWith("tire do menu") }], aberto: elenco, itens: pessoas, item: null, esperando: false, eventos: [{ id: "e1", titulo: "Hamlet", nome: "Hamlet" }] });
  // O menu, as telas da pessoa e a memória: valem em todas as páginas.
  const minha = { id: "minha-abc123", nome: "Caixa", padrao: [{ peca: "resumo" }] };
  const doApp = (f: string, caminho: string) => entenderNoApp(trocar(f, { "PÁGINA, PÁGINA": "Pedidos, Cupons", "antes de PÁGINA": "antes de Vendas", "depois de PÁGINA": "depois de Vendas", "PÁGINA": "Marketing", "NOVO NOME": "Divulgação", PEDIDO: "o dia do show", FATO: "a casa fecha às segundas" }), { espaco: { menu: f.startsWith("ponha") ? [{ href: "/ingressos/divulgacao", fora: true }] : f.startsWith("volte") ? [{ href: "/ingressos/cupons" }] : [], telas: [minha], memoria: [] }, caminho });
  leitores.menu = f => doApp(f, "/ingressos");
  leitores.minha = f => doApp(f, "/ingressos/minhas/minha-abc123") ?? lerPedidoDeVersao(f, new Date());
  assert.deepEqual(Object.keys(COMANDOS).sort(), Object.keys(leitores).sort());
  const geral = new Set(formasDe("espera").slice(COMANDOS.espera.formas.length).map(f => f.forma));
  assert.equal(geral.size, 6);
  for (const forma of geral) { const e = doApp(forma, "/ingressos/espera"); assert.ok(e && !["duvida", "menu_ia"].includes(e.tipo), `${forma} → ${JSON.stringify(e)}`); }
  for (const [tela, c] of Object.entries(COMANDOS)) for (const { forma } of c.formas) {
    const e = leitores[tela](forma) as { tipo: string } | null;
    assert.ok(e && e.tipo !== "duvida", `${tela}: ${forma} → ${JSON.stringify(e)}`);
  }
});

test("as telas não têm janela; a IA não recebe pessoas nem confirma envio", async () => {
  const arquivos = ["RecebimentosPeloChat", "ContaDeRecebimento", "ParcelamentoDoCartao", "BilheteriaPeloChat", "BilheteirosView", "EsperaPeloChat", "ListaDeEsperaView", "PortaPeloChat", "PortaExtrasView",
    "MarketingPeloChat", "DivulgacaoView", "DatasDePico", "SimularOrcamento", "ModeloView", "HistoricoView", "CalendarioDeDivulgacaoView", "ConexoesView", "RitmoComparadoView", "ImprensaView", "PerguntasDaCompra", "PrecoDinamicoDoEvento",
    "EspacosDaProgramacao", "DesenhoDaSala", "SetorDoLocal", "SalaDoEspaco", "AssentosView", "MapaDeMontar", "PecasDaSala", "BibliotecaDeImagens", "CampoDeImagem", "FolhasDosEventos", "IntegracoesPeloChat", "IntegracoesView", "WebhooksView", "PixelsView",
    "BlocosDoSite", "TemaDoSite", "AparenciaDoSite", "VersoesDoSite", "DominiosDoSite", "PreviaDoSite", "MelhorarTexto"].map(a => `components/ticketeria/${a}.tsx`);
  for (const a of [...arquivos, ...["recebimentos", "bilheteria", "espera", "porta", "divulgacao", "eventos", "integracoes", "site", "eventos/[id]"].map(t => `app/(dashboard)/ingressos/${t}/page.tsx`)]) assert.doesNotMatch(await readFile(a, "utf8"), /RightSheet|window\.confirm|role="dialog"|createPortal|useDeleteConfirm/, a);
  assert.doesNotMatch(await readFile("components/ticketeria/BilheteriaPeloChat.tsx", "utf8"), /nomes:/, "nome e e-mail da equipe não vão para a IA");
  const marketing = await readFile("components/ticketeria/MarketingPeloChat.tsx", "utf8");
  assert.match(marketing, /x\.tipo === "sim"\) return false/);
  assert.match(marketing, /"certo" in x \? \{ \.\.\.x, certo: false \} : x/, "a IA nunca apaga nem desconecta sem a pessoa");
  assert.match(await readFile("components/ticketeria/EsperaPeloChat.tsx", "utf8"), /x\.tipo === "sim"\) return false/);
  assert.match(await readFile("components/ticketeria/PortaPeloChat.tsx", "utf8"), /x\.tipo === "sim" \|\| x\.tipo === "conferir"\) return false/);
  const integracoes = await readFile("components/ticketeria/IntegracoesPeloChat.tsx", "utf8");
  assert.match(integracoes, /x\.tipo === "sim"\) return false/, "a IA nunca apaga nem troca a chave sem a pessoa");
  assert.match(integracoes, /nomes: webhooks\.map\(w => nomeDoEndereco\(w\.url\)\)/, "só o site do endereço vai para a IA");
  assert.match(integracoes, /guardar: temEndereco/, "endereço e código não vão para a conversa");
  for (const a of ["components/ticketeria/EditorDoSite.tsx", "app/(dashboard)/ingressos/site/page.tsx"]) assert.match(await readFile(a, "utf8"), /x\.tipo === "sim"\) return false/, `${a}: a IA nunca publica nem apaga sem a pessoa`);
  assert.match(await readFile("app/api/ticketeria/lojas/[id]/telas/chat/route.ts", "utf8"), /tela === "recebimentos" && temDadoDeConta\(frase\)/);
});

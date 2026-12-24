import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { entenderNosConteudos, type ContextoDosConteudos } from "../lib/ticketeria/chat-dos-conteudos";
import { ConteudoDoSiteView } from "../components/ticketeria/ConteudoDoSiteView";
import { EventoDoSiteView } from "../components/ticketeria/EventoDoSiteView";
import { APARENCIA_PADRAO } from "../lib/ticketeria/aparencia";
import type { EventoNaApi, SessaoNaApi } from "../lib/ticketeria/integracao";
import { MODELOS, paraOSite, type Conteudo, type Item } from "../lib/ticketeria/conteudos";
import { comEvento, eventosDaCasa, gruposDaLigacao } from "../lib/ticketeria/eventos-dos-conteudos";

const de = (modelo: string, id: string, ordem = 0): Conteudo => ({ ...MODELOS.find(m => m.id === modelo)!.ficha, id, slug: modelo, ordem });
const NOTICIAS = de("noticias", "n"), ELENCO = de("elenco", "e", 1);
const item = (id: string, titulo: string, eventos: string[] = []): Item => ({ id, slug: id, titulo, valores: {}, eventos, ordem: Number(id), no_ar: null, no_ar_em: null, criado_em: "2026-12-01" });
const EVENTOS = eventosDaCasa([{ id: "ham", titulo: "Hamlet", inicios: ["2027-01-10T23:00:00Z"] }, { id: "mac", titulo: "Macbeth", inicios: [] }, { id: "tem", titulo: "A Tempestade", inicios: ["2026-02-01T23:00:00Z"] }], "2026-12-23T00:00:00Z");
const NO_ELENCO: ContextoDosConteudos = { conteudos: [NOTICIAS, ELENCO], aberto: ELENCO, itens: [item("1", "Maria Silva", ["ham"]), item("2", "João Souza"), item("3", "Maria Clara")], item: null, esperando: false, eventos: EVENTOS };
const NAS_NOTICIAS: ContextoDosConteudos = { ...NO_ELENCO, aberto: NOTICIAS, itens: [item("1", "Estreia de Hamlet"), item("2", "Prêmio Shell")] };
const confere = (ctx: ContextoDosConteudos, casos: [string, object | null][]) => { for (const [f, e] of casos) { const r = entenderNosConteudos(f, ctx) as Record<string, unknown> | null; assert.deepEqual(r && e ? Object.fromEntries(Object.keys(e).map(k => [k, r[k]])) : r, e, `${f} → ${JSON.stringify(r)}`); } };
const liga = (ids: string[], evento = "ham", sim = true) => ({ tipo: "ligar", ids, evento, liga: sim });

test("ligar pelo nome, vários de uma vez, todos e desligar", () => confere(NO_ELENCO, [
  ["ligue o João ao Hamlet", liga(["2"])], ["João Souza está em Hamlet", liga(["2"])], ["o João Souza faz parte da Tempestade", liga(["2"], "tem")], ["João atua em A Tempestade", liga(["2"], "tem")],
  ["coloque Maria Silva e João na página do Macbeth", liga(["1", "2"], "mac")], ["vincule Maria Clara à peça Hamlet", liga(["3"])], ["associe o joao ao evento macbeth", liga(["2"], "mac")],
  ["todo o elenco está em Hamlet", liga(["1", "2", "3"])], ["ligue todos ao Hamlet", liga(["1", "2", "3"])], ["o elenco inteiro é de Macbeth", liga(["1", "2", "3"], "mac")], ["ponha todo mundo no Hamlet", liga(["1", "2", "3"])],
  ["tire a Maria Silva do Hamlet", liga(["1"], "ham", false)], ["Maria Silva não está mais em Hamlet", liga(["1"], "ham", false)], ["a Maria Silva saiu do Hamlet", liga(["1"], "ham", false)], ["desligue a Maria Silva do Hamlet", liga(["1"], "ham", false)],
]));

test("o que falta vira pergunta com respostas que o chat lê de volta", () => {
  confere(NO_ELENCO, [
    ["ligue a Maria ao Hamlet", { tipo: "duvida", pergunta: "Qual deles?" }], ["ligue o Pedro ao Hamlet", { tipo: "duvida", pergunta: "Não achei “Pedro” em Elenco." }], ["tire o João do Hamlet", { tipo: "duvida", pergunta: "João Souza não está em Hamlet." }],
    ["ligue o João a um evento", { tipo: "duvida", pergunta: "A qual evento?" }], ["ligue o João ao evento Otelo", { tipo: "duvida", pergunta: "Não achei o evento “Otelo”. Qual deles?" }], ["ligue ao Hamlet", { tipo: "duvida", pergunta: "Quem ou o quê de Elenco?" }],
  ]);
  for (const f of ["ligue a Maria ao Hamlet", "ligue o João a um evento", "ligue ao Hamlet"]) {
    const r = entenderNosConteudos(f, NO_ELENCO);
    assert.ok(r?.tipo === "duvida" && r.opcoes.length > 1);
    for (const o of r.opcoes) assert.equal(entenderNosConteudos(o.frase, NO_ELENCO)?.tipo, "ligar", o.frase);
  }
  const dois = entenderNosConteudos("bota a Maria Silva e o João nos dois espetáculos", NO_ELENCO);
  assert.ok(dois?.tipo === "duvida" && dois.pergunta === "Um evento por vez. Qual primeiro?");
  assert.deepEqual(entenderNosConteudos(dois.opcoes[0].frase, NO_ELENCO), liga(["1", "2"]));
  assert.equal(entenderNosConteudos("ponha Pedro Paulo no espetáculo", NO_ELENCO)?.tipo, "novo", "quem não está aqui continua sendo gente nova");
  const vazio = entenderNosConteudos("ligue o João a um evento", { ...NO_ELENCO, eventos: [] });
  assert.ok(vazio?.tipo === "duvida" && /ainda não tem eventos/.test(vazio.pergunta));
});

test("ver só os de um evento, e voltar", () => {
  for (const f of ["quem está em Hamlet?", "mostre só os de Hamlet", "mostre o elenco de Hamlet", "só Hamlet", "elenco do Hamlet", "quem atua em Hamlet", "quem faz Hamlet mesmo?"]) assert.deepEqual(entenderNosConteudos(f, NO_ELENCO), { tipo: "filtrar", evento: "ham" }, f);
  assert.deepEqual(entenderNosConteudos("quais notícias são de Macbeth", NAS_NOTICIAS), { tipo: "filtrar", evento: "mac" });
  const so: ContextoDosConteudos = { ...NO_ELENCO, itens: [NO_ELENCO.itens[0]], todos: NO_ELENCO.itens, doEvento: "ham" };
  for (const f of ["mostre todos", "tudo", "tire o filtro", "volte para a lista toda"]) assert.deepEqual(entenderNosConteudos(f, so), { tipo: "filtrar", evento: null }, f);
  confere(so, [["ligue o João ao Hamlet", liga(["2"])], ["publique tudo", { tipo: "publicar", ids: ["1"] }], ["apague o João", { tipo: "apagar_itens", ids: ["2"] }]]);
});

test("gente nova já entra ligada; na notícia, o evento do título vem sugerido", () => {
  confere(NO_ELENCO, [
    ["cadastre Ana Lima como Ofélia em Hamlet", { tipo: "novo", titulo: "Ana Lima", valores: { papel: "Ofélia" }, eventos: ["ham"] }], ["acrescente Pedro Paulo no Hamlet", { tipo: "novo", titulo: "Pedro Paulo", eventos: ["ham"] }],
    ["cadastre Pedro Paulo como Hamlet", { tipo: "novo", titulo: "Pedro Paulo", valores: { papel: "Hamlet" }, eventos: undefined }], ["cadastre Ana Lima como Ofélia", { tipo: "novo", titulo: "Ana Lima", eventos: undefined }],
  ]);
  confere(NAS_NOTICIAS, [["nova notícia: Macbeth volta em março", { tipo: "novo", titulo: "Macbeth volta em março", eventos: ["mac"] }], ["nova notícia: Bar abre às 18h", { tipo: "novo", titulo: "Bar abre às 18h", eventos: undefined }]]);
});

test("o evento no título da notícia não vira ligação; com ela aberta, basta dizer de quem é", () => {
  confere(NAS_NOTICIAS, [["apague a Estreia de Hamlet", { tipo: "apagar_itens", ids: ["1"] }], ["remova a Estreia de Hamlet", { tipo: "apagar_itens", ids: ["1"] }], ["abra a estreia de Hamlet", { tipo: "item", id: "1" }], ["ligue a Estreia ao Hamlet", liga(["1"])], ["o Prêmio Shell é de Macbeth", liga(["2"], "mac")]]);
  confere({ ...NAS_NOTICIAS, item: NAS_NOTICIAS.itens[1] }, [["é do Macbeth", liga(["2"], "mac")], ["essa notícia é de Macbeth", liga(["2"], "mac")], ["ligue ao Macbeth", liga(["2"], "mac")], ["aparece em Macbeth", liga(["2"], "mac")], ["publique", { tipo: "publicar", ids: ["2"] }]]);
});

test("dois eventos com o mesmo nome: a tela os distingue e o chat pergunta", () => {
  const dois = eventosDaCasa([{ id: "h1", titulo: "Hamlet", inicios: ["2026-03-01T23:00:00Z"] }, { id: "h2", titulo: "Hamlet", inicios: ["2027-03-01T23:00:00Z"] }, { id: "h3", titulo: "Hamlet", inicios: [] }], "2026-12-23T00:00:00Z");
  assert.deepEqual(dois.map(e => e.nome), ["Hamlet · mar/2027", "Hamlet · sem data", "Hamlet · mar/2026"], "o próximo antes, o que passou por último");
  const ctx = { ...NO_ELENCO, eventos: dois, itens: [item("1", "Maria Silva", ["h1"]), item("2", "João Souza")] }, r = entenderNosConteudos("ligue o João ao Hamlet", ctx);
  assert.ok(r?.tipo === "duvida" && r.pergunta === "Qual Hamlet?");
  assert.deepEqual(r.opcoes.map(o => entenderNosConteudos(o.frase, ctx)), ["h2", "h3", "h1"].map(e => liga(["2"], e)));
  assert.deepEqual(entenderNosConteudos("tire a Maria do Hamlet", ctx), liga(["1"], "h1", false), "ao tirar, vale o que está ligado");
});

test("as gravações: só quem muda, agrupado, sem evento que já não existe", () => {
  const l = [item("1", "a", ["ham"]), item("2", "b"), item("3", "c"), item("4", "d", ["mac"]), item("5", "e", ["apagado"])];
  assert.deepEqual(gruposDaLigacao(l, "ham", true, EVENTOS), [{ ids: ["2", "3", "5"], eventos: ["ham"] }, { ids: ["4"], eventos: ["mac", "ham"] }]);
  assert.deepEqual(gruposDaLigacao(l, "ham", false, EVENTOS), [{ ids: ["1"], eventos: [] }]);
  assert.equal(comEvento(Array.from({ length: 20 }, () => "mac"), "ham", true, EVENTOS).length, 20);
});

const SITE = { titulo: "Teatro Central", cor: "#7259B5", tema: "claro", aparencia: APARENCIA_PADRAO, caminhoDoPrimeiroEvento: null, menu: [{ slug: "inicio", titulo: "Início" }] };
const linha = (id: string, titulo: string, eventos: string[]) => ({ id, slug: id, titulo: "", valores: {}, eventos: [], ordem: 0, no_ar: { titulo, valores: {}, eventos }, no_ar_em: "2026-12-10T00:00:00Z", created_at: "2026-12-01T00:00:00Z" });
const sessao: SessaoNaApi = { id: "s1", inicio: "2027-01-10T23:00:00Z", quando: "Domingo, 10 de janeiro, às 20h", local: "Teatro", local_nome: "Teatro", cidade: "São Paulo", uf: "SP", estado: "aberta", a_partir_de_centavos: 6000, poucos: false, url: "https://jards.com.br/comprar/s1" } as SessaoNaApi;

test("a página do evento mostra o elenco e as notícias depois das sessões, e o Google recebe os artistas", () => {
  const elenco = paraOSite({ ...ELENCO }, [linha("ana", "Ana Lima", ["ham"]), linha("joao", "João <Reis>", ["ham"])]), noticias = paraOSite({ ...NOTICIAS }, [linha("estreia", "Hamlet estreia", ["ham"])]);
  const evento = { id: "ham", slug: "hamlet", titulo: "Hamlet", descricao: null, classificacao: null, imagem: null, sessoes: [sessao] } as unknown as EventoNaApi;
  const ver = (conteudos: typeof elenco[]) => renderToStaticMarkup(createElement(EventoDoSiteView, { host: "x.com", dados: { ...SITE, organizacao: "Teatro", agora: 0, evento, conteudos } as never }));
  const html = ver([elenco, noticias]), onde = (t: string) => html.indexOf(t);
  assert.ok(onde("comprar/s1") > 0 && onde("comprar/s1") < onde(">Elenco<") && onde(">Elenco<") < onde(">Notícias<"), "comprar, elenco, notícias");
  assert.ok(html.includes('"performer":[{"@type":"Person","name":"Ana Lima"}') && html.includes("Ana Lima") && !html.includes("João <Reis>"));
  assert.ok(!ver([]).includes("performer") && !ver([noticias]).includes("performer"), "uma notícia não é artista");
});

test("a página de uma pessoa leva às sessões; na prévia, sem link", () => {
  const conteudo = paraOSite({ ...ELENCO }, [linha("ana", "Ana Lima", ["ham"])]), cartaz = [{ slug: "hamlet", titulo: "Hamlet", quando: "Domingo, às 20h", local: "Teatro", mais: 1 }];
  const ver = (emCartaz: typeof cartaz, previa = false) => renderToStaticMarkup(createElement(ConteudoDoSiteView, { site: SITE as never, conteudo, item: conteudo.itens[0], base: "", emCartaz, previa }));
  assert.ok(ver(cartaz).includes('href="/e/hamlet"') && ver(cartaz).includes("e mais 1 sessão"));
  assert.ok(ver(cartaz, true).includes("Em cartaz") && !ver(cartaz, true).includes("/e/hamlet"));
  assert.ok(!ver([]).includes("Em cartaz"), "sem sessão, sem a seção");
});

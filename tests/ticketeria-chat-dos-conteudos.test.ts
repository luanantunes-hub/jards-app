import assert from "node:assert/strict";
import { test } from "node:test";
import { entenderNosConteudos, type ContextoDosConteudos } from "../lib/ticketeria/chat-dos-conteudos";
import { entenderNoApp } from "../lib/ticketeria/chat-do-app";
import { MODELOS, type Conteudo, type Item } from "../lib/ticketeria/conteudos";
import { entenderNoSite, type ContextoDoSite } from "../lib/ticketeria/chat-do-site";
import type { Bloco } from "../lib/ticketeria/site";

const de = (modelo: string, id: string, ordem = 0): Conteudo => ({ ...MODELOS.find(m => m.id === modelo)!.ficha, id, slug: modelo, ordem });
const NOTICIAS = de("noticias", "n"), ELENCO = de("elenco", "e", 1);
const item = (id: string, titulo: string, noAr = false): Item => ({ id, slug: id, titulo, valores: {}, eventos: [], ordem: Number(id), no_ar: noAr ? { titulo, valores: {}, eventos: [] } : null, no_ar_em: null, criado_em: "2026-12-01" });
const VAZIO: ContextoDosConteudos = { conteudos: [], aberto: null, itens: [], item: null, esperando: false };
const NO_ELENCO: ContextoDosConteudos = { ...VAZIO, conteudos: [NOTICIAS, ELENCO], aberto: ELENCO, itens: [item("1", "Maria Silva"), item("2", "João Souza", true), item("3", "Maria Clara")] };
const NAS_NOTICIAS: ContextoDosConteudos = { ...VAZIO, conteudos: [NOTICIAS, ELENCO], aberto: NOTICIAS, itens: [item("1", "Estreia de Hamlet"), item("2", "Prêmio Shell")] };
/** O que veio tem tudo o que se esperava (pode ter mais). */
function contem(veio: unknown, esperado: unknown, onde = JSON.stringify(veio)): void {
  if (esperado === null || typeof esperado !== "object") { assert.equal(veio, esperado, onde); return; }
  assert.ok(veio !== null && typeof veio === "object", onde);
  if (Array.isArray(esperado)) assert.equal((veio as unknown[]).length, esperado.length, onde);
  for (const [k, v] of Object.entries(esperado)) contem((veio as Record<string, unknown>)[k], v, onde);
}
const confere = (ctx: ContextoDosConteudos, casos: [string, object | null][]) => { for (const [f, e] of casos) { const r = entenderNosConteudos(f, ctx); if (e === null) assert.equal(r, null, f); else contem(r, e, `${f} → ${JSON.stringify(r)}`); } };

test("dizer o que guardar monta o cadastro, com os campos da frase ou os do modelo", () => {
  const campos = (f: string) => { const r = entenderNosConteudos(f, VAZIO); return r?.tipo === "ficha" ? `${r.ficha.nome}: ${r.ficha.campos.map(c => `${c.nome} (${c.tipo})`).join(", ")}` : r?.tipo; };
  assert.equal(campos("quero cadastrar o elenco, com foto, papel e biografia"), "Elenco: Foto (imagem), Papel (curto), Biografia (longo)");
  for (const f of ["notícias", "crie uma seção de notícias", "quero um blog"]) assert.equal(campos(f), "Notícias: Foto (imagem), Data (data), Resumo (curto), Texto (longo)", f);
  assert.equal(campos("crie um cadastro de prêmios com ano, foto e quem ganhou"), "Prêmios: Ano (curto), Foto (imagem), Quem ganhou (curto)");
  assert.equal(campos("quero cadastrar os prêmios da casa"), "ficha_ia", "sem campos e sem modelo, a IA propõe");
  assert.equal(campos("oi"), undefined);
});

test("no elenco: pôr, mudar, publicar e apagar pelo nome", () => confere(NO_ELENCO, [
  ["cadastre a Maria Lima como Ofélia", { tipo: "novo", titulo: "Maria Lima", valores: { papel: "Ofélia" } }],
  ["Acrescente Pedro Paulo no elenco", { tipo: "novo", titulo: "Pedro Paulo" }],
  ["cadastre Maria Lima, João Reis e Ana Costa", { tipo: "lista", itens: [{ titulo: "Maria Lima" }, { titulo: "João Reis" }, { titulo: "Ana Costa" }] }],
  ["mude o papel da Maria Silva para Ofélia", { tipo: "valor", id: "1", campo: "papel", valor: "Ofélia" }],
  ["mude o papel da Maria para Gertrudes", { tipo: "duvida", pergunta: "Qual deles?" }],
  ["troque a foto da Maria Silva", { tipo: "editar", id: "1", campo: "foto" }],
  ["publique tudo", { tipo: "publicar", ids: ["1", "2", "3"], no_ar: true }],
  ["tire o João do ar", { tipo: "publicar", ids: ["2"], no_ar: false }],
  ["apague a Maria Clara", { tipo: "apagar_itens", ids: ["3"] }],
  ["apague o elenco", { tipo: "apagar_conteudo", id: "e" }],
  ["acrescente o campo instagram", { tipo: "campo_novo", nome: "Instagram", campo: "link" }],
  ["mostre em lista", { tipo: "ajuste", ajuste: { jeito: "lista" } }],
  ["ponha o elenco no menu do site", { tipo: "ajuste", ajuste: { no_menu: true } }],
  ["nova notícia: Estreia dia 5", { tipo: "abrir", id: "n", continuar: true }],
  ["quero guardar os figurinos históricos", { tipo: "ficha_ia" }],
  ["Ana Lima - Ofélia\nJoão Reis - Hamlet", { tipo: "lista", itens: null }],
]));

test("as respostas prontas de “Qual deles?” são lidas de volta", () => {
  const r = entenderNosConteudos("mude o papel da Maria para Gertrudes", NO_ELENCO);
  assert.ok(r?.tipo === "duvida");
  assert.deepEqual(r.opcoes.map(o => { const x = entenderNosConteudos(o.frase, NO_ELENCO); return x?.tipo === "valor" ? [x.id, x.valor] : x; }), [["1", "Gertrudes"], ["3", "Gertrudes"]]);
});

test("nas notícias, e com uma aberta", () => {
  confere(NAS_NOTICIAS, [
    ["nova notícia: Estreia de Macbeth dia 5", { tipo: "novo", titulo: "Estreia de Macbeth dia 5" }],
    ["mude a data do prêmio para 5/12/2026", { tipo: "valor", id: "2", campo: "data", valor: "5/12/2026" }],
    ["mude a data do prêmio para amanhã", { tipo: "editar", id: "2", campo: "data" }],
    ["apague todas", { tipo: "apagar_itens", ids: ["1", "2"] }],
    ["mais recentes primeiro", { tipo: "ajuste", ajuste: { ordenar: "recentes" } }],
    ["quantas pessoas leram?", null],
  ]);
  confere({ ...NAS_NOTICIAS, item: NAS_NOTICIAS.itens[0] }, [
    ["publique", { tipo: "publicar", ids: ["1"], no_ar: true }], ["tire do ar", { tipo: "publicar", ids: ["1"], no_ar: false }], ["apague", { tipo: "apagar_itens", ids: ["1"] }],
    ["mude o resumo para Hamlet volta em março", { tipo: "valor", id: "1", campo: "resumo", valor: "Hamlet volta em março" }], ["volte", { tipo: "fechar" }],
  ]);
  assert.deepEqual(entenderNosConteudos("sim", { ...NAS_NOTICIAS, esperando: true }), { tipo: "sim" });
});

test("no editor do site, o conteúdo se chama pelo nome", () => {
  const blocos: Bloco[] = [{ tipo: "titulo", texto: "Oi" }, { tipo: "texto", texto: "História da casa" }, { tipo: "mapa", titulo: "", endereco: "Rua A" }];
  const ctx: ContextoDoSite = { noEditor: true, paginas: [{ titulo: "Início", slug: "inicio" }], atual: "inicio", blocos, aberto: null, esperando: false, eventos: [], espacos: [], conteudos: [NOTICIAS, ELENCO] };
  const novo = (f: string, c = ctx) => { const r = entenderNoSite(f, c); return r?.tipo === "bloco_novo" && r.inicial?.tipo === "conteudos" ? [r.inicial.conteudo_id, r.inicial.layout, r.inicial.limite, r.posicao] : r?.tipo; };
  assert.deepEqual(novo("ponha as 3 últimas notícias depois do texto"), ["n", "cartoes", 3, 2]);
  assert.deepEqual(novo("mostre o elenco aqui"), ["e", "retratos", 0, null], "do elenco, todos");
  assert.deepEqual(novo("quero mostrar seis notícias em lista no começo"), ["n", "lista", 6, 0]);
  assert.deepEqual(novo("coloque a última notícia no topo"), ["n", "cartoes", 1, 0]);
  assert.equal((entenderNoSite("acrescente um texto sobre o elenco", ctx) as { tipoDeBloco: string }).tipoDeBloco, "texto");
  const com = { ...ctx, blocos: [...blocos, { tipo: "conteudos", titulo: "Notícias", conteudo_id: "n", layout: "cartoes", limite: 3 }, { tipo: "conteudos", titulo: "Elenco", conteudo_id: "e", layout: "retratos", limite: 0 }] as Bloco[] };
  contem(entenderNoSite("mostre 6 notícias", com), { tipo: "trocar", indice: 3, bloco: { limite: 6 } });
  contem(entenderNoSite("deixe o elenco em lista", com), { tipo: "trocar", indice: 4, bloco: { layout: "lista" } });
  contem(entenderNoSite("mude o título do elenco para Quem está em cena", com), { tipo: "trocar", indice: 4, bloco: { titulo: "Quem está em cena" } });
  assert.deepEqual(entenderNoSite("tire o elenco", com), { tipo: "tirar", indice: 4 });
  // Sem cadastro, o chat diz onde cadastrar; “patrocinadores” continua sendo o bloco de logos.
  assert.match((entenderNoSite("ponha as 3 últimas notícias", { ...ctx, conteudos: [] }) as { pergunta: string }).pergunta, /Ainda não há um cadastro de notícias/);
  assert.equal((entenderNoSite("acrescente os patrocinadores", { ...ctx, conteudos: [] }) as { tipoDeBloco: string }).tipoDeBloco, "patrocinadores");
  assert.deepEqual(entenderNoSite("ponha as 3 últimas notícias", { ...ctx, noEditor: false, conteudos: undefined }), { tipo: "no_editor" });
});

test("de uma página à outra pelo chat: Conteúdos e Loja online", () => {
  const ir = (f: string, caminho: string) => { const r = entenderNoApp(f, { espaco: { menu: [], telas: [], memoria: [] }, caminho }); return r?.tipo === "abrir" ? r.href : null; };
  for (const f of ["abra conteúdos", "Abra os conteúdos", "ir para conteúdos", "abra a página de conteúdos"]) assert.equal(ir(f, "/ingressos/site"), "/ingressos/conteudos", f);
  for (const f of ["abra a loja online", "volte para a loja online"]) assert.equal(ir(f, "/ingressos/conteudos"), "/ingressos/site", f);
  for (const f of ["abra as vendas", "mostre o elenco", "acrescente conteúdos"]) assert.equal(ir(f, "/ingressos/site"), null, `${f}: é da tela`);
});

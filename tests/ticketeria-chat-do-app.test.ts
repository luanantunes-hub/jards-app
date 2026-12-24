import assert from "node:assert/strict";
import test from "node:test";
import { entenderNoApp, type PedidoDoApp } from "../lib/ticketeria/chat-do-app";
import { VAZIO, montarMenu, type MeuEspaco } from "../lib/ticketeria/meu-espaco";
import { montar } from "../lib/ticketeria/telas-proprias";

const espaco: MeuEspaco = { ...VAZIO, telas: [{ id: "minha-abc123", nome: "Caixa do mês", padrao: montar(["resumo"]) }], memoria: [{ id: "aaaa", texto: "A casa fecha às segundas", em: "" }, { id: "bbbb", texto: "Cabem 300 pessoas na casa", em: "" }] };
const e = (f: string, caminho = "/ingressos/vendas") => entenderNoApp(f, { espaco, caminho });
const tipo = (t: PedidoDoApp["tipo"] | null, frases: string[], caminho?: string) => { for (const f of frases) assert.equal(e(f, caminho)?.tipo ?? null, t, `${f}: ${JSON.stringify(e(f, caminho))}`); };
const menu = (f: string) => { const r = e(f); assert.ok(r?.tipo === "menu", `${f}: ${JSON.stringify(r)}`); return montarMenu({ menu: r.menu, telas: espaco.telas }).dentro.map(i => i.rotulo); };

test("o menu se arruma pela frase", () => {
  assert.ok(!menu("tire Marketing do menu").includes("Marketing"));
  const sem = menu("tira o marketing e a programação do menu"); assert.ok(!sem.includes("Marketing") && !sem.includes("Programação"));
  assert.ok(menu("ponha Pedidos no menu").includes("Pedidos"));
  assert.ok(menu("chame Marketing de Divulgação no menu").includes("Divulgação"));
  const so = menu("deixe no menu só pedidos e bilheteria"); assert.ok(so.includes("Início") && so.includes("Financeiro") && so.includes("Pedidos") && !so.includes("Marketing"));
  const c = menu("Coloca cupons depois de Programação no menu"); assert.equal(c.indexOf("Cupons"), c.indexOf("Programação") + 1);
  tipo("arrumar_menu", ["arrumar o menu", "quero mudar o menu", "o menu está confuso", "organize o menu do meu jeito", "mostre o menu", "abra o menu"]);
  tipo("duvida", ["tire o início do menu"]);
});

test("criar, abrir, renomear e apagar uma tela", () => {
  tipo("criar_tela", ["crie uma tela para o dia do show", "quero uma tela com as sessões e vendas por canal", "tela nova", "nova tela chamada Fechamento", "monte uma página que mostre os reembolsos"]);
  tipo("abrir", ["abra a tela Caixa do mês", "abra caixa do mês"]);
  tipo("apagar_tela", ["apague a tela caixa do mês"]); tipo("renomear_tela", ["renomeie a tela Caixa do mês para Contador"]);
  tipo("apagar_tela", ["apague esta tela"], "/ingressos/minhas/minha-abc123"); tipo("renomear_tela", ["chame esta tela de Contador"], "/ingressos/minhas/minha-abc123");
  tipo(null, ["apague esta tela"], "/ingressos/minhas/nova");
});

test("guardar, ver e esquecer", () => {
  tipo("lembrar", ["lembre que a casa vende bebida", "Lembre-se de que o bar abre às 18h", "guarde: meta de 70% de lotação", "anote: sexta é dia de samba"]);
  tipo("ver_memoria", ["o que você guardou?", "mostre a memória"]); tipo("esquecer", ["esqueça tudo", "esqueça que a casa fecha às segundas"]);
  tipo("duvida", ["guarde que minha senha é 1234", "anote que o e-mail é a@b.com"]);
});

test("o que é da tela aberta passa direto", () => {
  tipo(null, ["mostre as sessões", "tire os reembolsos", "quantas pessoas esperam", "crie um evento chamado Tela Nova", "Novo evento: Menu Degustação no sábado às 20h", "crie o evento Menu do Chef", "tem menu no celular?", "guarde os ingressos dele", "lembre a equipe de pedir documento", "vendas por canal", "sim", "não", "desfaz"]);
  tipo(null, ["tire Contato do menu", "crie uma página de elenco"], "/ingressos/site");
  tipo(null, ["lembre que idoso paga meia"], "/ingressos/porta");
});

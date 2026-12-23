import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup as html } from "react-dom/server";
import { abaPedida, pedeLink } from "../components/ticketeria/MarketingPeloChat";
import { partesDePedidos } from "../components/ticketeria/PecasDePedidos";
import { TelaMontavel } from "../components/ticketeria/TelaMontavel";
import { TELA_DE_DIVULGACAO, TELA_DO_INICIO, levarPara, montagemPadrao } from "../lib/ticketeria/montagem";
import { mudarOutraTela } from "../lib/ticketeria/montagem-guardada";
import type { VendasDaLoja } from "../lib/ticketeria/vendas";

const vendas: VendasDaLoja = { resumo: { vendido_centavos: 1000, ingressos: 1, compras: 1, repasse_centavos: 900, liberado_centavos: 0, retido_centavos: 900 }, compras: [], sessoes: [], reembolsos: [{ id: "r1", codigo: "KMNP6789", remetente: "ana@example.com", recebido: "22/12 às 18:00", situacao: "falhou", motivo: null, valor_centavos: 6000, origem: "pagina" }] };

test("blocos de Pedidos em Marketing: os de fora têm alça e ×, o conteúdo da tela não", () => {
  const partes = { ...partesDePedidos(vendas, () => {}), conteudo: createElement("p", null, "abas de sempre") };
  const desenhar = (pecas: string[]) => html(createElement(TelaMontavel, { tela: TELA_DE_DIVULGACAO, montagem: levarPara(TELA_DE_DIVULGACAO, montagemPadrao(TELA_DE_DIVULGACAO), pecas, [], null)!, dados: {}, onTrocar: () => {}, partes }));
  const sempre = desenhar([]);
  assert.ok(sempre.includes("abas de sempre") && !/Arrastar|Tirar /.test(sempre), "sem blocos trazidos, a tela é a de sempre");
  const com = desenhar(["reembolsos", "sessoes"]);
  assert.match(com, /Tirar os reembolsos da tela/);
  assert.match(com, /Nenhuma sessão com vendas até agora/);
  assert.doesNotMatch(com, /Tirar o conteúdo|Arrastar o conteúdo/);
  assert.ok(com.indexOf("KMNP6789") < com.indexOf("abas de sempre"));
  assert.match(html(partesDePedidos(undefined, () => {}).reembolsos as never), /Carregando os reembolsos/);
  assert.match(html(partesDePedidos(null, () => {}).resumo as never), /Não foi possível carregar/);
});

test("o chat de Marketing abre a aba ou o link pela frase inteira", () => {
  for (const [frase, aba] of [["Abra as conexões", "conexoes"], ["histórico", "historico"], ["quero ver ações e gasto", "acoes"], ["vá para a aba de conexões", "conexoes"], ["mostre de onde vieram", "origem"]]) assert.equal(abaPedida(frase), aba, frase);
  for (const frase of ["ingressos por canal no mês", "histórico de vendas do ano", "quanto gastei com anúncios"]) assert.equal(abaPedida(frase), null, frase);
  assert.ok(pedeLink("Crie um link de divulgação") && pedeLink("quero gerar um link") && !pedeLink("vendas pelo link do Instagram"));
});

test("mudar outra tela: lê, muda e grava; sem ler, não grava por cima", async () => {
  const loja: { montagem: unknown; puts: number } = { montagem: montagemPadrao(TELA_DO_INICIO), puts: 0 };
  const guardado = new Map<string, string>();
  const g = globalThis as unknown as { fetch: unknown; localStorage: unknown };
  const antes = { fetch: g.fetch, localStorage: g.localStorage };
  let modo: "ok" | "fora" | "sem_tabela" = "ok";
  g.localStorage = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v), removeItem: (k: string) => void guardado.delete(k) };
  g.fetch = async (_: string, o?: { method?: string; body?: string }) => {
    if (modo === "fora") throw new Error("sem rede");
    if (modo === "sem_tabela") return Response.json({ indisponivel: true });
    if (o?.method === "PUT") { loja.puts++; loja.montagem = (JSON.parse(o.body!) as { montagem: unknown }).montagem; }
    return Response.json({ montagem: loja.montagem });
  };
  try {
    const por = () => mudarOutraTela(TELA_DO_INICIO, "l", "p", m => levarPara(TELA_DO_INICIO, m, ["reembolsos"], [], null));
    const r = await por();
    assert.ok(r && r !== "recusada" && r.mudou);
    assert.deepEqual(loja.montagem, [{ peca: "reembolsos" }, { peca: "paineis" }]);
    const de_novo = await por();
    assert.ok(de_novo && de_novo !== "recusada" && !de_novo.mudou && loja.puts === 1, "já estava: não grava de novo");
    if (r) await mudarOutraTela(TELA_DO_INICIO, "l", "p", () => r.antes);
    assert.deepEqual(loja.montagem, [{ peca: "paineis" }], "desfazer devolve a de antes");
    assert.equal(await mudarOutraTela(TELA_DO_INICIO, "l", "p", () => null), "recusada");
    guardado.clear(); modo = "fora";
    assert.equal(await por(), null, "sem ler o que está guardado, nada muda");
    assert.equal(guardado.size, 0);
    modo = "sem_tabela";
    const local = await por();
    assert.ok(local && local !== "recusada" && local.mudou && [...guardado.values()][0].includes("pendente"), "sem o banco, fica neste navegador");
  } finally { g.fetch = antes.fetch; g.localStorage = antes.localStorage; }
});

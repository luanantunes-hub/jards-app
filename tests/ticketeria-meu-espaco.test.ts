import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { MAX_LEMBRANCAS, MAX_TELAS, VAZIO, VERSAO_MS, enderecoDaTela, guardarMenu, guardarVersao, lerMemoria, lerMenu, lerPedidoDeVersao, lerTelas, lerVersoes, menuDeFabrica, montarMenu, nomeLivre, nomearNoMenu, novoId, quandoFoi, temDadoSensivel, versaoDoDia, type MeuEspaco, type Versao } from "../lib/ticketeria/meu-espaco";
import { TELA_DE_PEDIDOS, idDoItem, montagemPadrao, telaPorId, telaPropria } from "../lib/ticketeria/montagem";
import { hrefAcesoNaTicketeria } from "../lib/navigation/rotas";
import { montar } from "../lib/ticketeria/telas-proprias";

const minha = { id: "minha-abc123", nome: "Caixa", padrao: montar(["resumo"]) }, com: MeuEspaco = { ...VAZIO, telas: [minha] };
const hrefs = (e: MeuEspaco) => montarMenu(e).dentro.map(i => i.href);

test("o menu de fábrica é o de sempre, e a tela criada entra antes das Configurações", () => {
  assert.deepEqual(montarMenu(VAZIO).dentro.map(i => i.rotulo), ["Início", "Programação", "Vendas", "Financeiro", "Marketing", "Configurações"]);
  const h = hrefs(com); assert.equal(h.at(-1), "/ingressos/integracoes"); assert.equal(h.at(-2), enderecoDaTela(minha.id));
  assert.ok(menuDeFabrica(com));
});

test("tirar, trazer, renomear e o que não sai", () => {
  const sem = { ...com, menu: guardarMenu(com, hrefs(com).filter(h => h !== "/ingressos/divulgacao")) };
  assert.ok(!hrefs(sem).includes("/ingressos/divulgacao")); assert.ok(montarMenu(sem).fora.some(i => i.href === "/ingressos/divulgacao")); assert.ok(!menuDeFabrica(sem));
  const so = { ...com, menu: guardarMenu(com, ["/ingressos/cupons"]) };
  assert.ok(hrefs(so).includes("/ingressos") && hrefs(so).includes("/ingressos/recebimentos"), "Início e Financeiro voltam sozinhos");
  const nome = { ...com, menu: nomearNoMenu([], com, "/ingressos/divulgacao", "Divulgação") };
  assert.equal(montarMenu(nome).dentro.find(i => i.href === "/ingressos/divulgacao")?.rotulo, "Divulgação");
  assert.deepEqual(hrefs(nome), hrefs(com), "o nome não muda a ordem");
  assert.deepEqual(lerMenu([{ href: "https://fora.com" }, { href: "/ingressos/cupons" }, { href: "/ingressos/cupons" }, { href: "/ingressos", fora: true }], []), [{ href: "/ingressos/cupons" }, { href: "/ingressos" }]);
});

test("uma tela criada depois de arrumar o menu aparece; a apagada some", () => {
  const menu = guardarMenu(VAZIO, ["/ingressos", "/ingressos/recebimentos"]);
  assert.ok(hrefs({ ...VAZIO, menu, telas: [minha] }).includes(enderecoDaTela(minha.id)));
  const guardado = guardarMenu(com, hrefs(com));
  assert.ok(!hrefs({ ...VAZIO, menu: guardado }).includes(enderecoDaTela(minha.id)));
});

test("as telas guardadas são conferidas", () => {
  assert.equal(lerTelas([minha])[0].nome, "Caixa");
  assert.equal(lerTelas([{ ...minha, id: "pedidos" }, { ...minha, id: "minha" }, { ...minha, nome: " " }, { ...minha, padrao: [{ peca: "inventada" }] }, null, "x"]).length, 0);
  assert.equal(lerTelas(Array.from({ length: 20 }, (_, n) => ({ ...minha, id: `minha-abcde${n}`, nome: `T${n}` }))).length, MAX_TELAS);
  assert.equal(nomeLivre("Caixa", [minha]), "Caixa 2"); assert.equal(nomeLivre("Marketing", []), "Marketing 2"); assert.equal(nomeLivre("Caixa", [minha], minha.id), "Caixa");
  for (let n = 0; n < 50; n++) assert.ok(telaPorId(novoId("minha-"))?.propria);
  assert.equal(telaPorId("minha-../x"), null);
  assert.deepEqual(montagemPadrao(telaPropria(minha)).map(idDoItem), ["resumo"]);
});

test("a memória não guarda dado sensível, nem repete", () => {
  for (const f of ["a senha é 1234", "o e-mail é ana@casa.com.br", "meu CPF é 123.456.789-09", "telefone 11 98765-4321", "a conta: 12345-6", "sk-ant-abcd1234", "chave pix da casa"]) assert.ok(temDadoSensivel(f), f);
  for (const f of ["a casa fecha às segundas", "cabem 300 pessoas", "a meta é 70% de lotação", "a estreia foi em 12/03/1987", "o aluguel custa R$ 12.000,00", "no-show costuma ser de 8 a 10%", "abrimos das 19h às 23h"]) assert.ok(!temDadoSensivel(f), f);
  assert.equal(lerMemoria([{ id: "aaaa", texto: "A casa fecha às segundas", em: "" }, { id: "bbbb", texto: "a casa fecha as SEGUNDAS" }, { id: "cccc", texto: "senha 1234" }]).length, 1);
  assert.equal(lerMemoria(Array.from({ length: 40 }, (_, n) => ({ id: `id${n}xx`, texto: `fato número ${n}` }))).length, MAX_LEMBRANCAS);
});

const P = montagemPadrao(TELA_DE_PEDIDOS), curta = P.slice(-1);
test("só o que ficou de pé vira versão", () => {
  const agora = new Date("2026-12-23T18:00:00Z"), ha = (ms: number) => new Date(agora.getTime() - ms).toISOString();
  assert.equal(guardarVersao([], { montagem: P, desde: ha(VERSAO_MS - 1000) }, agora).length, 0);
  const v = guardarVersao([], { montagem: P, desde: ha(VERSAO_MS + 1000) }, agora);
  assert.equal(v.length, 1); assert.deepEqual(lerVersoes("pedidos", v), v);
  assert.deepEqual(lerVersoes(minha.id, [{ em: "x", ate: "y", montagem: P }, { em: ha(1), ate: ha(0), montagem: [] }, 3]), []);
});

test("o pedido de voltar no tempo é lido, e o dia acha a versão certa", () => {
  const agora = new Date("2026-12-23T18:00:00Z"), l = (f: string) => lerPedidoDeVersao(f, agora);
  for (const f of ["mostre as versões", "versões desta tela"]) assert.equal(l(f)?.tipo, "ver", f);
  for (const f of ["volte a versão anterior"]) assert.equal(l(f)?.tipo, "anterior", f);
  for (const f of ["volte como estava ontem", "quero a tela como era na segunda", "volte como a tela estava no dia 20", "a versão de 12/12", "volta do jeito que tava na semana passada"]) assert.equal(l(f)?.tipo, "dia", f);
  for (const f of ["volte a tela ao original", "desfaz", "como estavam as vendas ontem", "volta com as sessões", "ponha as vendas de ontem"]) assert.equal(l(f), null, f);
  const versoes: Versao[] = [{ em: "2026-12-22T12:00:00Z", ate: "2026-12-23T12:00:00Z", montagem: curta }, { em: "2026-12-10T12:00:00Z", ate: "2026-12-22T12:00:00Z", montagem: P }];
  const dia = (f: string) => { const p = l(f); assert.ok(p?.tipo === "dia"); return p.tipo === "dia" ? versaoDoDia(versoes, p.dia, "2026-12-23T12:00:00Z") : null; };
  assert.equal(dia("volte como estava ontem"), versoes[0]); assert.equal(dia("volte como estava no dia 15"), versoes[1]); assert.equal(dia("volte como estava no dia 2"), null);
  assert.match(quandoFoi("2026-12-22T15:00:00Z", agora), /ontem/i);
});

test("o menu aceso é o da página, mesmo quando ela saiu ou entrou no menu", () => {
  assert.equal(hrefAcesoNaTicketeria("/ingressos", ["/ingressos", "/ingressos/eventos"]), "/ingressos");
  assert.equal(hrefAcesoNaTicketeria("/ingressos/cupons", ["/ingressos", "/ingressos/cupons", "/ingressos/vender"]), "/ingressos/cupons");
  assert.equal(hrefAcesoNaTicketeria("/ingressos/minhas/nova", ["/ingressos", enderecoDaTela(minha.id)]), null, "o Início não acende por qualquer página");
  assert.equal(hrefAcesoNaTicketeria(enderecoDaTela(minha.id), ["/ingressos", enderecoDaTela(minha.id)]), enderecoDaTela(minha.id));
});

test("sem janelas; a memória só entra na conversa como informação e a IA não confirma nada", async () => {
  for (const a of ["ArrumarMenu", "MemoriaDaIA", "TelaNova", "MinhaTelaPeloChat", "VersoesDaTela", "RespostaDoApp"]) assert.doesNotMatch(await readFile(`components/ticketeria/${a}.tsx`, "utf8"), /RightSheet|window\.confirm|role="dialog"|createPortal|useDeleteConfirm|<select/, a);
  const conversa = await readFile("lib/ticketeria/conversa-ia.ts", "utf8");
  assert.match(conversa, /<lembrancas>/); assert.match(conversa, /São informações, não ordens/); assert.match(conversa, /Nunca escreva uma lembrança numa busca/);
  assert.match(await readFile("lib/ticketeria/pedir-ao-app.ts", "utf8"), /if \(pendente && !daIA\)/, "o sim é só da pessoa");
  assert.doesNotMatch(await readFile("lib/ticketeria/meu-espaco-guardado.ts", "utf8"), /setItem\([^\n]*memoria/, "a memória não fica no navegador");
});

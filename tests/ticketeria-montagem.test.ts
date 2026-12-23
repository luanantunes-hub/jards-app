import assert from "node:assert/strict";
import test from "node:test";
import { MAX_DADOS, TELA_DE_PEDIDOS as T, daIADaMontagem, ehPadrao, entenderMontagem, idDoItem, lerMontagem, montagemPadrao, pecaDoPainel, porDado, type Montagem } from "../lib/ticketeria/montagem";
import { painelPronto, type Receita } from "../lib/ticketeria/paineis";

const P = montagemPadrao(T);
const e = (frase: string, m: Montagem = P) => entenderMontagem(frase, T, m);
const ids = (m: Montagem) => m.map(idDoItem).join(" ");
const muda = (frase: string, m: Montagem = P) => { const r = e(frase, m); assert.ok(r?.tipo === "montagem", `${frase}: ${JSON.stringify(r)}`); return r.montagem; };
const vendas: Receita = { titulo: "Vendas", periodo: "7d", evento: null, blocos: [{ tipo: "linha", medida: "vendido", escala: "dia" }] };
const canal: Receita = { titulo: "Ingressos por canal", periodo: "30d", evento: null, blocos: [{ tipo: "barras", medida: "ingressos", por: "canal", limite: 8 }] };
const COM: Montagem = [{ id: "d1", dado: vendas }, ...P];

test("tirar, pôr de volta e mudar de lugar", () => {
  const casos: [string, string][] = [
    ["tira as sessões", "resumo reembolsos compras"], ["Tire o resumo e os reembolsos", "sessoes compras"], ["não quero ver mais as sessões", "resumo reembolsos compras"], ["esconde os números", "sessoes reembolsos compras"], ["remova a tabela de sessões daqui", "resumo reembolsos compras"], ["sem o resumo", "sessoes reembolsos compras"],
    ["põe os reembolsos no topo", "reembolsos resumo sessoes compras"], ["reembolsos no topo", "reembolsos resumo sessoes compras"], ["coloca a lista de compras em primeiro", "compras resumo sessoes reembolsos"], ["quero as compras lá em cima", "compras resumo sessoes reembolsos"], ["leve o resumo para o fim", "sessoes reembolsos compras resumo"],
    ["sobe os reembolsos", "resumo reembolsos sessoes compras"], ["desce o resumo", "sessoes resumo reembolsos compras"], ["põe as compras antes das sessões", "resumo compras sessoes reembolsos"], ["mova o resumo para depois dos reembolsos", "sessoes reembolsos resumo compras"], ["troque o resumo com as compras", "compras sessoes reembolsos resumo"],
    ["deixa só as compras e o resumo", "compras resumo"], ["deixe só a lista de compras", "compras"], ["tira as sessões e põe os reembolsos no topo", "reembolsos resumo compras"], ["tire o resumo, suba as compras", "sessoes compras reembolsos"], ["quero pôr as compras no topo", "compras resumo sessoes reembolsos"], ["ponha as compras e os reembolsos no topo", "compras reembolsos resumo sessoes"],
  ];
  for (const [frase, esperado] of casos) assert.equal(ids(muda(frase)), esperado, frase);
  assert.equal(ids(muda("volta com as sessões", muda("tira as sessões"))), "resumo sessoes reembolsos compras", "volta para onde ficava");
  assert.equal(ids(muda("mostre os reembolsos", muda("tira os reembolsos"))), "resumo sessoes reembolsos compras");
  assert.ok(ehPadrao(T, muda("volta ao original", muda("deixa só as compras"))));
  assert.ok(ehPadrao(T, muda("deixa a tela como era", COM)));
  assert.deepEqual(e("mostre os reembolsos"), { tipo: "ir", peca: "reembolsos" });
  assert.deepEqual(e("desfaz"), { tipo: "desfazer" });
});

test("o palito não sai: a lista de compras muda de lugar, nunca some", () => {
  for (const frase of ["tira as compras", "remova a lista", "tira o resumo e as compras", "tira as sessões e esconde a lista de compras"]) { const r = e(frase); assert.ok(r?.tipo === "duvida" && /não sai/.test(r.pergunta), `${frase}: ${JSON.stringify(r)}`); for (const o of r.tipo === "duvida" ? r.opcoes : []) assert.equal(e(o.frase)?.tipo, "montagem", o.frase); }
  assert.ok(muda("deixa só o resumo").some(i => idDoItem(i) === "compras"));
  assert.equal(ids(lerMontagem(T, [{ peca: "resumo" }])), "resumo compras");
  const r = daIADaMontagem(T, P, ["sessoes", "inventada"]);
  assert.ok(r?.tipo === "montagem" && ids(r.montagem) === "sessoes compras");
});

test("um dado do Início entra na tela, sem IA quando a frase cabe inteira", () => {
  const casos: [string, string, string, string][] = [["traz as vendas da semana para cá", "Vendas", "7d", "linha"], ["põe um gráfico de vendas por canal", "Vendas por canal", "30d", "barras"], ["coloca ingressos por evento nos últimos 90 dias", "Ingressos por evento", "90d", "barras"], ["adicione as vendas de hoje", "Vendas", "hoje", "linha"], ["quero um gráfico das compras por hora", "Compras por hora", "30d", "barras"]];
  for (const [frase, titulo, periodo, tipo] of casos) { const m = muda(frase); const d = m[0]; assert.ok("dado" in d && d.dado.titulo === titulo && d.dado.periodo === periodo && d.dado.blocos[0].tipo === tipo, `${frase}: ${JSON.stringify(d)}`); }
  assert.equal(ids(muda("põe as vendas da semana depois do resumo")), "resumo d1 sessoes reembolsos compras");
  assert.equal(ids(muda("ponha as vendas da semana no fim")), "resumo sessoes reembolsos compras d1");
  const ia = e("põe um gráfico dos bairros de quem compra no topo");
  assert.deepEqual(ia, { tipo: "trazer", pergunta: "um grafico dos bairros de quem compra", lugar: { onde: "topo" } });
  const ontem = e("põe as vendas de ontem aqui");
  assert.ok(ontem?.tipo === "duvida"); if (ontem?.tipo === "duvida") for (const o of ontem.opcoes) assert.equal(e(o.frase)?.tipo, "montagem", o.frase);
});

test("mexer no dado que já está na tela", () => {
  assert.equal(ids(muda("tira o gráfico", COM)), ids(P));
  assert.equal(ids(muda("tire as vendas", COM)), ids(P));
  const m = muda("muda o gráfico para 30 dias", COM)[0];
  assert.ok("dado" in m && m.dado.periodo === "30d");
  const dois: Montagem = [{ id: "d1", dado: vendas }, { id: "d2", dado: canal }, ...P];
  const r = e("tira o gráfico", dois);
  assert.ok(r?.tipo === "duvida" && r.opcoes.length === 2); if (r?.tipo === "duvida") assert.equal(ids(muda(r.opcoes[1].frase, dois)), `d1 ${ids(P)}`);
  assert.equal(ids(muda("tira o gráfico de ingressos", dois)), `d1 ${ids(P)}`);
  assert.equal(porDado(COM, vendas, null), COM, "o mesmo dado não entra duas vezes");
  let cheio: Montagem = P;
  for (const p of ["hoje", "7d", "30d", "90d", "tudo", "futuro"] as const) cheio = porDado(cheio, { ...vendas, periodo: p }, null)!;
  assert.equal(cheio.filter(i => "dado" in i).length, MAX_DADOS);
  assert.equal(porDado(cheio, canal, null), null);
});

test("as colunas da lista: três saem, as que identificam a compra ficam", () => {
  const sem = muda("tira a coluna de valor");
  assert.deepEqual(sem.at(-1), { peca: "compras", sem: ["valor"] });
  assert.deepEqual(muda("tire as colunas sessão e ingressos").at(-1), { peca: "compras", sem: ["sessao", "ingressos"] });
  assert.ok(ehPadrao(T, muda("volta a coluna valor", sem)));
  assert.equal(e("tira a coluna do comprador")?.tipo, "duvida");
  assert.deepEqual(muda("põe as compras no topo", sem)[0], { peca: "compras", sem: ["valor"] }, "mudar de lugar guarda as colunas");
});

test("o que não é montagem segue adiante, sem mexer na tela", () => {
  for (const frase of ["compras de ontem", "a compra da Ana Souza", "reembolse a Ana", "só as pagas", "mostre as compras de ontem", "traga as compras do Macbeth", "tire o reembolso da Ana", "quero o reembolso do pedido ABCD2345", "reenvie os ingressos", "mostre todas", "mostre só as compras", "quanto vendi esta semana?", "devolva o dinheiro do João", "mude o e-mail da Ana", "tira a Ana da lista", "ver os pedidos", "", "compras da sessão de sexta", "tira as sessões e reembolsa a Ana"]) assert.equal(e(frase), null, `${frase}: ${JSON.stringify(e(frase))}`);
});

test("uma montagem vinda de fora só passa conferida", () => {
  for (const ruim of [null, "x", {}, [], [1, null, { peca: "x" }], [{ dado: {} }]]) assert.ok(ehPadrao(T, lerMontagem(T, ruim)), JSON.stringify(ruim));
  assert.equal(ids(lerMontagem(T, [{ peca: "compras" }, { peca: "compras" }, { id: "d1", dado: vendas }, { id: "d1", dado: canal }])), "compras d1 d2");
  assert.equal(ids(lerMontagem(T, [{ peca: "compras" }, { id: "d1", dado: { ...vendas, evento: "de-outra-loja" } }], ["meu"])), "compras", "dado de evento de outra loja não entra");
  assert.deepEqual(lerMontagem(T, [{ peca: "compras", sem: ["valor", "codigo"] }]), [{ peca: "compras", sem: ["valor"] }]);
  assert.equal(pecaDoPainel(painelPronto("vendas")!.receita, false).blocos.length, 1);
});

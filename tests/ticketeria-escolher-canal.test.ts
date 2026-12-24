import test from "node:test";
import assert from "node:assert/strict";
import { DICA_DE_VENDAS, caixasDaFrase, lerPedidoDeVendas } from "../lib/ticketeria/escolher-canal";
import { CAIXAS } from "../lib/ticketeria/vender";
import type { EscolhasDaLoja } from "../lib/ticketeria/menu";

const NADA: EscolhasDaLoja = { canais: null, usaEspacos: null };
const SO_PORTA: EscolhasDaLoja = { canais: ["porta"], usaEspacos: null };
const ids = (frase: string) => caixasDaFrase(frase).map(c => c.id);

test("cada frase comum aponta a caixa certa primeiro", () => {
  assert.equal(ids("Quero vender na porta, no dia do show")[0], "bilheteria");
  assert.equal(ids("Já tenho um site no WordPress")[0], "widget");
  assert.equal(ids("não tenho site, quero criar um")[0], "site-cms");
  assert.equal(ids("Vender pelo Instagram e WhatsApp")[0], "link-sessao");
  assert.equal(ids("promoters que ganham comissão")[0], "afiliados");
  assert.equal(ids("temporada com sócios o ano todo")[0], "assinatura");
  assert.equal(ids("festival de três dias, um passe só")[0], "passe");
  assert.equal(ids("quero um aviso no meu sistema a cada venda")[0], "webhooks");
  assert.equal(ids("cartaz com QR Code")[0], "qr-cartaz");
  assert.equal(ids("o cliente compra sem sair do meu site")[0], "janela");
});

test("abrir pelo nome (o que os botões mandam) abre a caixa que existe", () => {
  assert.deepEqual(lerPedidoDeVendas("abrir Bilheteria", NADA), { abrir: "bilheteria" });
  assert.deepEqual(lerPedidoDeVendas("Abra o widget para colar no site", NADA), { abrir: "widget" });
  assert.deepEqual(lerPedidoDeVendas("abrir site", NADA), { abrir: "site-cms" });
});

test("o que ainda não existe diz que chega em breve e oferece o que já dá para usar", () => {
  const r = lerPedidoDeVendas("abrir Promotores e afiliados", NADA);
  assert.equal(r.abrir, undefined);
  assert.match(r.duvida!.pergunta, /chega em breve/);
  assert.deepEqual(r.duvida!.opcoes.map(o => o.frase), ["abrir Link de venda por sessão"]);
  const porFrase = lerPedidoDeVendas("promotores que vendem e ganham comissão", NADA);
  assert.match(porFrase.duvida!.pergunta, /^Promotores e afiliados chega em breve/);
  assert.ok(porFrase.destaque!.includes("afiliados"));
});

test("uma caixa só: diz o que ela faz e oferece abrir; várias: oferece as que existem", () => {
  const uma = lerPedidoDeVendas("vender no balcão", NADA);
  assert.equal(uma.duvida!.pergunta, "Bilheteria: venda no balcão, no dia do evento.");
  assert.deepEqual(uma.duvida!.opcoes, [{ rotulo: "Abrir Bilheteria", frase: "abrir Bilheteria" }]);
  const varias = lerPedidoDeVendas("tenho site e vendo no instagram", NADA);
  assert.equal(varias.duvida!.pergunta, "Dá para vender assim:");
  assert.ok(varias.duvida!.opcoes.length >= 2 && varias.duvida!.opcoes.length <= 3);
  for (const o of varias.duvida!.opcoes) assert.equal(lerPedidoDeVendas(o.frase, NADA).abrir !== undefined, true, `${o.frase} abre`);
});

test("qualquer frase tem resposta: o que não entende vira acompanhamento com respostas prontas", () => {
  for (const frase of ["", "   ", "asdfgh", "bom dia", "quanto custa?", "quero vender no ChatGPT", "🎭"]) {
    const r = lerPedidoDeVendas(frase, NADA);
    assert.ok(r.abrir || (r.duvida && r.duvida.opcoes.length > 0), `“${frase}” tem resposta`);
  }
  assert.match(lerPedidoDeVendas("asdfgh", NADA).duvida!.pergunta, /^Não entendi “asdfgh”/);
  assert.match(lerPedidoDeVendas("quais as opções?", NADA).duvida!.pergunta, /^Dá para vender no balcão/);
});

test("as respostas prontas e os exemplos do campo são entendidos pelo próprio leitor", () => {
  const prontas = lerPedidoDeVendas("asdfgh", NADA).duvida!.opcoes;
  for (const o of prontas) assert.ok(caixasDaFrase(o.frase).length > 0, `${o.rotulo} aponta uma caixa`);
  for (const d of DICA_DE_VENDAS) assert.ok(caixasDaFrase(d).length > 0, `${d} aponta uma caixa`);
  for (const c of CAIXAS) assert.ok(caixasDaFrase(c.descricao).length > 0 || caixasDaFrase(c.titulo).length > 0, `${c.id} é achável`);
});

test("onde já vendo: lista as que estão em uso", () => {
  const r = lerPedidoDeVendas("onde já vendo?", SO_PORTA);
  assert.equal(r.duvida!.pergunta, "Em uso: Bilheteria.");
  assert.deepEqual(r.destaque, ["bilheteria"]);
  assert.match(lerPedidoDeVendas("o que está em uso?", { canais: [], usaEspacos: null }).duvida!.pergunta, /^Nenhuma forma de vender em uso/);
});

test("quem quer ser achado ou fala em marketplace cai na rede do Jards; Instagram continua sendo link", () => {
  for (const frase of ["quero vender na rede do Jards", "vocês têm um marketplace?", "quero que me encontrem", "ganhar seguidores", "uma vitrine com vários produtores"]) {
    assert.equal(ids(frase)[0], "rede", frase);
  }
  assert.equal(ids("vender na minha rede social")[0], "link-sessao");
  const r = lerPedidoDeVendas("abrir Rede do Jards", NADA);
  assert.equal(r.abrir, undefined);
  assert.ok(r.duvida);
});

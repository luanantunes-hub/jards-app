import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { acharNaLista } from "@/lib/ticketeria/cidades";
import { conferirDesenho } from "@/lib/ticketeria/desenho-da-sala";
import { cidadeDita, comMaisUma, comMedida, comNomeNovo, contarDoLugar, desenharLugar, juntarPartes, LUGAR_VAZIO, medidasDaParte, partesDaFrase, PECAS_DO_LUGAR, quantosCabem, quantosDaParte, type LugarNovo } from "@/lib/ticketeria/lugar-novo";

const achar = acharNaLista(JSON.parse(readFileSync("public/dados/municipios.json", "utf8")));
const resumo = (l: LugarNovo) => [l.nome, l.endereco, l.cidade && `${l.cidade}/${l.uf}`, l.partes.map(p => `${p.nome} ${quantosDaParte(p)}`).join(" + ")].join(" | ");
const contar = (frase: string, antes = LUGAR_VAZIO) => { const r = contarDoLugar(antes, frase, achar); return r.tipo === "mudou" ? resumo(r.lugar) : `? ${r.pergunta}`; };

test("uma frase só: nome, endereço, cidade e o que cabe, em qualquer ordem", () => {
  const casos: [string, string][] = [
    ["Teatro Guaíra", "Teatro Guaíra |  |  | "],
    ["Teatro 300", "Teatro 300 |  |  | "],
    ["Praça da Sé", "Praça da Sé |  |  | "],
    ["Teatro Guaíra em Curitiba/PR", "Teatro Guaíra |  | Curitiba/PR | "],
    ["Teatro Guaíra na Rua XV de Novembro, 971, Curitiba", "Teatro Guaíra | Rua XV de Novembro, 971 | Curitiba/PR | "],
    ["R. Guaicurus, 1000 - Água Branca, São Paulo - SP, 05033-002, Brasil", " | R. Guaicurus, 1000 - Água Branca, 05033-002 | São Paulo/SP | "],
    ["Estúdio Fita Crepe\nRua Augusta, 200\nSão Paulo/SP", "Estúdio Fita Crepe | Rua Augusta, 200 | São Paulo/SP | "],
    ["Casa do Povo, Bom Retiro, São Paulo", "Casa do Povo | Bom Retiro | São Paulo/SP | "],
    ["Fazenda Santa Clara, Rodovia SP-300 km 40, Itu", "Fazenda Santa Clara | Rodovia SP-300 km 40 | Itu/SP | "],
    ["Galpão da Lapa, Rua Guaicurus 100, São Paulo, com 12 mesas de 6", "Galpão da Lapa | Rua Guaicurus 100 | São Paulo/SP | Mesas 72"],
    ["teatro com plateia de 300 e balcão de 80, em Curitiba", " |  | Curitiba/PR | Plateia 300 + Balcão 80"],
    ["Bar do Zé com 8 mesas de 4 e pista para 100", "Bar do Zé |  |  | Mesas 32 + Pista 100"],
    ["Casa Natura Musical, capacidade para 710 pessoas", "Casa Natura Musical |  |  | Plateia 710"],
    ["o Cine Joia tem mil lugares", "Cine Joia |  |  | Plateia 1000"],
    ["Circo Voador, Arcos da Lapa s/n, Rio de Janeiro, RJ, cabem 2 mil", "Circo Voador | Arcos da Lapa s/n | Rio de Janeiro/RJ | Plateia 2000"],
    ["Espaço 13 em Belo Horizonte MG com 5 fileiras de 10 e 4 camarotes de 8", "Espaço 13 |  | Belo Horizonte/MG | Plateia 50 + Camarotes 32"],
    ["cabem 500 pessoas em pé", " |  |  | Pista 500"],
    ["um galpão que cabe umas trezentas pessoas sentadas", " |  |  | Plateia 300"],
    ["10 fileiras de 20 com corredor", " |  |  | Plateia 200"],
    ["200 pessoas na plateia e 100 no balcão", " |  |  | Plateia 200 + Balcão 100"],
    ["500 pessoas em pé na pista e 6 camarotes de 10", " |  |  | Pista 500 + Camarotes 60"],
    ["10 fileiras de 20 no balcão", " |  |  | Balcão 200"],
    ["mesas para 80 pessoas", " |  |  | Mesas 80"],
    ["mesas para 6 pessoas", " |  |  | Mesas 48"],
    ["12 mesas para 6 pessoas", " |  |  | Mesas 72"],
    ["crie o espaço Teatro Oficina", "Teatro Oficina |  |  | "],
    ["Quero criar um lugar chamado Casa do Povo", "Casa do Povo |  |  | "],
    ["Curitiba", " |  | Curitiba/PR | "],
    ["https://www.google.com/maps/place/Teatro+Gua%C3%ADra/@-25.43,-49.26,17z/data=!3m1", "Teatro Guaíra |  |  | "],
    ["https://maps.app.goo.gl/AbC123", "? Do link não consigo ler o endereço. Cole o endereço escrito ou conte assim:"],
  ];
  for (const [frase, certo] of casos) assert.equal(contar(frase), certo, frase);
});

test("o que chega depois se junta ao que já havia, sem apagar", () => {
  const com = (l: Partial<LugarNovo>): LugarNovo => ({ ...LUGAR_VAZIO, nome: "Casa Azul", ...l });
  assert.equal(contar("Rua Augusta, 200", com({})), "Casa Azul | Rua Augusta, 200 |  | ");
  assert.equal(contar("Santos", com({ endereco: "Rua A, 1" })), "Casa Azul | Rua A, 1 | Santos/SP | ");
  assert.equal(contar("o nome é Casa Verde", com({})), "Casa Verde |  |  | ");
  const mesas = com({ partes: partesDaFrase("8 mesas de 4") });
  assert.equal(contar("mais 4 mesas de 4", mesas), "Casa Azul |  |  | Mesas 48");
  assert.equal(contar("10 mesas de 4", mesas), "Casa Azul |  |  | Mesas 40");
  assert.equal(contar("pista para 100", mesas), "Casa Azul |  |  | Mesas 32 + Pista 100");
  assert.equal(contar("tire as mesas", mesas), "Casa Azul |  |  | ");
});

test("o que não dá para saber vira pergunta, e toda resposta pronta funciona", () => {
  const nada = contarDoLugar(LUGAR_VAZIO, "lugar pequeno com umas mesinhas e um palco no meio", achar);
  assert.ok(nada.tipo === "duvida" && nada.sala, "vale tentar com a IA");
  const casa: LugarNovo = { ...LUGAR_VAZIO, nome: "Casa Azul" };
  for (const frase of ["quanto custa?", "", "Vila Madalena", "xyz"]) {
    const r = contarDoLugar(casa, frase, achar);
    assert.ok(r.tipo === "duvida" && r.opcoes.length >= 2, frase);
    for (const o of r.opcoes) assert.equal(contarDoLugar(casa, o.frase, achar).tipo, "mudou", o.frase);
  }
  assert.equal(contar("Endereço: Vila Madalena", casa), "Casa Azul | Vila Madalena |  | ");
  assert.equal(contar("Endereço: Rua Augusta, 200, São Paulo", casa), "Casa Azul | Rua Augusta, 200 | São Paulo/SP | ");
});

test("cidade com o mesmo nome em mais de um estado: pergunta qual", () => {
  const r = contarDoLugar(LUGAR_VAZIO, "Teatro da Praia em Palmas", achar);
  assert.ok(r.tipo === "mudou" && r.falta);
  assert.deepEqual([r.lugar.nome, r.lugar.cidade, r.lugar.uf, r.falta.opcoes.map(o => o.rotulo).sort()], ["Teatro da Praia", "Palmas", "", ["PR", "TO"]]);
  assert.equal(contar(r.falta.opcoes.find(o => o.rotulo === "TO")!.frase, r.lugar), "Teatro da Praia |  | Palmas/TO | ");
});

test("a cidade escrita na lacuna", () => {
  const ler = (t: string) => { const c = cidadeDita(t, achar); return `${c.cidade}/${c.uf}${c.falta ? " ?" : ""}`; };
  assert.deepEqual(["curitiba", "Curitiba, PR", "curitiba/pr", "Palmas", "Vila Nova do Mundo", ""].map(ler), ["Curitiba/PR", "Curitiba/PR", "Curitiba/PR", "Palmas/ ?", "Vila Nova do Mundo/", "/"]);
});

test("mexer: pôr, mudar o número, trocar o nome e o desenho que sai disso", () => {
  let partes = PECAS_DO_LUGAR.reduce((s, p) => comMaisUma(s, p.parte), comMaisUma([], PECAS_DO_LUGAR[0].parte));
  assert.deepEqual(partes.map(p => p.nome), ["Plateia", "Plateia 2", "Mesas", "Camarotes", "Pista"]);
  for (const p of partes) for (const m of medidasDaParte(p)) {
    const mais = comMedida(p, m.chave, m.valor + m.passo);
    assert.ok(quantosDaParte(mais) > quantosDaParte(p), `${p.nome} ${m.chave}`);
    assert.equal(quantosDaParte(comMedida(mais, m.chave, m.valor)), quantosDaParte(p), "e volta");
  }
  assert.equal(comNomeNovo(partes, "Plateia 2", "plateia")[1].nome, "Plateia 2", "nome repetido não entra");
  partes = comNomeNovo(partes, "Plateia 2", "Balcão");
  const d = desenharLugar(partes);
  assert.deepEqual(d.setores.map(s => s.nome), ["Plateia", "Balcão", "Mesas", "Camarotes", "Pista"]);
  assert.deepEqual([conferirDesenho(d.desenho, d.setores), d.avisos], [[], []]);
  assert.equal(d.setores.reduce((n, s) => n + s.lugares, 0), quantosCabem(partes));
  assert.deepEqual(desenharLugar([]).setores, []);
  assert.equal(juntarPartes(partes, partesDaFrase("mais 50 pessoas na pista em pé")).length, 5);
});

test("sem espaço para levar o evento, o caminho é criar ali, nunca um beco", () => {
  const faixa = readFileSync("components/ticketeria/EventoNaLista.tsx", "utf8"), datas = readFileSync("components/ticketeria/NovasSessoes.tsx", "utf8");
  assert.ok(faixa.includes("<LugarNovo") && datas.includes("<LugarNovo"));
  assert.ok(!/crie o espaço primeiro|Criar o espaço/.test(faixa + datas));
});

import assert from "node:assert/strict";
import test from "node:test";
import { COMECOS_DE_SALA, desenharPartes, lerDescricaoDaSala } from "../lib/ticketeria/descrever-sala";
import { comCoresCompletas, conferirDesenho, desenhoVazio } from "../lib/ticketeria/desenho-da-sala";
import {
  CURVA_MAXIMA, abrirEspaco, ajeitar, alinhar, caixaDe, comCurva, comNome, comPessoas, curvaDe, deslocar, falaDoDesenho, irmaosDe, lugaresDe, maisColunas, maisFileiras, maisLugares, medidaDe, passarPara, porPeca, pousar, repetir, setoresVivos, tirar,
  lugarDosNomes, totalDaSala, vendidosDeFora, type Montagem, type Peca,
} from "../lib/ticketeria/montar-sala";

const vazia = (): Montagem => ({ d: desenhoVazio(), setores: [] });
const de = (frase: string): Montagem => {
  const pedido = lerDescricaoDaSala(frase);
  assert.ok(pedido?.tipo === "desenhar", frase);
  const r = desenharPartes(desenhoVazio(), pedido, []);
  return { d: comCoresCompletas(r.desenho, r.novos), setores: r.novos };
};
const serve = (m: Montagem, rotulo: string) => assert.deepEqual(conferirDesenho(m.d, m.setores), [], rotulo);
const por = (m: Montagem, ...pecas: Peca[]) => pecas.reduce((x, p) => { const r = porPeca(x, p); assert.ok(r, p); serve(r.m, p); return r.m; }, m);
const nomes = (m: Montagem) => setoresVivos(m).map(s => s.nome);

test("cada peça entra já com nome, cor e lugar, e a sala sempre serve", () => {
  const m = por(vazia(), "fileiras", "fileiras", "mesa", "mesa", "camarote", "pista", "pista", "fileiras");
  assert.deepEqual(nomes(m), ["Plateia", "Balcão", "Mesas", "Camarotes", "Pista", "Pista premium", "Mezanino"]);
  assert.ok(m.d.blocos.every(b => b.setor && m.d.cores[b.setor]), "nenhuma peça fica sem setor nem cor");
  assert.ok(m.d.palco, "o palco aparece com a primeira peça");
  for (const { frase } of COMECOS_DE_SALA) for (const p of ["fileiras", "mesa", "camarote", "pista"] as const) por(de(frase), p, p, p);
});

test("a peça nova nasce do tamanho da última parecida, e as mesas vão formando linhas", () => {
  const seis = maisLugares(por(vazia(), "mesa").d, ["b1"], 2);
  let m: Montagem = { d: seis, setores: por(vazia(), "mesa").setores };
  m = por(m, ...Array<Peca>(11).fill("mesa"));
  assert.deepEqual([...new Set(m.d.blocos.map(b => b.fileiras[0].lugares))], [6]);
  assert.equal(new Set(m.d.blocos.map(b => b.fileiras[0].nome)).size, 12, "cada mesa tem o seu número");
  const linhas = new Set(m.d.blocos.map(b => b.y));
  assert.ok(linhas.size >= 2 && linhas.size <= 3, `12 mesas em ${linhas.size} linhas`);
});

test("o que a casa já tem vem primeiro: setor sem desenho e setor por quantidade viram as fileiras, com os mesmos lugares", () => {
  const semDesenho = porPeca({ d: desenhoVazio(), setores: [{ id: "x1", nome: "Frisas", numerado: true, lugares: 40 }] }, "fileiras")!;
  assert.equal(semDesenho.m.d.blocos[0].setor, "x1");
  const base = porPeca({ d: desenhoVazio(), setores: [{ id: "x2", nome: "Plateia", numerado: false, lugares: 307 }] }, "pista")!.m;
  assert.equal(base.d.areas[0].setor, "x2");
  const r = porPeca(base, "fileiras")!;
  assert.equal(r.m.d.areas.length, 0, "a área dá lugar às fileiras");
  assert.equal(lugaresDe(r.m.d, [r.escolha]), 307);
  assert.equal(r.m.d.blocos[0].setor, "x2");
  const pista = porPeca({ d: desenhoVazio(), setores: [{ id: "x3", nome: "Pista", numerado: false, lugares: 500 }] }, "pista")!.m;
  assert.deepEqual(nomes(por(pista, "fileiras")), ["Pista", "Plateia"], "uma pista de verdade não vira cadeira");
});

test("solta em cima de outra, a peça escorrega para o lado; livre, não se mexe", () => {
  const m = por(vazia(), "fileiras", "mesa"), mesa = m.d.blocos[1].id, c = caixaDe(m.d, ["b1"]), q = caixaDe(m.d, [mesa]);
  const emCima = deslocar(m.d, [mesa], (c.x0 + c.x1) / 2 - (q.x0 + q.x1) / 2, (c.y0 + c.y1) / 2 - (q.y0 + q.y1) / 2);
  assert.notDeepEqual(conferirDesenho(emCima, m.setores), []);
  assert.deepEqual(conferirDesenho(pousar(emCima, [mesa]), m.setores), []);
  assert.equal(pousar(m.d, [mesa]), m.d);
  const comPista = por(vazia(), "pista", "fileiras"), area = "area:novo-pista", bloco = comPista.d.blocos[0].id;
  for (const id of [area, bloco]) { const a = caixaDe(comPista.d, [area]), b = caixaDe(comPista.d, [bloco]), s = id === area ? 1 : -1; assert.deepEqual(conferirDesenho(pousar(deslocar(comPista.d, [id], 0, s * (b.y0 - a.y0)), [id]), comPista.setores), [], id); }
});

test("puxar a borda cresce a peça, respeita os limites e abre espaço para as vizinhas", () => {
  const m = por(vazia(), "fileiras", "fileiras", "pista");
  const maior = abrirEspaco(maisFileiras(m.d, ["b1"], 9), ["b1"]);
  assert.equal(maior.blocos[0].fileiras.length, 15);
  assert.deepEqual(conferirDesenho(maior, m.setores), []);
  for (const n of [1, 2, 3, 4]) { const d = abrirEspaco(maisFileiras(m.d, ["b1"], n), ["b1"]); assert.ok(caixaDe(d, ["b2"]).y0 - caixaDe(d, ["b1"]).y1 > 1.2, `${n} fileiras a mais: sobra lugar para o nome`); }
  const larga = maisLugares(m.d, ["b1"], 500);
  assert.equal(Math.max(...larga.blocos[0].fileiras.map(f => f.lugares)), 80);
  assert.equal(maisFileiras(m.d, ["b1"], 500).blocos[0].fileiras.length, 60);
  assert.equal(maisFileiras(m.d, ["b1"], -500).blocos[0].fileiras.length, 1);
  assert.equal(maisLugares(m.d, ["b1"], -500).blocos[0].fileiras[0].lugares, 1);
  const camarote = por(vazia(), "camarote");
  assert.equal(lugaresDe(maisColunas(camarote.d, "b1", 1), ["b1"]), 8, "de 2 filas de 3 para 2 filas de 4");
  assert.equal(lugaresDe(maisFileiras(camarote.d, ["b1"], 1), ["b1"]), 9);
  assert.equal(lugaresDe(maisColunas(camarote.d, "b1", 99), ["b1"]), 24);
});

test("a plateia em três blocos cresce junta sem repetir número nem passar de 80 por fileira", () => {
  const m = de("Plateia de 10 fileiras de 30 com 2 corredores"), ids = irmaosDe(m.d, m.d.blocos[0].id);
  assert.equal(ids.length, 3);
  const d = abrirEspaco(maisLugares(m.d, ids, 40), ids);
  assert.ok(lugaresDe(d, ids) / 10 <= 80 && lugaresDe(d, ids) > lugaresDe(m.d, ids));
  assert.deepEqual(conferirDesenho(ajeitar(d), m.setores), []);
});

test("a curva vai de reta a bem fechada sem nunca dar erro, mesmo depois de a peça crescer", () => {
  const m = por(vazia(), "fileiras");
  for (let c = 0; c <= CURVA_MAXIMA; c++) {
    const d = comCurva(m.d, "b1", c);
    assert.deepEqual(conferirDesenho(d, m.setores), [], `curva ${c}`);
    assert.ok(Math.abs(curvaDe(d.blocos[0]) - c) <= 1, `curva ${c} lida como ${curvaDe(d.blocos[0])}`);
    assert.deepEqual(conferirDesenho(maisLugares(d, ["b1"], 30), m.setores), [], `curva ${c} com fileira larga`);
  }
});

test("ao arrastar, alinha com o meio e com as bordas da vizinha e mostra por onde", () => {
  const m = por(vazia(), "fileiras", "fileiras"), a = caixaDe(m.d, ["b1"]), b = caixaDe(m.d, ["b2"]);
  const torta = deslocar(m.d, ["b2"], 3.3, 0), r = alinhar(torta, ["b2"], -3, 0, 0.6);
  assert.ok(Math.abs((b.x0 + b.x1) / 2 + 3.3 + r.dx - (a.x0 + a.x1) / 2) < 1e-9);
  assert.ok(r.guias.x !== null && Math.abs(r.guias.x - (a.x0 + a.x1) / 2) < 1e-9);
  assert.equal(alinhar(torta, ["b2"], 40.2, 90, 0.6).guias.x, null, "longe de tudo não há linha");
  assert.equal(alinhar(por(vazia(), "mesa").d, ["b1"], 1.2, 0.7, 0.6).dx, 1, "sozinha, anda de meio em meio lugar");
});

test("mais uma igual, tirar, renomear e passar para outro setor", () => {
  const m = por(vazia(), "fileiras", "mesa"), mesa = m.d.blocos[1].id;
  const duas = repetir(m, [mesa])!;
  serve(duas.m, "duas mesas");
  assert.equal(irmaosDe(duas.m.d, duas.escolha).length, 2);
  const plateias = repetir(m, ["b1"])!;
  serve(plateias.m, "duas plateias");
  assert.equal(new Set(plateias.m.d.blocos.filter(b => !b.grupo).flatMap(b => b.fileiras.map(f => f.nome))).size, 12, "as fileiras da cópia seguem a contagem");
  const trio = de("Plateia de 10 fileiras de 30 com 2 corredores"), outro = repetir(trio, trio.d.blocos.map(b => b.id))!;
  serve(outro.m, "seis blocos");
  assert.equal(tirar(tirar(m.d, [mesa]), ["b1"]).palco, null, "sala vazia fica sem palco");
  const nomeada = comNome(m, m.d.blocos[0].setor!, "  Setor   azul ")!;
  assert.deepEqual(nomes(nomeada), ["Setor azul", "Mesas"]);
  assert.equal(comNome(m, m.d.blocos[0].setor!, "  "), null);
  const junta = comNome(m, m.d.blocos[1].setor!, "plateia")!;
  assert.deepEqual(nomes(junta), ["Plateia"], "o nome de outro setor junta as peças nele");
  serve(junta, "mesas na plateia");
  const separada = passarPara(plateias.m, [plateias.escolha], null)!;
  assert.deepEqual(nomes(separada), ["Plateia", "Mesas", "Balcão"]);
  serve(separada, "bloco num setor novo");
  assert.equal(passarPara(por(m, "pista"), ["b1"], "novo-pista"), null, "cadeira não entra em pista");
});

test("as medidas e o total em palavras de gente", () => {
  const m = por(vazia(), "fileiras", "mesa", "mesa", "pista");
  assert.equal(medidaDe(m, ["b1"]), "6 fileiras de 14");
  assert.equal(medidaDe(m, irmaosDe(m.d, m.d.blocos[1].id)), "2 mesas");
  assert.equal(medidaDe(m, ["area:novo-pista"]), "200 pessoas em pé");
  assert.equal(totalDaSala(comPessoas(m, "novo-pista", 350)), 84 + 8 + 350);
});

test("lugar já vendido que sai do desenho é contado, e o bagunçado se ajeita num toque", () => {
  const m = por(vazia(), "fileiras"), setor = m.d.blocos[0].setor!, mapas = new Map([[setor, [{ nome: "F", assentos: [{ numero: 1, estado: "ocupado" as const }, { numero: 2, estado: "livre" as const }] }]]]);
  assert.equal(vendidosDeFora(m.d, mapas), 0);
  assert.equal(vendidosDeFora(maisFileiras(m.d, ["b1"], -1), mapas), 1);
  const cheia = por(m, "mesa", "mesa", "camarote", "pista"), monte = { ...cheia.d, blocos: cheia.d.blocos.map(b => ({ ...b, x: 0, y: 0 })), areas: cheia.d.areas.map(a => ({ ...a, x: 0, y: 0 })) };
  assert.deepEqual(conferirDesenho(ajeitar(monte), cheia.setores), []);
});

test("a frase que fala do desenho é do mapa; o resto segue para a tela", () => {
  for (const f of ["põe umas mesinhas perto do palco", "deixe as fileiras mais juntas", "quero um corredor no meio"]) assert.ok(falaDoDesenho(f), f);
  for (const f of ["arquive o Teatro do Porto", "qual a capacidade total", "crie o espaço Teatro Guaíra"]) assert.ok(!falaDoDesenho(f), f);
});

test("o nome do setor vai embaixo dele; sem espaço, ao lado; sem lado, em cima; e nunca por cima de outro", () => {
  const tela = { x0: -200, x1: 200, y0: -200, y1: 200 }, peca = (setor: string, y0: number, y1: number, x0 = -50, x1 = 50) => ({ setor, nome: setor, comAlcas: false, x0, x1, y0, y1 });
  const folgados = [peca("Plateia", 0, 40), peca("Balcão", 70, 100)];
  assert.ok(lugarDosNomes(folgados, folgados, 1, tela).every((n, i) => n.x === 0 && n.y > folgados[i].y1));
  const juntos = [peca("Plateia", 0, 40), peca("Balcão", 45, 80), peca("Mesas", 85, 100)], n = lugarDosNomes(juntos, juntos, 1, tela);
  assert.ok(n[0].x > 50 && n[1].x > 50, "ao lado, porque embaixo tem outra peça"); assert.ok(n[2].y > 100);
  assert.deepEqual(lugarDosNomes(juntos, juntos, 1, { ...tela, x0: -60, x1: 60 })[0], { setor: "Plateia", x: 0, y: 20 });
});
test("setor vendido por quantidade vira fileiras iguais quando a conta é redonda, e nunca perde lugar", () => {
  for (const total of [120, 300, 97, 1, 500]) {
    const m: Montagem = { d: { ...desenhoVazio(), areas: [{ setor: "p", x: 0, y: 4, largura: 20, altura: 8 }] }, setores: [{ id: "p", nome: "Plateia", numerado: false, lugares: total }] };
    const f = porPeca(m, "fileiras")!.m.d.blocos.flatMap(b => b.fileiras.map(x => x.lugares));
    assert.equal(f.reduce((a, b) => a + b, 0), total);
    if (total % 100 === 0 || total === 120) assert.equal(new Set(f).size, 1, `${total}: ${f}`);
  }
});

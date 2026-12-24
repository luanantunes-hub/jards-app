import assert from "node:assert/strict";
import test from "node:test";
import { EXEMPLOS_DE_SALA, desenharPartes, lerDescricaoDaSala, tirarDoDesenho, type PedidoDaSala, type SetorNoDesenho } from "../lib/ticketeria/descrever-sala";
import { conferirDesenho, desenhoVazio, lugaresPorSetor, type DesenhoDaSala } from "../lib/ticketeria/desenho-da-sala";

// "Descreva a sala e ela aparece desenhada": frases como as pessoas escrevem.

type Desenhar = Extract<PedidoDaSala, { tipo: "desenhar" }>;
const ler = (f: string): Desenhar => { const p = lerDescricaoDaSala(f); assert.equal(p?.tipo, "desenhar", `${f}: ${JSON.stringify(p)}`); return p as Desenhar; };
/** Curto: "Plateia:10x20 corredor", "mesa:8x6 lados". */
const resumo = (f: string) => ler(f).partes.map(p => `${p.nome ?? "-"}:${p.forma === "fileiras" ? `${p.fileiras}x${p.lugares[0]}${p.estilo === "reto" ? "" : ` ${p.estilo}`}` : p.forma === "pista" ? `pista ${p.pessoas}` : `${p.forma} ${p.quantos}x${p.lugares}`}${p.onde === "depois" ? "" : ` ${p.onde}`}`);

test("lê fileiras, mesas, camarotes e pistas em várias falas", () => {
  for (const [f, r] of [
    ["10 fileiras de 20", ["-:10x20"]], ["dez fileiras de vinte lugares", ["-:10x20"]], ["10 fileiras com 20 cadeiras cada", ["-:10x20"]], ["10x20", ["-:10x20"]],
    ["10 fileiras de 20 com corredor no meio", ["-:10x20 corredor"]], ["10 fileiras de 20, com corredor no meio, e 8 mesas de 6", ["-:10x20 corredor", "-:mesa 8x6"]],
    ["200 lugares em 10 fileiras", ["-:10x20"]], ["fileiras de A a J com 20 lugares", ["-:10x20"]], ["fileiras A até F, 12 lugares cada", ["-:6x12"]],
    ["plateia de 12 fileiras de 24 e balcão de 4 fileiras de 20", ["Plateia:12x24", "Balcão:4x20"]], ["Plateia: 12 fileiras de 24; Balcão Nobre: 4 fileiras de 20", ["Plateia:12x24", "Balcão Nobre:4x20"]],
    ["desenhe uma plateia com 8 fileiras de 14 em leque", ["Plateia:8x14 leque"]], ["8 fileiras de 14 na plateia", ["Plateia:8x14"]], ["8 fileiras de 14 no setor VIP e 6 mesas", ["VIP:8x14", "-:mesa 6x4"]],
    ["10 fileiras de 30 com dois corredores", ["-:10x30 tres"]], ["12 mesas de 6 e 4 camarotes de 8 nas laterais", ["-:mesa 12x6", "-:camarote 4x8 lados"]], ["10 fileiras de 20 e 6 mesas de 4 na frente", ["-:10x20", "-:mesa 6x4 frente"]],
    ["pista para 500", ["-:pista 500"]], ["pista premium para 300 e pista comum de 1.200 pessoas", ["Pista premium:pista 300", "Pista comum:pista 1200"]], ["300 pessoas em pé", ["-:pista 300"]], ["área em pé para 2 mil", ["-:pista 2000"]],
    ["Quero uma arena com 4 fileiras de 20, palco no meio", ["-:4x20 arena"]], ["a sala tem 15 fileiras de 18 lugares", ["-:15x18"]], ["ponha mais 3 mesas de 8", ["-:mesa 3x8"]],
  ] as const) assert.deepEqual(resumo(f).map(x => x.replace(/^(?:Arena|Mais):/, "-:")), r, f);
});

test("do zero, tirar e limpar; o que não é desenho fica para os outros leitores", () => {
  assert.equal(ler("refaça com 10 fileiras de 20").doZero, true);
  assert.equal(ler("comece do zero: 6 mesas de 4").doZero, true);
  assert.equal(ler("10 fileiras de 20").doZero, false);
  assert.deepEqual(lerDescricaoDaSala("tire as mesas"), { tipo: "tirar", forma: "mesa" });
  assert.deepEqual(lerDescricaoDaSala("apague os camarotes"), { tipo: "tirar", forma: "camarote" });
  for (const f of ["limpe a sala", "apague tudo", "limpe o desenho"]) assert.deepEqual(lerDescricaoDaSala(f), { tipo: "limpar" }, f);
  for (const f of ["", "Setor Plateia com 300 lugares", "crie o espaço Teatro X", "arquive", "fica em Curitiba/PR", "não quero 10 fileiras de 20", "quantos lugares tem?", "sessão dia 20 às 20h", "apague tudo?"]) assert.equal(lerDescricaoDaSala(f), null, f);
});

const conferir = (d: DesenhoDaSala, setores: readonly SetorNoDesenho[], rotulo: string) => assert.deepEqual(conferirDesenho(d, setores), [], rotulo);

test("toda descrição lida vira um desenho que dá para salvar, com a soma certa", () => {
  const total = (f: string) => { const r = desenharPartes(desenhoVazio(), ler(f), []); conferir(r.desenho, r.novos, f); assert.ok(r.desenho.palco, f); return { lugares: [...lugaresPorSetor(r.desenho).values()].reduce((a, b) => a + b, 0), nomes: r.novos.map(s => s.nome), avisos: r.avisos, feito: r.feito }; };
  assert.deepEqual(total("10 fileiras de 20 com corredor"), { lugares: 200, nomes: ["Plateia"], avisos: [], feito: "10 fileiras de 20 em Plateia" });
  assert.equal(total("plateia de 12 fileiras de 24 e balcão de 4 fileiras de 20").lugares, 368);
  assert.equal(total("205 lugares em 10 fileiras").lugares, 205, "a conta que não fecha redonda não perde lugar");
  assert.equal(total("12 mesas de 6 e 4 camarotes de 8 nas laterais").lugares, 104);
  assert.equal(total("6 camarotes de 8 nas laterais").lugares, 48, "nas laterais de uma sala ainda vazia: sobra o meio para a plateia");
  assert.deepEqual(total("Pista para 500 e 6 camarotes de 10").nomes, ["Pista", "Camarotes"]);
  assert.equal(total("arena com 4 fileiras de 20").lugares, 4 * (20 + 20 + 14 + 14));
  for (const f of [...EXEMPLOS_DE_SALA, "30 mesas de 12", "20 fileiras de 60 em leque", "10 fileiras de 30 com dois corredores e 10 camarotes de 24 nas laterais", "8 mesas de 10 na frente e plateia de 20 fileiras de 40", "10 fileiras de 20 e 6 mesas de 4 na frente e pista para 3 mil", "40 fileiras de 80", "3 camarotes de 1", "10 fileiras de 20 em leque e balcão de 5 fileiras de 30 em leque"]) total(f);
  const demais = total("40 mesas de 6");
  assert.ok(demais.lugares === 180 && demais.avisos[0].includes("30 de 40"), "o limite de blocos é dito, não escondido");
  assert.ok(total("2 mesas de 20").avisos[0].includes("2 a 12"));
});

test("aproveita os setores que já existem e só rascunha os que faltam", () => {
  const plateia: SetorNoDesenho = { id: "p", nome: "Plateia", numerado: false, lugares: 300 }, pista: SetorNoDesenho = { id: "x", nome: "Pista", numerado: false, lugares: 500 };
  const a = desenharPartes(desenhoVazio(), ler("plateia de 10 fileiras de 20 e balcão de 4 fileiras de 20"), [plateia]);
  assert.deepEqual(a.novos.map(s => s.nome), ["Balcão"]);
  assert.equal(lugaresPorSetor(a.desenho).get("p"), 200);
  const unico = desenharPartes(desenhoVazio(), ler("10 fileiras de 20"), [{ ...plateia, nome: "Auditório" }]);
  assert.deepEqual([unico.novos, lugaresPorSetor(unico.desenho).get("p")], [[], 200], "sem nome e com um setor só, as fileiras são dele");
  const p = desenharPartes(desenhoVazio(), ler("pista para 800"), [pista]);
  assert.ok(p.novos.length === 0 && p.avisos[0].includes("500"), "a lotação de um setor que existe não muda escondida");
  // Mais do mesmo setor: as fileiras continuam as letras, sem lugar repetido.
  const mais = desenharPartes(a.desenho, ler("5 fileiras de 20 na plateia"), [plateia, ...a.novos]);
  conferir(mais.desenho, [plateia, ...a.novos], "mais fileiras no mesmo setor");
  assert.equal(lugaresPorSetor(mais.desenho).get("p"), 300);
  const mesas = desenharPartes(desenharPartes(desenhoVazio(), ler("3 mesas de 4"), []).desenho, ler("ponha mais 3 mesas de 4"), [{ id: "novo-mesas", nome: "Mesas", numerado: true, lugares: 12, novo: true }]);
  assert.equal(new Set(mesas.desenho.blocos.map(b => b.fileiras[0].nome)).size, 6);
  const semMesas = tirarDoDesenho(mesas.desenho, { tipo: "tirar", forma: "mesa" });
  assert.equal(semMesas.blocos.length, 0);
  assert.equal(tirarDoDesenho(semMesas, { tipo: "limpar" }), semMesas);
});

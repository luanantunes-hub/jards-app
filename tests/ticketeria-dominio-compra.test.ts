import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  dataCurta, diasAte, ehComVendavel, enderecosParaBuscar, listaDaBusca, nomeDoEndereco, precoComum, precoDaVercel, precoEmReais, proximaRenovacao, rotuloDaCompra, umAnoDepois,
} from "../lib/ticketeria/dominio-compra";

test("nomeDoEndereco limpa o que a pessoa digita", () => {
  assert.equal(nomeDoEndereco("Casa Lumiar"), "casa-lumiar");
  assert.equal(nomeDoEndereco("  Teatro São João  "), "teatro-sao-joao");
  assert.equal(nomeDoEndereco("https://www.casalumiar.com.br/agenda"), "casalumiar");
  assert.equal(nomeDoEndereco("casalumiar.com"), "casalumiar");
  assert.equal(nomeDoEndereco("Bar & Palco"), "bar-e-palco");
  assert.equal(nomeDoEndereco("--cia__atores--"), "cia-atores");
  assert.equal(nomeDoEndereco("a"), null);
  assert.equal(nomeDoEndereco("!!!"), null);
  assert.equal(nomeDoEndereco("x".repeat(80))?.length, 63);
});

test("enderecosParaBuscar: o nome pedido primeiro, variações sem repetir, só .com", () => {
  const lista = enderecosParaBuscar("casa-lumiar");
  assert.equal(lista[0], "casa-lumiar.com");
  assert.ok(lista.includes("casalumiar.com"));
  assert.ok(lista.includes("teatrocasalumiar.com"));
  assert.equal(new Set(lista).size, lista.length);
  assert.ok(lista.every(ehComVendavel));
  assert.deepEqual(enderecosParaBuscar("lumiar").filter(d => d === "lumiar.com").length, 1);
});

test("ehComVendavel aceita só .com bem formado", () => {
  assert.ok(ehComVendavel("casalumiar.com"));
  assert.ok(ehComVendavel("casa-lumiar.com"));
  assert.ok(!ehComVendavel("casalumiar.com.br"));
  assert.ok(!ehComVendavel("-casa.com"));
  assert.ok(!ehComVendavel("Casa.com"));
  assert.ok(!ehComVendavel("casa.show"));
});

test("preço da Vercel: número ou texto, e o teto do .com comum", () => {
  assert.equal(precoDaVercel(11.9), 11.9);
  assert.equal(precoDaVercel("11.90"), 11.9);
  assert.equal(precoDaVercel("abc"), null);
  assert.equal(precoDaVercel(0), null);
  assert.ok(precoComum(11.9, 11.9));
  assert.ok(!precoComum(2500, 11.9), "premium");
  assert.ok(!precoComum(11.9, null));
  assert.equal(precoEmReais(6700), "R$ 67");
  assert.equal(precoEmReais(6790), "R$ 67,90");
});

test("listaDaBusca: o pedido primeiro (mesmo tomado), depois só as livres, até 5", () => {
  const lista = listaDaBusca("casalumiar", [
    { dominio: "casalumiar.com", livre: false }, { dominio: "teatrocasalumiar.com", livre: true }, { dominio: "casalumiaroficial.com", livre: false },
    { dominio: "a.com", livre: true }, { dominio: "b.com", livre: true }, { dominio: "c.com", livre: true }, { dominio: "d.com", livre: true },
  ]);
  assert.deepEqual(lista.map(r => r.dominio), ["casalumiar.com", "teatrocasalumiar.com", "a.com", "b.com", "c.com"]);
  assert.equal(lista[0].livre, false);
  assert.deepEqual(listaDaBusca("x", []), [{ dominio: "x.com", livre: false }]);
});

test("vencimento e datas", () => {
  assert.equal(umAnoDepois(new Date("2026-12-17T15:00:00Z")).toISOString(), "2027-12-17T15:00:00.000Z");
  assert.equal(dataCurta("2027-12-17T02:00:00Z"), "17/12/2027");
  assert.equal(diasAte("2027-01-16T12:00:00Z", new Date("2026-12-17T12:00:00Z")), 30);
});

test("proximaRenovacao: espera, cobra a partir de 30 dias, uma vez por dia, e desiste a 5 dias", () => {
  const agora = new Date("2027-11-17T12:00:00Z");
  const base = { renovar: true, expira_em: "2027-12-17T12:00:00Z", renovacao_tentada_em: null };
  assert.deepEqual(proximaRenovacao({ ...base, expira_em: "2028-01-30T12:00:00Z" }, agora), { acao: "esperar" });
  assert.deepEqual(proximaRenovacao(base, agora), { acao: "cobrar" });
  assert.deepEqual(proximaRenovacao({ ...base, renovacao_tentada_em: "2027-11-17T08:00:00Z" }, agora), { acao: "esperar" }, "já tentou hoje");
  assert.deepEqual(proximaRenovacao({ ...base, renovacao_tentada_em: "2027-11-16T08:00:00Z" }, agora), { acao: "cobrar" }, "tentou ontem");
  assert.deepEqual(proximaRenovacao({ ...base, expira_em: "2027-11-20T12:00:00Z" }, agora), { acao: "desistir" });
  assert.deepEqual(proximaRenovacao({ ...base, renovar: false }, agora), { acao: "esperar" });
});

test("rotuloDaCompra fala do que importa em cada situação", () => {
  const c = { situacao: "ativo" as const, expira_em: "2027-12-17T12:00:00Z", renovar: true, preco_centavos: 6700, renovacao_tentativas: 0 };
  assert.equal(rotuloDaCompra(c), "Renova em 17/12/2027 por R$ 67");
  assert.match(rotuloDaCompra({ ...c, renovar: false }), /não será renovado/);
  assert.match(rotuloDaCompra({ ...c, renovacao_tentativas: 2 }), /Confira o cartão/);
  assert.match(rotuloDaCompra({ ...c, situacao: "falhou" }), /devolvido/);
});

test("a rodada dos domínios está no cron da Vercel e exige o CRON_SECRET", async () => {
  const vercel = JSON.parse(await readFile("vercel.json", "utf8")) as { crons: { path: string; schedule: string }[] };
  assert.ok(vercel.crons.some(c => c.path === "/api/ticketeria/dominios/processar"));
  const rota = await readFile("app/api/ticketeria/dominios/processar/route.ts", "utf8");
  assert.match(rota, /CRON_SECRET/);
  assert.match(rota, /timingSafeEqual/);
});

test("a compra cobra antes de comprar e devolve quando a compra falha", async () => {
  const servidor = await readFile("lib/ticketeria/dominio-compra-servidor.ts", "utf8");
  assert.match(servidor, /autoRenew|comprarNaVercel/);
  assert.match(servidor, /async function falhar[\s\S]*devolver\(/, "falhar devolve o pagamento");
  const rota = await readFile("app/api/ticketeria/sites/[id]/dominio/compra/route.ts", "utf8");
  assert.ok(rota.indexOf("cobrarNoCartao(") < rota.indexOf("avancarCompra("), "cobra antes de avançar para a compra");
  assert.match(rota, /soAdministrador: true/);
});

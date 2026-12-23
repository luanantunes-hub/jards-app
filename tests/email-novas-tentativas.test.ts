import assert from "node:assert/strict";
import test from "node:test";
import { comNovasTentativas } from "../lib/email/lotes";

function resposta(status: number, cabecalhos: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : "{}", { status, headers: cabecalhos });
}

test("quando a Microsoft pede para esperar, espera o tempo pedido e tenta de novo", async () => {
  const fila = [resposta(429, { "Retry-After": "2" }), resposta(200)];
  const esperas: number[] = [];
  const final = await comNovasTentativas(async () => fila.shift()!, { esperar: async (ms) => { esperas.push(ms); } });
  assert.equal(final.status, 200);
  assert.deepEqual(esperas, [2000]);
});

test("sem Retry-After, espera 1 s e depois 2 s; desiste na terceira e devolve a recusa", async () => {
  let pedidos = 0;
  const esperas: number[] = [];
  const final = await comNovasTentativas(async () => { pedidos += 1; return resposta(503); }, { esperar: async (ms) => { esperas.push(ms); } });
  assert.equal(final.status, 503);
  assert.equal(pedidos, 3);
  assert.deepEqual(esperas, [1000, 2000]);
});

test("a espera tem teto de 5 s, para não estourar o tempo da sincronização", async () => {
  const fila = [resposta(429, { "Retry-After": "120" }), resposta(200)];
  const esperas: number[] = [];
  await comNovasTentativas(async () => fila.shift()!, { esperar: async (ms) => { esperas.push(ms); } });
  assert.deepEqual(esperas, [5000]);
});

test("erro que não é de espera (404, 401) volta na hora, sem repetir", async () => {
  let pedidos = 0;
  const final = await comNovasTentativas(async () => { pedidos += 1; return resposta(404); }, { esperar: async () => { throw new Error("não devia esperar"); } });
  assert.equal(final.status, 404);
  assert.equal(pedidos, 1);
});

import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";

// A API da Anthropic recusa o esquema de saída com mais de 16 campos que podem ser null: o chat da Programação inteiro para de
// entender (aconteceu em 18/12/2026, com 19). O arquivo importa "server-only", por isso a conta é feita no texto.
test("os esquemas da IA do chat ficam dentro do limite de campos opcionais", () => {
  for (const [arquivo, nome] of [["assistente-ia", "RespostaZ"], ["assistente-ia", "EventoZ"], ["cupons-ia", "CupomZ"], ["pedidos-ia", "PedidoZ"], ["cartaz-formato", "CartazZ"]]) {
    const fonte = readFileSync(new URL(`../lib/ticketeria/${arquivo}.ts`, import.meta.url), "utf8");
    const inicio = fonte.indexOf(`const ${nome} = z.object({`);
    assert.ok(inicio >= 0, nome);
    const corpo = fonte.slice(inicio, fonte.indexOf("\n});", inicio));
    const opcionais = (corpo.match(/\.nullable\(\)|\.optional\(\)/g) ?? []).length;
    assert.ok(opcionais <= 16, `${nome}: ${opcionais} campos opcionais (máximo 16)`);
  }
});

// O raciocínio do modelo conta em max_tokens: com 400, a resposta de uma frase difícil vinha cortada no meio do JSON (medido em 23/12/2026: ~390 tokens).
test("toda chamada de IA da Ticketeria deixa folga para o raciocínio: a resposta não vem cortada", () => {
  const pasta = new URL("../lib/ticketeria/", import.meta.url);
  const limites = readdirSync(pasta).filter(a => a.endsWith("-ia.ts")).flatMap(a => [...readFileSync(new URL(a, pasta), "utf8").matchAll(/max_tokens: (\d+)/g)].map(m => [a, Number(m[1])] as const));
  assert.ok(limites.length >= 6);
  for (const [arquivo, limite] of limites) assert.ok(limite >= 1500, `${arquivo}: max_tokens ${limite}`);
});

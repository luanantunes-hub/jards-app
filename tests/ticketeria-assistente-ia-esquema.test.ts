import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

// A API da Anthropic recusa o esquema de saída com mais de 16 campos que podem ser null: o chat da Programação inteiro para de
// entender (aconteceu em 18/12/2026, com 19). O arquivo importa "server-only", por isso a conta é feita no texto.
test("os esquemas da IA do chat ficam dentro do limite de campos opcionais", () => {
  const fonte = readFileSync(new URL("../lib/ticketeria/assistente-ia.ts", import.meta.url), "utf8");
  for (const nome of ["RespostaZ", "EventoZ"]) {
    const inicio = fonte.indexOf(`const ${nome} = z.object({`);
    assert.ok(inicio >= 0, nome);
    const corpo = fonte.slice(inicio, fonte.indexOf("\n});", inicio));
    const opcionais = (corpo.match(/\.nullable\(\)|\.optional\(\)/g) ?? []).length;
    assert.ok(opcionais <= 16, `${nome}: ${opcionais} campos opcionais (máximo 16)`);
  }
});

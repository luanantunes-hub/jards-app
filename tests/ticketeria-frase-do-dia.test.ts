import { test } from "node:test";
import assert from "node:assert/strict";
import { CARTAS_NEGATIVAS, fraseDoDia } from "../lib/ticketeria/frase-do-dia";

const CARTAS = ["Coragem!", "Apenas continue", "Respire mais fundo", "Faça uma pausa", ...CARTAS_NEGATIVAS];

test("frase do dia: a mesma o dia todo, outra no dia seguinte, nunca uma negativa", () => {
  assert.equal(fraseDoDia(CARTAS, "2026-12-18"), fraseDoDia([...CARTAS].reverse(), "2026-12-18"));
  const semana = ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"].map(d => fraseDoDia(CARTAS, d));
  assert.equal(new Set(semana).size, 4);
  for (let d = 1; d <= 28; d++) assert.ok(!CARTAS_NEGATIVAS.includes(fraseDoDia(CARTAS, `2027-02-${String(d).padStart(2, "0")}`)));
  assert.equal(fraseDoDia(CARTAS_NEGATIVAS), "");
  // 111 cartas boas (o caso real, 3 × 37): em 111 dias seguidos aparecem todas.
  const muitas = Array.from({ length: 111 }, (_, i) => `Carta ${String(i).padStart(3, "0")}`);
  const vistas = new Set(Array.from({ length: 111 }, (_, i) => fraseDoDia(muitas, new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10))));
  assert.equal(vistas.size, 111);
  assert.equal(fraseDoDia([]), "");
});

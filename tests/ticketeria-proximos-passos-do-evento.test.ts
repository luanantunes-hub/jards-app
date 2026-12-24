import { test } from "node:test";
import assert from "node:assert/strict";
import { proximosPassosDoEvento } from "../lib/ticketeria/proximos-passos-do-evento";
import { abreNaPagina, entenderNoEvento } from "../lib/ticketeria/chat-do-evento";
import { entenderNoCatalogo } from "../lib/ticketeria/chat-dos-ingressos";

// Os próximos passos da página do evento: o que falta agora, com o motivo, e sempre "Criar outro evento" como saída.
const HOJE = "2026-12-18";
const SP = "America/Sao_Paulo";
const LOCAL = [{ id: "g", titulo: "Teatro Guaíra", fuso: SP, arquivado: false }];
const SESSAO = [{ id: "s1", local_id: "g", inicio: "2026-12-19T23:00:00Z", cancelada: false, fuso: SP }];
const rotulos = (p: ReturnType<typeof proximosPassosDoEvento>) => p?.opcoes.map(o => o.rotulo);

test("a ordem: sessão, ingresso, abrir as vendas, e à venda leva às vendas", () => {
  const base = { situacao: "rascunho" as const, setores: ["Plateia"] };
  assert.equal(proximosPassosDoEvento({ ...base, sessoesAtivas: 0, ingressos: 0 })?.motivo, "Ainda sem sessão.");
  assert.equal(proximosPassosDoEvento({ ...base, sessoesAtivas: 1, ingressos: 0 })?.motivo, "Ainda sem ingresso.");
  assert.deepEqual(rotulos(proximosPassosDoEvento({ ...base, sessoesAtivas: 1, ingressos: 2 })), ["Abrir as vendas", "Pôr outra sessão", "Criar outro evento"]);
  assert.deepEqual(rotulos(proximosPassosDoEvento({ ...base, situacao: "publicado", sessoesAtivas: 1, ingressos: 2 })), ["Divulgar", "Ver as vendas", "Criar outro evento"]);
  assert.equal(proximosPassosDoEvento({ ...base, situacao: "cancelado", sessoesAtivas: 1, ingressos: 2 }), null);
});

test("no máximo 3 sugestões, a última sempre leva a outro evento", () => {
  for (const situacao of ["rascunho", "publicado"] as const) for (const sessoesAtivas of [0, 1]) for (const ingressos of [0, 1]) {
    const p = proximosPassosDoEvento({ situacao, sessoesAtivas, ingressos, setores: [] })!;
    assert.ok(p.opcoes.length <= 3);
    assert.equal(p.opcoes.at(-1)?.href, "/ingressos/eventos?novo=1");
  }
});

test("toda frase e todo exemplo sugeridos são entendidos pelo chat do evento", () => {
  const todas = ["rascunho", "publicado"].flatMap(situacao => [0, 1].flatMap(sessoesAtivas => [0, 1].flatMap(ingressos =>
    proximosPassosDoEvento({ situacao: situacao as "rascunho", sessoesAtivas, ingressos, setores: ["Plateia", "Balcão"] })!.opcoes)));
  for (const o of todas) {
    const texto = o.frase ?? o.dica;
    // “Divulgar” abre a parte dele na página.
    if (!texto || abreNaPagina(texto)?.tipo === "divulgar") continue;
    const doCatalogo = /^ingresso/i.test(texto)
      ? entenderNoCatalogo(texto, { ingressos: [], lotes: [], setores: [{ id: "pl", nome: "Plateia", arquivado: false }, { id: "ba", nome: "Balcão", arquivado: false }], foco: null, hoje: HOJE })
      : null;
    const entendido = doCatalogo ?? entenderNoEvento(texto, { sessoes: SESSAO, locais: LOCAL, foco: null, hoje: HOJE });
    assert.ok(entendido && !("aviso" in entendido), `"${texto}" não foi entendido: ${JSON.stringify(entendido)}`);
  }
});

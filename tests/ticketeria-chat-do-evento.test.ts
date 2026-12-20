import { test } from "node:test";
import assert from "node:assert/strict";
import { entenderNoEvento } from "../lib/ticketeria/chat-do-evento";

const HOJE = "2026-12-18"; // sexta
const SP = "America/Sao_Paulo";
const LOCAIS = [{ id: "g", titulo: "Teatro Guaíra", fuso: SP, arquivado: false }, { id: "b", titulo: "Sala Brasil Cultural", fuso: SP, arquivado: false }];
const SESSOES = [
  { id: "s1", local_id: "g", inicio: "2026-12-19T23:00:00Z", cancelada: false, fuso: SP }, // sáb 20h
  { id: "s2", local_id: "g", inicio: "2026-12-20T23:00:00Z", cancelada: false, fuso: SP }, // dom 20h
];
const ctx = (foco: string | null = null) => ({ sessoes: SESSOES, locais: LOCAIS, foco, hoje: HOJE });

test("chat do evento: o evento", () => {
  assert.deepEqual(entenderNoEvento("Publique", ctx()), { tipo: "situacao", situacao: "publicado" });
  assert.deepEqual(entenderNoEvento("volta para rascunho", ctx()), { tipo: "situacao", situacao: "rascunho" });
  assert.deepEqual(entenderNoEvento("cancele o evento", ctx()), { tipo: "cancelar-evento" });
  assert.deepEqual(entenderNoEvento("apague este evento", ctx()), { tipo: "apagar-evento" });
  assert.deepEqual(entenderNoEvento("Renomeie para Hamlet 2027", ctx()), { tipo: "renomear", titulo: "Hamlet 2027" });
  assert.deepEqual(entenderNoEvento("o nome é Hamlet, o Musical", ctx()), { tipo: "renomear", titulo: "Hamlet, o Musical" });
  assert.deepEqual(entenderNoEvento("Artista Cia. Atores de Mar", ctx()), { tipo: "artista", artista: "Cia. Atores de Mar" });
  assert.deepEqual(entenderNoEvento("Classificação 14 anos", ctx()), { tipo: "classificacao", classificacao: "14" });
  assert.deepEqual(entenderNoEvento("livre para todos os públicos", ctx()), { tipo: "classificacao", classificacao: "livre" });
  assert.deepEqual(entenderNoEvento("Descrição: Uma tragédia em cinco atos.", ctx()), { tipo: "descricao", descricao: "Uma tragédia em cinco atos." });
  assert.deepEqual(entenderNoEvento("cartaz https://x.com/a.jpg", ctx()), { tipo: "imagem", imagem: "https://x.com/a.jpg" });
});

test("chat do evento: as sessões", () => {
  assert.deepEqual(entenderNoEvento("Sessão sábado 26/12 às 21h", ctx()), { tipo: "sessoes-novas", dias: ["2026-12-26"], hora: "21:00", local: "g", portas: null, fim: null });
  assert.deepEqual(entenderNoEvento("mais uma sessão dia 27/12 20h na Sala Brasil Cultural, portas às 19h", ctx()), { tipo: "sessoes-novas", dias: ["2026-12-27"], hora: "20:00", local: "b", portas: "19:00", fim: null });
  assert.deepEqual(entenderNoEvento("Sessão sábado", ctx()), { aviso: "Diga a hora: \"às 20h\"." });
  assert.deepEqual(entenderNoEvento("mude a de sábado para domingo 27/12 às 21h", ctx()), { tipo: "mudar-sessao", sessao: "s1", dia: "2026-12-27", hora: "21:00", local: null, portas: null, fim: null });
  assert.deepEqual(entenderNoEvento("às 21h", ctx("s2")), { tipo: "mudar-sessao", sessao: "s2", dia: null, hora: "21:00", local: null, portas: null, fim: null });
  assert.deepEqual(entenderNoEvento("portas às 19h", ctx("s2")), { tipo: "mudar-sessao", sessao: "s2", dia: null, hora: null, local: null, portas: "19:00", fim: null });
  assert.deepEqual(entenderNoEvento("termina às 22h30", ctx("s1")), { tipo: "mudar-sessao", sessao: "s1", dia: null, hora: null, local: null, portas: null, fim: "22:30" });
  assert.deepEqual(entenderNoEvento("cancele a de domingo", ctx()), { tipo: "cancelar-sessao", sessao: "s2", cancelar: true });
  assert.deepEqual(entenderNoEvento("apague", ctx("s1")), { tipo: "apagar-sessao", sessao: "s1" });
  assert.deepEqual(entenderNoEvento("cancele", ctx()), { aviso: "Diga qual sessão: \"cancele a de sábado\"." });
  assert.equal(entenderNoEvento("blá", ctx()), null);
});

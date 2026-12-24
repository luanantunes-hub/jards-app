import assert from "node:assert/strict";
import test from "node:test";
import { entenderNoEvento } from "../lib/ticketeria/chat-do-evento";
import { entenderNoSite, trocarNosBlocos, type ContextoDoSite } from "../lib/ticketeria/chat-do-site";
import type { Bloco } from "../lib/ticketeria/site";
import { sugestaoServe } from "../lib/ticketeria/texto-do-site";
import { aplicarForma, lerPedidoDeForma } from "../lib/ticketeria/chat-da-forma";

const TEXTO = "O Teatro Central tem Entrada Gratuita às terças.\n\nComo chegar\nDesça no metrô Luz. A bilheteria abre às 14h.";
const paginas = [{ titulo: "Início", slug: "inicio" }, { titulo: "Quem somos", slug: "quem-somos" }];
const faz = (f: string, t = TEXTO) => { const p = lerPedidoDeForma(f, paginas); assert.ok(p, `não entendeu: ${f}`); return aplicarForma(t, p).texto; };

test("negrito e itálico, dos jeitos que as pessoas pedem", () => {
  const forte = TEXTO.replace("Entrada Gratuita", "**Entrada Gratuita**");
  for (const f of ["deixe entrada gratuita em negrito", "deixe em negrito entrada gratuita", "coloque “Entrada gratuita” em negrito", "ponha negrito em entrada gratuita", "negrito em entrada gratuita", "negrite entrada gratuita", "entrada gratuita em negrito", "pode colocar a entrada gratuita em negrito?", "Quero que deixe em negrito: Entrada Gratuita.", "deixe a frase entrada gratuita em negrito", "deixe entrada gratuita em negrito no texto", "destaque entrada gratuita em negrito", "bota entrada gratuita de negrito", "por favor, deixe entrada gratuita em negrito".replace(",", "")]) assert.equal(faz(f), forte, f);
  assert.equal(faz("deixe metrô Luz em itálico"), TEXTO.replace("metrô Luz", "_metrô Luz_"));
  assert.equal(faz("deixe metrô luz em negrito e itálico"), TEXTO.replace("metrô Luz", "**_metrô Luz_**"));
  for (const f of ["tire o negrito de entrada gratuita", "tire entrada gratuita do negrito", "tire o negrito", "remova o negrito do texto", "sem negrito"]) assert.equal(faz(f, forte), TEXTO, f);
});

test("link: site, e-mail e página da casa", () => {
  const com = (d: string) => TEXTO.replace("bilheteria", `[bilheteria](${d})`);
  for (const f of ["ponha um link em bilheteria para https://x.com/A_b", "coloque link na bilheteria para https://x.com/A_b", "linke bilheteria para https://x.com/A_b", "faça bilheteria levar para https://x.com/A_b", "deixe bilheteria com um link para https://x.com/A_b", "crie um link em bilheteria que leva para https://x.com/A_b"]) assert.equal(faz(f), com("https://x.com/A_b"), f);
  assert.equal(faz("ponha um link em bilheteria para ana@teatro.com.br"), com("mailto:ana@teatro.com.br"));
  assert.equal(faz("ponha um link em bilheteria para a página quem somos"), com("/quem-somos"));
  assert.equal(faz("ponha um link em bilheteria para teatro.com.br."), com("https://teatro.com.br/"));
  assert.equal(faz("tire o link de bilheteria", com("https://x.com/")), TEXTO);
  assert.deepEqual(lerPedidoDeForma("ponha um link em bilheteria"), { formas: [{ marca: "link", destino: null }], alvo: "bilheteria", onde: null, semDestino: true });
});

test("subtítulo", () => {
  for (const f of ["transforme Como chegar em subtítulo", "como chegar é um subtítulo", "deixe como chegar como subtítulo", "faça como chegar virar subtítulo"]) assert.match(faz(f), /\n\n## Como chegar\n\nDesça/, f);
  assert.equal(faz("tire datas do subtítulo", "## Datas\n\nx"), "Datas\n\nx");
});

test("o lugar dito na frase, e o que não é pedido de forma", () => {
  assert.equal(lerPedidoDeForma("deixe terça em negrito no bloco 3")?.onde, "bloco 3");
  assert.deepEqual(lerPedidoDeForma("deixe o segundo texto em negrito"), { formas: [{ marca: "negrito", liga: true }], alvo: null, onde: "o segundo texto" });
  for (const f of ["ponha um link no rodapé", "coloque o link do instagram no rodapé", "coloque um link no menu para https://x.com", "ponha um botão para https://x.com", "mude o subtítulo do destaque para Com 14 atores", "acrescente um subtítulo", "leve o mapa para o começo", "crie um link de Hamlet no Instagram", "mude o texto para: deixe em paz"]) {
    const p = lerPedidoDeForma(f);
    assert.ok(p === null || aplicarForma(TEXTO, p).vezes === 0, `${f} → ${JSON.stringify(p)}`);
  }
});

test("no editor do site: acha o texto certo, em um ou em vários blocos", () => {
  const blocos: Bloco[] = [{ tipo: "titulo", texto: "Início" }, { tipo: "texto", texto: "Entrada gratuita hoje." }, { tipo: "faq", titulo: "", itens: [{ pergunta: "Paga?", resposta: "Não, entrada gratuita. Veja no site." }] }, { tipo: "texto", texto: "Fale com a bilheteria." }];
  const ctx: ContextoDoSite = { noEditor: true, paginas, atual: "inicio", blocos, aberto: null, esperando: false, eventos: [], espacos: [], conteudos: [] };
  const ed = (f: string, c: Partial<ContextoDoSite> = {}) => entenderNoSite(f, { ...ctx, ...c });
  const dois = ed("deixe entrada gratuita em negrito");
  assert.ok(dois?.tipo === "forma" && dois.texto === "Em negrito: entrada gratuita (2 lugares)");
  assert.deepEqual(dois.blocos[1], { tipo: "texto", texto: "**Entrada gratuita** hoje." });
  const so = ed("deixe entrada gratuita em negrito no bloco 2");
  assert.ok(so?.tipo === "forma" && so.blocos[2] === blocos[2]);
  const link = ed("ponha um link em bilheteria para a página quem somos");
  assert.ok(link?.tipo === "forma" && (link.blocos[3] as { texto: string }).texto === "Fale com a [bilheteria](/quem-somos).");
  for (const f of ["ponha um link em bilheteria", "deixe camarim em negrito", "deixe o texto em negrito", "transforme o texto em subtítulo"]) { const r = ed(f); assert.ok(r?.tipo === "duvida" && r.opcoes.length > 0, f); }
  assert.equal(ed("deixe o texto em negrito", { aberto: 1 })?.tipo, "forma");
  assert.equal(ed("deixe entrada gratuita em negrito", { noEditor: false })?.tipo, "no_editor");
  // As opções da dúvida são frases que o chat entende.
  const p = ed("ponha um link em bilheteria"); assert.ok(p?.tipo === "duvida" && ed(p.opcoes[1].frase)?.tipo === "forma");
  // Trocar uma palavra não mexe no endereço de um link.
  assert.equal((trocarNosBlocos([{ tipo: "texto", texto: "Veja o [teatro](https://teatro.com/teatro)" }], "teatro", "cinema").blocos[0] as { texto: string }).texto, "Veja o [cinema](https://teatro.com/teatro)");
});

test("na descrição do evento, e os parágrafos colados ficam", () => {
  const ctx = { sessoes: [], locais: [], foco: null, hoje: "2026-12-24", descricao: "Hamlet, de Shakespeare." };
  assert.deepEqual(entenderNoEvento("deixe Hamlet em itálico", ctx), { tipo: "descricao", descricao: "_Hamlet_, de Shakespeare." });
  assert.ok("aviso" in (entenderNoEvento("deixe Macbeth em itálico", ctx) ?? {}));
  assert.deepEqual(entenderNoEvento("descrição: Um príncipe.\n\nUm fantasma.", ctx), { tipo: "descricao", descricao: "Um príncipe.\n\nUm fantasma." });
});

test("a IA que reescreve não inventa endereço de link", () => {
  const t = "Compre na [bilheteria](https://x.com/a) ou veja [quem somos](/quem-somos).";
  assert.ok(sugestaoServe(t, "Compre na **bilheteria**: [aqui](https://x.com/a), [nós](/quem-somos).", 500));
  assert.ok(!sugestaoServe(t, "Compre [aqui](/ingressos).", 500));
  assert.ok(!sugestaoServe(t, "Compre [aqui](https://y.com/a).", 500));
});

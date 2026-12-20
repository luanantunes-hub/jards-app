import { test } from "node:test";
import assert from "node:assert/strict";
import { DA_PAGINA_DE_COMPRA, ehPaginaPadrao, lerPaginaDeCompra, partesDaPagina, resumoDaPagina, MAX_BLOCOS_DA_COMPRA } from "@/lib/ticketeria/pagina-de-compra";
import { normalizar } from "@/lib/ticketeria/assistente";

test("página de compra: nula ou vazia vira a de sempre, e sempre tem um bloco de ingressos", () => {
  assert.deepEqual(lerPaginaDeCompra(null), [{ tipo: "ingressos" }]);
  assert.deepEqual(lerPaginaDeCompra([]), [{ tipo: "ingressos" }]);
  assert.ok(ehPaginaPadrao(lerPaginaDeCompra("lixo")));
  const semIngressos = lerPaginaDeCompra([{ tipo: "aviso", texto: "Não entra comida" }]);
  assert.deepEqual(semIngressos.map(b => b.tipo), ["aviso", "ingressos"], "sem ingressos, a lista entra no fim");
  const dois = lerPaginaDeCompra([{ tipo: "ingressos" }, { tipo: "mapa", endereco: "Rua XV, 1, Curitiba" }, { tipo: "ingressos" }]);
  assert.deepEqual(dois.map(b => b.tipo), ["ingressos", "mapa"], "só o primeiro bloco de ingressos fica");
});

test("página de compra: só passa o que é seguro e preenchido", () => {
  const blocos = lerPaginaDeCompra([
    { tipo: "imagem", url: "javascript:alert(1)", alt: "x" },
    { tipo: "imagem", url: "https://exemplo.com/foto.jpg", alt: "Elenco" },
    { tipo: "video", url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" },
    { tipo: "video", url: "https://exemplo.com/video.mp4" },
    { tipo: "aviso", texto: "   " },
    { tipo: "faq", titulo: "Dúvidas", itens: [{ pergunta: "Tem meia?", resposta: "Tem, com documento." }, { pergunta: "", resposta: "sem pergunta" }] },
    { tipo: "desconhecido" },
  ]);
  assert.deepEqual(blocos.map(b => b.tipo), ["imagem", "video", "faq", "ingressos"]);
  assert.deepEqual(blocos[1], { tipo: "video", provedor: "youtube", id: "dQw4w9WgXcQ" });
  const faq = blocos[2];
  assert.ok(faq.tipo === "faq" && faq.itens.length === 1);
});

test("página de compra: limite de blocos nunca corta os ingressos; partes e resumo", () => {
  const muitos = Array.from({ length: 30 }, (_, i) => ({ tipo: "aviso", texto: `Aviso ${i}` }));
  const lidos = lerPaginaDeCompra(muitos);
  assert.equal(lidos.length, MAX_BLOCOS_DA_COMPRA);
  assert.equal(lidos.filter(b => b.tipo === "ingressos").length, 1);
  const pagina = lerPaginaDeCompra([{ tipo: "aviso", texto: "Classificação 14 anos" }, { tipo: "ingressos" }, { tipo: "mapa", endereco: "Teatro Guaíra" }]);
  const { antes, depois } = partesDaPagina(pagina);
  assert.deepEqual(antes.map(b => b.tipo), ["aviso"]);
  assert.deepEqual(depois.map(b => b.tipo), ["mapa"]);
  assert.equal(resumoDaPagina(pagina), "Aviso, Ingressos e Mapa");
});

test("página de compra: o chat do evento reconhece pedidos da página", () => {
  for (const f of ["Monte a página de compra", "põe um aviso de que não entra comida", "Coloca o mapa do teatro", "adiciona perguntas frequentes sobre meia", "tira o vídeo", "melhora o checkout"]) {
    assert.ok(DA_PAGINA_DE_COMPRA.test(normalizar(f)), f);
  }
  for (const f of ["Sessão sábado 20h", "Meia R$ 25", "Publique", "Classificação 14 anos"]) {
    assert.ok(!DA_PAGINA_DE_COMPRA.test(normalizar(f)), f);
  }
});

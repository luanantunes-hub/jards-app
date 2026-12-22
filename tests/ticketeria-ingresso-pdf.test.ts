import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { ingressosDoPdf, montarPdfDosIngressos, nomeDoArquivo, type DadosDoPdf } from "../lib/ticketeria/ingresso-pdf";
import { TelaIngressoRecebido, TelaIngressos } from "../components/ticketeria/CompraView";

// O pedido da Rita: duas inteiras, uma meia já usada, uma cortesia cancelada e uma inteira passada para a irmã.
const DADOS: DadosDoPdf = {
  site: { titulo: "Teatro Municipal de Niterói", cor: "#1C0E33" },
  evento: { titulo: "Macbeth — temporada de inverno", quando: "Sábado, 20/03/2027 às 20:00", local: "Teatro Municipal, Niterói/RJ" },
  pessoa: "Rita Souza", pedido: "AB23CD45",
  ingressos: [
    { codigo: "QW3E4R5T6Y", nome: "Inteira", assento: "Plateia · Fileira C · lugar 6" },
    { codigo: "PL8K7J6H5G", nome: "Inteira", assento: "Plateia · Fileira C · lugar 7" },
    { codigo: "ZX9C8V7B6N", nome: "Meia-entrada", usado: true },
    { codigo: "MN2B3V4C5X", nome: "Cortesia", cancelado: true },
    { codigo: null, nome: "Inteira", transferidoPara: "Ana Souza" },
  ],
};

test("ingresso em PDF: só entram os que valem na entrada, um por página", async () => {
  assert.deepEqual(ingressosDoPdf(DADOS.ingressos).map(i => i.codigo), ["QW3E4R5T6Y", "PL8K7J6H5G"]);
  const bytes = await montarPdfDosIngressos(DADOS);
  assert.ok(bytes);
  const pdf = await PDFDocument.load(bytes!);
  assert.equal(pdf.getPageCount(), 2);
  assert.equal(pdf.getTitle(), "Macbeth — temporada de inverno");
});

test("ingresso em PDF: nenhum que valha, nenhum PDF", async () => {
  assert.equal(await montarPdfDosIngressos({ ...DADOS, ingressos: DADOS.ingressos.slice(2) }), null);
});

test("ingresso em PDF: letras fora da fonte do PDF (travessão, emoji) não quebram o arquivo", async () => {
  const bytes = await montarPdfDosIngressos({ ...DADOS, site: { titulo: "Casa 🎭 da Música", cor: "#F5E6A8" }, pessoa: "José Ñúñez", ingressos: [DADOS.ingressos[0]] });
  assert.equal((await PDFDocument.load(bytes!)).getPageCount(), 1);
});

test("ingresso em PDF: nome do arquivo sem acento nem espaço", () => {
  assert.equal(nomeDoArquivo("Macbeth — temporada de inverno"), "ingressos-macbeth-temporada-de-inverno.pdf");
  assert.equal(nomeDoArquivo("São João da Praça", "ingresso"), "ingresso-sao-joao-da-praca.pdf");
  assert.equal(nomeDoArquivo("🎭"), "ingressos.pdf");
});

test("ingresso em PDF: o botão aparece nas duas páginas e diz quantos são", () => {
  const evento = { titulo: "Macbeth", quando: "Sábado", local: "Teatro" };
  const pedido = renderToStaticMarkup(createElement(TelaIngressos, { site: { titulo: "T" }, evento, comprador: "Rita", pedido: "AB23CD45", emailDeReembolso: "x@y.com", ingressos: DADOS.ingressos, pdf: "/api/ticketeria/pedido/x/pdf" }));
  assert.match(pedido, /href="\/api\/ticketeria\/pedido\/x\/pdf" download=""[^>]*>Baixar os ingressos em PDF</);
  const um = renderToStaticMarkup(createElement(TelaIngressos, { site: { titulo: "T" }, evento, comprador: "Rita", pedido: "AB23CD45", emailDeReembolso: "x@y.com", ingressos: [DADOS.ingressos[0]], pdf: "/p.pdf" }));
  assert.match(um, />Baixar o ingresso em PDF</);
  const semPdf = renderToStaticMarkup(createElement(TelaIngressos, { site: { titulo: "T" }, evento, comprador: "Rita", pedido: "AB23CD45", emailDeReembolso: "x@y.com", ingressos: [], pdf: null }));
  assert.doesNotMatch(semPdf, /PDF/);
  const recebido = renderToStaticMarkup(createElement(TelaIngressoRecebido, { site: { titulo: "T" }, evento, titular: "Ana", deQuem: "Rita", ingresso: { codigo: "KM7P2QX9HT", nome: "Inteira" }, pdf: "/api/ticketeria/ingresso/x/pdf" }));
  assert.match(recebido, />Baixar o ingresso em PDF</);
});

test("ingresso em PDF: as rotas conferem o id e não guardam cópia em cache", () => {
  const raiz = join(__dirname, "..");
  const servidor = readFileSync(join(raiz, "lib", "ticketeria", "ingresso-pdf-servidor.ts"), "utf8");
  assert.match(servidor, /"cache-control": "no-store"/);
  assert.match(servidor, /p\.situacao !== "pago"/);
  for (const rota of ["app/api/ticketeria/pedido/[id]/pdf/route.ts", "app/api/ticketeria/ingresso/[acesso]/pdf/route.ts"]) {
    assert.match(readFileSync(join(raiz, rota), "utf8"), /if \(!ehIdDePedido\((id|acesso)\)\) return respostaDoPdf\(null\);/);
  }
});

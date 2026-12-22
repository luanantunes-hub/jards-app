// O ingresso em PDF (21/12/2026, da comparação com o Hi.Events): uma página A4 por ingresso, para imprimir ou guardar no celular. Faixa na cor do site
// com o nome dele, o evento, quando e onde, o ingresso (e o lugar), de quem é, o QR Code grande e o código. Só os ingressos que valem entram: cancelado,
// já usado ou passado para outra pessoa fica de fora. Fontes padrão do PDF (os acentos do português valem). Sem rede e sem banco
// (tests/ticketeria-ingresso-pdf.test.ts).

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { create as criarQr } from "qrcode";
import { quebrar, textoSeguro } from "@/lib/producao/pdf-texto";
import { textoSobreCor } from "@/lib/ticketeria/site";

export type IngressoParaPdf = { codigo: string | null; nome: string; assento?: string | null; usado?: boolean; cancelado?: boolean; transferidoPara?: string | null };

export type DadosDoPdf = {
  site: { titulo: string; cor: string };
  evento: { titulo: string; quando: string; local: string };
  /** De quem é o ingresso: quem comprou (na página do pedido) ou quem recebeu (na página do ingresso passado). */
  pessoa: string;
  /** O código do pedido, no rodapé (só na página do pedido). */
  pedido?: string;
  ingressos: IngressoParaPdf[];
};

const A4 = { largura: 595.28, altura: 841.89 };
const MARGEM = 56;
const TINTA = rgb(0x28 / 255, 0x25 / 255, 0x25 / 255);
const CINZA = rgb(0x6b / 255, 0x67 / 255, 0x67 / 255);
const LINHA = rgb(0.88, 0.88, 0.88);

/** Os ingressos que vão no PDF: os que ainda valem na entrada. */
export function ingressosDoPdf(ingressos: IngressoParaPdf[]): (IngressoParaPdf & { codigo: string })[] {
  return ingressos.filter((i): i is IngressoParaPdf & { codigo: string } => !!i.codigo && !i.cancelado && !i.usado && !i.transferidoPara);
}

/** O nome do arquivo: "ingressos-macbeth.pdf" (sem acento nem espaço, para qualquer celular abrir). */
export function nomeDoArquivo(titulo: string, prefixo = "ingressos"): string {
  const base = titulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/g, "");
  return `${prefixo}${base ? `-${base}` : ""}.pdf`;
}

const corPdf = (hex: string) => {
  const n = parseInt(/^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : "1C0E33", 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};

/** O QR Code num desenho só (um caminho preenchido, como o da página), com a margem de 4 módulos que o leitor espera, num quadrado de `lado` pontos.
 * Um desenho só não deixa emenda: com um quadrado por trecho, o leitor de PDF mostrava riscos brancos entre as linhas. */
function desenharQr(pagina: PDFPage, valor: string, x: number, y: number, lado: number) {
  const qr = criarQr(valor, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const caminhos: string[] = [];
  for (let linha = 0; linha < n; linha++) {
    let coluna = 0;
    while (coluna < n) {
      if (!qr.modules.get(linha, coluna)) { coluna++; continue; }
      let fim = coluna;
      while (fim < n && qr.modules.get(linha, fim)) fim++;
      caminhos.push(`M${coluna + 4} ${linha + 4}h${fim - coluna}v1h-${fim - coluna}z`);
      coluna = fim;
    }
  }
  pagina.drawRectangle({ x, y, width: lado, height: lado, color: rgb(1, 1, 1) });
  // O caminho é medido em módulos, com y para baixo a partir do canto de cima: a escala leva o quadrado inteiro (n + 8 módulos) a `lado` pontos.
  pagina.drawSvgPath(caminhos.join(""), { x, y: y + lado, scale: lado / (n + 8), color: TINTA, borderWidth: 0 });
}

/** Monta o PDF. Nulo se nenhum ingresso vale (a página não oferece o botão nesse caso). */
export async function montarPdfDosIngressos(d: DadosDoPdf): Promise<Uint8Array | null> {
  const validos = ingressosDoPdf(d.ingressos);
  if (validos.length === 0) return null;
  const pdf = await PDFDocument.create();
  pdf.setTitle(tituloDoDocumento(d.evento.titulo));
  pdf.setCreator("Jards");
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cor = corPdf(d.site.cor);
  const sobreCor = textoSobreCor(d.site.cor) === "#ffffff" ? rgb(1, 1, 1) : TINTA;
  const largura = A4.largura - MARGEM * 2;

  validos.forEach((ingresso, n) => {
    const pagina = pdf.addPage([A4.largura, A4.altura]);
    let y = A4.altura - MARGEM;
    const escrever = (texto: string, fonte: PDFFont, tamanho: number, tinta = TINTA, espaco = 4) => {
      for (const linha of quebrar(textoSeguro(texto, fonte), fonte, tamanho, largura - 40)) {
        y -= tamanho * 1.25;
        pagina.drawText(linha, { x: MARGEM + 20, y, size: tamanho, font: fonte, color: tinta });
      }
      y -= espaco;
    };

    // O cartão: faixa na cor do site e o corpo com borda fina.
    const topo = y;
    const altura = 500;
    pagina.drawRectangle({ x: MARGEM, y: topo - altura, width: largura, height: altura, borderColor: LINHA, borderWidth: 1, color: rgb(1, 1, 1) });
    pagina.drawRectangle({ x: MARGEM, y: topo - 44, width: largura, height: 44, color: cor });
    const titulo = textoSeguro(d.site.titulo, negrito);
    pagina.drawText(quebrar(titulo, negrito, 12, largura - 120)[0], { x: MARGEM + 20, y: topo - 27, size: 12, font: negrito, color: sobreCor });
    const contagem = validos.length > 1 ? `${n + 1} de ${validos.length}` : "";
    if (contagem) pagina.drawText(contagem, { x: MARGEM + largura - 20 - normal.widthOfTextAtSize(contagem, 10), y: topo - 27, size: 10, font: normal, color: sobreCor });
    y = topo - 44 - 16;

    escrever(d.evento.titulo, negrito, 20, TINTA, 6);
    escrever(d.evento.quando, normal, 12, TINTA, 0);
    escrever(d.evento.local, normal, 12, CINZA, 12);
    escrever(ingresso.assento ? `${ingresso.nome} · ${ingresso.assento}` : ingresso.nome, negrito, 13, TINTA, 0);
    escrever(d.pessoa, normal, 12, CINZA, 0);

    // O QR Code no centro da parte de baixo do cartão, com o código embaixo.
    const lado = 230;
    const baseDoQr = topo - altura + 64;
    desenharQr(pagina, ingresso.codigo, MARGEM + (largura - lado) / 2, baseDoQr, lado);
    const codigo = ingresso.codigo.split("").join(" ");
    pagina.drawText(codigo, { x: MARGEM + (largura - negrito.widthOfTextAtSize(codigo, 16)) / 2, y: baseDoQr - 28, size: 16, font: negrito, color: TINTA });

    // Embaixo do cartão: o que fazer na entrada e o pedido.
    const aviso = textoSeguro(`Mostre o QR Code ou o código na entrada. Cada código vale para uma entrada.${d.pedido ? ` Pedido ${d.pedido}.` : ""}`, normal);
    let yAviso = topo - altura - 22;
    for (const linha of quebrar(aviso, normal, 10, largura)) {
      pagina.drawText(linha, { x: MARGEM, y: yAviso, size: 10, font: normal, color: CINZA });
      yAviso -= 13;
    }
  });
  return pdf.save();
}

/** O título do documento (as propriedades do PDF aceitam qualquer letra, mas sem quebra de linha). */
function tituloDoDocumento(texto: string): string {
  return texto.replace(/\s+/g, " ").trim().slice(0, 200);
}

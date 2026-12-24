// Reduz e converte a imagem escolhida ANTES de enviar (o navegador faz o trabalho): no máximo 2000 pixels no maior lado, em WebP (JPEG se o navegador não faz WebP), e redesenhada num canvas, o
// que tira os dados da foto (local, câmera, hora). As peças que mexem no navegador entram por `deps`, para testar a lógica sem navegador.

import { MAX_BYTES_GUARDADO, MAX_LADO, medidasReduzidas, validarArquivo } from "@/lib/ticketeria/imagens";
import type { TipoDeImagem } from "@/lib/ticketeria/estados";

export type ImagemPreparada = { blob: Blob; tipo: TipoDeImagem; largura: number; altura: number };

export type DepsDoNavegador = {
  /** Abre a imagem e devolve as medidas e uma função que a desenha num canvas do tamanho pedido (já com a orientação certa da foto). */
  abrir(arquivo: Blob): Promise<{ largura: number; altura: number; desenhar(largura: number, altura: number): Promise<Blob | null> }>;
};

/** O canvas em WebP (JPEG se o navegador não faz WebP). */
async function canvasEmBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  const tipo = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", 0.85));
  return tipo && tipo.type === "image/webp" ? tipo : new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.88));
}

/** As primeiras páginas de um PDF desenhadas em canvas (o pdfjs só é carregado aqui, ao escolher um PDF: o resto do app não paga o peso dele), no máximo `lado` no maior lado. */
async function abrirPdf(arquivo: Blob, quantas = 1, lado = MAX_LADO): Promise<Awaited<ReturnType<DepsDoNavegador["abrir"]>>[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const tarefa = pdfjs.getDocument({ data: new Uint8Array(await arquivo.arrayBuffer()) });
  try {
    const documento = await tarefa.promise, paginas: Awaited<ReturnType<DepsDoNavegador["abrir"]>>[] = [];
    for (let n = 1; n <= Math.min(quantas, documento.numPages); n++) {
      const pagina = await documento.getPage(n);
      const natural = pagina.getViewport({ scale: 1 });
      const viewport = pagina.getViewport({ scale: Math.min(4, lado / Math.max(natural.width, natural.height)) });
      const origem = document.createElement("canvas");
      origem.width = Math.max(1, Math.ceil(viewport.width));
      origem.height = Math.max(1, Math.ceil(viewport.height));
      const contexto = origem.getContext("2d");
      if (!contexto) throw new Error("sem_canvas");
      contexto.fillStyle = "#fff";
      contexto.fillRect(0, 0, origem.width, origem.height);
      await pagina.render({ canvas: origem, viewport }).promise;
      paginas.push({
        largura: origem.width, altura: origem.height,
        async desenhar(largura, altura) {
          const canvas = document.createElement("canvas");
          canvas.width = largura;
          canvas.height = altura;
          const destino = canvas.getContext("2d");
          if (!destino) return null;
          destino.drawImage(origem, 0, 0, largura, altura);
          return canvasEmBlob(canvas);
        },
      });
    }
    if (!paginas.length) throw new Error("pdf_vazio");
    return paginas;
  } finally {
    void tarefa.destroy();
  }
}

/** O que o navegador de verdade faz: createImageBitmap (com a orientação da foto) e canvas; PDF, a primeira página. */
export const depsDoNavegador: DepsDoNavegador = {
  async abrir(arquivo) {
    if (arquivo.type === "application/pdf") return (await abrirPdf(arquivo))[0];
    const bitmap = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
    return {
      largura: bitmap.width, altura: bitmap.height,
      async desenhar(largura, altura) {
        const canvas = document.createElement("canvas");
        canvas.width = largura;
        canvas.height = altura;
        const contexto = canvas.getContext("2d");
        if (!contexto) return null;
        contexto.drawImage(bitmap, 0, 0, largura, altura);
        return canvasEmBlob(canvas);
      },
    };
  },
};

export class ErroDaImagem extends Error {}

/** Confere o arquivo, reduz e converte. Lança ErroDaImagem com a frase para a pessoa. */
export async function prepararImagem(arquivo: File, deps: DepsDoNavegador = depsDoNavegador, opcoes: { aceitaPdf?: boolean } = {}): Promise<ImagemPreparada> {
  const regra = validarArquivo(arquivo, opcoes);
  if (!regra.ok) throw new ErroDaImagem(regra.erro);
  let aberta;
  try { aberta = await deps.abrir(arquivo); } catch { throw new ErroDaImagem("Não foi possível abrir essa imagem. Ela pode estar corrompida."); }
  const { largura, altura } = medidasReduzidas(aberta.largura, aberta.altura, MAX_LADO);
  const blob = await aberta.desenhar(largura, altura);
  if (!blob) throw new ErroDaImagem("Não foi possível reduzir essa imagem neste navegador.");
  if (blob.size > MAX_BYTES_GUARDADO) throw new ErroDaImagem("A imagem continua grande demais depois de reduzir. Escolha outra.");
  const tipo: TipoDeImagem = blob.type === "image/jpeg" ? "image/jpeg" : "image/webp";
  return { blob, tipo, largura, altura };
}

/** O que cabe num envio só (a Vercel aceita 4,5 MB por pedido). */
const MAX_BYTES_DO_ENVIO = 4 * 1024 * 1024;
/** O cartaz pronto para a IA ler: a imagem, ou as primeiras páginas do PDF (as que cabem no envio). A primeira é a que pode virar a imagem do evento. */
export async function prepararPaginas(arquivo: File, maximo: number): Promise<ImagemPreparada[]> {
  if (arquivo.type !== "application/pdf") return [await prepararImagem(arquivo)];
  const regra = validarArquivo(arquivo, { aceitaPdf: true });
  if (!regra.ok) throw new ErroDaImagem(regra.erro);
  let abertas;
  try { abertas = await abrirPdf(arquivo, maximo); } catch { throw new ErroDaImagem("Não foi possível abrir esse PDF. Ele pode estar corrompido ou ter senha."); }
  const paginas: ImagemPreparada[] = [];
  let bytes = 0;
  for (const p of abertas) {
    const blob = await p.desenhar(p.largura, p.altura);
    if (!blob || bytes + blob.size > MAX_BYTES_DO_ENVIO || blob.size > MAX_BYTES_GUARDADO) break;
    bytes += blob.size;
    paginas.push({ blob, tipo: blob.type === "image/jpeg" ? "image/jpeg" : "image/webp", largura: p.largura, altura: p.altura });
  }
  if (!paginas.length) throw new ErroDaImagem("Esse PDF é grande demais para ler. Mande uma foto ou uma imagem dele.");
  return paginas;
}

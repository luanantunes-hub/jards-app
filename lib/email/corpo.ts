/** O texto de cada mensagem de e-mail como o Jards guarda: lógica pura, sem rede nem banco. */

/**
 * Teto do texto guardado de cada mensagem. Antes era 2.000 caracteres e cortava e-mails comuns no meio;
 * agora só segura casos extremos (boletins enormes, conversas com dezenas de citações).
 */
export const LIMITE_DO_CORPO = 100_000;

/** O texto da mensagem pronto para gravar: sem espaço sobrando nas pontas e dentro do teto. */
export function corpoParaGuardar(texto: string | null | undefined): string | null {
  const limpo = (texto ?? "").trim();
  if (!limpo) return null;
  return limpo.length > LIMITE_DO_CORPO ? limpo.slice(0, LIMITE_DO_CORPO) : limpo;
}

const ENTIDADES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };

/**
 * Texto corrido a partir do HTML de um e-mail, para mensagens que só têm a versão em HTML.
 * Mantém as quebras de parágrafo e de linha; descarta estilos, scripts e marcação.
 */
export function textoDoHtml(html: string): string {
  return html
    .replace(/<(head|style|script|title)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote|table|ul|ol)\s*>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (inteira, nome: string) => {
      if (nome[0] === "#") {
        const codigo = nome[1] === "x" || nome[1] === "X" ? parseInt(nome.slice(2), 16) : parseInt(nome.slice(1), 10);
        return Number.isFinite(codigo) && codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : inteira;
      }
      return ENTIDADES[nome.toLowerCase()] ?? inteira;
    })
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function decodeBase64Url(encoded: string): string {
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  try {
    return Buffer.from(base64, "base64").toString("utf-8");
  } catch {
    return "";
  }
}

type ParteDoGmail = { mimeType?: string; body?: { data?: string }; parts?: unknown[] };

/** A primeira parte com o tipo dado, descendo por todas as partes aninhadas (multipart dentro de multipart). */
function primeiraParte(payload: unknown, tipo: string): string | null {
  if (!payload || typeof payload !== "object") return null;
  const parte = payload as ParteDoGmail;
  if (parte.mimeType?.toLowerCase() === tipo && parte.body?.data) {
    const texto = decodeBase64Url(parte.body.data);
    if (texto.trim()) return texto;
  }
  for (const filha of parte.parts ?? []) {
    const achada = primeiraParte(filha, tipo);
    if (achada) return achada;
  }
  return null;
}

/**
 * O texto da mensagem: a versão em texto puro, ou, quando o e-mail só tem HTML (comum em quem escreve
 * pelo celular ou por ferramentas de envio), o HTML convertido em texto. Sem isso, o Jards ficava só com o trecho.
 */
export function extractBodyText(payload: unknown): string | null {
  const texto = primeiraParte(payload, "text/plain");
  if (texto) return texto;
  const html = primeiraParte(payload, "text/html");
  return html ? textoDoHtml(html) || null : null;
}

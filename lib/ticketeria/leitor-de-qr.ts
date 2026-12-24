// A leitura do QR Code do ingresso, sem câmera nem tela (o que se testa sozinho; a câmera fica em components/ticketeria/useLeitorDeQr.ts).
// Quem lê os pontos do quadro é o pacote `qr` (MIT/Apache-2.0), igual em todo aparelho. Até 24/12/2026 se usava o leitor do próprio
// navegador (BarcodeDetector), que o iPhone não tem: lá só havia o código digitado. O jsQR foi medido e recusado: não lia imagem granulada.

/** Os pontos de um quadro: 4 números por ponto (vermelho, verde, azul, opacidade). */
export type Quadro = { data: Uint8ClampedArray; width: number; height: number };

/** O maior lado do quadro que se lê: acima disso o celular demora mais e não lê melhor. */
export const LADO_DO_QUADRO = 720;

/** O quadrado do meio da imagem (é onde a prévia mostra o ingresso) e o tamanho em que ele é lido. */
export function recorteDoQuadro(largura: number, altura: number, maximo = LADO_DO_QUADRO): { x: number; y: number; lado: number; destino: number } | null {
  const lado = Math.floor(Math.min(largura, altura));
  if (!Number.isFinite(lado) || lado < 1) return null;
  return { x: Math.floor((largura - lado) / 2), y: Math.floor((altura - lado) / 2), lado, destino: Math.min(lado, maximo) };
}

/** O `decode` do pacote `qr`: devolve o texto ou lança erro quando não acha QR Code no quadro. */
export type LerPontos = (quadro: Quadro) => string;

/** O texto do QR Code no quadro, ou null. */
export function lerQuadro(ler: LerPontos, quadro: Quadro): string | null {
  try { return ler(quadro).trim() || null; } catch { return null; }
}

/** O que dizer quando a câmera não abre, pelo nome do erro do navegador: cada caso pede uma coisa diferente de quem está na porta. */
export function motivoDaCamera(nome: string): string {
  switch (nome) {
    case "NotAllowedError": case "SecurityError": case "PermissionDeniedError":
      return "A câmera está bloqueada para o Jards. Libere nas permissões do navegador e toque em Ler QR Code de novo, ou digite o código.";
    case "NotFoundError": case "OverconstrainedError": case "DevicesNotFoundError":
      return "Não achei uma câmera neste aparelho. Digite o código ou busque pelo nome.";
    case "NotReadableError": case "AbortError": case "TrackStartError":
      return "Outro aplicativo está usando a câmera. Feche-o e toque em Ler QR Code de novo.";
    case "LeitorIndisponivel":
      return "O leitor não carregou. Confira a internet e toque em Ler QR Code de novo, ou digite o código.";
    default:
      return "Não foi possível abrir a câmera. Tente de novo ou digite o código.";
  }
}

/**
 * A página foi aberta com a câmera ou o microfone barrados? O navegador guarda a regra da PRIMEIRA página que abriu (o cabeçalho
 * Permissions-Policy) enquanto se navega por dentro do app: quem entra na Ticketeria vindo de outro módulo continuaria sem câmera.
 * Só o Chrome e parentes têm essa regra e sabem respondê-la; nos outros, nada está barrado.
 */
export function permissoesBarradas(documento: unknown): boolean {
  const regra = (documento as { featurePolicy?: { allowsFeature?: (nome: string) => boolean } } | null)?.featurePolicy;
  if (typeof regra?.allowsFeature !== "function") return false;
  return !regra.allowsFeature("camera") || !regra.allowsFeature("microphone");
}

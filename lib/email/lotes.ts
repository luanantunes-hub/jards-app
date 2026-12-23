/** Parte a lista em pedaços de até `tamanho` itens: listas longas não cabem de uma vez no endereço de uma consulta. */
export function emPartes<T>(itens: readonly T[], tamanho: number): T[][] {
  const partes: T[][] = [];
  for (let i = 0; i < itens.length; i += tamanho) partes.push(itens.slice(i, i + tamanho));
  return partes;
}

/** Roda a tarefa em lotes pequenos: Gmail e Microsoft recusam muitas leituras ao mesmo tempo para a mesma pessoa. */
export async function emLotes<T, R>(itens: readonly T[], tamanho: number, tarefa: (item: T) => Promise<R>): Promise<R[]> {
  const resultados: R[] = [];
  for (let i = 0; i < itens.length; i += tamanho) {
    resultados.push(...(await Promise.all(itens.slice(i, i + tamanho).map(tarefa))));
  }
  return resultados;
}

/** Respostas que querem dizer "agora não, tente daqui a pouco": excesso de pedidos ou serviço ocupado. */
const TENTAR_DE_NOVO = new Set([429, 503, 504]);

const dormir = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));

/**
 * Faz o pedido e, se o provedor pedir para esperar, espera e tenta de novo (até `tentativas` vezes no total).
 * Respeita o `Retry-After` quando vem, com teto de 5 segundos para não estourar o tempo da sincronização.
 * Antes, um "espere" da Microsoft virava e-mail gravado sem texto, sem aviso.
 */
export async function comNovasTentativas(
  pedir: () => Promise<Response>,
  opcoes: { tentativas?: number; esperar?: (ms: number) => Promise<void> } = {},
): Promise<Response> {
  const tentativas = Math.max(1, opcoes.tentativas ?? 3);
  const esperar = opcoes.esperar ?? dormir;
  for (let tentativa = 1; ; tentativa += 1) {
    const resposta = await pedir();
    if (!TENTAR_DE_NOVO.has(resposta.status) || tentativa >= tentativas) return resposta;
    const segundos = Number(resposta.headers.get("Retry-After"));
    const ms = Number.isFinite(segundos) && segundos > 0 ? segundos * 1000 : 1000 * 2 ** (tentativa - 1);
    await esperar(Math.min(ms, 5000));
  }
}

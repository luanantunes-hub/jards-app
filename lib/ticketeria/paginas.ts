// A consulta sem .range() corta em 1.000 linhas, em silêncio. No navegador, quem pode passar disso lê em páginas.
const PAGINA = 1000;
type Resposta<T> = { data: T[] | null; error: { message: string } | null };

/** Todas as linhas de uma consulta (ela precisa de uma ordem firme, para as páginas não se repetirem). Para no primeiro erro. */
export async function emPaginas<T>(pagina: (de: number, ate: number) => PromiseLike<Resposta<T>>): Promise<Resposta<T> & { data: T[] }> {
  const linhas: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await pagina(de, de + PAGINA - 1);
    if (error) return { data: linhas, error };
    linhas.push(...(data ?? []));
    if ((data ?? []).length < PAGINA) return { data: linhas, error: null };
  }
}

/** A mesma consulta para uma lista de ids, em lotes que cabem no endereço, cada lote em páginas. */
export async function porIds<T>(ids: readonly string[], consulta: (ids: string[], de: number, ate: number) => PromiseLike<Resposta<T>>): Promise<Resposta<T> & { data: T[] }> {
  const lotes = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
  const lidos = await Promise.all(lotes.map(l => emPaginas<T>((de, ate) => consulta(l, de, ate))));
  return { data: lidos.flatMap(l => l.data), error: lidos.find(l => l.error)?.error ?? null };
}

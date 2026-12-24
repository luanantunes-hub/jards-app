// Os jeitos de reescrever um texto do site com a IA. A pessoa vê a sugestão embaixo do texto dela e escolhe; nada troca sozinho. Só lógica (roda no navegador e nos testes).

export const JEITOS_DO_TEXTO = ["curto", "caloroso", "claro", "corrigir"] as const;
export type JeitoDoTexto = (typeof JEITOS_DO_TEXTO)[number];
export const ROTULO_DO_JEITO: Record<JeitoDoTexto, string> = { curto: "Mais curto", caloroso: "Mais caloroso", claro: "Mais claro", corrigir: "Corrigir o português" };
export const MIN_PARA_REESCREVER = 15;
export const MAX_PARA_REESCREVER = 5000;

export function lerPedidoDeTexto(corpo: unknown): { texto: string; jeito: JeitoDoTexto; max: number } | null {
  const c = (corpo && typeof corpo === "object" ? corpo : {}) as Record<string, unknown>;
  const texto = typeof c.texto === "string" ? c.texto.trim() : "", jeito = JEITOS_DO_TEXTO.find(j => j === c.jeito);
  const max = typeof c.max === "number" && Number.isInteger(c.max) && c.max >= 40 && c.max <= MAX_PARA_REESCREVER ? c.max : MAX_PARA_REESCREVER;
  return jeito && texto.length >= MIN_PARA_REESCREVER && texto.length <= MAX_PARA_REESCREVER ? { texto, jeito, max } : null;
}

const numeros = (t: string) => [...t.matchAll(/\d+/g)].map(m => m[0].replace(/^0+(?=\d)/, ""));
const enderecos = (t: string) => t.match(/https?:\/\/[^\s()]+|[\w.+-]+@[\w-]+\.[\w.]+|(?<=\]\()\/[^\s()]*(?=\))/g) ?? [];
/** A sugestão serve? Não pode trazer um número ou um endereço que não estava no texto (data, preço, elenco: a IA não inventa), nem passar do tamanho do campo. */
export function sugestaoServe(original: string, sugestao: string, max: number): boolean {
  const s = sugestao.trim();
  if (!s || s.length > max) return false;
  const n = new Set(numeros(original)), e = new Set(enderecos(original));
  return numeros(s).every(x => n.has(x)) && enderecos(s).every(x => e.has(x));
}

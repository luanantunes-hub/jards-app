import type { Municipio } from "@/lib/prestacao/municipios";
import { cidadeExata, normalizar } from "@/lib/ticketeria/local-do-evento";
import type { AcharCidade } from "@/lib/ticketeria/lugar-novo";

/** Acha a cidade pelo nome na lista do IBGE: no estado dito, ou em todos (nomes repetidos voltam todos). */
export const acharNaLista = (tabela: { municipios: readonly Municipio[] }): AcharCidade => (nome, uf) => {
  if (uf) { const m = cidadeExata(tabela, uf, nome); return m ? [{ nome: m[1], uf }] : []; }
  const alvo = normalizar(nome);
  return alvo ? tabela.municipios.filter(m => normalizar(m[1]) === alvo).map(m => ({ nome: m[1], uf: m[2] })) : [];
};

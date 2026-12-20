// A porta em blocos (18/12/2026): o que a equipe da entrada vê em /ingressos/porta e no link da equipe (/porta/{token}), abaixo do
// cartão da sessão, na ordem que a pessoa quer. A IA monta e o chat da página do evento ajusta ("lembra a equipe de pedir o documento
// da meia"). Fica em `ticketeria_eventos.porta_blocos` (jsonb, nula = a porta de sempre: o leitor e as últimas entradas). Só lógica,
// sem banco e sem imports de servidor: roda na porta, na rota que grava e nos testes (tests/ticketeria-porta-blocos.test.ts).
//
// O bloco "conferir" (o leitor do QR Code e o resultado) existe sempre, uma vez só: sem ele a porta não confere nada.

import { normalizar } from "@/lib/ticketeria/assistente";

export const TIPOS_DA_PORTA = ["conferir", "aviso", "lembrete", "checklist", "recentes"] as const;
export type TipoDaPorta = (typeof TIPOS_DA_PORTA)[number];

export type BlocoDaPorta =
  | { tipo: "conferir" }
  /** Uma frase para a equipe, sempre à vista ("Portas abrem às 19h30. Bolsas passam pela revista"). */
  | { tipo: "aviso"; texto: string }
  /** Aparece no "Pode entrar" quando o ingresso lido é deste tipo ("Meia" → "Peça o documento da meia-entrada"). */
  | { tipo: "lembrete"; ingresso: string; texto: string }
  /** O que conferir antes de abrir as portas; a marcação fica no aparelho de quem confere. */
  | { tipo: "checklist"; titulo: string; itens: string[] }
  | { tipo: "recentes" };

export const MAX_BLOCOS_DA_PORTA = 20;
const MAX_TEXTO = 300;
const MAX_CURTO = 80;
const MAX_ITENS = 12;

export const ROTULO_DA_PORTA: Record<TipoDaPorta, string> = {
  conferir: "Leitor", aviso: "Aviso para a equipe", lembrete: "Lembrete", checklist: "Antes de abrir", recentes: "Últimas entradas",
};

export const PORTA_PADRAO: readonly BlocoDaPorta[] = [{ tipo: "conferir" }, { tipo: "recentes" }];

const texto = (valor: unknown, max: number) => (typeof valor === "string" ? valor.trim().replace(/\s+/g, " ").slice(0, max) : "");

export function lerBlocoDaPorta(entrada: unknown): BlocoDaPorta | null {
  if (!entrada || typeof entrada !== "object") return null;
  const e = entrada as Record<string, unknown>;
  switch (e.tipo) {
    case "conferir":
    case "recentes":
      return { tipo: e.tipo };
    case "aviso": {
      const t = texto(e.texto, MAX_TEXTO);
      return t ? { tipo: "aviso", texto: t } : null;
    }
    case "lembrete": {
      const ingresso = texto(e.ingresso, MAX_CURTO);
      const t = texto(e.texto, MAX_TEXTO);
      return ingresso && t ? { tipo: "lembrete", ingresso, texto: t } : null;
    }
    case "checklist": {
      const itens = (Array.isArray(e.itens) ? e.itens : []).map(i => texto(i, MAX_CURTO * 2)).filter(Boolean).slice(0, MAX_ITENS);
      return itens.length ? { tipo: "checklist", titulo: texto(e.titulo, MAX_CURTO), itens } : null;
    }
    default:
      return null;
  }
}

/** Os blocos da porta: só os que servem, até o limite, com UM leitor (o primeiro; sem nenhum, entra no começo) e no máximo uma lista de entradas. */
export function lerPortaBlocos(json: unknown): BlocoDaPorta[] {
  if (!Array.isArray(json)) return [...PORTA_PADRAO];
  const blocos: BlocoDaPorta[] = [];
  const vistos = new Set<TipoDaPorta>();
  for (const bruto of json) {
    const b = lerBlocoDaPorta(bruto);
    if (!b) continue;
    if ((b.tipo === "conferir" || b.tipo === "recentes") && vistos.has(b.tipo)) continue;
    vistos.add(b.tipo);
    blocos.push(b);
  }
  if (!vistos.has("conferir")) blocos.unshift({ tipo: "conferir" });
  while (blocos.length > MAX_BLOCOS_DA_PORTA) blocos.splice(blocos.findLastIndex(b => b.tipo !== "conferir"), 1);
  return blocos;
}

export const ehPortaPadrao = (blocos: readonly BlocoDaPorta[]) =>
  blocos.length === PORTA_PADRAO.length && blocos.every((b, i) => b.tipo === PORTA_PADRAO[i].tipo);

/** Os lembretes que valem para o ingresso lido ("Meia" pega "Meia" e "Meia · Plateia"; "Inteira" não pega "Meia"). */
export function lembretesDoIngresso(blocos: readonly BlocoDaPorta[], ingresso: string): string[] {
  const nome = ` ${normalizar(ingresso).replace(/[^a-z0-9]+/g, " ").trim()} `;
  return blocos.flatMap(b => {
    if (b.tipo !== "lembrete") return [];
    const alvo = normalizar(b.ingresso).replace(/[^a-z0-9]+/g, " ").trim();
    return alvo && nome.includes(` ${alvo} `) ? [b.texto] : [];
  });
}

/** A frase fala da porta? (o chat do evento manda para a IA da porta) */
export const DA_PORTA = /\b(?:portas?|check-?in|entrada\s+do\s+publico|equipe\s+da\s+(?:porta|entrada)|(?:lembr|avis)\w*\s+(?:a\s+)?equipe|antes\s+de\s+abrir|checklist|lembretes?)\b/;

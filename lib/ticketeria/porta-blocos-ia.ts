import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { abrirGasto } from "@/lib/ticketeria/gasto-da-ia";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { MAX_BLOCOS_DA_PORTA, TIPOS_DA_PORTA, lerPortaBlocos, type BlocoDaPorta } from "@/lib/ticketeria/porta-blocos";

// A IA da porta: recebe a porta como está, o que se sabe do evento (título, classificação, nomes dos ingressos) e o pedido; devolve
// a porta INTEIRA de novo (o resto igual) e uma frase curta do que mudou. Haiku primeiro, Sonnet se a resposta não vira porta válida.
// O que ela devolve passa por lerPortaBlocos, nunca vai cru.

const BlocoZ = z.object({
  tipo: z.enum(TIPOS_DA_PORTA),
  titulo: z.string().nullable(),
  texto: z.string().nullable(),
  ingresso: z.string().nullable(),
  itens: z.array(z.string()).nullable(),
});
const RespostaZ = z.object({ acao: z.enum(["porta", "fora"]), blocos: z.array(BlocoZ), resposta: z.string() });

const SISTEMA = `Você monta a tela da porta de um evento: o que a equipe da entrada vê no celular enquanto confere os ingressos. No topo, sempre, fica a sessão com quantos já entraram (fora dos blocos). Depois vêm os blocos, na ordem da lista.

Tipos de bloco e campos usados (o resto vai null):
- conferir: o leitor do QR Code e o resultado (pode entrar, já usado, não vale). Sempre exatamente um.
- recentes: a lista das últimas entradas, com o desfazer. No máximo um.
- aviso: texto (uma ou duas frases para a equipe, sempre à vista).
- lembrete: ingresso (o nome do tipo de ingresso, exatamente como na lista do evento) e texto (o que a equipe faz quando esse ingresso entra). Aparece junto do "Pode entrar".
- checklist: titulo e itens (frases curtas do que conferir antes de abrir as portas).

Regras:
- Devolva a porta INTEIRA (todos os blocos, na ordem final), mudando só o que o pedido pede. No máximo ${MAX_BLOCOS_DA_PORTA} blocos.
- Nunca invente fato do evento: horário de abertura, revista de bolsas, regras da casa. Use só o que está no pedido e nos dados do evento.
- Pode escrever sem perguntar o que é regra para todos: ingresso de meia-entrada pede o documento que dá o direito (carteira de estudante, de idoso, de pessoa com deficiência ou ID Jovem); evento com classificação indicativa pede atenção à idade de quem parecer mais novo.
- "Montar a porta" sem mais detalhes, NESTA ordem: aviso (só se houver o que avisar), checklist curto ("Celular carregado", "Internet funcionando", "Link da equipe aberto em cada entrada"), um lembrete para cada ingresso de meia-entrada, conferir, recentes. O que a equipe lê antes de começar fica acima do leitor; aviso novo entra junto dos outros avisos.
- Português do Brasil, claro e direto, frases curtas que se leem de relance. Títulos sem ponto final. Nada de exclamação.
- resposta: uma frase curta do que mudou (ex.: "Pus o lembrete da meia"). Sem ponto final.
- Pedido que não é sobre a tela da porta (sessão, data, preço, ingresso, lote, cupom, publicar, página de compra): acao "fora", blocos vazios.`;

export type EventoDaPorta = { titulo: string; classificacao: string | null; ingressos: string[] };
export type ResultadoDaPortaIA = { tipo: "ok"; blocos: BlocoDaPorta[]; resposta: string } | { tipo: "fora" } | { tipo: "erro"; motivo: "desligada" | "ocupada" | "falha" | "teto" };

function limpar(bloco: z.infer<typeof BlocoZ>): Record<string, unknown> {
  const saida: Record<string, unknown> = { tipo: bloco.tipo };
  for (const [chave, valor] of Object.entries(bloco)) if (valor !== null && chave !== "tipo") saida[chave] = valor;
  return saida;
}

export async function ajustarPortaComClaude(organizacao: string, frase: string, atual: readonly BlocoDaPorta[], evento: EventoDaPorta): Promise<ResultadoDaPortaIA> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const contexto = [
    `Evento: ${evento.titulo}.`,
    evento.classificacao ? `Classificação: ${evento.classificacao}.` : "",
    `Ingressos do evento: ${evento.ingressos.length ? evento.ingressos.join("; ") : "nenhum cadastrado"}.`,
    `Porta agora: ${JSON.stringify(atual)}`,
    `Pedido: ${frase}`,
  ].filter(Boolean).join("\n");
  const cliente = new Anthropic();
  let erroAnterior = "";
  const gasto = await abrirGasto(organizacao, "leitura");
  if (typeof gasto === "string") return { tipo: "erro", motivo: gasto };
  try {
    for (const model of ["claude-haiku-5-5", "claude-sonnet-5-5"] as const) {
      try {
        const r = await cliente.messages.parse({
          model,
          max_tokens: 1500,
          system: SISTEMA,
          messages: [{ role: "user", content: erroAnterior ? `${contexto}\n\nA tentativa anterior não serviu: ${erroAnterior}` : contexto }],
          output_config: { effort: "low", format: zodOutputFormat(RespostaZ) },
        });
        gasto.somar(r.model, r.usage);
        console.info(`[ticketeria] porta por IA (${model}): ${r.usage.input_tokens} + ${r.usage.output_tokens} tokens`);
        const saida = r.stop_reason === "refusal" ? null : r.parsed_output;
        if (!saida) { erroAnterior = "resposta vazia"; continue; }
        if (saida.acao === "fora") return { tipo: "fora" };
        const crus = saida.blocos.map(limpar);
        const blocos = lerPortaBlocos(crus);
        const perdidos = crus.length - blocos.length + (crus.some(b => b.tipo === "conferir") ? 0 : 1);
        if (perdidos > 0 && model === "claude-haiku-5-5") { erroAnterior = `${perdidos} bloco(s) inválido(s) ou repetido(s) (campo vazio, leitor ou lista de entradas duas vezes)`; continue; }
        return { tipo: "ok", blocos, resposta: saida.resposta.trim().replace(/\.$/, "") || "Porta ajustada" };
      } catch (erro) {
        gasto.falhou(erro);
        if (erro instanceof Anthropic.RateLimitError) return { tipo: "erro", motivo: "ocupada" };
        if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
        console.error("[ticketeria] porta por IA:", erro instanceof Error ? erro.message : erro);
        erroAnterior = "falha";
      }
    }
  } finally {
    await gasto.fechar();
  }
  return { tipo: "erro", motivo: "falha" };
}

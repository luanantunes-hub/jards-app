import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { validarIntencao, type EventoDoAssistente, type Intencao } from "@/lib/ticketeria/assistente";
import { validarIntencaoDeEspaco, type EspacoDoAssistente, type IntencaoDeEspaco } from "@/lib/ticketeria/assistente-espacos";

// Quando o atalho local do assistente da Programação não entende a frase, o Claude (Haiku, rápido e barato) só a traduz numa
// intenção: informar, filtrar, criar, renomear ou sessão. Recebe os nomes dos eventos e a data de hoje; nunca compradores nem
// números. A intenção passa pela mesma validação do atalho. Sem ANTHROPIC_API_KEY, a IA fica desligada.

const RespostaZ = z.object({
  acao: z.enum(["informar", "filtrar", "criar", "renomear", "sessao", "fora"]),
  evento: z.string().nullable(),
  titulo: z.string().nullable(),
  situacao: z.enum(["rascunho", "publicado", "cancelado"]).nullable(),
  dia: z.string().nullable(),
  hora: z.string().nullable(),
});

const SISTEMA = [
  "Você traduz o pedido de quem programa eventos numa ação da lista de eventos. Responda só o JSON pedido; campos que não se aplicam ficam null.",
  "- informar: a pessoa quer saber de um evento. evento = o id.",
  "- filtrar: a pessoa quer ver os eventos de uma situação (rascunho, publicado, cancelado).",
  "- criar: um evento novo. titulo = o nome do evento, como a pessoa escreveu.",
  "- renomear: trocar o nome de um evento. evento = o id; titulo = o nome novo.",
  "- sessao: uma sessão nova de um evento. evento = o id; dia = AAAA-MM-DD (a partir de hoje); hora = HH:MM, ou null se a pessoa não disse.",
  "- fora: qualquer outra coisa.",
].join("\n");

export type ResultadoDoAssistente = { tipo: "ok"; intencao: Intencao } | { tipo: "fora" } | { tipo: "erro"; motivo: "desligada" | "ocupada" | "falha" };

export async function entenderComClaude(frase: string, eventos: readonly EventoDoAssistente[], hoje: string): Promise<ResultadoDoAssistente> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${hoje}T12:00:00Z`));
  const contexto = [
    `Hoje: ${hoje} (${semana}).`,
    `Eventos: ${eventos.length ? eventos.map(e => `${e.id} = ${e.titulo}`).join("; ") : "nenhum"}.`,
    `Pedido: ${frase}`,
  ].join("\n");
  try {
    const resposta = await new Anthropic().messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 400,
      system: SISTEMA,
      messages: [{ role: "user", content: contexto }],
      output_config: { effort: "low", format: zodOutputFormat(RespostaZ) },
    });
    console.info(`[ticketeria] assistente por IA: ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
    const r = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
    if (!r || r.acao === "fora") return { tipo: "fora" };
    const intencao = validarIntencao(r, eventos, hoje);
    return intencao ? { tipo: "ok", intencao } : { tipo: "fora" };
  } catch (erro) {
    if (erro instanceof Anthropic.RateLimitError) return { tipo: "erro", motivo: "ocupada" };
    if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
    console.error("[ticketeria] assistente por IA:", erro instanceof Error ? erro.message : erro);
    return { tipo: "erro", motivo: "falha" };
  }
}

// ─── Espaços ────────────────────────────────────────────────────────────────

const RespostaDeEspacoZ = z.object({
  acao: z.enum(["informar", "arquivados", "criar", "renomear", "setor", "fora"]),
  espaco: z.string().nullable(),
  sala: z.string().nullable(),
  nome: z.string().nullable(),
  cidade: z.string().nullable(),
  uf: z.string().nullable(),
  lugares: z.number().int().nullable(),
});

const SISTEMA_DOS_ESPACOS = [
  "Você traduz o pedido de quem cuida dos espaços (teatros, casas de show) numa ação da lista de espaços. Responda só o JSON pedido; campos que não se aplicam ficam null.",
  "- informar: a pessoa quer ver um espaço. espaco = o id.",
  "- arquivados: a pessoa quer ver os espaços arquivados.",
  "- criar: um espaço novo. nome; cidade e uf (sigla) se a pessoa disse.",
  "- renomear: trocar o nome de um espaço. espaco = o id; nome = o nome novo.",
  "- setor: um setor novo num espaço (Plateia, Pista, Balcão). espaco = o id; sala = o id da sala se a pessoa disse; nome; lugares.",
  "- fora: qualquer outra coisa.",
].join("\n");

export type ResultadoDosEspacos = { tipo: "ok"; intencao: IntencaoDeEspaco } | { tipo: "fora" } | { tipo: "erro"; motivo: "desligada" | "ocupada" | "falha" };

export async function entenderEspacoComClaude(frase: string, espacos: readonly EspacoDoAssistente[]): Promise<ResultadoDosEspacos> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const contexto = [
    `Espaços: ${espacos.length ? espacos.map(e => `${e.id} = ${e.titulo}${e.salas.length > 1 ? ` (salas: ${e.salas.map(s => `${s.id} = ${s.titulo}`).join(", ")})` : ""}`).join("; ") : "nenhum"}.`,
    `Pedido: ${frase}`,
  ].join("\n");
  try {
    const resposta = await new Anthropic().messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 400,
      system: SISTEMA_DOS_ESPACOS,
      messages: [{ role: "user", content: contexto }],
      output_config: { effort: "low", format: zodOutputFormat(RespostaDeEspacoZ) },
    });
    console.info(`[ticketeria] assistente dos espaços por IA: ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
    const r = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
    if (!r || r.acao === "fora") return { tipo: "fora" };
    const intencao = validarIntencaoDeEspaco(r, espacos);
    return intencao ? { tipo: "ok", intencao } : { tipo: "fora" };
  } catch (erro) {
    if (erro instanceof Anthropic.RateLimitError) return { tipo: "erro", motivo: "ocupada" };
    if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
    console.error("[ticketeria] assistente dos espaços por IA:", erro instanceof Error ? erro.message : erro);
    return { tipo: "erro", motivo: "falha" };
  }
}

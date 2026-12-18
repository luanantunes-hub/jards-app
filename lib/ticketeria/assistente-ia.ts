import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { validarIntencao, type EventoDoAssistente } from "@/lib/ticketeria/assistente";
import { validarIntencaoDeEspaco, type EspacoDoAssistente } from "@/lib/ticketeria/assistente-espacos";
import { DESTINOS, type Pedido, type Tela } from "@/lib/ticketeria/assistente-programacao";

// Quando o atalho local do chat da Programação (lib/ticketeria/assistente-programacao.ts) não entende a frase, o Claude (Haiku,
// rápido e barato) só a traduz num pedido: ir a uma tela, ou uma ação de evento ou de espaço. Recebe os nomes dos eventos e dos
// espaços e a data de hoje; nunca compradores nem números. O pedido passa pela mesma validação do atalho. Sem ANTHROPIC_API_KEY,
// a IA fica desligada.

const RespostaZ = z.object({
  acao: z.enum(["tela", "informar_evento", "filtrar", "colunas", "criar_evento", "renomear_evento", "sessao", "informar_espaco", "arquivados", "criar_espaco", "renomear_espaco", "setor", "fora"]),
  tela: z.enum(DESTINOS).nullable(),
  evento: z.string().nullable(),
  espaco: z.string().nullable(),
  sala: z.string().nullable(),
  nome: z.string().nullable(),
  situacao: z.enum(["rascunho", "publicado", "cancelado"]).nullable(),
  quando: z.enum(["hoje", "semana", "mes", "sem_sessao"]).nullable(),
  ordem: z.enum(["vendas", "data", "nome"]).nullable(),
  mostrar: z.array(z.enum(["quando", "onde", "sessoes", "vendidos", "situacao", "cidade", "lugares", "salas", "setores", "fuso"])).nullable(),
  tirar: z.array(z.enum(["quando", "onde", "sessoes", "vendidos", "situacao", "cidade", "lugares", "salas", "setores", "fuso"])).nullable(),
  so: z.boolean().nullable(),
  dia: z.string().nullable(),
  hora: z.string().nullable(),
  cidade: z.string().nullable(),
  uf: z.string().nullable(),
  lugares: z.number().int().nullable(),
});

const SISTEMA = [
  "Você traduz o pedido de quem programa eventos e cuida de espaços (teatros, casas de show) numa ação. Responda só o JSON pedido; campos que não se aplicam ficam null.",
  "- tela: a pessoa quer ver uma tela: eventos (a lista de eventos), espacos (a lista de espaços) ou vendas (como cada dia da semana vende).",
  "- informar_evento: a pessoa quer saber de um evento. evento = o id.",
  "- filtrar: a pessoa quer um recorte da lista de eventos. Qualquer combinação de: situacao (rascunho, publicado, cancelado); quando (hoje, semana = até domingo, mes = até o fim do mês, sem_sessao = sem sessão por vir); ordem (vendas = do mais vendido, data = da sessão mais próxima, nome = de A a Z).",
  "- colunas: a pessoa quer pôr ou tirar colunas da lista aberta (Tela aberta, no pedido). Na de eventos: mostrar e tirar = listas de: quando (data e hora da próxima sessão), onde (local e cidade), sessoes (quantas sessões por vir), vendidos (ingressos vendidos de quantos lugares), situacao (rascunho, publicado, cancelado). Na de espaços: cidade, lugares (capacidade), salas, setores, sessoes (sessões por vir), fuso. so = true se a pessoa quer só as citadas.",
  "- criar_evento: um evento novo. nome = o nome do evento, como a pessoa escreveu.",
  "- renomear_evento: trocar o nome de um evento. evento = o id; nome = o nome novo.",
  "- sessao: uma sessão nova de um evento. evento = o id; dia = AAAA-MM-DD (a partir de hoje); hora = HH:MM, ou null se a pessoa não disse.",
  "- informar_espaco: a pessoa quer ver um espaço. espaco = o id.",
  "- arquivados: a pessoa quer ver os espaços arquivados.",
  "- criar_espaco: um espaço novo. nome; cidade e uf (sigla) se a pessoa disse.",
  "- renomear_espaco: trocar o nome de um espaço. espaco = o id; nome = o nome novo.",
  "- setor: um setor novo num espaço (Plateia, Pista, Balcão). espaco = o id; sala = o id da sala se a pessoa disse; nome; lugares.",
  "- fora: qualquer outra coisa.",
].join("\n");

export type ResultadoDoAssistente = { tipo: "ok"; pedido: Pedido } | { tipo: "fora" } | { tipo: "erro"; motivo: "desligada" | "ocupada" | "falha" };

/** O pedido validado: a resposta da IA vira o mesmo formato do atalho local, conferido contra os eventos e espaços da loja. */
function paraPedido(r: z.infer<typeof RespostaZ>, eventos: readonly EventoDoAssistente[], espacos: readonly EspacoDoAssistente[], hoje: string, aberta: Tela): Pedido | null {
  if (r.acao === "tela") return r.tela ? { alvo: "tela", tela: r.tela } : null;
  if (r.acao === "colunas" && aberta === "espacos") {
    const intencao = validarIntencaoDeEspaco(r, espacos);
    if (intencao) return { alvo: "espacos", intencao };
  }
  const doEvento = { informar_evento: "informar", filtrar: "filtrar", colunas: "colunas", criar_evento: "criar", renomear_evento: "renomear", sessao: "sessao" } as const;
  if (r.acao in doEvento) {
    const intencao = validarIntencao({ ...r, acao: doEvento[r.acao as keyof typeof doEvento], titulo: r.nome }, eventos, hoje);
    return intencao ? { alvo: "eventos", intencao } : null;
  }
  const doEspaco = { informar_espaco: "informar", arquivados: "arquivados", criar_espaco: "criar", renomear_espaco: "renomear", setor: "setor" } as const;
  if (r.acao in doEspaco) {
    const intencao = validarIntencaoDeEspaco({ ...r, acao: doEspaco[r.acao as keyof typeof doEspaco] }, espacos);
    return intencao ? { alvo: "espacos", intencao } : null;
  }
  return null;
}

export async function entenderComClaude(frase: string, eventos: readonly EventoDoAssistente[], espacos: readonly EspacoDoAssistente[], hoje: string, aberta: Tela = "eventos"): Promise<ResultadoDoAssistente> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${hoje}T12:00:00Z`));
  const contexto = [
    `Hoje: ${hoje} (${semana}).`,
    `Eventos: ${eventos.length ? eventos.map(e => `${e.id} = ${e.titulo}`).join("; ") : "nenhum"}.`,
    `Espaços: ${espacos.length ? espacos.map(e => `${e.id} = ${e.titulo}${e.salas.length > 1 ? ` (salas: ${e.salas.map(s => `${s.id} = ${s.titulo}`).join(", ")})` : ""}`).join("; ") : "nenhum"}.`,
    `Tela aberta: ${aberta === "espacos" ? "espaços" : "eventos"}.`,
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
    console.info(`[ticketeria] chat da programação por IA: ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
    const r = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
    if (!r || r.acao === "fora") return { tipo: "fora" };
    const pedido = paraPedido(r, eventos, espacos, hoje, aberta);
    return pedido ? { tipo: "ok", pedido } : { tipo: "fora" };
  } catch (erro) {
    if (erro instanceof Anthropic.RateLimitError) return { tipo: "erro", motivo: "ocupada" };
    if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
    console.error("[ticketeria] chat da programação por IA:", erro instanceof Error ? erro.message : erro);
    return { tipo: "erro", motivo: "falha" };
  }
}

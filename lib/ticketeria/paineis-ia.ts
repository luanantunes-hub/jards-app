import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { AGRUPAMENTOS, CATALOGO, ESCALAS, MEDIDAS, PERIODOS, SITUACOES, painelPronto, validarReceita, type Agrupamento, type Medida, type Periodo, type Receita } from "@/lib/ticketeria/paineis";

// A pergunta que não tem atalho vira painel com o Claude: primeiro o Haiku (rápido e barato); se a resposta não passar na
// validação, uma segunda tentativa com o Sonnet, dizendo o que estava errado. O modelo recebe só o vocabulário, o catálogo,
// os nomes dos eventos e a receita do painel aberto: nunca os dados de compradores nem os números da loja.
// Sem ANTHROPIC_API_KEY, a IA fica desligada e os painéis prontos continuam funcionando.

const MODELO_RAPIDO = "claude-haiku-5-5";
const MODELO_RESERVA = "claude-sonnet-5-5";

const chaves = <T extends string>(o: Record<T, unknown>) => Object.keys(o) as [T, ...T[]];
const BlocoZ = z.object({
  tipo: z.enum(["numero", "barras", "linha", "sessoes", "pedidos"]),
  medida: z.enum(chaves<Medida>(MEDIDAS)).nullable(),
  por: z.enum(chaves<Agrupamento>(AGRUPAMENTOS)).nullable(),
  escala: z.enum(ESCALAS).nullable(),
  situacao: z.enum(SITUACOES).nullable(),
  comparar: z.boolean().nullable(),
  limite: z.number().int().nullable(),
});
const RespostaZ = z.object({
  acao: z.enum(["usar", "novo", "fora"]),
  usar: z.string().nullable(),
  periodo: z.enum(chaves<Periodo>(PERIODOS)).nullable(),
  evento: z.string().nullable(),
  titulo: z.string().nullable(),
  blocos: z.array(BlocoZ).nullable(),
});
type Resposta = z.infer<typeof RespostaZ>;

export type ResultadoDaIa =
  | { tipo: "usar"; id: string; periodo?: Periodo; evento?: string }
  | { tipo: "novo"; receita: Receita }
  | { tipo: "fora" }
  | { tipo: "erro"; motivo: "desligada" | "ocupada" | "nao_entendi" | "falha" };

const SISTEMA = [
  "Você transforma a pergunta de quem vende ingressos num painel. Nunca responde em texto: escolhe um painel pronto ou monta um novo com o vocabulário abaixo.",
  "Responda só o JSON pedido.",
  "- acao \"usar\": a pergunta é atendida por um painel pronto; ponha o id em usar (e periodo/evento se a pergunta disser).",
  "- acao \"novo\": monte titulo (curto, até 40 letras, sem ponto final), periodo, evento (o id, ou null) e de 1 a 6 blocos.",
  "- acao \"fora\": a pergunta não é sobre vendas, compras, sessões ou público.",
  "Blocos (campos que não se aplicam ficam null):",
  "- numero: medida, comparar (compara com o período anterior).",
  "- barras: medida, por (o agrupamento), limite (quantas barras).",
  "- linha: medida, escala (hora, dia, semana, mes).",
  "- sessoes: as próximas sessões com a ocupação; limite.",
  "- pedidos: a lista das compras; situacao (todas, pago, aguardando, cancelado); limite.",
  `Medidas: ${Object.entries(MEDIDAS).map(([k, v]) => `${k} (${v})`).join(", ")}.`,
  `Agrupamentos: ${Object.entries(AGRUPAMENTOS).map(([k, v]) => `${k} (${v})`).join(", ")}.`,
  `Períodos: ${Object.entries(PERIODOS).map(([k, v]) => `${k} (${v})`).join(", ")}.`,
  "Painéis prontos:",
  ...CATALOGO.map(p => `- ${p.id}: ${p.receita.titulo}${p.precisaEvento ? " (precisa de evento)" : ""}`),
].join("\n");

function interpretar(r: Resposta, idsDosEventos: string[]): ResultadoDaIa | string {
  if (r.acao === "fora") return { tipo: "fora" };
  const evento = r.evento && idsDosEventos.includes(r.evento) ? r.evento : undefined;
  if (r.acao === "usar") {
    const pronto = r.usar ? painelPronto(r.usar) : null;
    if (!pronto) return `O painel "${r.usar}" não existe. Use um id da lista ou monte um novo.`;
    if (pronto.precisaEvento && !evento) return "O painel de evento precisa do id de um evento da lista.";
    return { tipo: "usar", id: pronto.id, ...(r.periodo ? { periodo: r.periodo } : {}), ...(evento ? { evento } : {}) };
  }
  const receita = validarReceita({ titulo: r.titulo, periodo: r.periodo, evento: r.evento, blocos: r.blocos }, idsDosEventos);
  if (!receita) return "Nenhum bloco é válido: cada bloco precisa dos campos do seu tipo (numero, barras e linha precisam de medida; barras precisa de por).";
  return { tipo: "novo", receita };
}

export async function perguntarAoClaude(pergunta: string, eventos: { id: string; titulo: string }[], aberto: Receita | null): Promise<ResultadoDaIa> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const cliente = new Anthropic();
  const contexto = [
    `Eventos da loja: ${eventos.length ? eventos.map(e => `${e.id} = ${e.titulo}`).join("; ") : "nenhum"}.`,
    aberto ? `Painel aberto agora (a pergunta pode ser um ajuste dele): ${JSON.stringify(aberto)}` : "",
    `Pergunta: ${pergunta}`,
  ].filter(Boolean).join("\n");
  const ids = eventos.map(e => e.id);
  const mensagens: Anthropic.MessageParam[] = [{ role: "user", content: contexto }];

  for (const modelo of [MODELO_RAPIDO, MODELO_RESERVA]) {
    try {
      const resposta = await cliente.messages.parse({
        model: modelo,
        max_tokens: 2000,
        system: SISTEMA,
        messages: mensagens,
        output_config: { effort: "low", format: zodOutputFormat(RespostaZ) },
      });
      console.info(`[ticketeria] painel por IA (${modelo}): ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
      const r = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
      const resultado = r ? interpretar(r, ids) : "A resposta não veio no formato pedido.";
      if (typeof resultado !== "string") return resultado;
      // A segunda tentativa vê a primeira e o que estava errado.
      mensagens.push({ role: "assistant", content: JSON.stringify(r ?? {}) }, { role: "user", content: `${resultado} Responda de novo.` });
    } catch (erro) {
      if (erro instanceof Anthropic.RateLimitError) return { tipo: "erro", motivo: "ocupada" };
      if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
      console.error("[ticketeria] painel por IA:", erro instanceof Error ? erro.message : erro);
      return { tipo: "erro", motivo: "falha" };
    }
  }
  return { tipo: "erro", motivo: "nao_entendi" };
}

import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { abrirGasto } from "@/lib/ticketeria/gasto-da-ia";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { daIA, descontoCurto, type ContextoDosCupons, type Entendido } from "@/lib/ticketeria/chat-dos-cupons";

// Quando o leitor local do chat de Cupons (lib/ticketeria/chat-dos-cupons.ts) não entende a frase, ou entende só uma parte, o Claude (Haiku, rápido e
// barato) a traduz nos campos do cupom. Recebe os nomes dos eventos, dos ingressos e os códigos dos cupons, e a data de hoje; nunca compradores nem
// vendas. A resposta é conferida por `daIA`, e nada é gravado aqui: cupom novo vira rascunho para a pessoa conferir. Sem ANTHROPIC_API_KEY, fica desligada.

// A API aceita no máximo 16 campos que podem ser null num esquema (ver assistente-ia.ts). Teste: ticketeria-assistente-ia-esquema.
const CupomZ = z.object({
  acao: z.enum(["criar", "mudar", "abrir", "recorte", "fora"]),
  cupom: z.string().nullable(),
  codigo: z.string().nullable(),
  para_quem: z.string().nullable(),
  percentual: z.number().int().nullable(),
  reais: z.number().nullable(),
  evento: z.string().nullable(),
  ingresso: z.string().nullable(),
  todos_os_ingressos: z.boolean(),
  limite: z.number().int().nullable(),
  sem_limite: z.boolean(),
  ate: z.string().nullable(),
  sem_prazo: z.boolean(),
  situacao: z.enum(["ativo", "esgotado", "vencido", "desativado"]).nullable(),
  ligar: z.enum(["ativar", "desativar", "nada"]),
  nao_da: z.string().nullable(),
});

const SISTEMA = [
  "Você traduz o pedido de um produtor de eventos sobre cupons de desconto nos campos abaixo. Responda só o JSON pedido. O que a frase não diz fica null (ou false, ou \"nada\"). Não invente.",
  "- acao: criar (um cupom novo, ou corrigir o rascunho aberto); mudar (um cupom que já existe, ou o cupom aberto); abrir (ver um cupom); recorte (ver uma parte da lista); fora (qualquer outra coisa).",
  "- cupom: o id do cupom da lista que a frase cita.",
  "- codigo: só se a pessoa disse o código. para_quem: para quem é o cupom, numa palavra no singular (\"a galera da faculdade\" = \"faculdade\").",
  "- percentual: 1 a 100 (\"metade\" = 50, \"de graça\" = 100); reais: o desconto em reais por ingresso. Só um dos dois.",
  "- evento e ingresso: os ids da lista. todos_os_ingressos: true só se a frase diz que vale para todos.",
  "- Conta sobre o que o cupom já tem (\"dobra o limite\", \"mais uma semana\"): faça a conta com os dados da lista e devolva o valor final.",
  "- limite: quantas vezes o cupom pode ser usado no total; sem_limite: true se a frase tira o limite.",
  "- ate: o último dia, AAAA-MM-DD, a partir de hoje; sem_prazo: true se a frase tira o prazo.",
  "- situacao: só no recorte. ligar: ativar ou desativar um cupom que existe.",
  "- nao_da: o que a frase pede e nenhum campo acima faz, copiado da frase, sem explicar (\"compras acima de 3 ingressos\"). O cupom não faz: vários cupons de uma vez, quantidade mínima de ingressos, limite por pessoa, só uma sessão ou um dia, somar com outro cupom, começar numa data futura, mudar o código ou o evento de um cupom que já existe. Data que você não sabe (\"até a estreia\") também vai aqui.",
].join("\n");

export type ResultadoDosCupons = { tipo: "ok"; entendido: Entendido } | { tipo: "fora" } | { tipo: "erro"; motivo: "desligada" | "ocupada" | "falha" | "teto" };

export async function entenderCuponsComClaude(organizacao: string, frase: string, ctx: ContextoDosCupons): Promise<ResultadoDosCupons> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${ctx.hoje}T12:00:00Z`));
  const evento = (id: string | null) => ctx.eventos.find(e => e.id === id)?.titulo ?? "sem evento";
  const aberto = ctx.cupons.find(c => c.id === ctx.foco);
  const r = ctx.rascunho;
  const contexto = [
    `Hoje: ${ctx.hoje} (${semana}).`,
    `Eventos: ${ctx.eventos.slice(0, 80).map(e => `${e.id} = ${e.titulo}`).join("; ") || "nenhum"}.`,
    `Ingressos: ${ctx.ingressos.slice(0, 200).map(i => `${i.id} = ${i.nome} (${evento(i.evento)})`).join("; ") || "nenhum"}.`,
    `Cupons: ${ctx.cupons.slice(0, 120).map(c => `${c.id} = ${c.codigo} (${evento(c.evento)}, ${descontoCurto(c)}, ${c.limite === null ? "sem limite" : `${c.limite} usos`}, ${c.ate ? `até ${c.ate}` : "sem prazo"}${c.ativo ? "" : ", desativado"})`).join("; ") || "nenhum"}.`,
    ...(r ? [`Rascunho aberto: ${r.desconto ? descontoCurto(r.desconto) : "sem desconto"}, ${evento(r.evento)}, ${r.limite ?? "sem limite"} usos, ${r.ate ? `até ${r.ate}` : "sem prazo"}.`] : []),
    ...(aberto ? [`Cupom aberto: ${aberto.id} = ${aberto.codigo}.`] : []),
    `Pedido: ${frase}`,
  ].join("\n");
  const gasto = await abrirGasto(organizacao, "leitura");
  if (typeof gasto === "string") return { tipo: "erro", motivo: gasto };
  try {
    const resposta = await new Anthropic().messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 1500,
      system: SISTEMA,
      messages: [{ role: "user", content: contexto }],
      output_config: { effort: "low", format: zodOutputFormat(CupomZ) },
    });
    gasto.somar(resposta.model, resposta.usage);
    console.info(`[ticketeria] chat de cupons por IA: ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
    const lido = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
    const entendido = lido ? daIA(lido, ctx) : null;
    return entendido ? { tipo: "ok", entendido } : { tipo: "fora" };
  } catch (erro) {
    gasto.falhou(erro);
    if (erro instanceof Anthropic.RateLimitError) return { tipo: "erro", motivo: "ocupada" };
    if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
    console.error("[ticketeria] chat de cupons por IA:", erro instanceof Error ? erro.message : erro);
    return { tipo: "erro", motivo: "falha" };
  } finally {
    await gasto.fechar();
  }
}

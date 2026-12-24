import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { abrirGasto } from "@/lib/ticketeria/gasto-da-ia";
import { PECAS_DA_TELA_PROPRIA, receitaSimples } from "@/lib/ticketeria/montagem";
import { AGRUPAMENTOS, MEDIDAS, PERIODOS, type Agrupamento, type Medida, type Periodo } from "@/lib/ticketeria/paineis";
import { conferirProposta, rotularPropostas, type Proposta } from "@/lib/ticketeria/telas-proprias";

// A tela pedida em palavras que os modelos prontos não alcançam (“para ver quem volta sempre e quanto gasta”): o Claude (Haiku) propõe três jeitos de montá-la, só com
// as peças e as medidas que existem. Recebe a frase; nunca números nem pessoas da casa. O que ele devolve passa pela mesma conferência dos painéis.

const ItemZ = z.object({ bloco: z.string(), titulo: z.string(), medida: z.string(), por: z.string(), periodo: z.string() });
const PropostasZ = z.object({ propostas: z.array(z.object({ nome: z.string(), itens: z.array(ItemZ) })), nao_da: z.string() });

const lista = (o: Record<string, string>) => Object.entries(o).map(([id, nome]) => `${id} (${nome})`).join(", ");
const SISTEMA = [
  "Um produtor de eventos quer uma tela só dele num sistema de ingressos. Proponha três jeitos diferentes de montá-la: o mais fiel ao pedido primeiro, um mais enxuto e um mais completo. Responda só o JSON pedido.",
  "Cada item é um BLOCO pronto ou um GRÁFICO.",
  `- Bloco pronto: bloco com o id e os outros campos "". Ids: ${PECAS_DA_TELA_PROPRIA.map(p => `${p.id} (${p.mostra})`).join("; ")}.`,
  `- Gráfico: bloco "", medida, por (como separar; "" = só o número), periodo e um título curto em português, sem ponto. Medidas: ${lista(MEDIDAS)}. Separar por: ${lista(AGRUPAMENTOS)}. Períodos: ${lista(PERIODOS)}.`,
  "- De 2 a 6 itens por proposta, sem repetir. Não invente medida nem bloco: use só os ids das listas.",
  "- nome: até 4 palavras, para o menu, com a palavra do pedido; se a frase dá um nome, use esse. As três levam o mesmo nome quando a frase dá um.",
  "- nao_da: a parte do pedido que nenhum bloco nem gráfico mostra, copiada da frase, sem explicar; \"\" se nada. Se nada do pedido dá, propostas vem vazia.",
].join("\n");

export type ResultadoDasPropostas = { tipo: "propostas"; propostas: Proposta[]; nao_da: string } | { tipo: "erro"; motivo: "desligada" | "falha" | "teto" };

/** Um item da IA, conferido: a peça, a receita, ou null se não existe. */
export function lerItemDaIA(i: z.infer<typeof ItemZ>) {
  if (i.bloco.trim()) return i.bloco.trim();
  if (!Object.hasOwn(MEDIDAS, i.medida) || (i.por && !Object.hasOwn(AGRUPAMENTOS, i.por))) return null;
  const titulo = i.titulo.trim().replace(/\.$/, "").slice(0, 60) || "Gráfico";
  return receitaSimples({ titulo, medida: i.medida as Medida, por: (i.por || null) as Agrupamento | null, periodo: (Object.hasOwn(PERIODOS, i.periodo) ? i.periodo : "30d") as Periodo, numero: !i.por });
}

export async function proporTelas(organizacao: string, frase: string): Promise<ResultadoDasPropostas> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const gasto = await abrirGasto(organizacao, "leitura");
  if (typeof gasto === "string") return { tipo: "erro", motivo: gasto };
  try {
    const r = await new Anthropic().messages.parse({
      model: "claude-haiku-5-5", max_tokens: 3000, system: SISTEMA, messages: [{ role: "user", content: `Pedido: ${frase}` }],
      output_config: { effort: "low", format: zodOutputFormat(PropostasZ) },
    });
    gasto.somar(r.model, r.usage);
    console.info(`[ticketeria] tela nova por IA: ${r.usage.input_tokens} + ${r.usage.output_tokens} tokens`);
    const lido = r.stop_reason === "refusal" ? null : r.parsed_output;
    const propostas = (lido?.propostas ?? []).slice(0, 3).map((p, n) => conferirProposta({ nome: p.nome, itens: p.itens.slice(0, 8).map(lerItemDaIA) }, n)).filter((p): p is Proposta => p !== null);
    return { tipo: "propostas", propostas: rotularPropostas(propostas), nao_da: (lido?.nao_da ?? "").trim().slice(0, 160) };
  } catch (erro) {
    gasto.falhou(erro);
    if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
    console.error("[ticketeria] tela nova por IA:", erro instanceof Error ? erro.message : erro);
    return { tipo: "erro", motivo: "falha" };
  } finally { await gasto.fechar(); }
}

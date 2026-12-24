import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { abrirGasto } from "@/lib/ticketeria/gasto-da-ia";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { daIADosPedidos, recorteEmTexto, type ContextoDosPedidos, type EntendidoNosPedidos } from "@/lib/ticketeria/chat-dos-pedidos";
import { TELA_DE_PEDIDOS, idDoItem, nomeDoDado, type Montagem } from "@/lib/ticketeria/montagem";

/** A peça com o que ela mostra e os outros nomes que as pessoas usam: só com “o resumo”, “os totais lá de cima” iam para o gráfico errado. */
function descricaoDaPeca(id: string): string {
  const p = TELA_DE_PEDIDOS.pecas.find(x => x.id === id);
  return p ? `${p.nome} (${p.mostra}; também: ${p.chamam.slice(0, 5).join(", ")})` : id;
}

// Quando o leitor local do chat de Pedidos (lib/ticketeria/chat-dos-pedidos.ts) não entende a frase, o Claude (Haiku) a traduz num recorte da lista ou numa ação
// sobre uma compra. Recebe a frase, os nomes dos eventos e as sessões; NUNCA a lista de compradores nem os valores (um nome só vai se a própria pessoa o
// escreveu na frase). Nada é executado aqui: reenviar e reembolsar sempre passam pela confirmação na tela. Sem ANTHROPIC_API_KEY, fica desligada.

const PedidoZ = z.object({
  acao: z.enum(["abrir", "reenviar", "reembolsar", "recorte", "montar", "fora"]),
  busca: z.string().nullable(),
  evento: z.string().nullable(),
  sessao: z.string().nullable(),
  situacao: z.enum(["todas", "pagas", "aguardando", "canceladas"]),
  de: z.string().nullable(),
  ate: z.string().nullable(),
  nao_da: z.string().nullable(),
  ordem: z.array(z.string()),
  trazer: z.string(),
});

const SISTEMA = [
  "Você traduz o pedido de um produtor de eventos sobre as compras de ingressos dele nos campos abaixo. Responda só o JSON pedido. O que a frase não diz fica null (situacao fica \"todas\"). Não invente.",
  "- acao: abrir (ver UMA compra); reenviar (mandar de novo o e-mail com os ingressos de UMA compra); reembolsar (devolver o dinheiro de UMA compra); recorte (ver uma parte da lista, ou saber quanto vendeu num período); montar (mudar a TELA: tirar, pôr de volta ou mudar a ordem dos blocos, ou trazer um gráfico ou número novo para ela); fora (qualquer outra coisa, inclusive pedidos sobre todas as compras de uma vez).",
  "- busca: o nome, o e-mail ou o código de quem comprou, como está na frase.",
  "- evento e sessao: os ids da lista.",
  "- situacao: pagas, aguardando (ainda não pagou), canceladas (também as reembolsadas). \"Quanto vendi\" = pagas.",
  "- de e ate: os dias da compra, AAAA-MM-DD, sempre no passado ou hoje. Para um dia só, os dois iguais.",
  "- nao_da: o que a frase pede da compra e nenhum campo faz, copiado da frase, sem explicar (devolver só uma parte, trocar o e-mail, trocar a sessão ou o lugar), ou da tela (mudar cor, tamanho ou letra).",
  "- ordem (só em montar): os ids dos blocos que ficam na tela, na ordem final, de cima para baixo; o que a pessoa não citou continua onde estava. Lista vazia se a ordem não muda.",
  "- trazer (só em montar): o dado que ela quer ver e ainda não está na tela, como uma pergunta curta (\"vendas por canal nos últimos 30 dias\"); texto vazio se nenhum. Nos outros casos, ordem = [] e trazer = \"\".",
].join("\n");

export type ResultadoDosPedidos = { tipo: "ok"; entendido: EntendidoNosPedidos } | { tipo: "montar"; ordem: string[]; trazer: string; nao_da: string } | { tipo: "fora" } | { tipo: "erro"; motivo: "desligada" | "falha" | "teto" };

export async function entenderPedidosComClaude(organizacao: string, frase: string, ctx: ContextoDosPedidos, montagem: Montagem): Promise<ResultadoDosPedidos> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${ctx.hoje}T12:00:00Z`));
  const titulo = (id: string) => ctx.eventos.find(e => e.id === id)?.titulo ?? "evento";
  const contexto = [
    `Hoje: ${ctx.hoje} (${semana}).`,
    `Eventos: ${ctx.eventos.slice(0, 80).map(e => `${e.id} = ${e.titulo}`).join("; ") || "nenhum"}.`,
    `Sessões: ${ctx.sessoes.slice(0, 80).map(s => `${s.id} = ${titulo(s.evento)}, ${s.dia} ${s.hora}`).join("; ") || "nenhuma"}.`,
    `Na tela: ${recorteEmTexto({ ...ctx.recorte, busca: null }, ctx) ?? "todas as compras"}.${ctx.aberta ? " Há uma compra aberta: sem dizer de quem, a ação é nela." : ""}`,
    `Blocos da tela, de cima para baixo: ${montagem.map(i => `${idDoItem(i)} = ${"dado" in i ? `gráfico “${nomeDoDado(i.dado)}”` : descricaoDaPeca(i.peca)}`).join("; ")}. Fora da tela: ${TELA_DE_PEDIDOS.pecas.filter(p => !montagem.some(i => idDoItem(i) === p.id)).map(p => `${p.id} = ${descricaoDaPeca(p.id)}`).join("; ") || "nenhum"}.`,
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
      output_config: { effort: "low", format: zodOutputFormat(PedidoZ) },
    });
    gasto.somar(resposta.model, resposta.usage);
    console.info(`[ticketeria] chat de pedidos por IA: ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
    const lido = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
    if (lido?.acao === "montar") return lido.ordem.length || lido.trazer.trim() || lido.nao_da?.trim() ? { tipo: "montar", ordem: lido.ordem.slice(0, 40), trazer: lido.trazer.trim().slice(0, 200), nao_da: lido.nao_da?.trim().slice(0, 160) ?? "" } : { tipo: "fora" };
    const entendido = lido ? daIADosPedidos(lido, ctx) : null;
    return entendido ? { tipo: "ok", entendido } : { tipo: "fora" };
  } catch (erro) {
    gasto.falhou(erro);
    if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
    console.error("[ticketeria] chat de pedidos por IA:", erro instanceof Error ? erro.message : erro);
    return { tipo: "erro", motivo: "falha" };
  } finally {
    await gasto.fechar();
  }
}

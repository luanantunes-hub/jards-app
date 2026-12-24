import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { COMANDOS, formasDe } from "@/lib/ticketeria/chat-de-tela";
import { abrirGasto } from "@/lib/ticketeria/gasto-da-ia";
import { idDoItem, nomeDoDado, telaPorId, type Montagem } from "@/lib/ticketeria/montagem";

// Quando o leitor local de uma tela não entende a frase, o Claude (Haiku) a reescreve numa das formas que a tela conhece (lib/ticketeria/chat-de-tela.ts) ou diz como
// remontar os blocos. Recebe a frase, os nomes de eventos e sessões e os blocos; NUNCA listas de pessoas, e-mails ou dados de conta. Nada é feito aqui: a forma volta ao
// leitor da tela, com as mesmas perguntas e confirmações. Sem ANTHROPIC_API_KEY, fica desligada.

const PedidoZ = z.object({ acao: z.enum(["comando", "montar", "fora"]), comando: z.string(), nao_da: z.string(), ordem: z.array(z.string()), trazer: z.string() });

/** O que são os nomes que a tela manda, quando não são eventos. */
const NOMES: Record<string, string> = { integracoes: "Endereços cadastrados", site: "Páginas do site e blocos da página aberta", menu: "Páginas do sistema", conteudos: "Cadastros da casa, os campos do que está aberto, os itens dele e os eventos da casa" };
const sistema = (tela: string) => {
  const c = COMANDOS[tela], monta = telaPorId(tela) !== null;
  return [
    `Você lê o pedido de um produtor de eventos numa tela de um sistema de ingressos e o reescreve numa das formas que a tela entende. ${c.sobre} Responda só o JSON pedido. Não invente nada que a frase não diga.`,
    "Formas (as palavras em maiúsculas são o que você preenche com o que está na frase; o resto fica igual):",
    ...formasDe(tela).map(f => `- ${f.forma} (${f.quando})`),
    `- acao: comando (uma das formas acima); ${monta ? "montar (mudar a TELA: tirar, pôr ou trocar a ordem dos blocos, ou trazer um gráfico ou número novo); " : ""}fora (qualquer outra coisa, inclusive perguntas de opinião, de explicação ou de números que nenhuma forma responde).`,
    "- Quem conta um fato quer que a tela cuide dele: se o fato pede uma das formas, é comando.",
    `- comando: a forma preenchida, uma só${tela === "sala" ? "; a sala com várias partes junta as formas com ponto e vírgula, cada uma com o nome do setor (Plateia, Balcão, Mesas, Camarotes, Pista, se a frase não diz outro)" : ""}. Copie nomes, e-mails e datas como estão na frase; para evento e sessão, use o nome da lista. Se faltar um dado, escreva sem ele: a tela pergunta. "" nos outros casos.`,
    `- nao_da: a parte da frase que a tela não faz, copiada dela, sem explicar. \"\" se nada. A tela não faz: ${c.naoFaz}. Se a frase só pede isso, acao é fora e nao_da diz o quê.`,
    monta ? "- ordem (só em montar): os ids dos blocos que ficam, na ordem final; o que a pessoa não citou continua onde estava. trazer (só em montar): o dado novo que ela quer ver, como uma pergunta curta. Nos outros casos, [] e \"\"." : "- ordem e trazer: sempre [] e \"\".",
  ].join("\n");
};

export type PedidoDaTela = { tela: string; frase: string; hoje: string; nomes: readonly string[]; montagem: Montagem | null };
export type ResultadoDaTela = { tipo: "comando"; comando: string; nao_da: string } | { tipo: "montar"; ordem: string[]; trazer: string; nao_da: string } | { tipo: "fora"; nao_da: string } | { tipo: "erro"; motivo: "desligada" | "falha" | "teto" };

export async function entenderTelaComClaude(organizacao: string, p: PedidoDaTela): Promise<ResultadoDaTela> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${p.hoje}T12:00:00Z`));
  const tela = telaPorId(p.tela), montagem = p.montagem;
  const peca = (id: string) => { const x = tela?.pecas.find(y => y.id === id); return x ? `${x.nome} (${x.mostra})` : id; };
  const contexto = [
    `Hoje: ${p.hoje} (${semana}).`,
    p.nomes.length ? `${NOMES[p.tela] ?? "Eventos e sessões na tela"}: ${p.nomes.join("; ")}.` : "",
    tela && montagem ? `Blocos da tela, de cima para baixo: ${montagem.map(i => `${idDoItem(i)} = ${"dado" in i ? `gráfico “${nomeDoDado(i.dado)}”` : peca(i.peca)}`).join("; ")}. Fora da tela: ${tela.pecas.filter(x => !montagem.some(i => idDoItem(i) === x.id)).map(x => `${x.id} = ${peca(x.id)}`).join("; ") || "nenhum"}.` : "",
    `Pedido: ${p.frase}`,
  ].filter(Boolean).join("\n");
  const gasto = await abrirGasto(organizacao, "leitura");
  if (typeof gasto === "string") return { tipo: "erro", motivo: gasto };
  try {
    const resposta = await new Anthropic().messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 1500,
      system: sistema(p.tela),
      messages: [{ role: "user", content: contexto }],
      output_config: { effort: "low", format: zodOutputFormat(PedidoZ) },
    });
    gasto.somar(resposta.model, resposta.usage);
    console.info(`[ticketeria] chat de ${p.tela} por IA: ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
    const lido = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
    if (!lido) return { tipo: "fora", nao_da: "" };
    const nao_da = lido.nao_da.trim().slice(0, 160), comando = lido.comando.trim().slice(0, 600);
    if (lido.acao === "montar" && tela && (lido.ordem.length || lido.trazer.trim() || nao_da)) return { tipo: "montar", ordem: lido.ordem.slice(0, 40), trazer: lido.trazer.trim().slice(0, 200), nao_da };
    return lido.acao === "comando" && comando ? { tipo: "comando", comando, nao_da } : { tipo: "fora", nao_da };
  } catch (erro) {
    gasto.falhou(erro);
    if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
    console.error(`[ticketeria] chat de ${p.tela} por IA:`, erro instanceof Error ? erro.message : erro);
    return { tipo: "erro", motivo: "falha" };
  } finally {
    await gasto.fechar();
  }
}

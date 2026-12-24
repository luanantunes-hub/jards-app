import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import type { EventoDoPublico, LidoPelaIA, SessaoDoEnvio } from "@/lib/ticketeria/chat-do-publico";
import { MAX_ASSUNTO, MAX_MENSAGEM, type CanalDoEnvio } from "@/lib/ticketeria/envios";
import { abrirGasto } from "@/lib/ticketeria/gasto-da-ia";
import { TELA_DO_PUBLICO, idDoItem, nomeDoDado, type Montagem } from "@/lib/ticketeria/montagem";

// Quando o leitor local do chat do Público (lib/ticketeria/chat-do-publico.ts) não entende a frase, ou quando ela diz o que a mensagem deve contar, o Claude (Haiku) a
// traduz nos campos do envio e escreve o assunto e o texto. Recebe a frase, os nomes dos eventos, as sessões à venda e o rascunho aberto; NUNCA a lista de contatos, e-mails
// ou números. Nada é executado aqui: enviar passa pelo plano com o número de pessoas, e apagar, pela pergunta. Sem ANTHROPIC_API_KEY, fica desligada.

const PedidoZ = z.object({
  acao: z.enum(["envio", "importar", "contatos", "apagar", "limite", "email", "montar", "fora"]),
  canal: z.enum(["email", "whatsapp"]).nullable(),
  todos: z.boolean(),
  evento: z.string().nullable(),
  sem_evento: z.string().nullable(),
  sessao: z.string().nullable(),
  assunto: z.string(),
  mensagem: z.string(),
  filtro: z.enum(["todos", "aceitaram", "compraram", "espera", "importados"]).nullable(),
  busca: z.string(),
  limite: z.number().nullable(),
  nao_da: z.string(),
  ordem: z.array(z.string()),
  trazer: z.string(),
});

const SISTEMA = [
  "Você lê o pedido de um produtor de eventos na tela Público (os contatos dele e as mensagens de divulgação) e devolve os campos abaixo. Responda só o JSON pedido. O que a frase não diz fica null, \"\" ou false. Não invente.",
  "- acao: envio (preparar ou corrigir uma mensagem de divulgação, inclusive o texto dela); importar (trazer uma planilha de contatos); contatos (ver uma parte da lista ou achar alguém); apagar (apagar os dados de UMA pessoa, a pedido dela); limite (quantos e-mails por semana cada pessoa recebe no máximo); email (domínio, assinatura ou configuração do e-mail da casa); montar (mudar a TELA: tirar, pôr ou trocar a ordem dos blocos, ou trazer um gráfico ou número novo); fora (qualquer outra coisa, inclusive perguntas).",
  "  Com um rascunho aberto, a frase que diz, acrescenta, tira ou corrige uma informação (\"diz que tem bar\", \"tira a data\", \"esqueci de falar da meia-entrada\") é envio: reescreva a mensagem atual com isso, mantendo o resto.",
  "- canal: email ou whatsapp, só se a frase disser.",
  "- todos: true se é para todos que aceitaram novidades. evento: o id do evento que as pessoas JÁ compraram (\"quem foi a Hamlet\"). sem_evento: só quando a frase pede para deixar de fora quem já comprou outro evento (\"e não comprou Macbeth\"); o evento que a mensagem divulga não é sem_evento.",
  "- sessao: o id da sessão que a mensagem quer VENDER (\"sobre Macbeth\", \"abrimos lote novo de Macbeth\"); com mais de uma, a primeira. Não confunda com o evento que as pessoas já compraram.",
  "- assunto e mensagem (só em envio): escreva os dois quando a frase disser o que contar, pedir o texto, ou pedir para mudar o texto que está no rascunho; quando ela só troca canal, grupo ou sessão, deixe os dois vazios. Se só um muda, preencha só ele.",
  "  Como escrever: português do Brasil, simples e direto, de quem faz o evento para quem já foi. Assunto com até 60 letras, sem maiúsculas gritadas. Mensagem com 2 a 4 frases em parágrafos curtos, começando com \"Oi, {nome}!\" ({nome} vira o nome da pessoa). Frases inteiras, sem frases picotadas nem slogans.",
  "  Use só o que está na frase e nos dados abaixo. Nunca invente preço, desconto, elenco, sinopse, prazo nem quantidade de lugares; não diga que restam poucos lugares se a frase não disser. Não ponha link nem \"clique aqui\": o botão de comprar entra sozinho depois do texto. No WhatsApp, até 3 frases.",
  "- filtro e busca (contatos): a parte da lista, ou o nome ou e-mail procurado, como está na frase. Em apagar, busca é de quem.",
  "- limite: o número.",
  "- nao_da: o que a frase pede e nenhum campo faz, copiado dela, sem explicar (marcar dia e hora para enviar, anexar arquivo ou imagem, repetir toda semana, mandar por outro canal). \"\" se nada.",
  "- ordem (só em montar): os ids dos blocos que ficam na tela, na ordem final; o que a pessoa não citou continua onde estava. trazer (só em montar): o dado novo que ela quer ver, como uma pergunta curta. Nos outros casos, [] e \"\".",
].join("\n");

export type PedidoDoPublico = { frase: string; hoje: string; eventos: readonly EventoDoPublico[]; sessoes: readonly SessaoDoEnvio[]; montagem: Montagem; rascunho: { canal: CanalDoEnvio; assunto: string; mensagem: string; sessao: string; quem: string } | null; /** O jeito de falar da casa, em instrução: vale para o assunto e a mensagem. */ casa?: string };
export type ResultadoDoPublico = { tipo: "ok"; lido: LidoPelaIA } | { tipo: "montar"; ordem: string[]; trazer: string; nao_da: string } | { tipo: "fora" } | { tipo: "erro"; motivo: "desligada" | "falha" | "teto" };

export async function entenderPublicoComClaude(organizacao: string, p: PedidoDoPublico): Promise<ResultadoDoPublico> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${p.hoje}T12:00:00Z`));
  const peca = (id: string) => { const x = TELA_DO_PUBLICO.pecas.find(y => y.id === id); return x ? `${x.nome} (${x.mostra}; também: ${x.chamam.slice(0, 4).join(", ")})` : id; };
  const contexto = [
    `Hoje: ${p.hoje} (${semana}).`,
    `Eventos da casa: ${p.eventos.slice(0, 80).map(e => `${e.id} = ${e.titulo}`).join("; ") || "nenhum"}.`,
    `Sessões à venda: ${p.sessoes.slice(0, 60).map(s => `${s.id} = ${s.evento}, ${s.quando}`).join("; ") || "nenhuma"}.`,
    p.rascunho ? `Rascunho aberto: ${p.rascunho.canal === "whatsapp" ? "WhatsApp" : "e-mail"} para ${p.rascunho.quem || "ninguém ainda"}, sessão ${p.rascunho.sessao || "nenhuma"}.\nAssunto atual: ${p.rascunho.assunto.slice(0, MAX_ASSUNTO) || "(vazio)"}\nMensagem atual: ${p.rascunho.mensagem.slice(0, 2000) || "(vazia)"}` : "Nenhum rascunho aberto.",
    `Blocos da tela, de cima para baixo: ${p.montagem.map(i => `${idDoItem(i)} = ${"dado" in i ? `gráfico “${nomeDoDado(i.dado)}”` : peca(i.peca)}`).join("; ")}. Fora da tela: ${TELA_DO_PUBLICO.pecas.filter(x => !p.montagem.some(i => idDoItem(i) === x.id)).map(x => `${x.id} = ${peca(x.id)}`).join("; ") || "nenhum"}.`,
    `Pedido: ${p.frase}`,
  ].join("\n");
  const gasto = await abrirGasto(organizacao, "leitura");
  if (typeof gasto === "string") return { tipo: "erro", motivo: gasto };
  try {
    const resposta = await new Anthropic().messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 2500,
      system: p.casa ? `${SISTEMA}\n\nSó para o assunto e a mensagem. ${p.casa}` : SISTEMA,
      messages: [{ role: "user", content: contexto }],
      output_config: { effort: "low", format: zodOutputFormat(PedidoZ) },
    });
    gasto.somar(resposta.model, resposta.usage);
    console.info(`[ticketeria] chat do público por IA: ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
    const lido = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
    if (!lido || lido.acao === "fora") return { tipo: "fora" };
    if (lido.acao === "montar") return lido.ordem.length || lido.trazer.trim() || lido.nao_da.trim() ? { tipo: "montar", ordem: lido.ordem.slice(0, 40), trazer: lido.trazer.trim().slice(0, 200), nao_da: lido.nao_da.trim().slice(0, 160) } : { tipo: "fora" };
    return { tipo: "ok", lido: { ...lido, assunto: lido.assunto.slice(0, MAX_ASSUNTO), mensagem: lido.mensagem.slice(0, MAX_MENSAGEM) } };
  } catch (erro) {
    gasto.falhou(erro);
    if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
    console.error("[ticketeria] chat do público por IA:", erro instanceof Error ? erro.message : erro);
    return { tipo: "erro", motivo: "falha" };
  } finally {
    await gasto.fechar();
  }
}

import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { abrirGasto } from "@/lib/ticketeria/gasto-da-ia";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { MAX_BLOCOS_DA_COMPRA, TIPOS_DA_COMPRA, lerPaginaDeCompra, type BlocoDaCompra } from "@/lib/ticketeria/pagina-de-compra";

// A IA da página de compra: recebe a página como está, o que se sabe do evento e o pedido; devolve a página INTEIRA de novo (o resto
// igual) e uma frase curta do que mudou. Haiku primeiro; se a resposta não vira página válida, uma segunda tentativa com o Sonnet.
// O que ela devolve passa por lerPaginaDeCompra (endereço https, vídeo só YouTube/Vimeo, um bloco de ingressos), nunca vai cru.

const BlocoZ = z.object({
  tipo: z.enum(TIPOS_DA_COMPRA),
  titulo: z.string().nullable(),
  texto: z.string().nullable(),
  url: z.string().nullable(),
  alt: z.string().nullable(),
  endereco: z.string().nullable(),
  itens: z.array(z.object({ pergunta: z.string(), resposta: z.string() })).nullable(),
});
const RespostaZ = z.object({
  acao: z.enum(["pagina", "fora"]),
  blocos: z.array(BlocoZ),
  resposta: z.string(),
});

const SISTEMA = `Você monta a página de compra de ingressos de um evento, em blocos. O comprador vê, de cima para baixo: o cabeçalho do evento (título, data, local, classificação e descrição, sempre ali, fora dos blocos) e depois os blocos, na ordem da lista.

Tipos de bloco e campos usados (o resto vai null):
- ingressos: onde entra a lista de ingressos para escolher. Sempre exatamente um.
- aviso: texto (uma ou duas frases curtas, em destaque).
- texto: titulo (pode ser vazio) e texto (um parágrafo).
- imagem: url (https) e alt (o que a foto mostra).
- video: url (endereço do YouTube ou do Vimeo).
- mapa: endereco (rua, número, cidade).
- faq: titulo e itens (pergunta e resposta).

Regras:
- Devolva a página INTEIRA (todos os blocos, na ordem final), mudando só o que o pedido pede. No máximo ${MAX_BLOCOS_DA_COMPRA} blocos.
- Nunca invente fato do evento: horário de abertura, estacionamento, política de entrada, preço, elenco. Use só o que está no pedido e nos dados do evento. Foto e vídeo só com endereço que a pessoa deu ou a imagem do evento.
- Pode escrever sem perguntar o que é regra para todos: meia-entrada vale para estudantes, pessoas com deficiência e acompanhante, jovens de baixa renda e pessoas com 60 anos ou mais, com documento na entrada; o ingresso chega por e-mail e é apresentado no celular.
- "Montar a página" sem mais detalhes: ingressos logo depois do cabeçalho; mapa do local se há endereço; perguntas frequentes curtas só com as regras gerais acima.
- Português do Brasil, claro e direto. Títulos sem ponto final. Nada de slogan ou exclamação.
- resposta: uma frase curta do que mudou (ex.: "Pus o aviso acima dos ingressos"). Sem ponto final.
- Perguntas frequentes com perguntas que o comprador faria, como "Quem tem direito à meia-entrada?" e "Como recebo o ingresso?".
- Pedido que não é sobre o que a página MOSTRA (criar ou mudar sessão, data, horário, preço, ingresso, lote, cupom, publicar, cancelar): acao "fora", blocos vazios. Isso se resolve em outro lugar, nunca vira texto na página.`;

export type EventoDaPagina = { titulo: string; descricao: string | null; classificacao: string | null; imagem: string | null; enderecos: string[] };
export type ResultadoDaPaginaIA =
  | { tipo: "ok"; blocos: BlocoDaCompra[]; resposta: string }
  | { tipo: "fora" }
  | { tipo: "erro"; motivo: "desligada" | "ocupada" | "falha" | "teto" };

function paraJson(blocos: readonly BlocoDaCompra[]) {
  return blocos.map(b => (b.tipo === "video" ? { tipo: "video", url: b.provedor === "youtube" ? `https://www.youtube.com/watch?v=${b.id}` : `https://vimeo.com/${b.id}` } : b));
}

function limpar(bloco: z.infer<typeof BlocoZ>): Record<string, unknown> {
  const saida: Record<string, unknown> = { tipo: bloco.tipo };
  for (const [chave, valor] of Object.entries(bloco)) if (valor !== null && chave !== "tipo") saida[chave] = valor;
  return saida;
}

export async function ajustarPaginaComClaude(organizacao: string, frase: string, atual: readonly BlocoDaCompra[], evento: EventoDaPagina): Promise<ResultadoDaPaginaIA> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const contexto = [
    `Evento: ${evento.titulo}.`,
    evento.classificacao ? `Classificação: ${evento.classificacao}.` : "",
    evento.descricao ? `Descrição: ${evento.descricao.slice(0, 1200)}` : "",
    evento.imagem ? `Imagem do evento: ${evento.imagem}` : "",
    evento.enderecos.length ? `Endereço do local: ${evento.enderecos.join(" | ")}` : "Endereço do local: não cadastrado.",
    `Página agora: ${JSON.stringify(paraJson(atual))}`,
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
          max_tokens: 2500,
          system: SISTEMA,
          messages: [{ role: "user", content: erroAnterior ? `${contexto}\n\nA tentativa anterior não serviu: ${erroAnterior}` : contexto }],
          output_config: { effort: "low", format: zodOutputFormat(RespostaZ) },
        });
        gasto.somar(r.model, r.usage);
        console.info(`[ticketeria] página de compra por IA (${model}): ${r.usage.input_tokens} + ${r.usage.output_tokens} tokens`);
        const saida = r.stop_reason === "refusal" ? null : r.parsed_output;
        if (!saida) { erroAnterior = "resposta vazia"; continue; }
        if (saida.acao === "fora") return { tipo: "fora" };
        const crus = saida.blocos.map(limpar);
        const blocos = lerPaginaDeCompra(crus);
        const perdidos = crus.length - blocos.length + (crus.some(b => b.tipo === "ingressos") ? 0 : 1);
        if (perdidos > 0 && model === "claude-haiku-5-5") { erroAnterior = `${perdidos} bloco(s) inválido(s) (endereço não https, vídeo fora do YouTube/Vimeo ou campo vazio)`; continue; }
        return { tipo: "ok", blocos, resposta: saida.resposta.trim().replace(/\.$/, "") || "Página ajustada" };
      } catch (erro) {
        gasto.falhou(erro);
        if (erro instanceof Anthropic.RateLimitError) return { tipo: "erro", motivo: "ocupada" };
        if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
        console.error("[ticketeria] página de compra por IA:", erro instanceof Error ? erro.message : erro);
        erroAnterior = "falha";
      }
    }
  } finally {
    await gasto.fechar();
  }
  return { tipo: "erro", motivo: "falha" };
}

import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { abrirGasto } from "@/lib/ticketeria/gasto-da-ia";
import { CartazZ, SISTEMA_DO_CARTAZ, type CartazDaIA } from "@/lib/ticketeria/cartaz-formato";

// "Mostrar" (Luan, 24/12/2026): a pessoa manda o cartaz, e o evento aparece preenchido para conferir. Uma leitura do Claude Sonnet, com até 4 páginas: medido em
// 24/12/2026 contra o Haiku, leva metade do tempo (2 a 5 s) e não deixou passar nada; custa uns R$ 0,10, e cartaz se lê poucas vezes por mês. As imagens vão só para
// essa leitura e não ficam guardadas aqui; o cartaz só entra na biblioteca da casa quando a pessoa cria o evento com ele. Sem ANTHROPIC_API_KEY, fica desligada.

export type PaginaDoCartaz = { tipo: "image/webp" | "image/jpeg" | "image/png"; base64: string };

export async function lerCartazPorIA(organizacao: string, paginas: readonly PaginaDoCartaz[]): Promise<{ tipo: "lido"; lido: CartazDaIA } | { tipo: "nada" } | { tipo: "erro"; motivo: "desligada" | "ocupada" | "falha" | "teto" }> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const gasto = await abrirGasto(organizacao, "cartaz");
  if (typeof gasto === "string") return { tipo: "erro", motivo: gasto };
  try {
    const resposta = await new Anthropic().messages.parse({
      model: "claude-sonnet-5-6", max_tokens: 8000, system: SISTEMA_DO_CARTAZ,
      messages: [{ role: "user", content: [
        ...paginas.map(p => ({ type: "image" as const, source: { type: "base64" as const, media_type: p.tipo, data: p.base64 } })),
        { type: "text" as const, text: paginas.length > 1 ? `São ${paginas.length} páginas do mesmo documento, na ordem. Leia os eventos.` : "Leia os eventos." },
      ] }],
      output_config: { effort: "low", format: zodOutputFormat(CartazZ) },
    });
    gasto.somar(resposta.model, resposta.usage);
    console.info(`[ticketeria] cartaz por IA: ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
    const lido = resposta.stop_reason === "end_turn" ? resposta.parsed_output : null;
    return lido && lido.eventos.some(e => e.titulo.trim()) ? { tipo: "lido", lido } : { tipo: "nada" };
  } catch (erro) {
    gasto.falhou(erro);
    if (erro instanceof Anthropic.RateLimitError) return { tipo: "erro", motivo: "ocupada" };
    if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
    console.error("[ticketeria] cartaz por IA:", erro instanceof Error ? erro.message : erro);
    return { tipo: "erro", motivo: "falha" };
  } finally {
    await gasto.fechar();
  }
}

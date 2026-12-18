// /api/ticketeria/lojas/{id}/assistente: o chat da Programação (lib/ticketeria/assistente-programacao.ts). Toda resposta é uma tela
// (pedido do dono, 18/12/2026): a frase leva a uma tela ou cria/muda um evento ou um espaço, e a tela mostra a mudança marcada,
// com "Desfazer". Nada de frase nem de botão de confirmar.
// POST { pergunta, tela? }: devolve { alvo: "eventos" | "espacos" | "vendas", eventos?: {...}, espacos?: {...} } ou { aviso }.
//   O que cada lado faz no banco está em lib/ticketeria/assistente-servidor.ts.
// POST { extrair: texto }: o evento novo descrito numa frase, lido pela IA ({ extraido } ou { extraido: null } sem IA).
// POST { desfazer: mudanca, alvo }: volta a mudança (só a de menos de uma hora).
// Quem pede precisa EDITAR a Ticketeria. As gravações usam o cliente da própria pessoa (as mesmas regras do banco da tela).

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { isRateLimited } from "@/lib/mcp/rateLimit";
import type { EventoDoAssistente } from "@/lib/ticketeria/assistente";
import type { EspacoDoAssistente } from "@/lib/ticketeria/assistente-espacos";
import { acharPedido, type Pedido } from "@/lib/ticketeria/assistente-programacao";
import { entenderComClaude, extrairEventoComClaude } from "@/lib/ticketeria/assistente-ia";
import { desfazerEspaco, desfazerEvento, resolverEspaco, resolverEvento } from "@/lib/ticketeria/assistente-servidor";
import { partesNoFuso } from "@/lib/ticketeria/eventos";
import { extrairEvento } from "@/lib/ticketeria/extrair-evento";

export const dynamic = "force-dynamic";
const FUSO = "America/Sao_Paulo";
const MAX_PERGUNTA = 300;
/** O nome do evento: o da IA, a não ser que ela tenha devolvido a frase inteira (com números de data e hora). */
const nomeDoRascunho = (daIntencao: string, lido: string | null) => (lido && (/\d/.test(daIntencao) || daIntencao.length > 80) ? lido : daIntencao || lido);

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "assistente", max: 60 });
  if (a.erro) return a.erro;
  let corpo: { pergunta?: unknown; tela?: unknown; desfazer?: unknown; alvo?: unknown; extrair?: unknown; foco?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  try {
    const t = a.ticketeria;
    const [{ data: ev }, { data: locais }, { data: salas }] = await Promise.all([
      t.from("ticketeria_eventos").select("id, titulo, situacao").eq("loja_id", a.loja.id),
      t.from("ticketeria_locais").select("id, nome, arquivado").eq("loja_id", a.loja.id),
      t.from("ticketeria_salas").select("id, local_id, nome, ordem, arquivado").eq("organization_id", a.loja.organization_id).order("ordem"),
    ]);
    const eventos = (ev ?? []) as EventoDoAssistente[];
    const espacos: EspacoDoAssistente[] = (locais ?? []).map(l => ({
      id: l.id, titulo: l.nome, arquivado: l.arquivado,
      salas: (salas ?? []).filter(s => s.local_id === l.id && !s.arquivado).map(s => ({ id: s.id, titulo: s.nome })),
    }));

    if (corpo.desfazer !== undefined) {
      if (corpo.alvo === "espacos") return resposta(await desfazerEspaco(a, corpo.desfazer, espacos));
      if (corpo.alvo === "eventos") return resposta(await desfazerEvento(a, corpo.desfazer, eventos));
      return resposta({ aviso: "Não deu para desfazer." });
    }

    // O painel de evento novo pede à IA o que o atalho local não achou na descrição.
    if (corpo.extrair !== undefined) {
      const texto = typeof corpo.extrair === "string" ? corpo.extrair.trim().slice(0, 600) : "";
      if (!texto) return resposta({ error: "sem_texto" }, 400);
      if (isRateLimited(`assistente-ia:${a.user.id}`, 20)) return resposta({ extraido: null });
      return resposta({ extraido: await extrairEventoComClaude(texto, espacos, partesNoFuso(new Date().toISOString(), FUSO).dia) });
    }

    const pergunta = typeof corpo.pergunta === "string" ? corpo.pergunta.trim().slice(0, MAX_PERGUNTA) : "";
    if (!pergunta) return resposta({ error: "sem_pergunta" }, 400);
    const hoje = partesNoFuso(new Date().toISOString(), FUSO).dia;
    // A tela aberta decide de quem são as colunas pedidas ("mostra quantas sessões").
    const aberta = corpo.tela === "espacos" ? "espacos" : "eventos";
    // O espaço em que o chat está (o lápis da lista): "arquive", "fica em Curitiba/PR" sem repetir o nome.
    const foco = typeof corpo.foco === "string" && espacos.some(e => e.id === corpo.foco) ? corpo.foco : null;
    let pedido: Pedido | null = acharPedido(pergunta, eventos, espacos, hoje, aberta, foco);
    if (!pedido) {
      if (isRateLimited(`assistente-ia:${a.user.id}`, 20)) return resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." });
      const r = await entenderComClaude(pergunta, eventos, espacos, hoje, aberta, foco);
      if (r.tipo === "erro") return resposta({ aviso: r.motivo === "desligada" ? "Não entendi. Ex.: sessão de Hamlet domingo 20h" : "Não deu agora. Tente de novo." });
      if (r.tipo === "fora") return resposta({ aviso: "Peça algo sobre eventos ou espaços." });
      pedido = r.pedido;
    }
    if (pedido.alvo === "tela") return resposta({ alvo: pedido.tela });
    // O evento novo descrito com quando ou onde ("Cabaré das Sombras estreia 7/1 e vai até 13/5, às 15h e às 16h") não é criado
    // direto: volta como rascunho, para a pessoa conferir as sessões antes de criar (Luan, 18/12/2026). Só o nome segue criando.
    if (pedido.alvo === "eventos" && pedido.intencao.acao === "criar" && aberta === "eventos") {
      const x = extrairEvento(pergunta, espacos.filter(e => !e.arquivado).map(e => ({ id: e.id, titulo: e.titulo, cidade: null, uf: null })), hoje);
      if (x.datas.length || x.horas.length || x.espaco || x.espacoNovo) return resposta({ alvo: "eventos", rascunho: { ...x, titulo: nomeDoRascunho(pedido.intencao.titulo, x.titulo) } });
    }
    const r = pedido.alvo === "eventos" ? await resolverEvento(a, pedido.intencao, eventos) : await resolverEspaco(a, pedido.intencao, espacos);
    // O aviso fica no campo, sem trocar de tela; o resto vai para a tela de quem entendeu.
    return resposta("aviso" in r ? r : { alvo: pedido.alvo, [pedido.alvo]: r });
  } catch (erro) {
    console.error("[ticketeria] chat da programação:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha" }, 500);
  }
}

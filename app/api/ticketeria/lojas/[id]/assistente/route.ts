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
import { extrairEvento, lerNovoNome } from "@/lib/ticketeria/extrair-evento";
import { acharEvento, normalizar } from "@/lib/ticketeria/assistente";

const normalizarFrase = (f: string) => normalizar(f).trim();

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
      return resposta({ extraido: await extrairEventoComClaude(a.loja.organization_id, texto, espacos, partesNoFuso(new Date().toISOString(), FUSO).dia) });
    }

    const pergunta = typeof corpo.pergunta === "string" ? corpo.pergunta.trim().slice(0, MAX_PERGUNTA) : "";
    if (!pergunta) return resposta({ error: "sem_pergunta" }, 400);
    const hoje = partesNoFuso(new Date().toISOString(), FUSO).dia;
    // A tela aberta decide de quem são as colunas pedidas ("mostra quantas sessões").
    const aberta = corpo.tela === "espacos" ? "espacos" : "eventos";
    // O espaço em que o chat está (o lápis da lista): "arquive", "fica em Curitiba/PR" sem repetir o nome.
    const foco = typeof corpo.foco === "string" && espacos.some(e => e.id === corpo.foco) ? corpo.foco : null;

    // Na lista de eventos, nada que a pessoa escreva pode cair num aviso escondido nem numa ação pela metade (Luan, 18/12/2026):
    // a frase que descreve um evento, ou que não deu para fazer inteira, vira rascunho, e o acompanhamento pergunta o que falta.
    const x = aberta === "eventos" ? extrairEvento(pergunta, espacos.filter(e => !e.arquivado).map(e => ({ id: e.id, titulo: e.titulo, cidade: null, uf: null })), hoje) : null;
    const citado = acharEvento(pergunta, eventos.filter(e => e.titulo.trim().length >= 3));
    const novoNome = lerNovoNome(pergunta);
    // Consulta ("eventos de 1 a 10 de janeiro", "quais têm sessão sábado") nunca vira rascunho: vai para a IA.
    const consulta = /^(?:(?:me\s+)?(?:mostr|list|filtr|quais|quantos|quantas|cade|ver\b|veja|exib|ordene|tire a coluna)\w*|(?:os\s+)?eventos?\b|so\s+(?:os|as)\b)/.test(normalizarFrase(pergunta));
    const temAlgo = !consulta && Boolean(x && (x.datas.length || x.periodo || x.horas.length || x.espaco || x.espacoNovo || x.duracao));
    const comoRascunho = (eventoId?: string | null) => {
      const alvo = eventos.find(e => e.id === (eventoId ?? citado?.id)) ?? null;
      return resposta({ alvo: "eventos", rascunho: { ...x!, evento: alvo ? { id: alvo.id, titulo: alvo.titulo } : null, titulo: novoNome ?? alvo?.titulo ?? x!.titulo } });
    };
    // Temporada, lugar novo, várias horas, duração, nome novo junto com outra mudança, ou mais de uma frase com quando: é descrição.
    // Filtro, colunas e consulta ("eventos de 1 a 10 de janeiro") seguem como pedido; só criar, sessão e nome novo podem virar rascunho.
    let pedido: Pedido | null = acharPedido(pergunta, eventos, espacos, hoje, aberta, foco);
    const lido = pedido?.alvo === "eventos" ? pedido.intencao.acao : pedido ? "outro" : null;
    const descreve = x && !consulta && (lido === null || lido === "criar" || lido === "sessao" || lido === "renomear")
      && (x.periodo || x.espacoNovo || x.duracao || x.horas.length > 1 || (novoNome && temAlgo) || (/[.;!]\s+\S/.test(pergunta) && temAlgo));
    if (descreve) return comoRascunho();

    if (!pedido) {
      if (isRateLimited(`assistente-ia:${a.user.id}`, 20)) return temAlgo ? comoRascunho() : resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." });
      const r = await entenderComClaude(a.loja.organization_id, pergunta, eventos, espacos, hoje, aberta, foco);
      if (r.tipo !== "ok") {
        if (temAlgo) return comoRascunho();
        if (r.tipo === "erro" && r.motivo === "teto") return resposta({ teto: true });
        return resposta({ aviso: r.tipo === "fora" ? "Não entendi." : r.motivo === "desligada" ? "Não entendi." : "Não deu agora." });
      }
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
    // Faltou algo para fazer (a sessão sem lugar, a data que passou): o rascunho mostra o que foi entendido e pergunta o resto.
    if ("aviso" in r && pedido.alvo === "eventos" && temAlgo) return comoRascunho("evento" in pedido.intencao ? pedido.intencao.evento : null);
    // O aviso fica no campo, sem trocar de tela; o resto vai para a tela de quem entendeu.
    return resposta("aviso" in r ? r : { alvo: pedido.alvo, [pedido.alvo]: r });
  } catch (erro) {
    console.error("[ticketeria] chat da programação:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha" }, 500);
  }
}

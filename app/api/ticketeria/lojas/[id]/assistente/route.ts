// /api/ticketeria/lojas/{id}/assistente: o assistente pequeno da Programação (lib/ticketeria/assistente.ts).
// A lista de eventos é a resposta (pedido do dono, 18/12/2026): nada de frase nem de botão de confirmar. O pedido muda a lista
// na hora e a tela marca a linha que mudou, com "Desfazer".
// POST { pergunta }: entende o pedido (atalho local; sem atalho, a IA). Informar devolve os números do evento (`foco`); filtrar,
//   a situação (`filtro`); criar, renomear e sessão GRAVAM e devolvem a `mudanca`. O que não deu vira um `aviso` curto.
// POST { desfazer: mudanca }: volta a mudança (evento criado se apaga; nome volta; sessão se apaga, ou se cancela quando o evento já
//   foi publicado, que é a regra do banco). Só vale para o que foi feito há menos de uma hora e ainda sem venda.
// Quem pede precisa EDITAR a Ticketeria. As gravações usam o cliente da própria pessoa (as mesmas regras do banco da tela).

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { isRateLimited } from "@/lib/mcp/rateLimit";
import { MAX_TITULO, acharIntencao, type EventoDoAssistente, type Intencao } from "@/lib/ticketeria/assistente";
import { entenderComClaude } from "@/lib/ticketeria/assistente-ia";
import { lerEvento, lerSessao, mensagemDoErroDoEvento, partesNoFuso, quandoDaSessao } from "@/lib/ticketeria/eventos";

export const dynamic = "force-dynamic";
const FUSO = "America/Sao_Paulo";
const MAX_PERGUNTA = 300;
const UMA_HORA = 3600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Autorizado = Exclude<Awaited<ReturnType<typeof autorizarLoja>>, { erro: unknown }>;
type Sessao = { id: string; local_id: string; sala_id: string | null; inicio: string; fim: string | null; cancelada_em: string | null };
type Mudanca = { tipo: "criar"; evento: string; titulo: string } | { tipo: "renomear"; evento: string; antes: string; depois: string } | { tipo: "sessao"; evento: string; sessao: string; quando: string };

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "assistente", max: 60 });
  if (a.erro) return a.erro;
  let corpo: { pergunta?: unknown; desfazer?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  try {
    const { data } = await a.ticketeria.from("ticketeria_eventos").select("id, titulo, situacao").eq("loja_id", a.loja.id);
    const eventos = (data ?? []) as EventoDoAssistente[];
    const hoje = partesNoFuso(new Date().toISOString(), FUSO).dia;

    if (corpo.desfazer !== undefined) return resposta(await desfazer(a, corpo.desfazer, eventos));

    const pergunta = typeof corpo.pergunta === "string" ? corpo.pergunta.trim().slice(0, MAX_PERGUNTA) : "";
    if (!pergunta) return resposta({ error: "sem_pergunta" }, 400);
    let intencao = acharIntencao(pergunta, eventos, hoje);
    if (!intencao) {
      if (isRateLimited(`assistente-ia:${a.user.id}`, 20)) return resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." });
      const r = await entenderComClaude(pergunta, eventos, hoje);
      if (r.tipo === "erro") return resposta({ aviso: r.motivo === "desligada" ? "Não entendi. Ex.: sessão de Hamlet domingo 20h" : "Não deu agora. Tente de novo." });
      if (r.tipo === "fora") return resposta({ aviso: "Peça algo sobre os eventos." });
      intencao = r.intencao;
    }
    return resposta(await resolver(a, intencao, eventos));
  } catch (erro) {
    console.error("[ticketeria] assistente:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha" }, 500);
  }
}

/** Faz o pedido: informar e filtrar só leem; criar, renomear e sessão gravam e devolvem a mudança. */
async function resolver(a: Autorizado, intencao: Intencao, eventos: EventoDoAssistente[]): Promise<object> {
  const t = a.ticketeria;
  const evento = "evento" in intencao ? eventos.find(e => e.id === intencao.evento)! : null;

  if (intencao.acao === "filtrar") return { filtro: intencao.situacao };

  if (intencao.acao === "informar" && evento) {
    const { data } = await t.from("ticketeria_sessoes").select("id, local_id, sala_id, inicio, fim, cancelada_em").eq("evento_id", evento.id).order("inicio");
    const agora = Date.now();
    const porVir = ((data ?? []) as Sessao[]).filter(s => !s.cancelada_em && Date.parse(s.fim ?? s.inicio) >= agora);
    let vendidos = 0, lugares = 0;
    if (porVir.length) {
      const ids = porVir.map(s => s.id);
      const salas = [...new Set(porVir.map(s => s.sala_id).filter((x): x is string => Boolean(x)))];
      const [{ data: pedidos }, { data: setores }] = await Promise.all([
        t.from("ticketeria_pedidos").select("id").in("sessao_id", ids).eq("situacao", "pago"),
        salas.length ? t.from("ticketeria_setores").select("sala_id, lugares").in("sala_id", salas).eq("arquivado", false) : Promise.resolve({ data: [] as { sala_id: string; lugares: number }[] }),
      ]);
      const idsPagos = (pedidos ?? []).map(p => p.id);
      for (let i = 0; i < idsPagos.length; i += 100) {
        const { data: itens } = await t.from("ticketeria_pedido_itens").select("quantidade").in("pedido_id", idsPagos.slice(i, i + 100));
        vendidos += (itens ?? []).reduce((s, it) => s + it.quantidade, 0);
      }
      const porSala = new Map<string, number>();
      for (const s of setores ?? []) porSala.set(s.sala_id, (porSala.get(s.sala_id) ?? 0) + s.lugares);
      lugares = porVir.reduce((s, sessao) => s + (sessao.sala_id ? porSala.get(sessao.sala_id) ?? 0 : 0), 0);
    }
    return { foco: { evento: evento.id, porVir: porVir.length, vendidos, lugares } };
  }

  if (intencao.acao === "criar") {
    const leitura = lerEvento({ titulo: intencao.titulo, descricao: "", imagem: "", classificacao: "" });
    if (!leitura.ok) return { aviso: leitura.erro };
    const { data, error } = await t.from("ticketeria_eventos").insert({ organization_id: a.loja.organization_id, loja_id: a.loja.id, ...leitura.valor }).select("id").single();
    if (error || !data) return { aviso: mensagemDoErroDoEvento(error ?? {}) };
    return { mudanca: { tipo: "criar", evento: data.id, titulo: leitura.valor.titulo } satisfies Mudanca };
  }

  if (intencao.acao === "renomear" && evento) {
    if (evento.situacao === "cancelado") return { aviso: `${evento.titulo} está cancelado.` };
    const { error } = await t.from("ticketeria_eventos").update({ titulo: intencao.titulo }).eq("id", evento.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { mudanca: { tipo: "renomear", evento: evento.id, antes: evento.titulo, depois: intencao.titulo } satisfies Mudanca };
  }

  if (intencao.acao === "sessao" && evento) {
    if (evento.situacao === "cancelado") return { aviso: `${evento.titulo} está cancelado.` };
    // O espaço, a sala e a hora vêm da última sessão do evento: o pedido curto ("sessão extra domingo") repete o que já existe.
    const { data } = await t.from("ticketeria_sessoes").select("id, local_id, sala_id, inicio, fim, cancelada_em").eq("evento_id", evento.id).is("cancelada_em", null).order("inicio", { ascending: false }).limit(1);
    const base = ((data ?? []) as Sessao[])[0];
    if (!base) return { aviso: `${evento.titulo} não tem sessão. Crie a primeira no evento.` };
    const { data: local } = await t.from("ticketeria_locais").select("nome, fuso, arquivado").eq("id", base.local_id).maybeSingle();
    if (!local || local.arquivado) return { aviso: "O local da última sessão está arquivado." };
    const hora = intencao.hora ?? partesNoFuso(base.inicio, local.fuso).hora;
    const leitura = lerSessao({ dia: intencao.dia, hora, fim: "", portas: "" }, local.fuso);
    if (!leitura.ok) return { aviso: leitura.erro };
    if (Date.parse(leitura.valor.inicio) <= Date.now()) return { aviso: "Esse horário já passou." };
    const { data: igual } = await t.from("ticketeria_sessoes").select("id").eq("evento_id", evento.id).eq("inicio", leitura.valor.inicio).is("cancelada_em", null).limit(1);
    if (igual?.length) return { aviso: "Já existe sessão nesse dia e hora." };
    const { data: nova, error } = await t.from("ticketeria_sessoes").insert({ organization_id: a.loja.organization_id, evento_id: evento.id, local_id: base.local_id, ...(base.sala_id ? { sala_id: base.sala_id } : {}), ...leitura.valor }).select("id").single();
    if (error || !nova) return { aviso: mensagemDoErroDoEvento(error ?? {}) };
    return { mudanca: { tipo: "sessao", evento: evento.id, sessao: nova.id, quando: quandoDaSessao(leitura.valor.inicio, local.fuso) } satisfies Mudanca };
  }

  return { aviso: "Não achei esse evento." };
}

/** Volta uma mudança do assistente: só a feita há menos de uma hora, ainda sem venda. */
async function desfazer(a: Autorizado, bruta: unknown, eventos: EventoDoAssistente[]): Promise<object> {
  const m = (bruta && typeof bruta === "object" ? bruta : {}) as Record<string, unknown>;
  const evento = typeof m.evento === "string" ? eventos.find(e => e.id === m.evento) : undefined;
  if (!evento) return { aviso: "Não deu para desfazer." };
  const t = a.ticketeria;
  const recente = (criado: string | null | undefined) => Boolean(criado && Date.now() - Date.parse(criado) < UMA_HORA);

  if (m.tipo === "criar") {
    const { data } = await t.from("ticketeria_eventos").select("created_at").eq("id", evento.id).maybeSingle();
    const { count } = await t.from("ticketeria_sessoes").select("id", { count: "exact", head: true }).eq("evento_id", evento.id);
    if (evento.situacao !== "rascunho" || !recente(data?.created_at) || (count ?? 0) > 0) return { aviso: "Esse evento já mudou: apague-o na página dele." };
    const { error } = await t.from("ticketeria_eventos").delete().eq("id", evento.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { desfeito: true };
  }
  if (m.tipo === "renomear" && typeof m.antes === "string" && m.antes.trim() && m.antes.length <= MAX_TITULO) {
    const { error } = await t.from("ticketeria_eventos").update({ titulo: m.antes.trim() }).eq("id", evento.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { desfeito: true };
  }
  if (m.tipo === "sessao" && typeof m.sessao === "string" && UUID.test(m.sessao)) {
    const { data } = await t.from("ticketeria_sessoes").select("id, created_at, cancelada_em").eq("id", m.sessao).eq("evento_id", evento.id).maybeSingle();
    const { count } = await t.from("ticketeria_pedidos").select("id", { count: "exact", head: true }).eq("sessao_id", m.sessao);
    if (!data || data.cancelada_em || !recente(data.created_at) || (count ?? 0) > 0) return { aviso: "Essa sessão já mudou: veja no evento." };
    // Sessão de evento publicado não se apaga (regra do banco): cancela-se.
    const { error } = evento.situacao === "rascunho"
      ? await t.from("ticketeria_sessoes").delete().eq("id", m.sessao)
      : await t.from("ticketeria_sessoes").update({ cancelada_em: new Date().toISOString() }).eq("id", m.sessao);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { desfeito: true };
  }
  return { aviso: "Não deu para desfazer." };
}

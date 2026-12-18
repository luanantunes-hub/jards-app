// /api/ticketeria/lojas/{id}/assistente: o assistente pequeno da Programação (lib/ticketeria/assistente.ts).
// POST { pergunta }: entende o pedido (atalho local; sem atalho, a IA) e responde numa linha. Informar e filtrar respondem na hora;
//   criar, renomear e sessão voltam como proposta, que só acontece com POST { confirmar: proposta }.
// Quem pede precisa EDITAR a Ticketeria. As gravações usam o cliente da própria pessoa (as mesmas regras do banco da tela).

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { isRateLimited } from "@/lib/mcp/rateLimit";
import { acharIntencao, fraseDoEvento, fraseDoFiltro, validarIntencao, type EventoDoAssistente, type Intencao } from "@/lib/ticketeria/assistente";
import { entenderComClaude } from "@/lib/ticketeria/assistente-ia";
import { lerEvento, lerSessao, mensagemDoErroDoEvento, partesNoFuso, quandoDaSessao } from "@/lib/ticketeria/eventos";

export const dynamic = "force-dynamic";
const FUSO = "America/Sao_Paulo";
const MAX_PERGUNTA = 300;

type Autorizado = Exclude<Awaited<ReturnType<typeof autorizarLoja>>, { erro: unknown }>;
type Sessao = { id: string; local_id: string; sala_id: string | null; inicio: string; fim: string | null; cancelada_em: string | null };
const urlDoEvento = (id: string) => `/ingressos/eventos/${id}`;

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "assistente", max: 60 });
  if (a.erro) return a.erro;
  let corpo: { pergunta?: unknown; confirmar?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  try {
    const { data } = await a.ticketeria.from("ticketeria_eventos").select("id, titulo, situacao").eq("loja_id", a.loja.id);
    const eventos = (data ?? []) as EventoDoAssistente[];
    const hoje = partesNoFuso(new Date().toISOString(), FUSO).dia;

    if (corpo.confirmar !== undefined) {
      const intencao = validarIntencao(corpo.confirmar, eventos, hoje);
      if (!intencao) return resposta({ texto: "Esse pedido mudou. Peça de novo." });
      return resposta(await resolver(a, intencao, eventos, true));
    }

    const pergunta = typeof corpo.pergunta === "string" ? corpo.pergunta.trim().slice(0, MAX_PERGUNTA) : "";
    if (!pergunta) return resposta({ error: "sem_pergunta" }, 400);
    let intencao = acharIntencao(pergunta, eventos, hoje);
    if (!intencao) {
      if (isRateLimited(`assistente-ia:${a.user.id}`, 20)) return resposta({ texto: "Muitos pedidos seguidos. Espere um minuto." });
      const r = await entenderComClaude(pergunta, eventos, hoje);
      if (r.tipo === "erro") return resposta({ texto: r.motivo === "desligada" ? "Não entendi. Tente “sessão de Hamlet domingo 20h”." : "Não deu agora. Tente de novo." });
      if (r.tipo === "fora") return resposta({ texto: "Aqui eu crio e edito eventos e conto como eles estão." });
      intencao = r.intencao;
    }
    return resposta(await resolver(a, intencao, eventos, false));
  } catch (erro) {
    console.error("[ticketeria] assistente:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha" }, 500);
  }
}

/** Monta a resposta de uma intenção; com `executar`, grava a proposta (conferindo tudo de novo). */
async function resolver(a: Autorizado, intencao: Intencao, eventos: EventoDoAssistente[], executar: boolean): Promise<object> {
  const t = a.ticketeria;
  const evento = "evento" in intencao ? eventos.find(e => e.id === intencao.evento)! : null;

  if (intencao.acao === "filtrar") {
    return { texto: fraseDoFiltro(intencao.situacao, eventos.filter(e => e.situacao === intencao.situacao).length), filtro: intencao.situacao };
  }

  if (intencao.acao === "informar" && evento) {
    const { data } = await t.from("ticketeria_sessoes").select("id, local_id, sala_id, inicio, fim, cancelada_em").eq("evento_id", evento.id).order("inicio");
    const agora = Date.now();
    const porVir = ((data ?? []) as Sessao[]).filter(s => !s.cancelada_em && Date.parse(s.fim ?? s.inicio) >= agora);
    let proxima: string | null = null, vendidos = 0, lugares = 0;
    if (porVir.length) {
      const ids = porVir.map(s => s.id);
      const salas = [...new Set(porVir.map(s => s.sala_id).filter((x): x is string => Boolean(x)))];
      const [{ data: local }, { data: pedidos }, { data: setores }] = await Promise.all([
        t.from("ticketeria_locais").select("fuso").eq("id", porVir[0].local_id).maybeSingle(),
        t.from("ticketeria_pedidos").select("id").in("sessao_id", ids).eq("situacao", "pago"),
        salas.length ? t.from("ticketeria_setores").select("sala_id, lugares").in("sala_id", salas).eq("arquivado", false) : Promise.resolve({ data: [] as { sala_id: string; lugares: number }[] }),
      ]);
      proxima = quandoDaSessao(porVir[0].inicio, local?.fuso ?? FUSO);
      const idsPagos = (pedidos ?? []).map(p => p.id);
      for (let i = 0; i < idsPagos.length; i += 100) {
        const { data: itens } = await t.from("ticketeria_pedido_itens").select("quantidade").in("pedido_id", idsPagos.slice(i, i + 100));
        vendidos += (itens ?? []).reduce((s, it) => s + it.quantidade, 0);
      }
      const porSala = new Map<string, number>();
      for (const s of setores ?? []) porSala.set(s.sala_id, (porSala.get(s.sala_id) ?? 0) + s.lugares);
      lugares = porVir.reduce((s, sessao) => s + (sessao.sala_id ? porSala.get(sessao.sala_id) ?? 0 : 0), 0);
    }
    return { texto: fraseDoEvento({ titulo: evento.titulo, situacao: evento.situacao, porVir: porVir.length, proxima, vendidos, lugares }), abrir: urlDoEvento(evento.id) };
  }

  if (intencao.acao === "criar") {
    if (!executar) return { texto: `Novo evento em rascunho: “${intencao.titulo}”.`, proposta: intencao, rotulo: "Criar" };
    const leitura = lerEvento({ titulo: intencao.titulo, descricao: "", imagem: "", classificacao: "" });
    if (!leitura.ok) return { texto: leitura.erro };
    const { data, error } = await t.from("ticketeria_eventos").insert({ organization_id: a.loja.organization_id, loja_id: a.loja.id, ...leitura.valor }).select("id").single();
    if (error || !data) return { texto: mensagemDoErroDoEvento(error ?? {}) };
    return { texto: "Rascunho criado.", abrir: urlDoEvento(data.id), recarregar: true };
  }

  if (intencao.acao === "renomear" && evento) {
    if (evento.situacao === "cancelado") return { texto: `${evento.titulo} está cancelado e não muda mais.` };
    if (!executar) return { texto: `“${evento.titulo}” passa a se chamar “${intencao.titulo}”.`, proposta: intencao, rotulo: "Renomear" };
    const { error } = await t.from("ticketeria_eventos").update({ titulo: intencao.titulo }).eq("id", evento.id);
    return error ? { texto: mensagemDoErroDoEvento(error) } : { texto: "Nome trocado.", recarregar: true };
  }

  if (intencao.acao === "sessao" && evento) {
    if (evento.situacao === "cancelado") return { texto: `${evento.titulo} está cancelado e não ganha sessão.` };
    // O espaço, a sala e a hora vêm da última sessão do evento: o pedido curto ("sessão extra domingo") repete o que já existe.
    const { data } = await t.from("ticketeria_sessoes").select("id, local_id, sala_id, inicio, fim, cancelada_em").eq("evento_id", evento.id).is("cancelada_em", null).order("inicio", { ascending: false }).limit(1);
    const base = ((data ?? []) as Sessao[])[0];
    if (!base) return { texto: `${evento.titulo} ainda não tem sessão: crie a primeira na página dele, com o local.`, abrir: urlDoEvento(evento.id) };
    const { data: local } = await t.from("ticketeria_locais").select("nome, fuso, arquivado").eq("id", base.local_id).maybeSingle();
    if (!local || local.arquivado) return { texto: "O local da última sessão está arquivado. Crie esta na página do evento.", abrir: urlDoEvento(evento.id) };
    const hora = intencao.hora ?? partesNoFuso(base.inicio, local.fuso).hora;
    const leitura = lerSessao({ dia: intencao.dia, hora, fim: "", portas: "" }, local.fuso);
    if (!leitura.ok) return { texto: leitura.erro };
    if (Date.parse(leitura.valor.inicio) <= Date.now()) return { texto: "Esse horário já passou." };
    const { data: igual } = await t.from("ticketeria_sessoes").select("id").eq("evento_id", evento.id).eq("inicio", leitura.valor.inicio).is("cancelada_em", null).limit(1);
    if (igual?.length) return { texto: "Já existe uma sessão nesse dia e hora.", abrir: urlDoEvento(evento.id) };
    const proposta = { ...intencao, hora };
    if (!executar) return { texto: `Nova sessão de ${evento.titulo}: ${quandoDaSessao(leitura.valor.inicio, local.fuso)}, em ${local.nome}.`, proposta, rotulo: "Criar sessão" };
    const { error } = await t.from("ticketeria_sessoes").insert({ organization_id: a.loja.organization_id, evento_id: evento.id, local_id: base.local_id, ...(base.sala_id ? { sala_id: base.sala_id } : {}), ...leitura.valor });
    return error ? { texto: mensagemDoErroDoEvento(error) } : { texto: "Sessão criada.", abrir: urlDoEvento(evento.id), recarregar: true };
  }

  return { texto: "Não achei esse evento." };
}

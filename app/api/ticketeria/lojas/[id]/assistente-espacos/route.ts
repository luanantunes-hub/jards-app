// /api/ticketeria/lojas/{id}/assistente-espacos: o assistente pequeno na tela de Espaços (lib/ticketeria/assistente-espacos.ts),
// do mesmo jeito do da Programação: a lista é a resposta, sem frase nem botão de confirmar.
// POST { pergunta }: informar devolve `foco` (o espaço e as sessões por vir nele); arquivados devolve `arquivados`; criar, renomear
//   e setor GRAVAM e devolvem a `mudanca`. O que não deu vira um `aviso` curto.
// POST { desfazer: mudanca }: espaço criado se apaga (sem sessão), nome volta, setor criado se apaga (sem ingresso nele).
//   Só vale para o que foi feito há menos de uma hora.
// Quem pede precisa EDITAR a Ticketeria. As gravações usam o cliente da própria pessoa.

import { type NextRequest } from "next/server";
import { autorizarLoja, resposta } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { isRateLimited } from "@/lib/mcp/rateLimit";
import { acharIntencaoDeEspaco, type EspacoDoAssistente, type IntencaoDeEspaco } from "@/lib/ticketeria/assistente-espacos";
import { entenderEspacoComClaude } from "@/lib/ticketeria/assistente-ia";
import { lerLocal, lerSetor, mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";

export const dynamic = "force-dynamic";
const MAX_PERGUNTA = 300;
const UMA_HORA = 3600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Autorizado = Exclude<Awaited<ReturnType<typeof autorizarLoja>>, { erro: unknown }>;
type Mudanca =
  | { tipo: "criar"; espaco: string; nome: string }
  | { tipo: "renomear"; espaco: string; antes: string; depois: string }
  | { tipo: "setor"; espaco: string; setor: string; nome: string; lugares: number };

export async function POST(req: NextRequest, rota: { params: Promise<{ id: string }> }) {
  const a = await autorizarLoja(rota, { chave: "assistente", max: 60 });
  if (a.erro) return a.erro;
  let corpo: { pergunta?: unknown; desfazer?: unknown };
  try { corpo = (await req.json()) as typeof corpo; } catch { return resposta({ error: "corpo_invalido" }, 400); }
  try {
    const [{ data: locais }, { data: salas }] = await Promise.all([
      a.ticketeria.from("ticketeria_locais").select("id, nome, arquivado").eq("loja_id", a.loja.id),
      a.ticketeria.from("ticketeria_salas").select("id, local_id, nome, ordem, arquivado").eq("organization_id", a.loja.organization_id).order("ordem"),
    ]);
    const espacos: EspacoDoAssistente[] = (locais ?? []).map(l => ({
      id: l.id, titulo: l.nome, arquivado: l.arquivado,
      salas: (salas ?? []).filter(s => s.local_id === l.id && !s.arquivado).map(s => ({ id: s.id, titulo: s.nome })),
    }));
    if (corpo.desfazer !== undefined) return resposta(await desfazer(a, corpo.desfazer, espacos));

    const pergunta = typeof corpo.pergunta === "string" ? corpo.pergunta.trim().slice(0, MAX_PERGUNTA) : "";
    if (!pergunta) return resposta({ error: "sem_pergunta" }, 400);
    let intencao = acharIntencaoDeEspaco(pergunta, espacos);
    if (!intencao) {
      if (isRateLimited(`assistente-ia:${a.user.id}`, 20)) return resposta({ aviso: "Muitos pedidos seguidos. Espere um minuto." });
      const r = await entenderEspacoComClaude(pergunta, espacos);
      if (r.tipo === "erro") return resposta({ aviso: r.motivo === "desligada" ? "Não entendi. Ex.: setor Plateia com 300 lugares no Teatro X" : "Não deu agora. Tente de novo." });
      if (r.tipo === "fora") return resposta({ aviso: "Peça algo sobre os espaços." });
      intencao = r.intencao;
    }
    return resposta(await resolver(a, intencao, espacos));
  } catch (erro) {
    console.error("[ticketeria] assistente dos espaços:", erro instanceof Error ? erro.message : erro);
    return resposta({ error: "falha" }, 500);
  }
}

async function resolver(a: Autorizado, intencao: IntencaoDeEspaco, espacos: EspacoDoAssistente[]): Promise<object> {
  const t = a.ticketeria;
  const espaco = "espaco" in intencao ? espacos.find(e => e.id === intencao.espaco)! : null;

  if (intencao.acao === "arquivados") return { arquivados: true };

  if (intencao.acao === "informar" && espaco) {
    const { count } = await t.from("ticketeria_sessoes").select("id", { count: "exact", head: true }).eq("local_id", espaco.id).is("cancelada_em", null).gte("inicio", new Date().toISOString());
    return { foco: { espaco: espaco.id, arquivado: espaco.arquivado, sessoesPorVir: count ?? 0 } };
  }

  if (intencao.acao === "criar") {
    const leitura = lerLocal({ nome: intencao.nome, endereco: "", cidade: intencao.cidade ?? "", uf: intencao.uf ?? "", fuso: "America/Sao_Paulo" });
    if (!leitura.ok) return { aviso: leitura.erro };
    const { data, error } = await t.from("ticketeria_locais").insert({ organization_id: a.loja.organization_id, loja_id: a.loja.id, ...leitura.valor }).select("id").single();
    if (error || !data) return { aviso: mensagemDoErroDoEvento(error ?? {}) };
    return { mudanca: { tipo: "criar", espaco: data.id, nome: leitura.valor.nome } satisfies Mudanca };
  }

  if (intencao.acao === "renomear" && espaco) {
    const leitura = lerLocal({ nome: intencao.nome, endereco: "", cidade: "", uf: "", fuso: "America/Sao_Paulo" });
    if (!leitura.ok) return { aviso: leitura.erro };
    const { error } = await t.from("ticketeria_locais").update({ nome: leitura.valor.nome }).eq("id", espaco.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { mudanca: { tipo: "renomear", espaco: espaco.id, antes: espaco.titulo, depois: leitura.valor.nome } satisfies Mudanca };
  }

  if (intencao.acao === "setor" && espaco) {
    if (espaco.arquivado) return { aviso: `${espaco.titulo} está arquivado.` };
    if (espaco.salas.length > 1 && !intencao.sala) return { aviso: `Diga a sala: ${espaco.salas.map(s => s.titulo).join(" ou ")}.` };
    const sala = intencao.sala ?? espaco.salas[0]?.id;
    if (!sala) return { aviso: `${espaco.titulo} não tem sala em uso.` };
    const leitura = lerSetor({ nome: intencao.nome, lugares: String(intencao.lugares) });
    if (!leitura.ok) return { aviso: leitura.erro };
    const { data, error } = await t.from("ticketeria_setores").insert({ organization_id: a.loja.organization_id, local_id: espaco.id, sala_id: sala, ...leitura.valor }).select("id").single();
    if (error || !data) return { aviso: mensagemDoErroDoEvento(error ?? {}) };
    return { mudanca: { tipo: "setor", espaco: espaco.id, setor: data.id, nome: leitura.valor.nome, lugares: leitura.valor.lugares } satisfies Mudanca };
  }

  return { aviso: "Não achei esse espaço." };
}

/** Volta uma mudança do assistente: só a feita há menos de uma hora. */
async function desfazer(a: Autorizado, bruta: unknown, espacos: EspacoDoAssistente[]): Promise<object> {
  const m = (bruta && typeof bruta === "object" ? bruta : {}) as Record<string, unknown>;
  const espaco = typeof m.espaco === "string" ? espacos.find(e => e.id === m.espaco) : undefined;
  if (!espaco) return { aviso: "Não deu para desfazer." };
  const t = a.ticketeria;
  const recente = (criado: string | null | undefined) => Boolean(criado && Date.now() - Date.parse(criado) < UMA_HORA);

  if (m.tipo === "criar") {
    const [{ data }, { count }] = await Promise.all([
      t.from("ticketeria_locais").select("created_at").eq("id", espaco.id).maybeSingle(),
      t.from("ticketeria_sessoes").select("id", { count: "exact", head: true }).eq("local_id", espaco.id),
    ]);
    if (!recente(data?.created_at) || (count ?? 0) > 0) return { aviso: "Esse espaço já mudou: arquive-o." };
    const { error } = await t.from("ticketeria_locais").delete().eq("id", espaco.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { desfeito: true };
  }
  if (m.tipo === "renomear" && typeof m.antes === "string") {
    const leitura = lerLocal({ nome: m.antes, endereco: "", cidade: "", uf: "", fuso: "America/Sao_Paulo" });
    if (!leitura.ok) return { aviso: "Não deu para desfazer." };
    const { error } = await t.from("ticketeria_locais").update({ nome: leitura.valor.nome }).eq("id", espaco.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { desfeito: true };
  }
  if (m.tipo === "setor" && typeof m.setor === "string" && UUID.test(m.setor)) {
    const { data } = await t.from("ticketeria_setores").select("created_at").eq("id", m.setor).eq("local_id", espaco.id).maybeSingle();
    if (!recente(data?.created_at)) return { aviso: "Esse setor já mudou: arquive-o." };
    const { error } = await t.from("ticketeria_setores").delete().eq("id", m.setor);
    return error ? { aviso: "Esse setor já está em uso: arquive-o." } : { desfeito: true };
  }
  return { aviso: "Não deu para desfazer." };
}

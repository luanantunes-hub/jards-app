import "server-only";
// O que o chat da Programação faz no banco (rota: app/api/ticketeria/lojas/[id]/assistente). Eventos: informar devolve os números do
// evento (`foco`); filtrar, a situação (`filtro`); criar, renomear e sessão GRAVAM e devolvem a `mudanca`. Espaços: informar devolve
// as sessões por vir no espaço; arquivados mostra os arquivados; criar, renomear e setor gravam. O que não deu vira um `aviso` curto.
// Desfazer só vale para o que foi feito há menos de uma hora: evento ou espaço criado se apaga (sem sessão), o nome volta, a sessão se
// apaga (ou se cancela quando o evento já foi publicado, que é a regra do banco) e o setor criado se apaga (sem ingresso nele).
// As gravações usam o cliente da própria pessoa (as mesmas regras do banco da tela).

import { type autorizarLoja } from "@/lib/ticketeria/pagamento/autorizar-loja";
import { MAX_TITULO, type EventoDoAssistente, type Intencao } from "@/lib/ticketeria/assistente";
import { type EspacoDoAssistente, type IntencaoDeEspaco } from "@/lib/ticketeria/assistente-espacos";
import { lerEvento, lerLocal, lerSessao, lerSetor, mensagemDoErroDoEvento, partesNoFuso, quandoDaSessao } from "@/lib/ticketeria/eventos";
import { lerNomeDaSala, nomeDaPrimeiraAoDividir } from "@/lib/ticketeria/salas";

const UMA_HORA = 3600_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Autorizado = Exclude<Awaited<ReturnType<typeof autorizarLoja>>, { erro: unknown }>;
type Sessao = { id: string; local_id: string; sala_id: string | null; inicio: string; fim: string | null; cancelada_em: string | null };
type Mudanca = { tipo: "criar"; evento: string; titulo: string } | { tipo: "renomear"; evento: string; antes: string; depois: string } | { tipo: "sessao"; evento: string; sessao: string; quando: string };
type MudancaDoEspaco =
  | { tipo: "criar"; espaco: string; nome: string }
  | { tipo: "renomear"; espaco: string; antes: string; depois: string }
  | { tipo: "setor"; espaco: string; setor: string; nome: string; lugares: number }
  | { tipo: "lugares"; espaco: string; setor: string; nome: string; antes: number; depois: number }
  | { tipo: "editar"; espaco: string; antes: DadosDoEspaco; depois: DadosDoEspaco }
  | { tipo: "arquivar"; espaco: string; arquivado: boolean }
  | { tipo: "sala"; espaco: string; sala: string; nome: string; renomeada: { id: string; antes: string } | null };
type DadosDoEspaco = { cidade: string | null; uf: string | null; endereco: string | null; fuso: string };

// ─── Eventos ────────────────────────────────────────────────────────────────

/** Faz o pedido: informar e filtrar só leem; criar, renomear e sessão gravam e devolvem a mudança. */
export async function resolverEvento(a: Autorizado, intencao: Intencao, eventos: EventoDoAssistente[]): Promise<object> {
  const t = a.ticketeria;
  const evento = "evento" in intencao ? eventos.find(e => e.id === intencao.evento)! : null;

  if (intencao.acao === "filtrar") return { filtro: intencao.recorte };
  if (intencao.acao === "colunas") return { colunas: intencao.colunas };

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
export async function desfazerEvento(a: Autorizado, bruta: unknown, eventos: EventoDoAssistente[]): Promise<object> {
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

// ─── Espaços ────────────────────────────────────────────────────────────────

/** Faz o pedido dos espaços: informar e arquivados só leem; criar, renomear e setor gravam e devolvem a mudança. */
export async function resolverEspaco(a: Autorizado, intencao: IntencaoDeEspaco, espacos: EspacoDoAssistente[]): Promise<object> {
  const t = a.ticketeria;
  const espaco = "espaco" in intencao ? espacos.find(e => e.id === intencao.espaco)! : null;

  if (intencao.acao === "arquivados") return { arquivados: true };
  if (intencao.acao === "colunas") return { colunas: intencao.colunas };

  if (intencao.acao === "informar" && espaco) {
    const { count } = await t.from("ticketeria_sessoes").select("id", { count: "exact", head: true }).eq("local_id", espaco.id).is("cancelada_em", null).gte("inicio", new Date().toISOString());
    return { foco: { espaco: espaco.id, arquivado: espaco.arquivado, sessoesPorVir: count ?? 0 } };
  }

  if (intencao.acao === "criar") {
    const leitura = lerLocal({ nome: intencao.nome, endereco: "", cidade: intencao.cidade ?? "", uf: intencao.uf ?? "", fuso: "America/Sao_Paulo" });
    if (!leitura.ok) return { aviso: leitura.erro };
    const { data, error } = await t.from("ticketeria_locais").insert({ organization_id: a.loja.organization_id, loja_id: a.loja.id, ...leitura.valor }).select("id").single();
    if (error || !data) return { aviso: mensagemDoErroDoEvento(error ?? {}) };
    return { mudanca: { tipo: "criar", espaco: data.id, nome: leitura.valor.nome } satisfies MudancaDoEspaco };
  }

  if (intencao.acao === "renomear" && espaco) {
    const leitura = lerLocal({ nome: intencao.nome, endereco: "", cidade: "", uf: "", fuso: "America/Sao_Paulo" });
    if (!leitura.ok) return { aviso: leitura.erro };
    const { error } = await t.from("ticketeria_locais").update({ nome: leitura.valor.nome }).eq("id", espaco.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { mudanca: { tipo: "renomear", espaco: espaco.id, antes: espaco.titulo, depois: leitura.valor.nome } satisfies MudancaDoEspaco };
  }

  if (intencao.acao === "setor" && espaco) {
    if (espaco.arquivado) return { aviso: `${espaco.titulo} está arquivado.` };
    if (espaco.salas.length > 1 && !intencao.sala) return { aviso: `Diga a sala: ${espaco.salas.map(s => s.titulo).join(" ou ")}.` };
    const sala = intencao.sala ?? espaco.salas[0]?.id;
    if (!sala) return { aviso: `${espaco.titulo} não tem sala em uso.` };
    const leitura = lerSetor({ nome: intencao.nome, lugares: String(intencao.lugares) });
    if (!leitura.ok) return { aviso: leitura.erro };
    // Setor que já existe na sala (mesmo nome): muda os lugares ("Plateia com 350 lugares").
    const { data: existentes } = await t.from("ticketeria_setores").select("id, nome, lugares").eq("local_id", espaco.id).eq("sala_id", sala).eq("arquivado", false);
    const mesmo = (existentes ?? []).find(x => x.nome.trim().toLowerCase() === leitura.valor.nome.trim().toLowerCase());
    if (mesmo) {
      if (mesmo.lugares === leitura.valor.lugares) return { aviso: `${mesmo.nome} já tem ${mesmo.lugares.toLocaleString("pt-BR")} lugares.` };
      const { error } = await t.from("ticketeria_setores").update({ lugares: leitura.valor.lugares }).eq("id", mesmo.id);
      return error ? { aviso: mensagemDoErroDoEvento(error) } : { mudanca: { tipo: "lugares", espaco: espaco.id, setor: mesmo.id, nome: mesmo.nome, antes: mesmo.lugares, depois: leitura.valor.lugares } satisfies MudancaDoEspaco };
    }
    const { data, error } = await t.from("ticketeria_setores").insert({ organization_id: a.loja.organization_id, local_id: espaco.id, sala_id: sala, ...leitura.valor }).select("id").single();
    if (error || !data) return { aviso: mensagemDoErroDoEvento(error ?? {}) };
    return { mudanca: { tipo: "setor", espaco: espaco.id, setor: data.id, nome: leitura.valor.nome, lugares: leitura.valor.lugares } satisfies MudancaDoEspaco };
  }

  if (intencao.acao === "editar" && espaco) {
    const { data: atual } = await t.from("ticketeria_locais").select("nome, cidade, uf, endereco, fuso").eq("id", espaco.id).maybeSingle();
    if (!atual) return { aviso: "Não achei esse espaço." };
    const depois: DadosDoEspaco = {
      cidade: intencao.cidade ?? atual.cidade, uf: intencao.uf ?? (intencao.cidade ? null : atual.uf), endereco: intencao.endereco ?? atual.endereco, fuso: intencao.fuso ?? atual.fuso,
    };
    const leitura = lerLocal({ nome: atual.nome, endereco: depois.endereco ?? "", cidade: depois.cidade ?? "", uf: depois.uf ?? "", fuso: depois.fuso });
    if (!leitura.ok) return { aviso: leitura.erro };
    const { error } = await t.from("ticketeria_locais").update({ cidade: leitura.valor.cidade, uf: leitura.valor.uf, endereco: leitura.valor.endereco, fuso: leitura.valor.fuso }).eq("id", espaco.id);
    const antes: DadosDoEspaco = { cidade: atual.cidade, uf: atual.uf, endereco: atual.endereco, fuso: atual.fuso };
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { mudanca: { tipo: "editar", espaco: espaco.id, antes, depois: { cidade: leitura.valor.cidade, uf: leitura.valor.uf, endereco: leitura.valor.endereco, fuso: leitura.valor.fuso } } satisfies MudancaDoEspaco };
  }

  if (intencao.acao === "arquivar" && espaco) {
    if (espaco.arquivado === intencao.arquivar) return { aviso: intencao.arquivar ? `${espaco.titulo} já está arquivado.` : `${espaco.titulo} já está em uso.` };
    const { error } = await t.from("ticketeria_locais").update({ arquivado: intencao.arquivar }).eq("id", espaco.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { mudanca: { tipo: "arquivar", espaco: espaco.id, arquivado: intencao.arquivar } satisfies MudancaDoEspaco };
  }

  if (intencao.acao === "sala" && espaco) {
    if (espaco.arquivado) return { aviso: `${espaco.titulo} está arquivado.` };
    const leitura = lerNomeDaSala(intencao.nome);
    if (!leitura.ok) return { aviso: leitura.erro };
    const { data: salas } = await t.from("ticketeria_salas").select("id, nome, ordem, arquivado").eq("local_id", espaco.id);
    const lista = salas ?? [];
    if (lista.some(x => !x.arquivado && x.nome.trim().toLowerCase() === leitura.nome.toLowerCase())) return { aviso: `${espaco.titulo} já tem a ${leitura.nome}.` };
    // Dividir o espaço: a única sala, ainda com o nome padrão, vira "Sala 1" (a mesma regra da tela).
    const emUso = lista.filter(x => !x.arquivado);
    const unica = emUso.length === 1 && nomeDaPrimeiraAoDividir(emUso[0].nome) !== emUso[0].nome ? emUso[0] : null;
    if (unica) { const { error } = await t.from("ticketeria_salas").update({ nome: nomeDaPrimeiraAoDividir(unica.nome) }).eq("id", unica.id); if (error) return { aviso: mensagemDoErroDoEvento(error) }; }
    const ordem = lista.reduce((maior, x) => Math.max(maior, x.ordem), -1) + 1;
    const { data, error } = await t.from("ticketeria_salas").insert({ organization_id: a.loja.organization_id, local_id: espaco.id, nome: leitura.nome, ordem }).select("id").single();
    if (error || !data) return { aviso: mensagemDoErroDoEvento(error ?? {}) };
    return { mudanca: { tipo: "sala", espaco: espaco.id, sala: data.id, nome: leitura.nome, renomeada: unica ? { id: unica.id, antes: unica.nome } : null } satisfies MudancaDoEspaco };
  }

  return { aviso: "Não achei esse espaço." };
}

/** Volta uma mudança do assistente: só a feita há menos de uma hora. */
export async function desfazerEspaco(a: Autorizado, bruta: unknown, espacos: EspacoDoAssistente[]): Promise<object> {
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
  if (m.tipo === "lugares" && typeof m.setor === "string" && UUID.test(m.setor) && typeof m.antes === "number") {
    const { error } = await t.from("ticketeria_setores").update({ lugares: m.antes }).eq("id", m.setor).eq("local_id", espaco.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { desfeito: true };
  }
  if (m.tipo === "editar" && m.antes && typeof m.antes === "object") {
    const d = m.antes as Record<string, unknown>;
    const texto = (v: unknown) => (typeof v === "string" ? v : "");
    const leitura = lerLocal({ nome: espaco.titulo, endereco: texto(d.endereco), cidade: texto(d.cidade), uf: texto(d.uf), fuso: texto(d.fuso) || "America/Sao_Paulo" });
    if (!leitura.ok) return { aviso: "Não deu para desfazer." };
    const { error } = await t.from("ticketeria_locais").update({ cidade: leitura.valor.cidade, uf: leitura.valor.uf, endereco: leitura.valor.endereco, fuso: leitura.valor.fuso }).eq("id", espaco.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { desfeito: true };
  }
  if (m.tipo === "arquivar" && typeof m.arquivado === "boolean") {
    const { error } = await t.from("ticketeria_locais").update({ arquivado: !m.arquivado }).eq("id", espaco.id);
    return error ? { aviso: mensagemDoErroDoEvento(error) } : { desfeito: true };
  }
  if (m.tipo === "sala" && typeof m.sala === "string" && UUID.test(m.sala)) {
    const [{ data }, { count }] = await Promise.all([
      t.from("ticketeria_salas").select("created_at").eq("id", m.sala).eq("local_id", espaco.id).maybeSingle(),
      t.from("ticketeria_setores").select("id", { count: "exact", head: true }).eq("sala_id", m.sala),
    ]);
    if (!recente(data?.created_at) || (count ?? 0) > 0) return { aviso: "Essa sala já mudou: arquive-a." };
    const { error } = await t.from("ticketeria_salas").delete().eq("id", m.sala);
    if (error) return { aviso: "Essa sala já está em uso: arquive-a." };
    const r = m.renomeada as { id?: unknown; antes?: unknown } | null;
    if (r && typeof r.id === "string" && UUID.test(r.id) && typeof r.antes === "string") await t.from("ticketeria_salas").update({ nome: r.antes }).eq("id", r.id).eq("local_id", espaco.id);
    return { desfeito: true };
  }
  return { aviso: "Não deu para desfazer." };
}

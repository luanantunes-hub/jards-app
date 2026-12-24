import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { abrirGasto } from "@/lib/ticketeria/gasto-da-ia";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { validarIntencao, type EventoDoAssistente } from "@/lib/ticketeria/assistente";
import { validarIntencaoDeEspaco, type EspacoDoAssistente } from "@/lib/ticketeria/assistente-espacos";
import { DESTINOS, type Pedido, type Tela } from "@/lib/ticketeria/assistente-programacao";
import { diasDoPeriodo, type EventoExtraido } from "@/lib/ticketeria/extrair-evento";

// Quando o atalho local do chat da Programação (lib/ticketeria/assistente-programacao.ts) não entende a frase, o Claude (Haiku,
// rápido e barato) só a traduz num pedido: ir a uma tela, ou uma ação de evento ou de espaço. Recebe os nomes dos eventos e dos
// espaços e a data de hoje; nunca compradores nem números. O pedido passa pela mesma validação do atalho. Sem ANTHROPIC_API_KEY,
// a IA fica desligada.

const RespostaZ = z.object({
  acao: z.enum(["tela", "informar_evento", "filtrar", "colunas", "criar_evento", "renomear_evento", "sessao", "informar_espaco", "arquivados", "criar_espaco", "renomear_espaco", "setor", "editar_espaco", "arquivar_espaco", "sala", "fora"]),
  tela: z.enum(DESTINOS).nullable(),
  evento: z.string().nullable(),
  espaco: z.string().nullable(),
  sala: z.string().nullable(),
  nome: z.string().nullable(),
  situacao: z.enum(["rascunho", "publicado", "cancelado"]).nullable(),
  quando: z.enum(["hoje", "semana", "mes", "sem_sessao"]).nullable(),
  ordem: z.enum(["vendas", "data", "nome"]).nullable(),
  mostrar: z.array(z.enum(["quando", "onde", "preco", "sessoes", "vendidos", "situacao", "cidade", "lugares", "salas", "setores", "fuso"])),
  tirar: z.array(z.enum(["quando", "onde", "preco", "sessoes", "vendidos", "situacao", "cidade", "lugares", "salas", "setores", "fuso"])),
  so: z.boolean(),
  dia: z.string().nullable(),
  hora: z.string().nullable(),
  cidade: z.string().nullable(),
  uf: z.string().nullable(),
  lugares: z.number().int().nullable(),
  endereco: z.string().nullable(),
  fuso: z.enum(["America/Sao_Paulo", "America/Manaus", "America/Rio_Branco", "America/Noronha"]).nullable(),
  arquivar: z.enum(["arquivar", "desarquivar", "nada"]),
});
// A API aceita no máximo 16 campos que podem ser null (ou de tipos mistos) num esquema: passou disso, ela recusa TODO pedido
// (aconteceu em 18/12/2026, com 19). Listas vazias, false e "nada" fazem o papel do null onde dá. Teste: ticketeria-assistente-ia-esquema.

const SISTEMA = [
  "Você traduz o pedido de quem programa eventos e cuida de espaços (teatros, casas de show) numa ação. Responda só o JSON pedido; campos que não se aplicam ficam null.",
  "- tela: a pessoa quer ver uma tela: eventos (a lista de eventos), espacos (a lista de espaços) ou vendas (como cada dia da semana vende).",
  "- informar_evento: a pessoa quer saber de um evento. evento = o id.",
  "- filtrar: a pessoa quer um recorte da lista de eventos. Qualquer combinação de: situacao (rascunho, publicado, cancelado); quando (hoje, semana = até domingo, mes = até o fim do mês, sem_sessao = sem sessão por vir); ordem (vendas = do mais vendido, data = da sessão mais próxima, nome = de A a Z).",
  "- colunas: a pessoa quer pôr ou tirar colunas da lista aberta (Tela aberta, no pedido). Na de eventos: mostrar e tirar = listas de: quando (data e hora da próxima sessão), onde (local e cidade), preco (quanto custa o ingresso), sessoes (quantas sessões por vir), vendidos (ingressos vendidos de quantos lugares), situacao (rascunho, publicado, cancelado). Na de espaços: cidade, lugares (capacidade), salas, setores, sessoes (sessões por vir), fuso. so = true se a pessoa quer só as citadas. Fora de colunas: mostrar e tirar = listas vazias, so = false.",
  "- criar_evento: um evento novo. nome = o nome do evento, como a pessoa escreveu.",
  "- renomear_evento: trocar o nome de um evento. evento = o id; nome = o nome novo.",
  "- sessao: uma sessão nova de um evento. evento = o id; dia = AAAA-MM-DD (a partir de hoje); hora = HH:MM, ou null se a pessoa não disse.",
  "- informar_espaco: a pessoa quer ver um espaço. espaco = o id.",
  "- arquivados: a pessoa quer ver os espaços arquivados.",
  "- criar_espaco: um espaço novo. nome; cidade e uf (sigla) se a pessoa disse.",
  "- renomear_espaco: trocar o nome de um espaço. espaco = o id; nome = o nome novo.",
  "- setor: um setor novo num espaço (Plateia, Pista, Balcão), ou mudar os lugares de um setor que já existe (mesmo nome). espaco = o id; sala = o id da sala se a pessoa disse; nome; lugares.",
  "- editar_espaco: mudar a cidade, o estado (uf), o endereço ou o fuso de um espaço. espaco = o id; só os campos ditos.",
  "- arquivar_espaco: arquivar (arquivar = \"arquivar\") ou tirar do arquivo (\"desarquivar\") um espaço. espaco = o id. Fora disso, arquivar = \"nada\".",
  "- sala: uma sala nova num espaço. espaco = o id; nome = o nome da sala.",
  "Sem espaço na frase, vale o \"Espaço em foco\" do pedido, se houver.",
  "- fora: qualquer outra coisa.",
].join("\n");

export type ResultadoDoAssistente = { tipo: "ok"; pedido: Pedido } | { tipo: "fora" } | { tipo: "erro"; motivo: "desligada" | "ocupada" | "falha" | "teto" };

/** O pedido validado: a resposta da IA vira o mesmo formato do atalho local, conferido contra os eventos e espaços da loja. */
function paraPedido(r: z.infer<typeof RespostaZ>, eventos: readonly EventoDoAssistente[], espacos: readonly EspacoDoAssistente[], hoje: string, aberta: Tela): Pedido | null {
  if (r.acao === "tela") return r.tela ? { alvo: "tela", tela: r.tela } : null;
  if (r.acao === "colunas" && aberta === "espacos") {
    const intencao = validarIntencaoDeEspaco(r, espacos);
    if (intencao) return { alvo: "espacos", intencao };
  }
  const doEvento = { informar_evento: "informar", filtrar: "filtrar", colunas: "colunas", criar_evento: "criar", renomear_evento: "renomear", sessao: "sessao" } as const;
  if (r.acao in doEvento) {
    const intencao = validarIntencao({ ...r, acao: doEvento[r.acao as keyof typeof doEvento], titulo: r.nome }, eventos, hoje);
    return intencao ? { alvo: "eventos", intencao } : null;
  }
  const doEspaco = { informar_espaco: "informar", arquivados: "arquivados", criar_espaco: "criar", renomear_espaco: "renomear", setor: "setor", editar_espaco: "editar", arquivar_espaco: "arquivar", sala: "sala" } as const;
  if (r.acao in doEspaco) {
    const intencao = validarIntencaoDeEspaco({ ...r, acao: doEspaco[r.acao as keyof typeof doEspaco], arquivar: r.arquivar === "nada" ? null : r.arquivar === "arquivar" }, espacos);
    return intencao ? { alvo: "espacos", intencao } : null;
  }
  return null;
}

export async function entenderComClaude(organizacao: string, frase: string, eventos: readonly EventoDoAssistente[], espacos: readonly EspacoDoAssistente[], hoje: string, aberta: Tela = "eventos", foco: string | null = null): Promise<ResultadoDoAssistente> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const semana = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(new Date(`${hoje}T12:00:00Z`));
  const contexto = [
    `Hoje: ${hoje} (${semana}).`,
    `Eventos: ${eventos.length ? eventos.map(e => `${e.id} = ${e.titulo}`).join("; ") : "nenhum"}.`,
    `Espaços: ${espacos.length ? espacos.map(e => `${e.id} = ${e.titulo}${e.salas.length > 1 ? ` (salas: ${e.salas.map(s => `${s.id} = ${s.titulo}`).join(", ")})` : ""}`).join("; ") : "nenhum"}.`,
    `Tela aberta: ${aberta === "espacos" ? "espaços" : "eventos"}.`,
    ...(foco ? [`Espaço em foco: ${foco}.`] : []),
    `Pedido: ${frase}`,
  ].join("\n");
  const gasto = await abrirGasto(organizacao, "leitura");
  if (typeof gasto === "string") return { tipo: "erro", motivo: gasto };
  try {
    const resposta = await new Anthropic().messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 1500,
      system: SISTEMA,
      messages: [{ role: "user", content: contexto }],
      output_config: { effort: "low", format: zodOutputFormat(RespostaZ) },
    });
    gasto.somar(resposta.model, resposta.usage);
    console.info(`[ticketeria] chat da programação por IA: ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
    const r = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
    if (!r || r.acao === "fora") return { tipo: "fora" };
    const pedido = paraPedido(r, eventos, espacos, hoje, aberta);
    return pedido ? { tipo: "ok", pedido } : { tipo: "fora" };
  } catch (erro) {
    gasto.falhou(erro);
    if (erro instanceof Anthropic.RateLimitError) return { tipo: "erro", motivo: "ocupada" };
    if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
    console.error("[ticketeria] chat da programação por IA:", erro instanceof Error ? erro.message : erro);
    return { tipo: "erro", motivo: "falha" };
  } finally {
    await gasto.fechar();
  }
}

// ─── Evento novo descrito numa frase ────────────────────────────────────────
// O painel de evento novo lê a frase primeiro com o atalho local (extrair-evento.ts); a IA só completa o que ele não achou. Recebe só
// a frase, os nomes dos espaços e a data de hoje.

const EventoZ = z.object({
  titulo: z.string().nullable(),
  espaco: z.string().nullable(),
  espaco_novo: z.string().nullable(),
  cidade: z.string().nullable(),
  uf: z.string().nullable(),
  datas: z.array(z.string()),
  periodo_de: z.string().nullable(),
  periodo_ate: z.string().nullable(),
  dias_da_semana: z.array(z.number().int()),
  horas: z.array(z.string()),
  duracao_minutos: z.number().int().nullable(),
  lugares: z.number().int().nullable(),
  preco_reais: z.number().nullable(),
  meia: z.boolean().nullable(),
});

const SISTEMA_DO_EVENTO = [
  "Você lê a descrição de um evento (teatro, show, festa) que um produtor escreveu e devolve os campos. Responda só o JSON pedido; o que a frase não diz fica null (datas: lista vazia). Não invente.",
  "- titulo: o nome do evento, como a pessoa escreveu.",
  "- espaco: o id de um espaço da lista, se a frase cita um deles; espaco_novo: o nome do lugar, se não é nenhum da lista.",
  "- cidade e uf (sigla do estado) do lugar, se a frase disse.",
  "- datas: os dias soltos, AAAA-MM-DD, a partir de hoje. Temporada (\"estreia 7 de janeiro e vai até 13 de maio\"): datas vazia, periodo_de e periodo_ate (AAAA-MM-DD) e dias_da_semana (0 = domingo … 6 = sábado; os 7 se a frase diz todo dia; lista vazia se a frase não diz).",
  "- horas: as horas de sessão do dia, HH:MM (\"às 15h e às 16h\" = [\"15:00\", \"16:00\"]); duracao_minutos: quanto dura cada sessão (\"uma hora e meia\" = 90). \"Meia\" de \"hora e meia\" não é meia-entrada.",
  "- lugares: quantos lugares ou ingressos; preco_reais: o preço da inteira (0 se gratuito); meia: true se há meia-entrada, false se a frase diz que não.",
].join("\n");

export type EventoDaIA = EventoExtraido;

/** O evento descrito, pela IA; null quando ela está desligada ou não deu. Os campos são conferidos aqui. */
export async function extrairEventoComClaude(organizacao: string, texto: string, espacos: readonly EspacoDoAssistente[], hoje: string): Promise<EventoDaIA | null> {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const contexto = [`Hoje: ${hoje}.`, `Espaços: ${espacos.filter(e => !e.arquivado).map(e => `${e.id} = ${e.titulo}`).join("; ") || "nenhum"}.`, `Descrição: ${texto}`].join("\n");
  const gasto = await abrirGasto(organizacao, "leitura");
  if (typeof gasto === "string") return null;
  try {
    const resposta = await new Anthropic().messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 1500,
      system: SISTEMA_DO_EVENTO,
      messages: [{ role: "user", content: contexto }],
      output_config: { effort: "low", format: zodOutputFormat(EventoZ) },
    });
    gasto.somar(resposta.model, resposta.usage);
    console.info(`[ticketeria] evento novo por IA: ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
    const r = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
    if (!r) return null;
    const texto200 = (v: string | null) => (v ? v.trim().slice(0, 200) || null : null);
    const limite = new Date(`${hoje}T12:00:00Z`); limite.setUTCFullYear(limite.getUTCFullYear() + 2);
    const ateLimite = limite.toISOString().slice(0, 10);
    const ehDia = (d: string | null): d is string => Boolean(d && /^\d{4}-\d{2}-\d{2}$/.test(d));
    const semana = [...new Set(r.dias_da_semana.filter(d => d >= 0 && d <= 6))].sort((a, b) => a - b);
    const periodo = ehDia(r.periodo_de) && ehDia(r.periodo_ate) && r.periodo_de >= hoje && r.periodo_de < r.periodo_ate && r.periodo_ate <= ateLimite
      ? { de: r.periodo_de, ate: r.periodo_ate, semana: semana.length ? semana : null, semanas: null, pular: [], conferido: false } : null;
    const horas = [...new Set(r.horas.filter(h => /^([01]\d|2[0-3]):[0-5]\d$/.test(h)))].sort().slice(0, 8);
    return {
      titulo: texto200(r.titulo),
      evento: null,
      espaco: r.espaco && espacos.some(e => e.id === r.espaco && !e.arquivado) ? r.espaco : null,
      espacoNovo: texto200(r.espaco_novo),
      cidade: r.cidade ? r.cidade.trim().slice(0, 120) || null : null,
      uf: r.uf && /^[A-Z]{2}$/.test(r.uf.toUpperCase()) ? r.uf.toUpperCase() : null,
      datas: periodo ? diasDoPeriodo(periodo) : [...new Set(r.datas.filter(d => ehDia(d) && d >= hoje && d <= ateLimite))].sort().slice(0, 60),
      periodo,
      hora: horas[0] ?? null,
      horas,
      duracao: r.duracao_minutos && r.duracao_minutos >= 5 && r.duracao_minutos <= 1440 ? r.duracao_minutos : null,
      lugares: r.lugares && r.lugares >= 1 && r.lugares <= 200_000 ? r.lugares : null,
      preco: r.preco_reais !== null && r.preco_reais >= 0 && r.preco_reais <= 100_000 ? Math.round(r.preco_reais * 100) : null,
      meia: r.meia,
    };
  } catch (erro) {
    gasto.falhou(erro);
    console.error("[ticketeria] evento novo por IA:", erro instanceof Error ? erro.message : erro);
    return null;
  } finally {
    await gasto.fechar();
  }
}

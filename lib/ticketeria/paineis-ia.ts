import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { abrirGasto } from "@/lib/ticketeria/gasto-da-ia";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod/v4";
import { AGRUPAMENTOS, CATALOGO, ESCALAS, MEDIDAS, PERIODOS, SITUACOES, VISUAIS, painelPronto, validarReceita, type Agrupamento, type FonteQueFalta, type Medida, type Periodo, type Receita, type Visual } from "@/lib/ticketeria/paineis";

// A pergunta que não tem atalho vira painel com o Claude: primeiro o Haiku (rápido e barato); se a resposta não passar na
// validação, uma segunda tentativa com o Sonnet, dizendo o que estava errado. O modelo recebe só o vocabulário, o catálogo,
// os nomes dos eventos e a receita do painel aberto: nunca os dados de compradores nem os números da loja.
// Sem ANTHROPIC_API_KEY, a IA fica desligada e os painéis prontos continuam funcionando.

const MODELO_RAPIDO = "claude-haiku-5-5";
const MODELO_RESERVA = "claude-sonnet-5-5";

const chaves = <T extends string>(o: Record<T, unknown>) => Object.keys(o) as [T, ...T[]];
const AgrupamentoZ = z.enum(chaves<Agrupamento>(AGRUPAMENTOS));
const BlocoZ = z.object({
  tipo: z.enum(["grafico", "sessoes", "pedidos"]),
  visual: z.enum(chaves<Visual>(VISUAIS)).nullable(),
  serie: AgrupamentoZ.nullable(),
  filtros: z.array(z.object({ campo: AgrupamentoZ, valor: z.string() })),
  titulo: z.string(),
  medida: z.enum(chaves<Medida>(MEDIDAS)).nullable(),
  por: AgrupamentoZ.nullable(),
  escala: z.enum(ESCALAS).nullable(),
  situacao: z.enum(SITUACOES).nullable(),
  comparar: z.boolean(),
  limite: z.number().int(),
});
// A API aceita no máximo 16 campos que podem ser nulos num formato de resposta: só os de lista fechada (enum) ficam nulos; texto vazio,
// lista vazia, falso e limite 0 querem dizer "nada" (18/12/2026: com 19, toda pergunta que ia para a IA falhava com erro 400).
const RespostaZ = z.object({
  acao: z.enum(["usar", "novo", "conversa", "falta", "fora"]),
  ajuste: z.boolean(),
  usar: z.string(),
  periodo: z.enum(chaves<Periodo>(PERIODOS)).nullable(),
  evento: z.string(),
  titulo: z.string(),
  blocos: z.array(BlocoZ),
  falta_o_que: z.string(),
  falta_fonte: z.enum(["meta", "google_ads", "anuncios", "nenhuma"]).nullable(),
  alternativas: z.array(z.string()),
});
type Resposta = z.infer<typeof RespostaZ>;

export type ResultadoDaIa =
  | { tipo: "usar"; id: string; periodo?: Periodo; evento?: string }
  | { tipo: "novo"; receita: Receita; ajuste: boolean }
  | { tipo: "fora" }
  /** Pede estimativa, plano, opinião ou explicação: quem responde é a conversa (conversa-ia.ts), em texto. */
  | { tipo: "conversa" }
  | { tipo: "falta"; oQue: string; fonte: FonteQueFalta; alternativas: string[] }
  | { tipo: "erro"; motivo: "desligada" | "ocupada" | "nao_entendi" | "falha" | "teto" };

const SISTEMA = [
  "Você transforma a pergunta de quem vende ingressos num painel. Nunca responde em texto: escolhe um painel pronto ou monta um novo com o vocabulário abaixo.",
  "Responda só o JSON pedido.",
  "- acao \"usar\": a pergunta é atendida por um painel pronto; ponha o id em usar (e periodo/evento se a pergunta disser).",
  "- acao \"novo\": monte titulo (curto, até 40 letras, sem ponto final), periodo, evento (o id, ou null) e de 1 a 6 blocos.",
  "- acao \"conversa\": a pergunta não se responde com um gráfico do que já foi vendido, e sim com raciocínio em texto: estimar, prever ou simular (demanda, público, preço ou receita de um show ou evento que ainda não existe ou não está à venda), planejar, decidir, pedir opinião, ideia, explicação ou comparação com o mercado. Ex.: \"quantas pessoas viriam num show de jazz\", \"previsão de demanda de um show novo\", \"dá para fazer duas sessões no sábado\", \"quanto cobrar por um festival\". Previsão nunca é \"falta\".",
  "- acao \"falta\": a pergunta quer ver um dado que já teria de estar guardado e que não está nas medidas nem nos agrupamentos abaixo (ex.: idade, gênero ou cidade de quem compra, curtidas e seguidores das redes, concorrentes). Não invente um painel parecido: diga em falta_o_que o que falta (curto, minúsculo, ex.: \"a idade de quem compra\"), em falta_fonte de onde viria (meta ou google_ads para anúncios dessas redes, anuncios para anúncios sem rede dita, nenhuma para o resto) e em alternativas até 3 perguntas curtas, sem ponto final, que os dados de hoje respondem e que chegam perto do que a pessoa queria.",
  "- Com um painel aberto, a pergunta pode ser um ajuste dele (tirar, pôr ou trocar um bloco, mudar o desenho, a ordem, o período, o evento ou o título; ex.: \"tira o gráfico de cupom\", \"põe a lotação no começo\", \"troca a rosca por barras\"). Aí acao = novo, ajuste = true e a receita inteira volta com o resto igual (mesmo título, salvo se a pessoa pedir outro). Pergunta sobre outro assunto não é ajuste: ajuste = false.",
  "- acao \"fora\": a pergunta não é sobre vendas, compras, sessões, porta, público ou divulgação.",
  "Blocos (campos que não se aplicam ficam null). O bloco principal é o grafico, montado como Lego:",
  "- grafico: visual, medida, por (o agrupamento do eixo, das fatias ou das linhas da tabela), serie (uma segunda separação: uma cor por valor), filtros (lista de {campo, valor}: só o que tiver aquele valor; valor é o nome como a pessoa vê, ex.: canal Instagram, pagamento Pix, tipo_ingresso Meia, evento com o título), titulo (opcional, curto), limite (quantas barras/fatias/linhas), comparar (só no numero: compara com o período anterior).",
  `  Visuais: ${Object.entries(VISUAIS).map(([k, v]) => `${k} (${v})`).join(", ")}.`,
  "  numero não usa por nem serie. barras, rosca e tabela precisam de por (tabela com serie vira tabela cruzada). empilhadas e calor precisam de por e serie. linha anda no tempo: por = dia, semana, mes, hora ou dia_da_semana, e serie opcional para várias linhas.",
  "  Escolha o visual pela pergunta: quanto foi = numero; comparar grupos = barras; como mudou no tempo = linha; parte do todo = rosca (só medidas que somam: vendido, ingressos, pedidos, presentes); dois cortes juntos = empilhadas ou tabela; quando acontece (dia da semana × hora) = calor.",
  "- sessoes: as próximas sessões com a ocupação; limite.",
  "Campo que não se aplica: null nas listas fechadas; texto vazio, lista vazia, false ou limite 0 (= o padrão) nos outros.",
  "- pedidos: a lista das compras; situacao (todas, pago, aguardando, cancelado); limite.",
  `Medidas: ${Object.entries(MEDIDAS).map(([k, v]) => `${k} (${v})`).join(", ")}.`,
  "  lugares_livres = quantos lugares ainda estão à venda nas sessões por vir (responde \"quanto falta para esgotar\": monte lugares_livres e ocupacao em numero e o bloco sessoes, com o evento da pergunta); só em numero, sem filtros. ocupacao = % dos lugares das sessões que foi vendido; presentes = ingressos que passaram pela porta; comparecimento = % dos vendidos que entrou (só sessões que já começaram); novos = compradores na primeira compra; voltaram = compradores que já tinham comprado antes.",
  "  Marketing: gasto (Meta Ads, Google Ads e ações cadastradas), impressoes, alcance e cliques (dos anúncios), visitas (do site, pelo Google Analytics), emails_enviados, aberturas e cliques_email (dos e-mails de divulgação), custo_por_ingresso (gasto ÷ ingressos vendidos). Elas só se separam por dia, semana, mes, dia_da_semana, canal (a rede ou o canal da ação), evento e campanha; custo_por_ingresso não se separa por canal. Para ver gasto e vendas juntos, use dois blocos (um gráfico não mistura escalas). Monte o bloco mesmo que a conexão não exista: o painel mostra o convite para conectar.",
  `Agrupamentos: ${Object.entries(AGRUPAMENTOS).map(([k, v]) => `${k} (${v})`).join(", ")}.`,
  `Períodos: ${Object.entries(PERIODOS).map(([k, v]) => `${k} (${v})`).join(", ")}.`,
  "Painéis prontos:",
  ...CATALOGO.map(p => `- ${p.id}: ${p.receita.titulo}${p.precisaEvento ? " (precisa de evento)" : ""}`),
].join("\n");

function interpretar(r: Resposta, idsDosEventos: string[]): ResultadoDaIa | string {
  if (r.acao === "fora") return { tipo: "fora" };
  if (r.acao === "conversa") return { tipo: "conversa" };
  if (r.acao === "falta") {
    const alternativas = (r.alternativas ?? []).map(a => a.trim().replace(/[.?!]+$/, "").slice(0, 80)).filter(Boolean).slice(0, 3);
    return { tipo: "falta", oQue: (r.falta_o_que ?? "").trim().replace(/\.$/, "").slice(0, 80) || "esse dado", fonte: r.falta_fonte ?? "nenhuma", alternativas };
  }
  const evento = r.evento && idsDosEventos.includes(r.evento) ? r.evento : undefined;
  if (r.acao === "usar") {
    const pronto = r.usar ? painelPronto(r.usar) : null;
    if (!pronto) return `O painel "${r.usar}" não existe. Use um id da lista ou monte um novo.`;
    if (pronto.precisaEvento && !evento) return "O painel de evento precisa do id de um evento da lista.";
    return { tipo: "usar", id: pronto.id, ...(r.periodo ? { periodo: r.periodo } : {}), ...(evento ? { evento } : {}) };
  }
  const blocos = r.blocos.map(b => ({ ...b, limite: b.limite > 0 ? b.limite : null, titulo: b.titulo.trim() || null, filtros: b.filtros.length ? b.filtros : null }));
  const receita = validarReceita({ titulo: r.titulo, periodo: r.periodo, evento: r.evento || null, blocos }, idsDosEventos);
  if (!receita) return "Nenhum bloco é válido: o grafico precisa de visual e medida; barras, rosca e tabela precisam de por; empilhadas e calor precisam de por e serie.";
  return { tipo: "novo", receita, ajuste: r.ajuste === true };
}

export async function perguntarAoClaude(organizacao: string, pergunta: string, eventos: { id: string; titulo: string }[], aberto: Receita | null): Promise<ResultadoDaIa> {
  if (!process.env.ANTHROPIC_API_KEY) return { tipo: "erro", motivo: "desligada" };
  const cliente = new Anthropic();
  const contexto = [
    `Eventos da loja: ${eventos.length ? eventos.map(e => `${e.id} = ${e.titulo}`).join("; ") : "nenhum"}.`,
    aberto ? `Painel aberto agora (a pergunta pode ser um ajuste dele): ${JSON.stringify(aberto)}` : "",
    `Pergunta: ${pergunta}`,
  ].filter(Boolean).join("\n");
  const ids = eventos.map(e => e.id);
  const mensagens: Anthropic.MessageParam[] = [{ role: "user", content: contexto }];

  const gasto = await abrirGasto(organizacao, "leitura");
  if (typeof gasto === "string") return { tipo: "erro", motivo: gasto };
  try {
    for (const modelo of [MODELO_RAPIDO, MODELO_RESERVA]) {
      try {
        const resposta = await cliente.messages.parse({
          model: modelo,
          max_tokens: 2000,
          system: SISTEMA,
          messages: mensagens,
          output_config: { effort: "low", format: zodOutputFormat(RespostaZ) },
        });
        gasto.somar(resposta.model, resposta.usage);
        console.info(`[ticketeria] painel por IA (${modelo}): ${resposta.usage.input_tokens} + ${resposta.usage.output_tokens} tokens`);
        const r = resposta.stop_reason === "refusal" ? null : resposta.parsed_output;
        const resultado = r ? interpretar(r, ids) : "A resposta não veio no formato pedido.";
        if (typeof resultado !== "string") return resultado;
        // A segunda tentativa vê a primeira e o que estava errado.
        mensagens.push({ role: "assistant", content: JSON.stringify(r ?? {}) }, { role: "user", content: `${resultado} Responda de novo.` });
      } catch (erro) {
        gasto.falhou(erro);
        if (erro instanceof Anthropic.RateLimitError) return { tipo: "erro", motivo: "ocupada" };
        if (erro instanceof Anthropic.AuthenticationError) { console.error("[ticketeria] chave da Anthropic recusada"); return { tipo: "erro", motivo: "desligada" }; }
        console.error("[ticketeria] painel por IA:", erro instanceof Error ? erro.message : erro);
        return { tipo: "erro", motivo: "falha" };
      }
    }
  } finally {
    await gasto.fechar();
  }
  return { tipo: "erro", motivo: "nao_entendi" };
}

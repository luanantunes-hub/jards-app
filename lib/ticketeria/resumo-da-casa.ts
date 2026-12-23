import { calcularPainel, type BlocoCalculado, type DadosDosPaineis } from "@/lib/ticketeria/paineis-calculo";
import type { Agrupamento, Bloco, Medida, Periodo } from "@/lib/ticketeria/paineis";

// Os números da casa que a conversa recebe (lib/ticketeria/conversa-ia.ts): só totais e médias. Nunca o nome, o e-mail nem a compra de alguém.

const DIA = 86_400_000;
const reais = (c: number) => `R$ ${(c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (parte: number, todo: number) => `${((parte / todo) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
const escrever = (v: number, f: "moeda" | "inteiro" | "porcento") => (f === "moeda" ? reais(v) : f === "porcento" ? `${v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : v.toLocaleString("pt-BR"));
const numero = (medida: Medida, comparar = true): Bloco => ({ tipo: "numero", medida, comparar });
const barras = (medida: Medida, por: Agrupamento, limite = 8): Bloco => ({ tipo: "barras", medida, por, limite });

const DIA_DA_SEMANA = new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "America/Sao_Paulo" });
const medias = (l: { nome: string; sessoes: number; vendidos: number; lugares: number }[]) => l.map(m => `${m.nome} ${Math.round(m.vendidos)} de ${Math.round(m.lugares)} lugares (${m.sessoes} ${m.sessoes === 1 ? "sessão" : "sessões"})`).join("; ");

/** “Ticket médio” é por compra, que pode ter vários ingressos: dito por extenso, para ninguém ler como preço do ingresso. */
const rotuloClaro = (r: string) => r.replace(/^Ticket médio/, "Valor médio por compra (ticket médio)");

function linhaDoBloco(bloco: BlocoCalculado): string | null {
  const b = "rotulo" in bloco ? { ...bloco, rotulo: rotuloClaro(bloco.rotulo) } : bloco;
  if (b.tipo === "numero") return `${b.rotulo}: ${escrever(b.valor, b.formato)}${b.anterior !== null ? ` (período anterior: ${escrever(b.anterior, b.formato)})` : ""}`;
  if (b.tipo === "barras") return b.itens.length ? `${b.rotulo}: ${b.itens.map(i => `${i.rotulo} ${escrever(i.valor, b.formato)}`).join("; ")}` : null;
  if (b.tipo === "linha") return b.valores.some(v => v > 0) ? `${b.rotulo} por mês: ${b.rotulos.map((r, i) => `${r} ${escrever(b.valores[i], b.formato)}`).slice(-12).join("; ")}` : null;
  return null;
}

/** As sessões que já aconteceram no último ano: quanto encheram e quanto do público vendido apareceu (só nas que usaram a leitura na porta). */
export function sessoesPassadas(d: DadosDosPaineis) {
  const passadas = d.sessoes.filter(s => { const t = Date.parse(s.inicio); return !s.cancelada_em && t < d.agora && t > d.agora - 365 * DIA && (d.lugaresDaSala[s.sala_id] ?? 0) > 0; });
  const doPedido = new Map(d.pedidos.filter(p => p.situacao === "pago").map(p => [p.id, p.sessao_id]));
  const vendidos = new Map<string, number>(), entraram = new Map<string, number>();
  for (const it of d.itens) {
    const s = doPedido.get(it.pedido_id);
    if (!s) continue;
    vendidos.set(s, (vendidos.get(s) ?? 0) + it.quantidade);
    entraram.set(s, (entraram.get(s) ?? 0) + (it.id ? d.entradas?.[it.id] ?? 0 : 0));
  }
  const soma = (l: typeof passadas, m: (s: (typeof passadas)[number]) => number) => l.reduce((t, s) => t + m(s), 0);
  // Quantos ingressos uma sessão costuma vender, por evento e por dia da semana: a base para estimar um show que ainda não existe.
  const media = (chave: (s: (typeof passadas)[number]) => string) => {
    const grupos = new Map<string, typeof passadas>();
    for (const s of passadas) { const k = chave(s); grupos.set(k, [...(grupos.get(k) ?? []), s]); }
    return [...grupos].map(([nome, l]) => ({ nome, sessoes: l.length, vendidos: soma(l, s => vendidos.get(s.id) ?? 0) / l.length, lugares: soma(l, s => d.lugaresDaSala[s.sala_id]) / l.length })).sort((x, y) => y.sessoes - x.sessoes || y.vendidos - x.vendidos).slice(0, 10);
  };
  const porSessao = passadas.map(s => vendidos.get(s.id) ?? 0);
  const comPorta = passadas.filter(s => (entraram.get(s.id) ?? 0) > 0);
  return {
    sessoes: passadas.length, lugares: soma(passadas, s => d.lugaresDaSala[s.sala_id]), vendidos: soma(passadas, s => vendidos.get(s.id) ?? 0),
    comPorta: comPorta.length, vendidosComPorta: soma(comPorta, s => vendidos.get(s.id) ?? 0), entraram: soma(comPorta, s => entraram.get(s.id) ?? 0),
    menor: porSessao.length ? Math.min(...porSessao) : 0, maior: porSessao.length ? Math.max(...porSessao) : 0,
    porEvento: media(s => d.tituloDoEvento[s.evento_id] ?? "Evento"), porDia: media(s => DIA_DA_SEMANA.format(new Date(s.inicio))),
  };
}

/** O resumo em texto, com o tamanho da amostra, para a resposta saber quando ainda há pouco para comparar. */
export function resumoDaCasa(d: DadosDosPaineis): string {
  const trecho = (nome: string, periodo: Periodo, blocos: Bloco[]) => {
    const linhas = calcularPainel(d, { titulo: nome, periodo, evento: null, blocos }).blocos.map(linhaDoBloco).filter(Boolean);
    return linhas.length ? `${nome}\n${linhas.map(l => `- ${l}`).join("\n")}` : "";
  };
  const p = sessoesPassadas(d);
  const ingressosPagos = calcularPainel(d, { titulo: "", periodo: "tudo", evento: null, blocos: [numero("vendido", false), numero("ingressos", false)] }).blocos.map(b => (b.tipo === "numero" ? b.valor : 0));
  const pagas = d.pedidos.filter(x => x.situacao === "pago").length;
  const f = d.marketing?.fontes;
  return [
    pagas ? `Amostra: ${pagas} compras pagas em toda a história da casa; ${p.sessoes} sessões realizadas no último ano.${ingressosPagos[1] ? ` Preço médio por ingresso: ${reais(ingressosPagos[0] / ingressosPagos[1])}.` : ""}` : "A casa ainda não tem nenhuma compra paga: não há número dela para comparar.",
    p.sessoes ? `Sessões realizadas (último ano)\n- Lotação média: ${pct(p.vendidos, p.lugares)} (${p.vendidos} de ${p.lugares} lugares)\n- Ingressos por sessão: média ${Math.round(p.vendidos / p.sessoes)}, a menor ${p.menor}, a maior ${p.maior}\n- Média por sessão, em cada evento: ${medias(p.porEvento)}\n- Média por sessão, em cada dia da semana: ${medias(p.porDia)}${p.comPorta && p.vendidosComPorta ? `\n- Faltaram: ${pct(p.vendidosComPorta - p.entraram, p.vendidosComPorta)} dos ingressos, nas ${p.comPorta} sessões com leitura na porta` : "\n- Comparecimento: sem leitura na porta, não dá para saber"}` : "",
    pagas ? trecho("Hoje", "hoje", [numero("vendido", false), numero("ingressos", false)]) : "",
    pagas ? trecho("Últimos 30 dias", "30d", [numero("vendido"), numero("ingressos"), numero("ticket_medio"), numero("pedidos")]) : "",
    pagas ? trecho("Últimos 90 dias", "90d", [numero("vendido"), numero("ingressos"), numero("ticket_medio"), numero("compradores"), numero("novos", false), numero("voltaram", false), numero("cancelado"),
      barras("ingressos", "canal"), barras("ingressos", "tipo_ingresso"), barras("vendido", "pagamento", 2), barras("ingressos", "antecedencia", 6), barras("pedidos", "dia_da_semana", 7)]) : "",
    pagas ? trecho("Toda a história", "tudo", [numero("vendido", false), numero("ingressos", false), numero("ticket_medio", false), barras("ingressos", "evento", 10), barras("ticket_medio", "evento", 10), { tipo: "linha", medida: "vendido", escala: "mes" }]) : "",
    trecho("Próximas sessões", "futuro", [numero("lugares_livres", false), numero("ocupacao", false)]),
    f && (f.meta || f.google_ads || f.acoes) ? trecho("Divulgação (90 dias)", "90d", [numero("gasto", false), numero("cliques", false), numero("custo_por_ingresso", false)]) : "Divulgação: nenhum gasto ligado nem cadastrado.",
  ].filter(Boolean).join("\n\n");
}

const porcentoBps = (bps: number) => `${(bps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;
const somado = (bps: number, fixo: number) => [bps ? porcentoBps(bps) : "", fixo ? reais(fixo) : ""].filter(Boolean).join(" + ") || "sem custo";

/** As taxas em vigor, em palavras, lidas do banco (taxa do Jards e custo de cada meio de pagamento). */
export function taxasEmTexto(regra: { percentual_bps: number; fixo_centavos: number; quem_paga: string } | null, custos: readonly { meio: string; parcelas_de: number; parcelas_ate: number; percentual_bps: number; fixo_centavos: number }[]): string {
  return [
    regra ? `Taxa do Jards por ingresso: ${somado(regra.percentual_bps, regra.fixo_centavos)}, paga ${regra.quem_paga === "produtor" ? "pelo produtor (sai do preço)" : "pelo comprador"}. Ingresso gratuito não paga.` : "Taxa do Jards: não informada; não diga um valor.",
    ...[...custos].sort((a, b) => a.meio.localeCompare(b.meio) || a.parcelas_de - b.parcelas_de).map(c => `Custo ${c.meio === "pix" ? "do Pix" : c.parcelas_ate > 1 ? `do cartão em ${c.parcelas_de} a ${c.parcelas_ate} vezes` : "do cartão à vista"}, por compra: ${somado(c.percentual_bps, c.fixo_centavos)}, pago pelo produtor.`),
  ].join("\n");
}

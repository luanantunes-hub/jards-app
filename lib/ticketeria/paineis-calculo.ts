// O cálculo dos painéis do Início: recebe as linhas da loja (lidas em lib/ticketeria/paineis-servidor.ts) e uma receita
// (lib/ticketeria/paineis.ts) e devolve os números de cada bloco. Código puro, sem banco e sem IA.
// Hora de Brasília (UTC-3, sem horário de verão), como em lib/ticketeria/inicio.ts.

import { AGRUPAMENTOS, MEDIDAS, PERIODOS, normalizar, type Agrupamento, type Bloco, type Filtro, type Medida, type Periodo, type Receita, type SituacaoDaLista, type Visual } from "@/lib/ticketeria/paineis";

export type PedidoDoPainel = {
  id: string; codigo: string; comprador_nome: string; comprador_email: string; sessao_id: string; situacao: string;
  total_centavos: number; pago_em: string | null; created_at: string; meio: string | null; origem_canal: string | null; cupom_codigo: string | null;
};
export type ItemDoPainel = { pedido_id: string; quantidade: number; preco_centavos: number; categoria: string; /** O id do item, para casar com a entrada na porta. */ id?: string };
export type SessaoDoPainel = { id: string; evento_id: string; sala_id: string; inicio: string; cancelada_em: string | null };
export type DadosDosPaineis = {
  pedidos: PedidoDoPainel[]; itens: ItemDoPainel[]; sessoes: SessaoDoPainel[];
  tituloDoEvento: Record<string, string>; lugaresDaSala: Record<string, number>; agora: number;
  /** Quantos ingressos de cada item já passaram pela porta (id do item → quantos). Sem a leitura, ninguém entrou. */
  entradas?: Record<string, number>;
};

export type Formato = "moeda" | "inteiro" | "porcento";
export type BlocoCalculado =
  | { tipo: "numero"; rotulo: string; formato: Formato; valor: number; anterior: number | null; sobre: string | null }
  | { tipo: "barras"; rotulo: string; formato: Formato; itens: { rotulo: string; valor: number }[] }
  | { tipo: "linha"; rotulo: string; formato: Formato; rotulos: string[]; valores: number[]; anteriores: number[] | null }
  | { tipo: "sessoes"; itens: { id: string; evento: string; inicio: string; vendidos: number; lugares: number }[] }
  | { tipo: "pedidos"; rotulo: string; itens: { codigo: string; nome: string; evento: string; valor: number; situacao: string; quando: string }[] }
  | GraficoCalculado;
/**
 * O bloco montado, já com os números: as categorias (o eixo, ou as fatias, ou as linhas da tabela) e uma série por valor da
 * segunda separação (sem ela, uma série só, com o nome da medida). `somavel` diz se as partes somam o todo (vendido soma; ticket médio não).
 */
export type GraficoCalculado = {
  tipo: "grafico"; visual: Visual; rotulo: string; formato: Formato; categorias: string[]; series: { rotulo: string; valores: number[] }[];
  total: number; anterior: number | null; sobre: string | null; filtros: string[]; somavel: boolean; eixo: string | null; legenda: string | null;
};
export type PainelCalculado = { titulo: string; periodo: Periodo; evento: { id: string; titulo: string } | null; blocos: BlocoCalculado[] };

const HORA = 3_600_000;
const DIA = 24 * HORA;
const FUSO = -3 * HORA;
/** O dia de Brasília de um instante, contado em dias desde 1970. */
const diaLocal = (t: number) => Math.floor((t + FUSO) / DIA);
const inicioDoDia = (t: number) => diaLocal(t) * DIA - FUSO;
const local = (t: number) => new Date(t + FUSO);
const DIAS_DA_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const dd = (n: number) => String(n).padStart(2, "0");
const diaEMes = (t: number) => { const d = local(t); return `${dd(d.getUTCDate())}/${dd(d.getUTCMonth() + 1)}`; };
/** A segunda-feira (meia-noite de Brasília) da semana de um instante. */
const inicioDaSemana = (t: number) => { const dia = diaLocal(t); const dow = local(t).getUTCDay(); return (dia - ((dow + 6) % 7)) * DIA - FUSO; };
const diaCurto = (t: number) => { const d = local(t); return `${DIAS_DA_SEMANA[d.getUTCDay()]} ${diaEMes(t)} ${dd(d.getUTCHours())}h${d.getUTCMinutes() ? dd(d.getUTCMinutes()) : ""}`; };

const CATEGORIAS: Record<string, string> = { inteira: "Inteira", meia: "Meia", social: "Social", gratuito: "Gratuito", cortesia: "Cortesia", outra: "Outra" };
const ANTECEDENCIA: [number, string][] = [[1, "No dia"], [4, "1 a 3 dias"], [8, "4 a 7 dias"], [16, "8 a 15 dias"], [31, "16 a 30 dias"], [Infinity, "Mais de 30 dias"]];
/** Agrupamentos de ordem natural (a semana, as horas, a antecedência): não são reordenados pelo valor. */
const ORDEM_NATURAL = new Set<Agrupamento>(["dia_da_semana", "hora", "antecedencia"]);

/** Uma linha por item da compra (ou uma só, quando a compra não tem itens): o valor da compra é repartido entre os itens pelo preço. */
type Fato = { pedido: PedidoDoPainel; quando: number; sessao: SessaoDoPainel | undefined; evento: string | null; categoria: string; qtd: number; centavos: number; presentes: number; primeira: boolean };

function fatosDaLoja(d: DadosDosPaineis): Fato[] {
  const itensPorPedido = new Map<string, ItemDoPainel[]>();
  for (const it of d.itens) { const lista = itensPorPedido.get(it.pedido_id); if (lista) lista.push(it); else itensPorPedido.set(it.pedido_id, [it]); }
  const sessoes = new Map(d.sessoes.map(s => [s.id, s]));
  // A primeira compra paga de cada comprador (pelo e-mail): ela é "nova"; as outras são de quem voltou.
  const primeira = new Map<string, { id: string; quando: number }>();
  for (const p of d.pedidos) {
    if (p.situacao !== "pago") continue;
    const email = p.comprador_email.trim().toLowerCase();
    const quando = Date.parse(p.pago_em ?? p.created_at);
    const atual = primeira.get(email);
    if (!atual || quando < atual.quando) primeira.set(email, { id: p.id, quando });
  }
  const fatos: Fato[] = [];
  for (const p of d.pedidos) {
    const sessao = sessoes.get(p.sessao_id);
    const base = { pedido: p, quando: Date.parse(p.pago_em ?? p.created_at), sessao, evento: sessao?.evento_id ?? null, primeira: primeira.get(p.comprador_email.trim().toLowerCase())?.id === p.id };
    const itens = itensPorPedido.get(p.id) ?? [];
    if (itens.length === 0) { fatos.push({ ...base, categoria: "outra", qtd: 0, centavos: Number(p.total_centavos), presentes: 0 }); continue; }
    const pesos = itens.map(it => it.quantidade * Math.max(it.preco_centavos, 1));
    const soma = pesos.reduce((a, b) => a + b, 0);
    let resto = Number(p.total_centavos);
    itens.forEach((it, i) => {
      const parte = i === itens.length - 1 ? resto : Math.round((Number(p.total_centavos) * pesos[i]) / soma);
      resto -= parte;
      fatos.push({ ...base, categoria: it.categoria, qtd: it.quantidade, centavos: parte, presentes: Math.min(it.quantidade, (it.id && d.entradas?.[it.id]) || 0) });
    });
  }
  return fatos;
}

const FORMATO: Record<Medida, Formato> = {
  vendido: "moeda", ticket_medio: "moeda", ingressos: "inteiro", pedidos: "inteiro", compradores: "inteiro", aguardando: "inteiro", cancelado: "inteiro",
  ocupacao: "porcento", presentes: "inteiro", comparecimento: "porcento", novos: "inteiro", voltaram: "inteiro",
};
/** As medidas cujas partes somam o todo: só estas viram rosca e ganham a fatia "Outros". */
const SOMAVEIS = new Set<Medida>(["vendido", "ingressos", "pedidos", "aguardando", "cancelado", "presentes"]);
const porcento = (parte: number, todo: number) => (todo > 0 ? Math.round((parte / todo) * 100) : 0);
const emailDe = (f: Fato) => f.pedido.comprador_email.trim().toLowerCase();

/**
 * Uma medida sobre um conjunto de fatos. Tudo, menos aguardando e canceladas, conta só o que foi pago.
 * A lotação divide os ingressos pelos lugares das sessões que aparecem nos fatos; o comparecimento olha só as sessões que já começaram.
 */
function medir(fatos: Fato[], medida: Medida, d?: DadosDosPaineis): number {
  if (medida === "ocupacao" || medida === "comparecimento" || medida === "presentes" || medida === "novos" || medida === "voltaram") {
    const pagos = fatos.filter(f => f.pedido.situacao === "pago");
    if (medida === "presentes") return pagos.reduce((s, f) => s + f.presentes, 0);
    if (medida === "novos") return new Set(pagos.filter(f => f.primeira).map(emailDe)).size;
    if (medida === "voltaram") return new Set(pagos.filter(f => !f.primeira).map(emailDe)).size;
    if (medida === "comparecimento") {
      const agora = d?.agora ?? Date.now();
      const passadas = pagos.filter(f => f.sessao && Date.parse(f.sessao.inicio) <= agora);
      return porcento(passadas.reduce((s, f) => s + f.presentes, 0), passadas.reduce((s, f) => s + f.qtd, 0));
    }
    const lugares = new Map<string, number>();
    for (const f of pagos) if (f.sessao && d) lugares.set(f.sessao.id, d.lugaresDaSala[f.sessao.sala_id] ?? 0);
    const comLugares = pagos.filter(f => f.sessao && (lugares.get(f.sessao.id) ?? 0) > 0);
    return porcento(comLugares.reduce((s, f) => s + f.qtd, 0), [...lugares.values()].reduce((a, b) => a + b, 0));
  }
  if (medida === "aguardando" || medida === "cancelado") {
    const situacao = medida === "aguardando" ? "aguardando_pagamento" : "cancelado";
    return new Set(fatos.filter(f => f.pedido.situacao === situacao).map(f => f.pedido.id)).size;
  }
  const pagos = fatos.filter(f => f.pedido.situacao === "pago");
  const vendido = pagos.reduce((s, f) => s + f.centavos, 0);
  const pedidos = new Set(pagos.map(f => f.pedido.id)).size;
  switch (medida) {
    case "vendido": return vendido;
    case "ingressos": return pagos.reduce((s, f) => s + f.qtd, 0);
    case "pedidos": return pedidos;
    case "compradores": return new Set(pagos.map(f => f.pedido.comprador_email.trim().toLowerCase())).size;
    case "ticket_medio": return pedidos ? Math.round(vendido / pedidos) : 0;
  }
}

/** A janela do período e a anterior, do mesmo tamanho, para comparar. "Tudo" e "Próximas sessões" não têm janela. */
function janelas(periodo: Periodo, agora: number): { atual: [number, number] | null; anterior: [number, number] | null; sobre: string | null } {
  if (periodo === "hoje") { const ini = inicioDoDia(agora); return { atual: [ini, agora + 1], anterior: [ini - DIA, agora - DIA + 1], sobre: "ontem até esta hora" }; }
  const dias = periodo === "7d" ? 7 : periodo === "30d" ? 30 : periodo === "90d" ? 90 : 0;
  if (!dias) return { atual: null, anterior: null, sobre: null };
  return { atual: [agora - dias * DIA, agora + 1], anterior: [agora - 2 * dias * DIA, agora - dias * DIA], sobre: `os ${dias} dias anteriores` };
}

function chave(f: Fato, por: Agrupamento, d: DadosDosPaineis): string {
  switch (por) {
    case "evento": return f.evento ? d.tituloDoEvento[f.evento] ?? "Evento" : "Evento";
    case "sessao": return f.sessao ? `${d.tituloDoEvento[f.sessao.evento_id] ?? "Evento"} · ${diaCurto(Date.parse(f.sessao.inicio))}` : "Sessão";
    case "dia_da_semana": return DIAS_DA_SEMANA[local(f.quando).getUTCDay()];
    case "hora": return `${local(f.quando).getUTCHours()}h`;
    case "pagamento": return f.pedido.meio === "pix" ? "Pix" : f.pedido.meio === "cartao" ? "Cartão" : "Não informado";
    case "tipo_ingresso": return CATEGORIAS[f.categoria] ?? "Outra";
    case "canal": return f.pedido.origem_canal ? f.pedido.origem_canal.charAt(0).toUpperCase() + f.pedido.origem_canal.slice(1) : "Direto";
    case "comprador": return f.pedido.comprador_nome.trim();
    case "cupom": return f.pedido.cupom_codigo ?? "Sem cupom";
    case "dia": return diaEMes(f.quando);
    case "semana": return `Semana de ${diaEMes(inicioDaSemana(f.quando))}`;
    case "mes": { const m = local(f.quando); return `${MESES[m.getUTCMonth()]}/${dd(m.getUTCFullYear() % 100)}`; }
    case "fidelidade": return f.primeira ? "Primeira compra" : "Voltou";
    case "antecedencia": {
      if (!f.sessao) return ANTECEDENCIA[0][1];
      const dias = diaLocal(Date.parse(f.sessao.inicio)) - diaLocal(f.quando);
      return ANTECEDENCIA.find(([ate]) => dias < ate)?.[1] ?? ANTECEDENCIA[0][1];
    }
  }
}

function ordemNatural(por: Agrupamento): string[] {
  if (por === "dia_da_semana") return [...DIAS_DA_SEMANA.slice(1), DIAS_DA_SEMANA[0]];
  if (por === "hora") return Array.from({ length: 24 }, (_, h) => `${h}h`);
  return ANTECEDENCIA.map(([, r]) => r);
}

function blocoBarras(fatos: Fato[], b: Extract<Bloco, { tipo: "barras" }>, d: DadosDosPaineis): BlocoCalculado {
  // O comprador é agrupado pelo e-mail (dois "Ana" diferentes não se somam); o rótulo é o nome.
  const grupos = new Map<string, { rotulo: string; fatos: Fato[] }>();
  for (const f of fatos) {
    const rotulo = chave(f, b.por, d);
    const id = b.por === "comprador" ? f.pedido.comprador_email.trim().toLowerCase() : rotulo;
    const g = grupos.get(id);
    if (g) g.fatos.push(f); else grupos.set(id, { rotulo, fatos: [f] });
  }
  let itens = [...grupos.values()].map(g => ({ rotulo: g.rotulo, valor: medir(g.fatos, b.medida, d) })).filter(i => i.valor > 0);
  if (ORDEM_NATURAL.has(b.por)) { const ordem = ordemNatural(b.por); itens.sort((x, y) => ordem.indexOf(x.rotulo) - ordem.indexOf(y.rotulo)); }
  else itens = itens.sort((x, y) => y.valor - x.valor).slice(0, b.limite);
  return { tipo: "barras", rotulo: `${MEDIDAS[b.medida]} por ${AGRUPAMENTOS[b.por].toLowerCase()}`, formato: FORMATO[b.medida], itens };
}

function blocoLinha(todos: Fato[], fatos: Fato[], b: Extract<Bloco, { tipo: "linha" }>, periodo: Periodo, agora: number): BlocoCalculado {
  const rotulo = MEDIDAS[b.medida];
  if (b.escala === "hora") {
    if (periodo === "hoje") {
      // Hoje acumulado hora a hora, até a hora atual, e ontem acumulado o dia inteiro (a linha tracejada).
      const hoje0 = inicioDoDia(agora);
      const acumulado = (ini: number, horas: number) => Array.from({ length: horas }, (_, h) => medir(todos.filter(f => f.quando >= ini && f.quando < ini + (h + 1) * HORA), b.medida));
      const horaAgora = Math.floor((agora - hoje0) / HORA);
      return { tipo: "linha", rotulo, formato: FORMATO[b.medida], rotulos: Array.from({ length: 24 }, (_, h) => `${h}h`), valores: acumulado(hoje0, horaAgora + 1), anteriores: acumulado(hoje0 - DIA, 24) };
    }
    const valores = Array.from({ length: 24 }, (_, h) => medir(fatos.filter(f => local(f.quando).getUTCHours() === h), b.medida));
    return { tipo: "linha", rotulo, formato: FORMATO[b.medida], rotulos: Array.from({ length: 24 }, (_, h) => `${h}h`), valores, anteriores: null };
  }
  if (fatos.length === 0) return { tipo: "linha", rotulo, formato: FORMATO[b.medida], rotulos: [], valores: [], anteriores: null };
  const { atual } = janelas(periodo, agora);
  const ini = atual ? atual[0] : Math.min(...fatos.map(f => f.quando));
  const fim = atual ? agora : Math.max(...fatos.map(f => f.quando));
  const dias = diaLocal(fim) - diaLocal(ini) + 1;
  // Escala que caiba: mais de 120 dias vira semana; mais de 104 semanas vira mês.
  const escala = b.escala === "dia" && dias > 120 ? "semana" : b.escala === "semana" && dias > 728 ? "mes" : b.escala;
  const baldes = new Map<number, Fato[]>();
  const indice = (t: number) => {
    if (escala === "mes") { const d = local(t), d0 = local(ini); return (d.getUTCFullYear() - d0.getUTCFullYear()) * 12 + d.getUTCMonth() - d0.getUTCMonth(); }
    const n = diaLocal(t) - diaLocal(ini);
    return escala === "semana" ? Math.floor(n / 7) : n;
  };
  for (const f of fatos) { const i = indice(f.quando); const l = baldes.get(i); if (l) l.push(f); else baldes.set(i, [f]); }
  const total = indice(fim) + 1;
  const rotulos = Array.from({ length: total }, (_, i) => {
    if (escala === "mes") { const d0 = local(ini); const m = d0.getUTCMonth() + i; return `${MESES[m % 12]}/${String((d0.getUTCFullYear() + Math.floor(m / 12)) % 100).padStart(2, "0")}`; }
    return diaEMes(inicioDoDia(ini) + (escala === "semana" ? i * 7 : i) * DIA);
  });
  return { tipo: "linha", rotulo, formato: FORMATO[b.medida], rotulos, valores: rotulos.map((_, i) => medir(baldes.get(i) ?? [], b.medida)), anteriores: null };
}

const SITUACAO: Record<Exclude<SituacaoDaLista, "todas">, string> = { pago: "pago", aguardando: "aguardando_pagamento", cancelado: "cancelado" };

/** Calcula um painel. O evento escolhido na tela vale mais que o da receita. */
export function calcularPainel(d: DadosDosPaineis, receita: Receita, escolha: { periodo?: Periodo; evento?: string | null } = {}): PainelCalculado {
  const periodo = escolha.periodo && PERIODOS[escolha.periodo] ? escolha.periodo : receita.periodo;
  const eventoId = escolha.evento !== undefined ? escolha.evento : receita.evento;
  const evento = eventoId && d.tituloDoEvento[eventoId] ? { id: eventoId, titulo: d.tituloDoEvento[eventoId] } : null;
  const todos = fatosDaLoja(d).filter(f => !evento || f.evento === evento.id);
  const { atual, anterior, sobre } = janelas(periodo, d.agora);
  const naJanela = (j: [number, number] | null) => (f: Fato) => (j ? f.quando >= j[0] && f.quando < j[1] : true);
  const doPeriodo = periodo === "futuro" ? todos.filter(f => f.sessao && !f.sessao.cancelada_em && Date.parse(f.sessao.inicio) >= d.agora) : todos.filter(naJanela(atual));
  const doAnterior = anterior ? todos.filter(naJanela(anterior)) : null;

  const blocos = receita.blocos.map((b): BlocoCalculado => {
    switch (b.tipo) {
      case "numero": return { tipo: "numero", rotulo: MEDIDAS[b.medida], formato: FORMATO[b.medida], valor: medir(doPeriodo, b.medida, d), anterior: b.comparar && doAnterior ? medir(doAnterior, b.medida, d) : null, sobre: b.comparar ? sobre : null };
      case "grafico": return blocoGrafico(doPeriodo, doAnterior, sobre, b, periodo, d);
      case "barras": return blocoBarras(doPeriodo, b, d);
      case "linha": return blocoLinha(todos, doPeriodo, b, periodo, d.agora);
      case "sessoes": {
        const vendidos = new Map<string, number>();
        for (const f of todos) if (f.pedido.situacao === "pago" && f.sessao) vendidos.set(f.sessao.id, (vendidos.get(f.sessao.id) ?? 0) + f.qtd);
        const itens = d.sessoes
          .filter(s => !s.cancelada_em && Date.parse(s.inicio) >= d.agora && (!evento || s.evento_id === evento.id))
          .sort((a, b2) => Date.parse(a.inicio) - Date.parse(b2.inicio)).slice(0, b.limite)
          .map(s => ({ id: s.id, evento: d.tituloDoEvento[s.evento_id] ?? "Evento", inicio: s.inicio, vendidos: vendidos.get(s.id) ?? 0, lugares: d.lugaresDaSala[s.sala_id] ?? 0 }));
        return { tipo: "sessoes", itens };
      }
      case "pedidos": {
        const vistos = new Set<string>();
        const itens = doPeriodo
          .filter(f => b.situacao === "todas" || f.pedido.situacao === SITUACAO[b.situacao])
          .sort((x, y) => Date.parse(y.pedido.created_at) - Date.parse(x.pedido.created_at))
          .filter(f => (vistos.has(f.pedido.id) ? false : (vistos.add(f.pedido.id), true)))
          .slice(0, b.limite)
          .map(f => ({ codigo: f.pedido.codigo, nome: f.pedido.comprador_nome, evento: f.evento ? d.tituloDoEvento[f.evento] ?? "" : "", valor: Number(f.pedido.total_centavos), situacao: f.pedido.situacao, quando: f.pedido.pago_em ?? f.pedido.created_at }));
        return { tipo: "pedidos", rotulo: b.situacao === "aguardando" ? "Aguardando pagamento" : b.situacao === "cancelado" ? "Canceladas" : b.situacao === "pago" ? "Pagas" : "Compras", itens };
      }
    }
  });
  return { titulo: evento && receita.titulo === "Evento" ? evento.titulo : receita.titulo, periodo, evento, blocos };
}

/** O número de destaque de cada painel do catálogo: o primeiro bloco de número da receita. */
export function destaqueDoPainel(d: DadosDosPaineis, receita: Receita): { valor: number; formato: Formato; rotulo: string } | null {
  const primeiro = receita.blocos.find(b => b.tipo === "numero");
  if (!primeiro) return null;
  const calc = calcularPainel(d, { ...receita, blocos: [primeiro] }).blocos[0];
  const periodo = receita.periodo === "tudo" || receita.periodo === "futuro" ? "" : `, ${PERIODOS[receita.periodo].toLowerCase()}`;
  return calc.tipo === "numero" ? { valor: calc.valor, formato: calc.formato, rotulo: `${calc.rotulo}${periodo}` } : null;
}

// ---- O bloco montado (o Lego) ----

/** Os agrupamentos com ordem própria: o tempo vai em ordem e com os buracos preenchidos; a semana e as horas, inteiras. */
const NO_TEMPO = new Set<Agrupamento>(["dia", "semana", "mes"]);
const COM_ORDEM = new Set<Agrupamento>([...NO_TEMPO, "hora", "dia_da_semana", "antecedencia"]);
const SEMANA_DE_SEGUNDA = [...DIAS_DA_SEMANA.slice(1), DIAS_DA_SEMANA[0]];
/** Quantas séries cabem antes de virar "Outros": as cores da paleta validada são seis. */
const MAX_SERIES = 5;

type Grupo = { id: string; rotulo: string; ordem: number };

/** O grupo de um fato num agrupamento: o id junta (dois "Ana" de e-mails diferentes não se somam), o rótulo aparece, a ordem ordena. */
function grupoDe(f: Fato, por: Agrupamento, d: DadosDosPaineis): Grupo {
  const rotulo = chave(f, por, d);
  switch (por) {
    case "dia": return { id: String(diaLocal(f.quando)), rotulo, ordem: diaLocal(f.quando) };
    case "semana": { const ini = inicioDaSemana(f.quando); return { id: String(ini), rotulo, ordem: ini }; }
    case "mes": { const m = local(f.quando); const n = m.getUTCFullYear() * 12 + m.getUTCMonth(); return { id: String(n), rotulo, ordem: n }; }
    case "hora": { const h = local(f.quando).getUTCHours(); return { id: rotulo, rotulo, ordem: h }; }
    case "dia_da_semana": return { id: rotulo, rotulo, ordem: SEMANA_DE_SEGUNDA.indexOf(rotulo) };
    case "antecedencia": return { id: rotulo, rotulo, ordem: ANTECEDENCIA.findIndex(([, r]) => r === rotulo) };
    case "comprador": return { id: emailDe(f), rotulo, ordem: 0 };
    default: return { id: rotulo, rotulo, ordem: 0 };
  }
}

/** Todos os grupos de um agrupamento com ordem, mesmo os vazios: as 24 horas, os 7 dias, e cada dia/semana/mês entre o começo e o fim. */
function gruposCompletos(por: Agrupamento, de: number, ate: number): Grupo[] {
  if (por === "hora") return Array.from({ length: 24 }, (_, h) => ({ id: `${h}h`, rotulo: `${h}h`, ordem: h }));
  if (por === "dia_da_semana") return SEMANA_DE_SEGUNDA.map((r, i) => ({ id: r, rotulo: r, ordem: i }));
  if (por === "antecedencia") return ANTECEDENCIA.map(([, r], i) => ({ id: r, rotulo: r, ordem: i }));
  const lista: Grupo[] = [];
  if (por === "dia") for (let dia = diaLocal(de); dia <= diaLocal(ate); dia++) lista.push({ id: String(dia), rotulo: diaEMes(dia * DIA - FUSO), ordem: dia });
  if (por === "semana") for (let ini = inicioDaSemana(de); ini <= ate; ini += 7 * DIA) lista.push({ id: String(ini), rotulo: `Semana de ${diaEMes(ini)}`, ordem: ini });
  if (por === "mes") {
    const a = local(de), b = local(ate);
    for (let n = a.getUTCFullYear() * 12 + a.getUTCMonth(); n <= b.getUTCFullYear() * 12 + b.getUTCMonth(); n++) lista.push({ id: String(n), rotulo: `${MESES[n % 12]}/${dd(Math.floor(n / 12) % 100)}`, ordem: n });
  }
  return lista;
}

/** O tempo que cabe na tela: mais de 120 dias vira semana; mais de 104 semanas vira mês. */
function escalaQueCabe(por: Agrupamento, de: number, ate: number): Agrupamento {
  const dias = diaLocal(ate) - diaLocal(de) + 1;
  if (por === "dia" && dias > 120) return dias > 728 ? "mes" : "semana";
  if (por === "semana" && dias > 728) return "mes";
  return por;
}

/** O filtro casa pelo rótulo, sem acento e sem caixa; evento, sessão e comprador também casam por um pedaço do nome. */
function passaNoFiltro(f: Fato, filtro: Filtro, d: DadosDosPaineis): boolean {
  const valor = normalizar(chave(f, filtro.campo, d));
  const pedido = normalizar(filtro.valor);
  return valor === pedido || ((filtro.campo === "evento" || filtro.campo === "sessao" || filtro.campo === "comprador") && pedido.length >= 3 && valor.includes(pedido));
}

/** Separa os fatos por um agrupamento, já ordenados: os de ordem própria na ordem deles (com os vazios), os outros do maior para o menor. */
function separar(fatos: Fato[], por: Agrupamento, medida: Medida, d: DadosDosPaineis, janela: [number, number] | null): { grupos: Grupo[]; porGrupo: Map<string, Fato[]> } {
  const porGrupo = new Map<string, Fato[]>();
  const vistos = new Map<string, Grupo>();
  for (const f of fatos) {
    const g = grupoDe(f, por, d);
    const lista = porGrupo.get(g.id);
    if (lista) lista.push(f); else { porGrupo.set(g.id, [f]); vistos.set(g.id, g); }
  }
  if (COM_ORDEM.has(por)) {
    const tempos = fatos.map(f => f.quando);
    const de = janela ? janela[0] : tempos.length ? Math.min(...tempos) : d.agora;
    const ate = janela ? Math.min(janela[1], d.agora) : tempos.length ? Math.max(...tempos) : d.agora;
    const completos = NO_TEMPO.has(por) && !tempos.length ? [] : gruposCompletos(por, de, ate);
    for (const g of vistos.values()) if (!completos.some(c => c.id === g.id)) completos.push(g);
    return { grupos: completos.sort((a, b) => a.ordem - b.ordem), porGrupo };
  }
  const valor = new Map([...porGrupo].map(([id, l]) => [id, medir(l, medida, d)]));
  return { grupos: [...vistos.values()].filter(g => (valor.get(g.id) ?? 0) > 0).sort((a, b) => (valor.get(b.id) ?? 0) - (valor.get(a.id) ?? 0)), porGrupo };
}

function blocoGrafico(doPeriodo: Fato[], doAnterior: Fato[] | null, sobre: string | null, b: Extract<Bloco, { tipo: "grafico" }>, periodo: Periodo, d: DadosDosPaineis): GraficoCalculado {
  const filtrar = (fatos: Fato[]) => fatos.filter(f => b.filtros.every(filtro => passaNoFiltro(f, filtro, d)));
  const fatos = filtrar(doPeriodo);
  const somavel = SOMAVEIS.has(b.medida);
  // Rosca de uma medida que não soma (ticket médio, lotação) mente: vira barras.
  const visual: Visual = b.visual === "rosca" && !somavel ? "barras" : b.visual;
  const formato = FORMATO[b.medida];
  const total = medir(fatos, b.medida, d);
  const filtros = b.filtros.map(f => f.valor);
  const { atual } = janelas(periodo, d.agora);
  const tempos = fatos.map(f => f.quando);
  const de = atual ? atual[0] : tempos.length ? Math.min(...tempos) : d.agora;
  const ate = atual ? Math.min(atual[1], d.agora) : tempos.length ? Math.max(...tempos) : d.agora;
  const ajustar = (a: Agrupamento | null) => (a && NO_TEMPO.has(a) ? escalaQueCabe(a, de, ate) : a);
  const por = ajustar(b.por);
  const serie = ajustar(b.serie);
  const nome = MEDIDAS[b.medida];
  const rotulo = b.titulo ?? (por ? `${nome} por ${AGRUPAMENTOS[por].toLowerCase()}${serie ? ` e ${AGRUPAMENTOS[serie].toLowerCase()}` : ""}` : nome);
  const base = { tipo: "grafico" as const, visual, rotulo, formato, total, filtros, somavel, eixo: por ? AGRUPAMENTOS[por] : null, legenda: serie ? AGRUPAMENTOS[serie] : null };

  if (visual === "numero" || !por) {
    const anterior = doAnterior ? medir(filtrar(doAnterior), b.medida, d) : null;
    return { ...base, visual: "numero", categorias: [], series: [{ rotulo: nome, valores: [total] }], anterior, sobre: anterior === null ? null : sobre };
  }

  const janela: [number, number] | null = atual ? [atual[0], atual[1]] : null;
  const { grupos, porGrupo } = separar(fatos, por, b.medida, d, janela);
  // Sem ordem própria, só cabem as maiores; na rosca e nas empilhadas (que somam), o resto vira "Outros".
  let categorias = grupos;
  let resto: Fato[] = [];
  if (!COM_ORDEM.has(por) && grupos.length > b.limite) {
    categorias = grupos.slice(0, b.limite);
    if (somavel && (visual === "rosca" || visual === "empilhadas")) resto = grupos.slice(b.limite).flatMap(g => porGrupo.get(g.id) ?? []);
  }
  const fatosDe = (g: Grupo) => porGrupo.get(g.id) ?? [];
  const rotulos = [...categorias.map(g => g.rotulo), ...(resto.length ? ["Outros"] : [])];
  const colunas: Fato[][] = [...categorias.map(fatosDe), ...(resto.length ? [resto] : [])];

  if (!serie) return { ...base, categorias: rotulos, series: [{ rotulo: nome, valores: colunas.map(l => medir(l, b.medida, d)) }], anterior: null, sobre: null };

  // A segunda separação: as séries (ou as colunas do mapa de calor). O mapa de calor mostra todas; os outros desenhos, as cinco maiores e "Outros".
  const segunda = separar(fatos, serie, b.medida, d, janela);
  let nomes = segunda.grupos;
  let outros = false;
  if (visual !== "calor" && !COM_ORDEM.has(serie) && nomes.length > MAX_SERIES) { nomes = nomes.slice(0, MAX_SERIES); outros = somavel; }
  if (visual === "calor") nomes = nomes.slice(0, 24);
  const ids = new Set(nomes.map(g => g.id));
  const series = nomes.map(g => ({ rotulo: g.rotulo, valores: colunas.map(l => medir(l.filter(f => grupoDe(f, serie, d).id === g.id), b.medida, d)) }));
  if (outros) series.push({ rotulo: "Outros", valores: colunas.map(l => medir(l.filter(f => !ids.has(grupoDe(f, serie, d).id)), b.medida, d)) });
  return { ...base, categorias: rotulos, series, anterior: null, sobre: null };
}

// Os painéis do Início da Ticketeria: o vocabulário (medidas, agrupamentos, períodos e blocos), o catálogo de painéis prontos,
// a validação de uma receita e o atalho local que liga uma pergunta a um painel sem chamar a IA.
// A IA (lib/ticketeria/paineis-ia.ts) só recebe este vocabulário e o catálogo, nunca os dados; os números são calculados no
// servidor (lib/ticketeria/paineis-calculo.ts). Código puro, sem banco: testado em tests/ticketeria-paineis.test.ts.

export const MEDIDAS = {
  vendido: "Vendido",
  ingressos: "Ingressos",
  pedidos: "Compras",
  ticket_medio: "Ticket médio",
  compradores: "Compradores",
  aguardando: "Aguardando pagamento",
  cancelado: "Canceladas",
  // Lugares, porta e público (18/12/2026): a lotação das sessões, quem entrou de fato e quem compra pela primeira vez ou volta.
  ocupacao: "Lotação",
  /** Quantos lugares ainda estão à venda nas sessões por vir (só cabe em número: não se soma no tempo nem se separa). */
  lugares_livres: "Lugares que faltam vender",
  presentes: "Entraram",
  comparecimento: "Comparecimento",
  novos: "Compradores novos",
  voltaram: "Compradores que voltaram",
  // Marketing (18/12/2026): anúncios do Meta e do Google Ads, ações cadastradas à mão, visitas do site (Google Analytics) e e-mails de divulgação.
  gasto: "Gasto com divulgação",
  impressoes: "Impressões",
  alcance: "Alcance",
  cliques: "Cliques nos anúncios",
  visitas: "Visitas ao site",
  emails_enviados: "E-mails enviados",
  aberturas: "E-mails abertos",
  cliques_email: "Cliques nos e-mails",
  custo_por_ingresso: "Gasto por ingresso vendido",
} as const;
export type Medida = keyof typeof MEDIDAS;

export const AGRUPAMENTOS = {
  evento: "Evento",
  sessao: "Sessão",
  dia_da_semana: "Dia da semana",
  hora: "Hora da compra",
  pagamento: "Pix ou cartão",
  tipo_ingresso: "Tipo de ingresso",
  canal: "De onde veio",
  comprador: "Comprador",
  antecedencia: "Antecedência",
  cupom: "Cupom",
  dia: "Dia",
  semana: "Semana",
  mes: "Mês",
  fidelidade: "Novo ou de volta",
  campanha: "Campanha, ação ou e-mail",
} as const;
export type Agrupamento = keyof typeof AGRUPAMENTOS;

export const PERIODOS = { hoje: "Hoje", "7d": "7 dias", "30d": "30 dias", "90d": "90 dias", tudo: "Tudo", futuro: "Próximas sessões" } as const;
export type Periodo = keyof typeof PERIODOS;

export const ESCALAS = ["hora", "dia", "semana", "mes"] as const;
export type Escala = (typeof ESCALAS)[number];
export const SITUACOES = ["todas", "pago", "aguardando", "cancelado"] as const;
export type SituacaoDaLista = (typeof SITUACOES)[number];

/** As medidas de marketing: vêm das conexões, das ações e dos e-mails, não das compras. */
/** Medidas que só cabem num número (não andam no tempo nem se separam). */
export const SO_NUMERO = new Set<Medida>(["lugares_livres"]);
export const MEDIDAS_DE_MARKETING = new Set<Medida>(["gasto", "impressoes", "alcance", "cliques", "visitas", "emails_enviados", "aberturas", "cliques_email", "custo_por_ingresso"]);
/** Por onde o marketing se separa. Os outros agrupamentos são das compras (pagamento, cupom, comprador…). */
export const AGRUPAMENTOS_DE_MARKETING = new Set<Agrupamento>(["dia", "semana", "mes", "dia_da_semana", "canal", "evento", "campanha"]);

/** Os agrupamentos que são o tempo da compra: a linha só anda sobre eles (ou sobre a hora e o dia da semana, que têm ordem). */
export const TEMPORAIS = ["dia", "semana", "mes"] as const satisfies readonly Agrupamento[];
const ORDENADOS: readonly Agrupamento[] = [...TEMPORAIS, "hora", "dia_da_semana", "antecedencia"];

/** Como mostrar o bloco montado (o Lego): a IA escolhe a medida, por onde separar, a segunda separação e o filtro; o desenho é este. */
export const VISUAIS = {
  numero: "Número",
  barras: "Barras",
  empilhadas: "Barras empilhadas",
  linha: "Linha",
  rosca: "Rosca",
  tabela: "Tabela",
  calor: "Mapa de calor",
} as const;
export type Visual = keyof typeof VISUAIS;
/** Um recorte do bloco: só o que tiver este valor neste agrupamento ("canal" = "Instagram", "pagamento" = "Pix"). */
export type Filtro = { campo: Agrupamento; valor: string };
export const MAX_FILTROS = 3;

export type Bloco =
  | { tipo: "grafico"; visual: Visual; medida: Medida; por: Agrupamento | null; serie: Agrupamento | null; filtros: Filtro[]; limite: number; titulo: string | null }
  | { tipo: "numero"; medida: Medida; comparar: boolean }
  | { tipo: "barras"; medida: Medida; por: Agrupamento; limite: number }
  | { tipo: "linha"; medida: Medida; escala: Escala }
  | { tipo: "sessoes"; limite: number }
  | { tipo: "pedidos"; situacao: SituacaoDaLista; limite: number };

export type Receita = { titulo: string; periodo: Periodo; evento: string | null; blocos: Bloco[] };
export type PainelPronto = { id: string; raizes: string[]; precisaEvento?: boolean; receita: Receita };

export const MAX_BLOCOS = 8;
const num = (medida: Medida, comparar = true): Bloco => ({ tipo: "numero", medida, comparar });
const barras = (medida: Medida, por: Agrupamento, limite = 8): Bloco => ({ tipo: "barras", medida, por, limite });

/** Os painéis prontos. As raízes ligam uma pergunta curta ao painel sem IA ("pix" abre Pix e cartão). */
export const CATALOGO: PainelPronto[] = [
  { id: "hoje", raizes: ["hoje", "agora", "dia de hoje"], receita: { titulo: "Hoje", periodo: "hoje", evento: null, blocos: [num("vendido"), num("ingressos"), num("pedidos"), num("aguardando", false), { tipo: "linha", medida: "vendido", escala: "hora" }, { tipo: "pedidos", situacao: "todas", limite: 8 }] } },
  { id: "vendas", raizes: ["venda", "vendi", "vendeu", "faturamento", "receita", "quanto entrou", "resumo"], receita: { titulo: "Vendas", periodo: "30d", evento: null, blocos: [num("vendido"), num("ingressos"), num("ticket_medio"), num("compradores"), { tipo: "linha", medida: "vendido", escala: "dia" }, barras("vendido", "evento")] } },
  { id: "sessoes", raizes: ["sessao", "sessoes", "lotacao", "lotad", "ocupacao", "lugar", "lugares", "esgot", "vaga", "sobr", "proxima", "agenda"], receita: { titulo: "Próximas sessões", periodo: "futuro", evento: null, blocos: [num("lugares_livres", false), num("ocupacao", false), num("ingressos", false), num("vendido", false), { tipo: "sessoes", limite: 12 }] } },
  { id: "evento", raizes: [], precisaEvento: true, receita: { titulo: "Evento", periodo: "tudo", evento: null, blocos: [num("vendido", false), num("ingressos", false), num("lugares_livres", false), num("compradores", false), { tipo: "sessoes", limite: 8 }, { tipo: "linha", medida: "ingressos", escala: "dia" }, barras("ingressos", "tipo_ingresso")] } },
  { id: "publico", raizes: ["publico", "comprador", "quem compra", "cliente", "fiel", "fieis", "volta"], receita: { titulo: "Público", periodo: "90d", evento: null, blocos: [num("compradores"), num("ticket_medio"), barras("vendido", "comprador", 10), barras("pedidos", "canal")] } },
  { id: "quando", raizes: ["quando", "horario", "dia da semana", "antecedencia", "antes"], receita: { titulo: "Quando compram", periodo: "90d", evento: null, blocos: [barras("pedidos", "dia_da_semana", 7), barras("pedidos", "hora", 24), barras("ingressos", "antecedencia", 6)] } },
  { id: "pagamentos", raizes: ["pix", "cartao", "pagamento", "parado", "aguardando", "pendente"], receita: { titulo: "Pix e cartão", periodo: "30d", evento: null, blocos: [num("aguardando", false), barras("vendido", "pagamento", 2), barras("pedidos", "pagamento", 2), { tipo: "pedidos", situacao: "aguardando", limite: 12 }] } },
  { id: "meia", raizes: ["meia", "inteira", "tipo de ingresso", "gratuito", "cortesia", "social"], receita: { titulo: "Meia e inteira", periodo: "90d", evento: null, blocos: [barras("ingressos", "tipo_ingresso"), barras("vendido", "tipo_ingresso"), barras("ingressos", "evento")] } },
  { id: "cancelamentos", raizes: ["cancel", "desist", "estorno", "reembolso", "devol"], receita: { titulo: "Cancelamentos", periodo: "90d", evento: null, blocos: [num("cancelado"), barras("cancelado", "evento"), { tipo: "pedidos", situacao: "cancelado", limite: 12 }] } },
];

export const painelPronto = (id: string) => CATALOGO.find(p => p.id === id) ?? null;

const dentro = <T extends string>(valor: unknown, lista: readonly T[] | Record<T, unknown>): valor is T =>
  typeof valor === "string" && (Array.isArray(lista) ? (lista as readonly string[]).includes(valor) : Object.prototype.hasOwnProperty.call(lista, valor));
const limite = (x: unknown, padrao: number, max: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(max, Math.max(1, Math.round(x))) : padrao);

/** Confere um bloco vindo de fora (da IA ou do navegador). O que não estiver no vocabulário fica de fora. */
export function validarBloco(b: unknown): Bloco | null {
  if (!b || typeof b !== "object") return null;
  const o = b as Record<string, unknown>;
  switch (o.tipo) {
    case "numero":
      if (dentro(o.medida, MEDIDAS) && MEDIDAS_DE_MARKETING.has(o.medida)) return validarGrafico({ ...o, visual: "numero" });
      return dentro(o.medida, MEDIDAS) ? { tipo: "numero", medida: o.medida, comparar: o.comparar !== false } : null;
    case "barras":
      if (dentro(o.medida, MEDIDAS) && SO_NUMERO.has(o.medida)) return null;
      if (dentro(o.medida, MEDIDAS) && MEDIDAS_DE_MARKETING.has(o.medida)) return validarGrafico({ ...o, visual: "barras" });
      return dentro(o.medida, MEDIDAS) && dentro(o.por, AGRUPAMENTOS) ? { tipo: "barras", medida: o.medida, por: o.por, limite: limite(o.limite, 8, 24) } : null;
    case "linha":
      if (dentro(o.medida, MEDIDAS) && SO_NUMERO.has(o.medida)) return null;
      if (dentro(o.medida, MEDIDAS) && MEDIDAS_DE_MARKETING.has(o.medida)) return validarGrafico({ ...o, visual: "linha", por: o.escala === "semana" || o.escala === "mes" ? o.escala : "dia" });
      return dentro(o.medida, MEDIDAS) ? { tipo: "linha", medida: o.medida, escala: dentro(o.escala, ESCALAS) ? o.escala : "dia" } : null;
    case "sessoes": return { tipo: "sessoes", limite: limite(o.limite, 8, 24) };
    case "pedidos": return { tipo: "pedidos", situacao: dentro(o.situacao, SITUACOES) ? o.situacao : "todas", limite: limite(o.limite, 8, 30) };
    case "grafico": return validarGrafico(o);
    default: return null;
  }
}

/**
 * O bloco montado: cada desenho pede as suas peças. Número não separa; barras, rosca e tabela separam por um agrupamento;
 * empilhadas e mapa de calor precisam de dois; a linha anda no tempo (sem agrupamento de tempo, vai por dia).
 * Peça que não serve ao desenho fica de fora, em vez de recusar o bloco inteiro.
 */
function validarGrafico(o: Record<string, unknown>): Bloco | null {
  if (!dentro(o.visual, VISUAIS) || !dentro(o.medida, MEDIDAS)) return null;
  if (SO_NUMERO.has(o.medida)) return o.visual === "numero" ? { tipo: "numero", medida: o.medida, comparar: false } : null;
  const visual = o.visual;
  let por: Agrupamento | null = dentro(o.por, AGRUPAMENTOS) ? o.por : null;
  let serie: Agrupamento | null = dentro(o.serie, AGRUPAMENTOS) ? o.serie : null;
  // O marketing só se separa pelo tempo, canal, evento e campanha; o gasto por ingresso não se divide por canal (o canal da compra não é o da rede do anúncio).
  const cabe = (a: Agrupamento | null) => !MEDIDAS_DE_MARKETING.has(o.medida as Medida) || (a !== null && AGRUPAMENTOS_DE_MARKETING.has(a) && !(o.medida === "custo_por_ingresso" && a === "canal"));
  if (!cabe(por)) por = null;
  if (!cabe(serie)) serie = null;
  if (serie === por) serie = null;
  if (visual === "numero") { por = null; serie = null; }
  if (visual === "linha") {
    if (por && !ORDENADOS.includes(por)) { serie = serie ?? por; por = "dia"; }
    por = por ?? "dia";
    if (serie === por) serie = null;
  }
  if ((visual === "barras" || visual === "rosca" || visual === "tabela") && !por) return null;
  if (visual === "rosca") serie = null;
  if ((visual === "empilhadas" || visual === "calor") && (!por || !serie)) return null;
  const filtros = (Array.isArray(o.filtros) ? o.filtros : [])
    .map((f): Filtro | null => {
      const x = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
      const valor = typeof x.valor === "string" ? x.valor.trim().slice(0, 60) : "";
      return dentro(x.campo, AGRUPAMENTOS) && valor && cabe(x.campo) ? { campo: x.campo, valor } : null;
    })
    .filter((f): f is Filtro => f !== null)
    .slice(0, MAX_FILTROS);
  const titulo = typeof o.titulo === "string" && o.titulo.trim() ? o.titulo.trim().replace(/\.$/, "").slice(0, 60) : null;
  return { tipo: "grafico", visual, medida: o.medida, por, serie, filtros, limite: limite(o.limite, visual === "rosca" ? 6 : 10, 24), titulo };
}

/** Confere uma receita inteira. Sem nenhum bloco válido, não há painel. O evento só vale se for um dos da loja. */
export function validarReceita(r: unknown, idsDosEventos: string[] = []): Receita | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  const blocos = (Array.isArray(o.blocos) ? o.blocos : []).map(validarBloco).filter((b): b is Bloco => b !== null).slice(0, MAX_BLOCOS);
  if (blocos.length === 0) return null;
  const titulo = typeof o.titulo === "string" && o.titulo.trim() ? o.titulo.trim().slice(0, 60) : "Painel";
  const evento = typeof o.evento === "string" && idsDosEventos.includes(o.evento) ? o.evento : null;
  return { titulo, periodo: dentro(o.periodo, PERIODOS) ? o.periodo : "30d", evento, blocos };
}

/**
 * O painel com os blocos na ordem dada (índices da receita): arrastar troca a ordem, tirar deixa um índice de fora.
 * Índice repetido ou fora da receita não entra; sem nenhum bloco sobrando, não há painel (null).
 */
export function reordenarBlocos(receita: Receita, ordem: number[]): Receita | null {
  const vistos = new Set<number>();
  const blocos = ordem.filter(i => Number.isInteger(i) && i >= 0 && i < receita.blocos.length && !vistos.has(i) && vistos.add(i)).map(i => receita.blocos[i]);
  return blocos.length ? { ...receita, blocos } : null;
}

/** Sem acento e em minúsculas: "Lotação" e "lotacao" são a mesma coisa. */
export const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** Palavras que pedem um recorte: a pergunta vai para a IA, que monta um painel novo. */
const COMPLEXA = /\b(por|compar|versus|vs|quantos|quantas|qual|quais|mais de|menos de|maior|menor|melhor|pior|entre|cada)\b/;
const PALAVRAS_DE_PERIODO: [RegExp, Periodo][] = [[/\bhoje\b/, "hoje"], [/\b(semana|7 dias)\b/, "7d"], [/\b(mes|30 dias)\b/, "30d"], [/\b(trimestre|90 dias|3 meses)\b/, "90d"], [/\b(sempre|tudo|todo o tempo)\b/, "tudo"]];

export type AchadoLocal = { id: string; periodo?: Periodo; evento?: string };

/** Palavras que não mudam o que se pede ("como está o Hamlet?" = "Hamlet"). Tudo o que não está aqui, nem é evento, período ou assunto conhecido, manda a pergunta para a IA. */
const PALAVRAS_VAZIAS = new Set(("o a os as um uma de do da dos das no na nos nas em e com pra pro para sobre ao aos meu minha meus minhas " +
  "como esta estao ta tao vai vao andam anda quero ver veja mostra mostre mostrar me abre abra abrir painel paineis resumo geral dados numeros " +
  "agora atual atuais da do de ultimos ultimas").split(" "));

/**
 * Liga uma pergunta a um painel pronto sem gastar nada, mas só quando entende a frase INTEIRA: cada palavra tem de ser o nome de um
 * evento, um período, um assunto do catálogo ou uma palavra vazia. Sobrou palavra ("quanto FALTA para esgotar", "PÕE a lotação no
 * COMEÇO"), a pergunta vai para a IA: o atalho nunca responde outra coisa no lugar da pergunta (18/12/2026, "Quanto falta para
 * esgotar Macbeth" abria o painel geral do evento). Evento + assunto abre o painel do assunto, só daquele evento.
 */
export function acharLocal(pergunta: string, eventos: { id: string; titulo: string }[]): AchadoLocal | null {
  const q = normalizar(pergunta).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!q) return null;
  if (COMPLEXA.test(q)) return null;
  const periodo = PALAVRAS_DE_PERIODO.find(([re]) => re.test(q))?.[1];
  const evento = eventos.find(e => { const t = normalizar(e.titulo); return t.length >= 3 && (q.includes(t) || t.split(" ").some(p => p.length >= 5 && q.includes(p))); });
  const tema = CATALOGO.find(p => p.raizes.some(r => q.includes(r)));

  // O que sobra depois de tirar o evento, o período, o assunto e as palavras vazias.
  const doEvento = new Set(evento ? normalizar(evento.titulo).replace(/[^a-z0-9 ]+/g, " ").split(" ").filter(Boolean) : []);
  const raizes = tema ? tema.raizes.flatMap(r => r.split(" ")) : [];
  const sobra = q.split(" ").filter(p => {
    if (PALAVRAS_VAZIAS.has(p) || doEvento.has(p) || /^\d+$/.test(p)) return false;
    if (PALAVRAS_DE_PERIODO.some(([re]) => re.test(p)) || ["dias", "meses", "ultima", "ultimo", "esta", "este", "nesta", "neste", "desta", "deste"].includes(p)) return false;
    if (raizes.some(r => p.startsWith(r) || (r.length >= 4 && r.startsWith(p)))) return false;
    return true;
  });
  if (sobra.length > 0) return null;

  if (tema) return { id: tema.id, ...(evento ? { evento: evento.id } : {}), ...(periodo ? { periodo } : {}) };
  if (evento) return { id: "evento", evento: evento.id, ...(periodo ? { periodo } : {}) };
  if (periodo === "hoje") return { id: "hoje" };
  return null;
}

/** De onde vem um dado que os painéis ainda não leem: das campanhas de anúncio (e de qual) ou de lugar nenhum no Jards. */
export type FonteQueFalta = "meta" | "google_ads" | "anuncios" | "nenhuma";

/**
 * Perguntas sobre anúncios (gasto, campanha, clique, alcance) dependem das conexões de mídia: reconhecidas aqui, sem gastar a IA.
 * Sem a conexão daquela rede, a resposta é o convite para conectar; com ela, a pergunta segue para a IA montar o painel.
 */
export function faltaLocal(pergunta: string): { fonte: FonteQueFalta; oQue: string } | null {
  const q = normalizar(pergunta);
  // "Quem gastou mais" é comprador, não anúncio: gasto e investimento só contam junto de uma rede, mídia ou tráfego.
  const anuncio = /\b(anunci\w*|campanha\w*|clique\w*|impress\w*|alcance|cpc|cpm|roas|ads|impulsion\w*|trafego pago)\b/.test(q)
    || (/\b(gast\w*|investi\w*|custo)\b/.test(q) && /\b(meta|instagram|insta|facebook|face|google|midia|trafego|rede social|redes sociais)\b/.test(q));
  if (!anuncio) return null;
  const fonte: FonteQueFalta = /\bgoogle\b/.test(q) ? "google_ads" : /\b(meta|instagram|facebook|insta|face)\b/.test(q) ? "meta" : "anuncios";
  return { fonte, oQue: "os números das campanhas" };
}

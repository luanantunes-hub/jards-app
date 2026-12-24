// A tela que se monta e desmonta pelo chat (Luan, 23/12/2026: "inteiro desmontável e montável como um lego (…) massa de modelar com palitos dentro").
// Cada tela tem as suas PEÇAS. A peça FIXA é o palito: muda de lugar, nunca sai (sem a lista de compras, Pedidos não acha nem devolve nada). O resto é massa:
// sai, volta, troca de ordem, e as peças de dados do Início (lib/ticketeria/paineis.ts, uma Receita) entram em qualquer tela. A montagem é de cada pessoa em cada
// loja (tabela ticketeria_montagens); nula = a tela de sempre. Só lógica, sem banco nem tela, e sem nada de uma tela só: a próxima só declara as peças dela.
// Testes: tests/ticketeria-montagem.test.ts.

import { normalizar } from "@/lib/ticketeria/assistente";
import { PERIODOS, validarReceita, type Agrupamento, type Bloco, type Medida, type Periodo, type Receita } from "@/lib/ticketeria/paineis";

export type Peca = {
  id: string; /** Como aparece na frase da tela, com artigo: "as sessões". */ nome: string; /** Como a pessoa a chama, sem acento. */ chamam: readonly string[]; /** O que ela mostra, para a IA. */ mostra: string;
  /** Veio de outra tela: não está na tela de sempre, entra quando a pessoa pede, no alto. */ visita?: true;
  /** O conteúdo próprio da tela: muda de lugar só pelo chat, sem alça. */ semAlca?: true;
  /** O palito: a frase que explica por que não sai. */ fixa?: string; /** As colunas que podem sair. */ colunas?: readonly { id: string; nome: string; chamam: readonly string[] }[]; /** Por que as outras colunas ficam. */ ficam?: string;
};
export type Tela = {
  id: string; /** "no Início", "em Marketing". */ em: string; /** Como a pessoa chama a tela, sem acento. */ chamam: readonly string[]; pecas: readonly Peca[];
  /** O que só dá para fazer nela, quando uma peça não vai para outra tela. */ soAqui?: string;
  /** A tela tem outro leitor (os painéis do Início): aqui só passa o que é claramente das peças. */ convive?: true;
  /** Uma tela que a pessoa criou: nada nela é fixo, e “como veio” é como ela foi criada. */ propria?: true; padrao?: Montagem;
};
export type ItemDaMontagem = { peca: string; /** Colunas tiradas. */ sem?: string[] } | { /** "d1", "d2"… */ id: string; dado: Receita };
export type Montagem = ItemDaMontagem[];

export const TELA_DE_PEDIDOS: Tela = {
  id: "pedidos", em: "em Pedidos", chamam: ["pedidos"], soAqui: "onde dá para abrir, reenviar e devolver",
  pecas: [
    { id: "resumo", nome: "o resumo", mostra: "os totais: vendido, seu repasse, liberado para saque e retido", chamam: ["resumo das vendas", "resumo", "numeros", "totais", "indicadores"] },
    { id: "sessoes", nome: "as sessões", mostra: "uma linha por sessão: vendidos, receita e situação", chamam: ["vendas por sessao", "por sessao", "sessoes", "sessao"] },
    { id: "reembolsos", nome: "os reembolsos", mostra: "os pedidos de reembolso e se deram certo", chamam: ["pedidos de reembolso", "reembolsos", "reembolso", "estornos", "devolucoes"] },
    {
      id: "compras", nome: "a lista de compras", mostra: "cada compra: comprador, sessão, ingressos e valor", chamam: ["lista de compras", "lista de pedidos", "compras", "pedidos", "lista"], fixa: "A lista de compras não sai: é por ela que se acha, reenvia e devolve uma compra. Dá para mudar de lugar.",
      colunas: [{ id: "sessao", nome: "Sessão", chamam: ["sessao", "sessoes", "evento"] }, { id: "ingressos", nome: "Ingressos", chamam: ["ingressos", "quantidade"] }, { id: "valor", nome: "Valor", chamam: ["valor", "valores", "preco"] }],
    },
  ],
};
/** Os blocos de Pedidos que vão a outras telas. A lista de compras fica: abrir, reenviar e devolver é só lá, onde está a confirmação. */
const VISITAS: Peca[] = TELA_DE_PEDIDOS.pecas.filter(p => !p.fixa).map(p => ({ ...p, visita: true }));
export const TELA_DO_INICIO: Tela = {
  id: "inicio", em: "no Início", chamam: ["inicio", "inicial"], convive: true,
  pecas: [...VISITAS, { id: "paineis", nome: "os painéis", chamam: ["paineis"], mostra: "os painéis da pessoa", semAlca: true, fixa: "Os painéis não saem todos de uma vez. Para guardar um, toque em Arquivar ao lado do título." }],
};
export const TELA_DE_DIVULGACAO: Tela = {
  id: "divulgacao", em: "em Marketing", chamam: ["divulgacao", "marketing", "campanhas"],
  pecas: [...VISITAS, { id: "conteudo", nome: "o conteúdo de Marketing", chamam: ["conteudo de marketing", "conteudo", "divulgacao", "marketing", "abas"], mostra: "as abas da divulgação", semAlca: true, fixa: "O conteúdo de Marketing não sai: é nele que ficam os links, as ações e as conexões. Dá para mudar de lugar." }],
};
/** No Público, "os números" são os dos contatos; os das vendas pedem o nome inteiro. */
const NOMES_NO_PUBLICO: Record<string, readonly string[]> = { resumo: ["resumo das vendas", "resumo de vendas", "numeros das vendas", "totais das vendas", "resumo de pedidos"] };
export const TELA_DO_PUBLICO: Tela = {
  id: "publico", em: "em Público", chamam: ["publico"], soAqui: "onde estão os contatos e a confirmação de cada envio",
  pecas: [
    ...VISITAS.map(p => ({ ...p, ...(NOMES_NO_PUBLICO[p.id] ? { nome: "o resumo das vendas", chamam: NOMES_NO_PUBLICO[p.id] } : {}) })),
    { id: "numeros", nome: "os números", mostra: "quantos contatos, quantos aceitaram novidades, com WhatsApp e quem saiu da lista", chamam: ["numeros do publico", "resumo do publico", "numeros", "indicadores", "totais", "resumo"] },
    {
      id: "contatos", nome: "a lista de contatos", mostra: "cada pessoa: de onde veio, ingressos, última compra e se aceitou novidades", chamam: ["lista de contatos", "lista de pessoas", "contatos", "pessoas", "lista"], fixa: "A lista de contatos não sai: é por ela que se vê quem aceitou receber e se apagam os dados de quem pede. Dá para mudar de lugar.",
      colunas: [{ id: "veio_de", nome: "Veio de", chamam: ["veio de", "origem", "de onde veio", "evento"] }, { id: "ingressos", nome: "Ingressos", chamam: ["ingressos", "quantidade"] }, { id: "ultima", nome: "Última compra", chamam: ["ultima compra", "ultima", "data"] }], ficam: "para saber quem é e se aceitou receber",
    },
    { id: "envios", nome: "os envios", mostra: "cada envio por e-mail ou WhatsApp e o que vendeu, com o limite por semana", chamam: ["lista de envios", "historico de envios", "envios", "e-mails enviados", "emails enviados", "limite por semana"] },
    { id: "em_comum", nome: "os eventos em comum", mostra: "que eventos dividem o mesmo público", chamam: ["eventos em comum", "publico em comum", "em comum", "eventos parecidos"] },
    { id: "funciona", nome: "o resultado dos e-mails", mostra: "para quem o e-mail traz ingressos a mais", chamam: ["para quem o e-mail funciona", "para quem funciona", "resultado dos e-mails", "resultado dos emails", "resultado dos envios"] },
    { id: "email", nome: "o e-mail da casa", mostra: "a assinatura, o domínio de envio e o consumo do mês", chamam: ["e-mail da casa", "email da casa", "configuracao do e-mail", "configuracao do email", "consumo do e-mail", "consumo do mes"] },
  ],
};
/** As telas de quem recebe, de quem vende na porta e de quem espera: a peça principal é fixa; as de Pedidos vêm por pedido. */
export const TELA_DE_RECEBIMENTOS: Tela = {
  id: "recebimentos", em: "em Recebimentos", chamam: ["recebimentos", "recebimento"], soAqui: "onde estão a conta e a confirmação de cada troca",
  pecas: [
    ...VISITAS,
    { id: "conta", nome: "a conta de recebimento", mostra: "quem recebe, a conta para saques, quando o dinheiro é liberado e a troca em andamento", chamam: ["conta de recebimento", "conta para saques", "conta de saques", "conta bancaria", "conta", "liberacao"], fixa: "A conta de recebimento não sai: é nela que se vê para onde vai o dinheiro das vendas. Dá para mudar de lugar." },
    { id: "parcelamento", nome: "o parcelamento", mostra: "em até quantas vezes o comprador divide no cartão", chamam: ["parcelamento no cartao", "parcelamento do cartao", "parcelamento", "parcelas"] },
  ],
};
export const TELA_DA_BILHETERIA: Tela = {
  id: "bilheteria", em: "na Bilheteria", chamam: ["bilheteria"], soAqui: "onde se liga e desliga o acesso de cada pessoa",
  pecas: [
    ...VISITAS,
    { id: "endereco", nome: "o endereço da bilheteria", mostra: "por onde a equipe entra para vender, com o botão de copiar", chamam: ["endereco da bilheteria", "link da bilheteria", "endereco", "link"] },
    {
      id: "equipe", nome: "a lista de quem vende", mostra: "cada pessoa que vende na porta, desde quando e se o acesso está ligado", chamam: ["lista de quem vende", "quem vende", "lista de vendedores", "vendedores", "vendedoras", "bilheteiras", "bilheteiros", "equipe", "pessoas", "lista"], fixa: "A lista de quem vende não sai: é por ela que se desliga o acesso de alguém. Dá para mudar de lugar.",
      colunas: [{ id: "email", nome: "E-mail", chamam: ["e-mail", "email", "e-mails", "emails"] }, { id: "desde", nome: "Desde", chamam: ["desde", "desde quando", "cadastrada em", "data"] }], ficam: "para saber quem é e se o acesso está ligado",
    },
  ],
};
export const TELA_DA_ESPERA: Tela = {
  id: "espera", em: "na Lista de espera", chamam: ["lista de espera", "espera"], soAqui: "onde está a confirmação de cada aviso",
  pecas: [
    ...VISITAS,
    {
      id: "fila", nome: "a fila", mostra: "quem espera cada ingresso esgotado, na ordem de chegada, e quantos lugares voltaram", chamam: ["fila de espera", "fila", "filas", "pessoas", "lista"], fixa: "A fila não sai: é por ela que se avisa quem está esperando. Dá para mudar de lugar.",
      colunas: [{ id: "email", nome: "E-mail", chamam: ["e-mail", "email", "e-mails", "emails"] }, { id: "quer", nome: "Quer", chamam: ["quer", "quantidade", "ingressos"] }, { id: "entrou", nome: "Entrou em", chamam: ["entrou em", "entrada", "data"] }], ficam: "para saber quem é e se já foi avisado",
    },
  ],
};
/** O que cabe numa tela criada pela pessoa, além dos gráficos: blocos que só mostram. Quem age (devolver, avisar, trocar a conta) fica na tela de origem. */
export const PECAS_DA_TELA_PROPRIA: Peca[] = [
  ...VISITAS,
  { id: "publico", nome: "os números do público", mostra: "quantos contatos, quantos aceitaram novidades, com WhatsApp e quem saiu da lista", chamam: ["numeros do publico", "resumo do publico", "publico", "contatos"], visita: true },
  { id: "fila", nome: "a fila de espera", mostra: "quem espera cada ingresso esgotado e quantos lugares voltaram", chamam: ["fila de espera", "lista de espera", "fila", "espera"], visita: true },
];
const TELA_PROPRIA = /^minha-[a-z0-9]{6,12}$/;
export type TelaMinha = { id: string; nome: string; /** Como foi criada. */ padrao: Montagem };
export const telaPropria = (t: TelaMinha): Tela => ({ id: t.id, em: `na tela ${t.nome}`, chamam: [normalizar(t.nome).trim()], pecas: PECAS_DA_TELA_PROPRIA, propria: true, padrao: t.padrao });
/** A tela pelo id: as de sempre e as criadas pela pessoa (“minha”: qualquer uma delas, para a IA). */
export function telaPorId(id: unknown): Tela | null {
  if (typeof id !== "string") return null;
  if (Object.prototype.hasOwnProperty.call(TELAS, id)) return TELAS[id];
  return id === "minha" || TELA_PROPRIA.test(id) ? telaPropria({ id, nome: "criada", padrao: [] }) : null;
}
export const TELAS: Record<string, Tela> = Object.fromEntries([TELA_DE_PEDIDOS, TELA_DO_INICIO, TELA_DE_DIVULGACAO, TELA_DO_PUBLICO, TELA_DE_RECEBIMENTOS, TELA_DA_BILHETERIA, TELA_DA_ESPERA].map(t => [t.id, t]));

export const MAX_DADOS = 6, MAX_BLOCOS_DO_DADO = 4;
export const montagemPadrao = (tela: Tela): Montagem => tela.padrao ?? tela.pecas.filter(p => !p.visita).map(p => ({ peca: p.id }));
export const idDoItem = (i: ItemDaMontagem) => ("peca" in i ? i.peca : i.id);
/** “Vendas · 7 dias”; o período não se repete quando o título já o diz (“Hoje”, “Últimos 7 dias”). */
export const nomeDoDado = (r: Receita) => (normalizar(r.titulo).includes(normalizar(PERIODOS[r.periodo]).trim()) ? r.titulo : `${r.titulo} · ${PERIODOS[r.periodo]}`);
export const nomeDoItem = (tela: Tela, i: ItemDaMontagem) => ("peca" in i ? tela.pecas.find(p => p.id === i.peca)?.nome ?? "o bloco" : `“${i.dado.titulo}”`);
export const ehPadrao = (tela: Tela, m: Montagem) => JSON.stringify(m) === JSON.stringify(montagemPadrao(tela));
const daTela = (tela: Tela, id: string) => tela.pecas.find(p => p.id === id);
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Há um bloco de Pedidos nesta tela? (Só então ela lê as vendas.) */
export const temPecaDePedidos = (m: Montagem) => m.some(i => "peca" in i && VISITAS.some(p => p.id === i.peca));

/**
 * Uma montagem vinda de fora (do banco, do navegador, da IA), conferida: peça desconhecida ou repetida fica de fora, e o palito que faltar volta. Nada válido = a
 * tela de sempre. `eventos`: os da loja; um dado de um evento que não é dela não entra (null = quem chama já conferiu).
 */
export function lerMontagem(tela: Tela, bruto: unknown, eventos: readonly string[] | null = null): Montagem {
  if (!Array.isArray(bruto)) return montagemPadrao(tela);
  const m: Montagem = [];
  for (const b of bruto.slice(0, 40)) {
    if (!b || typeof b !== "object") continue;
    const o = b as { peca?: unknown; sem?: unknown; id?: unknown; dado?: unknown };
    if (typeof o.peca === "string") {
      const p = daTela(tela, o.peca);
      if (!p || m.some(x => idDoItem(x) === p.id)) continue;
      const sem = (p.colunas ?? []).map(c => c.id).filter(c => Array.isArray(o.sem) && o.sem.includes(c));
      m.push(sem.length ? { peca: p.id, sem } : { peca: p.id });
    } else if (o.dado && typeof o.dado === "object" && m.filter(x => "dado" in x).length < MAX_DADOS) {
      const evento = (o.dado as { evento?: unknown }).evento;
      if (typeof evento === "string" && eventos && !eventos.includes(evento)) continue;
      const dado = validarReceita(o.dado, typeof evento === "string" ? [evento] : []);
      if (dado) m.push({ id: proximoId(m, typeof o.id === "string" && /^d\d{1,3}$/.test(o.id) ? o.id : null), dado: { ...dado, blocos: dado.blocos.slice(0, MAX_BLOCOS_DO_DADO) } });
    }
  }
  if (m.length === 0) return montagemPadrao(tela);
  for (const p of tela.pecas) if (p.fixa && !m.some(x => idDoItem(x) === p.id)) m.push({ peca: p.id });
  return m;
}

function proximoId(m: Montagem, querido: string | null): string {
  const usados = new Set(m.map(idDoItem));
  if (querido && !usados.has(querido)) return querido;
  for (let n = 1; ; n++) if (!usados.has(`d${n}`)) return `d${n}`;
}

export type Lugar = { onde: "topo" | "fim" | "sobe" | "desce" } | { onde: "antes" | "depois"; de: string };

/** O item levado para um lugar (entra, se ainda não estava). O mesmo array, quando nada muda. */
export function levar(m: Montagem, item: ItemDaMontagem, lugar: Lugar): Montagem {
  const id = idDoItem(item), estava = m.findIndex(x => idDoItem(x) === id), resto = m.filter(x => idDoItem(x) !== id);
  let para = resto.length;
  if (lugar.onde === "topo") para = 0;
  else if (lugar.onde === "sobe") para = Math.max(0, (estava < 0 ? resto.length : estava) - 1);
  else if (lugar.onde === "desce") para = Math.min(resto.length, estava < 0 ? resto.length : estava + 1);
  else if ("de" in lugar) { const i = resto.findIndex(x => idDoItem(x) === lugar.de); if (i >= 0) para = lugar.onde === "antes" ? i : i + 1; }
  if (para === estava) return m;
  return [...resto.slice(0, para), item, ...resto.slice(para)];
}

/** Um dado do Início entrando na tela; null quando já há dados demais. Sem lugar dito, entra no topo: é o que a pessoa acabou de pedir para ver. */
export function porDado(m: Montagem, dado: Receita, lugar: Lugar | null): Montagem | null {
  const igual = m.find(x => "dado" in x && JSON.stringify(x.dado) === JSON.stringify(dado));
  if (igual) return levar(m, igual, lugar ?? { onde: "topo" });
  if (m.filter(x => "dado" in x).length >= MAX_DADOS) return null;
  return levar(m, { id: proximoId(m, null), dado }, lugar ?? { onde: "topo" });
}

/** De um painel pronto do Início, a peça que cabe numa tela: o primeiro gráfico (ou, só com números, eles). */
export function pecaDoPainel(r: Receita, inteiro: boolean): Receita {
  const grafico = r.blocos.find(b => b.tipo !== "numero" && !(b.tipo === "grafico" && b.visual === "numero"));
  return { ...r, blocos: inteiro || !grafico ? r.blocos.slice(0, MAX_BLOCOS_DO_DADO) : [grafico] };
}

// ─── A frase ────────────────────────────────────────────────────────────────

export type PerguntaDaMontagem = { pergunta: string; opcoes: { rotulo: string; frase: string }[] };
export type Montado =
  | { tipo: "montagem"; montagem: Montagem; texto: string; /** O que ficou à vista: a tela rola até lá. */ foco: string | null }
  /** Um dado que este leitor não sabe montar: quem chama pergunta aos painéis (a IA do Início) e põe no lugar dito. */
  | { tipo: "trazer"; pergunta: string; lugar: Lugar | null }
  /** Blocos desta tela que vão também para outra (`levarPara`); os gráficos vão com a receita. */
  | { tipo: "levar"; tela: Tela; pecas: string[]; dados: Receita[]; lugar: Lugar | null; nomes: string }
  | { tipo: "ir"; peca: string } | { tipo: "desfazer" } | ({ tipo: "duvida" } & PerguntaDaMontagem);

const TIRAR = /\b(?:tir[aeo]\w*|retir\w*|remov\w*|escond\w*|ocult\w*|some|suma|sumir?\s+com|apag\w*|delet\w*|exclu\w*)\b|^sem\b|\bnao\s+(?:quero|preciso)(?:\s+(?:mais|ver|de))*\b/;
const POR = /\b(?:poe|poem|ponha|(?:^|(?<=quero\s))por(?=\s+[ao]s?\s)|coloc\w*|coloqu\w*|bot[ae]r?|adicion\w*|acrescent\w*|inclu\w*|traz\w*|trag\w*|volt[ae]r?(?:\s+com)?|quero|exib\w*)\b/;
const MOVER = /\b(?:sub[aei]\w*|sobe|desc\w*|desca|mov\w*|lev[aeo]\w*|pass[ae]r?|jog\w*|arrast\w*|mud\w*|deix[ae]r?|fic[ao]r?|fique)\b/;
const VER = /\b(?:mostr\w*|ver|veja|cade|onde)\b/;
const VERBO = `(?:${[TIRAR, POR, MOVER].map(r => r.source.replace(/\^sem\\b\||\\b/g, "")).join("|")}|troc\\w*|troqu\\w*|invert\\w*)`;
const TOPO = /\b(?:(?:bem\s+|la\s+)?(?:n[oa]|pr[oa]|para\s+[oa]|ao|em|para|pra)\s+)?(?:topo|comeco|inicio|primeir[oa](?:\s+lugar)?|alto|cima(?:\s+de\s+tudo)?)\b/;
const FIM = /\b(?:(?:bem\s+|la\s+)?(?:n[oa]|pr[oa]|para\s+[oa]|ao|em|por|para|pra)\s+)?(?:fim|final|ultim[oa](?:\s+lugar)?|rodape|baixo|embaixo)\b/;
const ANTES = /\b(?:antes|acima|(?:em|por)\s+cima)\s+d[aeo]s?\s+(.+)$/, DEPOIS = /\b(?:depois|abaixo|embaixo|(?:em|por)\s+baixo|apos)\s+(?:d[aeo]s?\s+)?(.+)$/;
const MIUDAS = new Set(("o a os as um uma de do da dos das no na nos nas em e com pra pro pras pros para por ao aos me eu meu minha se so somente apenas ai la ali aqui ca daqui dali desta desse dessa deste nesta neste nessa nesse esta este essa esse tela pagina bloco blocos peca pecas parte "
  + "secao tabela quadro mais tambem agora favor porfavor quero queria pode poderia ver mostrar mostra mostre lugar sempre logo bem tudo fora").split(" "));

const PERIODO_DO_DADO: [RegExp, Periodo][] = [
  [/\b(?:d[eo]\s+|n[eo]\s+)?hoje\b/, "hoje"], [/\b(?:[nd]?(?:est|ess)a\s+|da\s+|na\s+|(?:n?[oa]s\s+|d[oa]s\s+)?ultim[oa]s?\s+)?(?:semana|(?:7|sete)\s+dias)\b/, "7d"],
  [/\b(?:[nd]?(?:est|ess)e\s+|do\s+|no\s+|(?:n?os\s+|dos\s+)?ultimos?\s+)?(?:mes|(?:30|trinta)\s+dias)\b/, "30d"], [/\b(?:do\s+|no\s+|(?:n?os\s+|dos\s+)?ultimos\s+)?(?:trimestre|(?:3|tres)\s+meses|(?:90|noventa)\s+dias)\b/, "90d"],
  [/\bdesde\s+(?:o\s+)?(?:sempre|comeco|inicio)\b|\bde\s+todo\s+o\s+(?:tempo|periodo)\b/, "tudo"],
];
const MEDIDA_DO_DADO: [RegExp, Medida, string][] = [
  [/\bticket\s+medio\b/, "ticket_medio", "Ticket médio"], [/\bcompradores\s+novos\b/, "novos", "Compradores novos"], [/\bcompradores\b/, "compradores", "Compradores"],
  [/\bingressos(?:\s+vendidos)?\b/, "ingressos", "Ingressos"], [/\b(?:vendas|vendido|faturamento|receita)\b/, "vendido", "Vendas"], [/\b(?:compras|pedidos)\b/, "pedidos", "Compras"],
];
const CORTE_DO_DADO: [RegExp, Agrupamento, string][] = [
  [/\bpor\s+dia\s+da\s+semana\b/, "dia_da_semana", "por dia da semana"], [/\bpor\s+(?:tipo(?:\s+de\s+ingresso)?|meia\s+e\s+inteira)\b/, "tipo_ingresso", "por tipo de ingresso"], [/\bpor\s+(?:forma\s+de\s+)?pagamento\b|\bpor\s+pix\s+e\s+cartao\b/, "pagamento", "por pagamento"],
  [/\bpor\s+eventos?\b/, "evento", "por evento"], [/\bpor\s+cana(?:l|is)\b/, "canal", "por canal"], [/\bpor\s+cupo(?:m|ns)\b/, "cupom", "por cupom"], [/\bpor\s+(?:hora|horario)s?\b/, "hora", "por hora"],
  [/\bpor\s+dia\b/, "dia", "por dia"], [/\bpor\s+semana\b/, "semana", "por semana"], [/\bpor\s+mes\b/, "mes", "por mês"],
];
const PALAVRA_DE_DADO = /\b(?:grafico|graficos|painel|ranking|evolucao|comparacao|comparativo|numero|rosca|barras|linha)\b/;
const DATA_SOLTA = /\b(?:ontem|anteontem|amanha|passad[oa]|\d{1,2}\/\d{1,2})\b/;

/** "vendas da semana", "ingressos por canal", "gráfico de compras por hora": a peça montada aqui, sem IA, só se a frase inteira couber. */
export function lerDado(t: string): { receita: Receita | null; ehDado: boolean } {
  let resto = ` ${t} `;
  const tirar = (re: RegExp) => { const m = resto.match(re); if (m) resto = resto.replace(m[0], " "); return m; };
  const corte = CORTE_DO_DADO.find(([re]) => tirar(re));
  const periodo = PERIODO_DO_DADO.find(([re]) => tirar(re))?.[1];
  const medida = MEDIDA_DO_DADO.find(([re]) => tirar(re));
  const grafico = tirar(PALAVRA_DE_DADO);
  const ehDado = Boolean(grafico || (medida && (corte || periodo)));
  if (!medida || !ehDado || (grafico && !/grafico/.test(grafico[0])) || sobras(resto).length) return { receita: null, ehDado };
  const [, qual, nome] = medida;
  return { receita: receitaSimples({ titulo: corte ? `${nome} ${corte[2]}` : nome, medida: qual, por: corte?.[1] ?? null, periodo: periodo ?? "30d" }), ehDado };
}

/** Um gráfico só, pela medida, por onde se separa e o período; null se a combinação não existe. */
export function receitaSimples({ titulo, medida: qual, por, periodo: p, numero = false }: { titulo: string; medida: Medida; por: Agrupamento | null; periodo: Periodo; /** Só o número, sem gráfico. */ numero?: boolean }): Receita | null {
  if (numero) return validarReceita({ titulo, periodo: p, evento: null, blocos: [{ tipo: "numero", medida: qual }] });
  const bloco: Bloco = por === "hora" || por === "dia_da_semana" || (por && por !== "dia" && por !== "semana" && por !== "mes") ? { tipo: "barras", medida: qual, por, limite: por === "hora" ? 24 : 8 } : { tipo: "linha", medida: qual, escala: (por as "dia" | "semana" | "mes" | null) ?? (p === "hoje" ? "hora" : p === "tudo" ? "mes" : p === "90d" ? "semana" : "dia") };
  return validarReceita({ titulo, periodo: p, evento: null, blocos: [bloco] });
}

export const sobras = (t: string) => (t.match(/[\p{L}\p{N}]+/gu) ?? []).filter(p => !MIUDAS.has(p));

/** As peças que o trecho cita (as da tela e os dados que estão nela) e o que sobrou dele. */
export function lerPecas(t: string, tela: Tela, m: Montagem): { ids: string[]; resto: string } {
  let resto = ` ${t} `;
  const achadas: { id: string; em: number }[] = [];
  const nomes = [...m.flatMap(i => ("dado" in i ? [{ id: i.id, nome: normalizar(i.dado.titulo).trim() }] : [])), ...tela.pecas.flatMap(p => p.chamam.map(nome => ({ id: p.id, nome })))].sort((a, b) => b.nome.length - a.nome.length);
  for (const { id, nome } of nomes) {
    const i = resto.search(new RegExp(`(?<![\\p{L}\\p{N}])${nome.replace(/[^\p{L}\p{N}\s]/gu, ".")}(?![\\p{L}\\p{N}])`, "u"));
    if (i < 0) continue;
    resto = resto.slice(0, i) + " ".repeat(nome.length) + resto.slice(i + nome.length);
    if (!achadas.some(a => a.id === id)) achadas.push({ id, em: i });
  }
  return { ids: achadas.sort((a, b) => a.em - b.em).map(a => a.id), resto };
}

/** "o gráfico", "o gráfico de vendas": entre os dados que estão na tela. */
function lerDadoDaTela(t: string, m: Montagem): { id: string; titulo: string }[] {
  if (!/\bgraficos?\b/.test(t)) return [];
  const palavras = sobras(t.replace(/\bgraficos?\b/, " ").replace(/\b(?:vendas|faturamento)\b/, "vendas"));
  return m.flatMap(i => ("dado" in i && palavras.every(p => normalizar(nomeDoDado(i.dado)).includes(p)) ? [{ id: i.id, titulo: i.dado.titulo }] : []));
}

/** As peças e os gráficos citados juntos ("o gráfico e as sessões"). Com mais de um gráfico possível, `qual` pergunta. */
function lerBlocos(t: string, tela: Tela, m: Montagem, frase: string): { ids: string[]; resto: string; qual: Montado | null } {
  const inteiro = lerDadoDaTela(t, m);
  const pecas = lerPecas(t, tela, m);
  if (inteiro.length !== 1 && !/\bgraficos?\b/.test(pecas.resto)) return { ...pecas, qual: null };
  if (inteiro.length === 1) return { ids: [inteiro[0].id], resto: "", qual: null };
  const resto = pecas.resto.replace(/\bgraficos?\b/, " "), naTela = m.flatMap(i => ("dado" in i ? [{ id: i.id, titulo: i.dado.titulo }] : []));
  // "O gráfico de vendas": o título já disse qual é.
  if (naTela.some(d => pecas.ids.includes(d.id))) return { ids: pecas.ids, resto, qual: null };
  if (!naTela.length || sobras(resto).length) return { ...pecas, qual: null };
  if (naTela.length > 1) return { ids: pecas.ids, resto, qual: qualGrafico(naTela, frase) };
  return { ids: [...pecas.ids, naTela[0].id], resto, qual: null };
}
const qualGrafico = (d: { titulo: string }[], frase: string): Montado => ({ tipo: "duvida", pergunta: "Qual gráfico?", opcoes: d.slice(0, 5).map(x => ({ rotulo: x.titulo, frase: frase.replace(/\b(?:o\s+|os\s+)?graficos?\b/, normalizar(x.titulo).trim()) })) });

const itemNovo = (m: Montagem, id: string): ItemDaMontagem => m.find(x => idDoItem(x) === id) ?? { peca: id };
const lista = (nomes: string[]) => (nomes.length < 2 ? nomes[0] ?? "" : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`);

const VAZIA: Montado = { tipo: "duvida", pergunta: "Sem esse bloco a tela fica vazia.", opcoes: [{ rotulo: "Apagar a tela", frase: "apague esta tela" }] };

/** Uma ordem só ("tira as sessões"); null se não é de montar ou não foi entendida inteira. */
function umaOrdem(p: string, tela: Tela, m: Montagem): Montado | null {
  const nome = (id: string) => nomeDoItem(tela, itemNovo(m, id));
  const feito = (montagem: Montagem, texto: string, foco: string | null): Montado => (montagem.length ? { tipo: "montagem", montagem, texto: maiuscula(texto), foco } : VAZIA);

  // ─── Colunas: "tira a coluna de valor", "volta a coluna sessão" ───
  if (/\bcolunas?\b/.test(p)) {
    const dona = tela.pecas.find(x => x.colunas);
    const tirar = TIRAR.test(p);
    if (!dona?.colunas || (!tirar && !POR.test(p) && !VER.test(p))) return null;
    let resto = p.replace(/\bcolunas?\b/, " ").replace(tirar ? TIRAR : POR.test(p) ? POR : VER, " ");
    const ids = dona.colunas.filter(c => c.chamam.some(n => { const re = new RegExp(`\\b${n}\\b`); const tem = re.test(resto); if (tem) resto = resto.replace(re, " "); return tem; })).map(c => c.id);
    if (!ids.length || sobras(resto).length) return { tipo: "duvida", pergunta: `As colunas que saem e voltam são ${lista(dona.colunas.map(c => c.nome))}. As outras ficam, ${dona.ficam ?? "para identificar a compra"}.`, opcoes: dona.colunas.map(c => ({ rotulo: `${tirar ? "Tirar" : "Mostrar"} ${c.nome}`, frase: `${tirar ? "tire" : "volte"} a coluna ${c.nome}` })) };
    const nomes = lista(dona.colunas.filter(c => ids.includes(c.id)).map(c => c.nome));
    return feito(m.map(i => {
      if (!("peca" in i) || i.peca !== dona.id) return i;
      const sem = dona.colunas!.map(c => c.id).filter(c => (ids.includes(c) ? tirar : i.sem?.includes(c)));
      return sem.length ? { peca: i.peca, sem } : { peca: i.peca };
    }), `coluna ${nomes} ${tirar ? "saiu" : "voltou"}`, dona.id);
  }

  // ─── Trocar duas de lugar ───
  if (/\b(?:troc\w*|troqu\w*|invert\w*)\b/.test(p)) {
    const { ids, resto } = lerPecas(p.replace(/\b(?:troc\w*|troqu\w*|invert\w*)\b/, " "), tela, m);
    if (ids.length !== 2 || sobras(resto.replace(/\b(?:pel[oa]s?|ordem|posicao)\b/g, " ")).length) return null;
    const [a, b] = ids.map(id => m.findIndex(x => idDoItem(x) === id));
    if (a < 0 || b < 0) return { tipo: "duvida", pergunta: `${maiuscula(nome(ids[a < 0 ? 0 : 1]))} não está na tela.`, opcoes: [{ rotulo: "Pôr na tela", frase: `ponha ${nome(ids[a < 0 ? 0 : 1])}` }] };
    return feito(m.map((x, i) => (i === a ? m[b] : i === b ? m[a] : x)), `${nome(ids[0])} e ${nome(ids[1])} trocaram de lugar`, ids[0]);
  }

  // ─── "Deixa só as compras e o resumo" ───
  const so = /\b(?:so|somente|apenas)\b/.test(p) && (MOVER.test(p) || POR.test(p) || VER.test(p));
  if (so) {
    const { ids, resto } = lerPecas(p.replace(MOVER, " ").replace(POR, " ").replace(VER, " "), tela, m);
    if (ids.length === 0 || sobras(resto).length || (VER.test(p) && !MOVER.test(p) && ids.every(id => daTela(tela, id)?.fixa))) return null;
    const ficam = tela.pecas.filter(x => x.fixa && !ids.includes(x.id)).map(x => x.id);
    return feito([...ids, ...ficam].map(id => itemNovo(m, id)), `na tela, só ${lista([...ids, ...ficam].map(nome))}`, ids[0]);
  }

  const tirando = TIRAR.test(p);
  let t = p, lugar: Lugar | null = null;
  if (tirando) t = t.replace(TIRAR, " ");
  else {
    for (const [re, onde] of [[ANTES, "antes"], [DEPOIS, "depois"]] as const) {
      const r = t.match(re);
      if (!r) continue;
      const alvo = lerPecas(r[1], tela, m);
      if (alvo.ids.length !== 1 || sobras(alvo.resto).length) continue;
      if (!m.some(x => idDoItem(x) === alvo.ids[0])) return { tipo: "duvida", pergunta: `${maiuscula(nome(alvo.ids[0]))} não está na tela. Onde ponho?`, opcoes: [{ rotulo: "No topo", frase: `${t.replace(r[0], "").trim()} no topo` }, { rotulo: "No fim", frase: `${t.replace(r[0], "").trim()} no fim` }] };
      lugar = { onde, de: alvo.ids[0] }; t = t.replace(r[0], " ");
      break;
    }
    if (!lugar) for (const [re, onde] of [[TOPO, "topo"], [FIM, "fim"]] as const) if (re.test(t)) {
      // "Sobe" e "desce" com "para cima" e "para baixo" andam um lugar; com "topo" ou "fim", vão até lá.
      const umPasso = /\b(?:cima|baixo)\b/.test(t.match(re)![0]) && !/tudo|embaixo/.test(t.match(re)![0]) && !POR.test(t);
      lugar = { onde: umPasso ? (onde === "topo" ? "sobe" : "desce") : onde }; t = t.replace(re, " ");
      break;
    }
    if (!lugar && /\b(?:sub[aei]\w*|sobe)\b/.test(t)) lugar = { onde: "sobe" };
    if (!lugar && /\bdesc\w*\b/.test(t)) lugar = { onde: "desce" };
  }
  const pondo = !tirando && POR.test(t), movendo = !tirando && MOVER.test(t), vendo = !tirando && !pondo && !movendo && VER.test(t);
  if (!tirando && !pondo && !movendo && !vendo && !lugar) return null;
  t = t.replace(POR, " ").replace(MOVER, " ");

  // O período de um dado que já está na tela: "muda o gráfico para 30 dias".
  const daqui = lerDadoDaTela(t.replace(PERIODO_DO_DADO.find(([re]) => !tirando && movendo && re.test(t))?.[0] ?? /$^/, " "), m);
  if (daqui.length && (tirando || movendo)) {
    if (daqui.length > 1) return qualGrafico(daqui, p);
    const item = m.find(x => idDoItem(x) === daqui[0].id)!;
    if (tirando) return feito(m.filter(x => x !== item), `“${daqui[0].titulo}” saiu da tela`, null);
    const periodo = PERIODO_DO_DADO.find(([re]) => re.test(t))?.[1];
    if (periodo && "dado" in item) return feito(m.map(x => (x === item ? { ...item, dado: { ...item.dado, periodo } } : x)), `“${daqui[0].titulo}”: ${PERIODOS[periodo].toLowerCase()}`, item.id);
    if (lugar) return feito(levar(m, item, lugar), `“${daqui[0].titulo}” mudou de lugar`, daqui[0].id);
  }

  const { ids, resto, qual } = tirando ? lerBlocos(t, tela, m, p) : { ...lerPecas(t, tela, m), qual: null };
  if (qual) return qual;
  if (ids.length && !sobras(resto.replace(VER, " ")).length) {
    if (tirando) {
      const palito = ids.map(id => daTela(tela, id)).find(x => x?.fixa);
      if (palito) return { tipo: "duvida", pergunta: palito.fixa!, opcoes: m.length < 2 ? [] : [
        idDoItem(m[0]) === palito.id ? { rotulo: "Levar para o fim", frase: `leve ${palito.nome} para o fim` } : { rotulo: "Levar para o topo", frase: `leve ${palito.nome} para o topo` }, { rotulo: "Deixar só ela", frase: `deixe só ${palito.nome}` },
      ] };
      const estavam = ids.filter(id => m.some(x => idDoItem(x) === id));
      if (!estavam.length) return { tipo: "duvida", pergunta: `${maiuscula(lista(ids.map(nome)))} já não ${ids.length > 1 || /^[ao]s /.test(nome(ids[0])) ? "estão" : "está"} na tela.`, opcoes: [] };
      const saem = lista(estavam.map(nome));
      return feito(m.filter(x => !estavam.includes(idDoItem(x))), `${saem} ${estavam.length > 1 || /^[ao]s /.test(saem) ? "saíram" : "saiu"} da tela`, null);
    }
    const faltam = ids.filter(id => !m.some(x => idDoItem(x) === id));
    // "Mostre os reembolsos": se já estão na tela, é só ir até lá. A lista fixa quem trata é o leitor da tela.
    if (!lugar && !faltam.length) return ids.length > 1 || daTela(tela, ids[0])?.fixa ? null : { tipo: "ir", peca: ids[0] };
    let nova = m;
    // Vários para o mesmo lugar entram na ordem em que foram ditos.
    const ordem = lugar?.onde === "topo" || lugar?.onde === "depois" ? [...ids].reverse() : ids;
    for (const id of ordem) nova = levar(nova, itemNovo(m, id), lugar ?? lugarDeSempre(tela, nova, id));
    const nomes = lista(ids.map(nome)), varios = ids.length > 1 || /^[ao]s /.test(nomes);
    if (nova === m) return { tipo: "duvida", pergunta: `${maiuscula(nomes)} já ${varios ? "estão" : "está"} nesse lugar.`, opcoes: [] };
    return feito(nova, faltam.length ? faltam.every(id => daTela(tela, id)?.visita) ? `${nomes} ${varios ? "entraram" : "entrou"} na tela` : `${nomes} ${varios ? "voltaram" : "voltou"} para a tela` : `${nomes} ${varios ? "mudaram" : "mudou"} de lugar`, ids[0]);
  }

  if (!pondo || tela.convive) return null;
  const { receita, ehDado } = lerDado(t);
  if (!ehDado && !/\b(?:aqui|ca|nesta\s+tela|na\s+tela)\b/.test(p)) return null;
  if (DATA_SOLTA.test(t)) return { tipo: "duvida", pergunta: "Os gráficos mostram hoje, 7, 30 ou 90 dias. Qual período?", opcoes: ["de hoje", "dos ultimos 7 dias", "dos ultimos 30 dias"].map(q => ({ rotulo: maiuscula(q.replace("ultimos", "últimos").replace(/^d(?:e|os) /, "")), frase: `${p.replace(new RegExp(`(?:\\bd[aeo]\\s+)?(?:semana\\s+|mes\\s+)?${DATA_SOLTA.source}`), "").trim()} ${q}` })) };
  if (!receita) return { tipo: "trazer", pergunta: t.replace(/\b(?:para|pra)\s+(?:ca|aqui)\b|\b(?:aqui|nesta\s+tela|na\s+tela)\b/g, " ").replace(/\s+/g, " ").trim(), lugar };
  const nova = porDado(m, receita, lugar);
  if (!nova) return cheia;
  return feito(nova, `“${receita.titulo}” entrou na tela`, idDoItem(nova.find(x => "dado" in x && JSON.stringify(x.dado) === JSON.stringify(receita))!));
}

export const cheia: Montado = { tipo: "duvida", pergunta: `A tela já tem ${MAX_DADOS} gráficos. Tire um para pôr outro.`, opcoes: [{ rotulo: "Tirar um gráfico", frase: "tire o gráfico" }] };

/** Onde uma peça que tinha saído volta: depois da última das que vinham antes dela na tela de sempre. */
function lugarDeSempre(tela: Tela, m: Montagem, id: string): Lugar {
  const antes = tela.pecas.slice(0, tela.pecas.findIndex(p => p.id === id)).reverse().find(p => m.some(x => idDoItem(x) === p.id));
  return antes ? { onde: "depois", de: antes.id } : { onde: "topo" };
}

// ─── De uma tela para outra ─────────────────────────────────────────────────

const LEVAR = /\b(?:mand\w*|envi\w*|copi\w*|duplic\w*|repet\w*|quer\w*)\b/;

/** "Leve os reembolsos para o Início", "ponha as sessões no topo do marketing"; null quando não fala de outra tela. */
function lerDestino(f: string, tela: Tela, m: Montagem, outras: readonly Tela[]): Montado | null {
  for (const destino of [...outras, ...Object.values(TELAS)]) {
    if (destino.id === tela.id) continue;
    const alvo = f.match(new RegExp(`\\b(?:(?:n[oa]|para\\s+[oa]|pr[oa]|ao)\\s+(topo|comeco|alto|fim|final)\\s+d[aeo]\\s+|(?:para|pra|pro|n[oa]|em|ao|a)\\s+)(?:[ao]\\s+)?((?:tela|pagina)\\s+(?:d[aeo]\\s+)?)?(?:${destino.chamam.map(n => n.replace(/[^\p{L}\p{N}\s]/gu, ".")).join("|")})\\b`));
    if (!alvo || (/inicial/.test(alvo[0]) && !alvo[2])) continue;
    const t = f.replace(alvo[0], " ");
    const manda = LEVAR.test(t);
    if (!manda && !POR.test(t) && !MOVER.test(t)) return null;
    const semVerbo = t.replace(LEVAR, " ").replace(POR, " ").replace(MOVER, " ").replace(/\bcopia\b/, " ");
    const { ids, resto, qual } = lerBlocos(semVerbo, tela, m, f);
    if (qual) return qual;
    if (!ids.length || sobras(resto).length) return null;
    const nomes = lista(ids.map(id => nomeDoItem(tela, itemNovo(m, id))));
    // "No início" também é o alto desta tela: sem "tela" nem "mande", só a pessoa sabe.
    if (destino.id === "inicio" && !alvo[1] && !alvo[2] && !manda) return { tipo: "duvida", pergunta: "No topo desta tela ou na tela Início?", opcoes: [{ rotulo: "No topo daqui", frase: `ponha ${nomes} no topo` }, { rotulo: "Na tela Início", frase: `ponha ${nomes} na tela inicial` }] };
    const dados = ids.flatMap(id => m.flatMap(i => ("dado" in i && i.id === id ? [i.dado] : [])));
    const pecas = ids.filter(id => daTela(tela, id)), ficam = pecas.filter(id => !daTela(destino, id));
    if (ficam.length) return { tipo: "duvida", pergunta: `${maiuscula(nomeDoItem(tela, { peca: ficam[0] }))} ${/^[ao]s /.test(nomeDoItem(tela, { peca: ficam[0] })) ? "ficam" : "fica"} só ${tela.em}${tela.soAqui ? `, ${tela.soAqui}` : ""}.`, opcoes: tela.pecas.filter(p => !p.fixa && daTela(destino, p.id)).map(p => ({ rotulo: `Levar ${p.nome}`, frase: `mande ${p.nome} para a tela ${destino.chamam[destino.id === "inicio" ? 1 : 0]}` })) };
    return { tipo: "levar", tela: destino, pecas, dados, nomes, lugar: alvo[1] ? { onde: /fim|final/.test(alvo[1]) ? "fim" : "topo" } : null };
  }
  return null;
}

/** A montagem da outra tela com as peças levadas; a mesma, quando já estavam lá; null quando não cabe mais gráfico. */
export function levarPara(destino: Tela, m: Montagem, pecas: readonly string[], dados: readonly Receita[], lugar: Lugar | null): Montagem | null {
  let nova: Montagem | null = m;
  for (const id of lugar?.onde === "topo" ? [...pecas].reverse() : pecas) {
    const esta = nova.some(x => idDoItem(x) === id);
    if (!esta || lugar) nova = levar(nova, itemNovo(nova, id), lugar ?? lugarDeSempre(destino, nova, id));
  }
  for (const d of dados) nova = nova && (nova.some(x => "dado" in x && JSON.stringify(x.dado) === JSON.stringify(d)) && !lugar ? nova : porDado(nova, d, lugar));
  return nova;
}

/** O que a frase pede da montagem da tela; null quando não é disso (aí segue para o leitor da tela, e depois para a IA). Várias ordens valem todas ou nenhuma. */
export function entenderMontagem(frase: string, tela: Tela, m: Montagem, /** As telas criadas pela pessoa, para onde um bloco também pode ir. */ outras: readonly Tela[] = []): Montado | null {
  let f = normalizar(frase.normalize("NFC")).replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  if (!f) return null;
  const outra = lerDestino(f, tela, m, outras);
  if (outra) return outra;
  if (/^(?:desfa[zc]\w*|volt[ae]r?\s+atras)(?:\s+isso)?$/.test(f)) return { tipo: "desfazer" };
  if (/\b(?:volt|restaur|deix|arrum|reset)\w*\b.*\b(?:original|padrao|como\s+(?:era|estava|antes)|de\s+fabrica)\b|^(?:desfa[zc]\w*\s+tudo|tela\s+(?:original|padrao))$/.test(f)) {
    if (tela.convive && ehPadrao(tela, m)) return null;
    return ehPadrao(tela, m) ? { tipo: "duvida", pergunta: "A tela já está como veio.", opcoes: [] } : { tipo: "montagem", montagem: montagemPadrao(tela), texto: "A tela voltou ao original", foco: null };
  }
  // "Os reembolsos de pedidos", visto de outra tela, são os reembolsos.
  const DE_PEDIDOS = /\s+(?:d[aeo]s?|em)\s+(?:tela\s+(?:de\s+)?)?pedidos\b/;
  const citaPedidos = tela.id !== "pedidos" && DE_PEDIDOS.test(f);
  if (citaPedidos) f = f.replace(DE_PEDIDOS, " ").trim();
  if (tela.convive) {
    // Os painéis também têm sessões e reembolsos: uma peça que não está na tela só entra quando a frase diz que é para cá ou que é de Pedidos.
    const visitas = lerPecas(f, tela, m).ids.filter(id => daTela(tela, id)?.visita);
    if (!visitas.length || (visitas.some(id => !m.some(x => idDoItem(x) === id)) && !citaPedidos && !/\b(?:ca|aqui|bloco|n?est[ae]\s+tela|na\s+tela|(?:no|pro|para\s+o)\s+inicio)\b/.test(f))) return null;
  }
  const partes = f.split(new RegExp(`\\s*(?:[,;]\\s*(?:e\\s+)?|\\s+e\\s+(?:depois\\s+)?)(?=${VERBO}(?![\\p{L}\\p{N}]))`, "u"));
  if (partes.length === 1) return umaOrdem(f, tela, m);
  let atual = m, foco: string | null = null;
  const textos: string[] = [];
  for (const parte of partes) {
    const r = umaOrdem(parte.trim(), tela, atual);
    if (r?.tipo === "duvida") return r;
    if (r?.tipo !== "montagem") return null;
    atual = r.montagem; textos.push(r.texto); foco = r.foco ?? foco;
  }
  return { tipo: "montagem", montagem: atual, texto: textos.join(". "), foco };
}

// ─── A resposta da IA ───────────────────────────────────────────────────────

/** A ordem que a IA devolveu (ids das peças e dos dados da tela), conferida: o que não existe fica de fora, e o palito nunca some. */
export function daIADaMontagem(tela: Tela, m: Montagem, ordem: readonly string[]): Montado | null {
  const ids = [...new Set(ordem)].filter(id => daTela(tela, id) || m.some(x => idDoItem(x) === id));
  if (!ids.length) return null;
  const nova = lerMontagem(tela, ids.map(id => itemNovo(m, id)));
  if (JSON.stringify(nova) === JSON.stringify(m)) return null;
  return { tipo: "montagem", montagem: nova, texto: `Na tela: ${lista(nova.map(i => nomeDoItem(tela, i)))}`, foco: idDoItem(nova[0]) };
}

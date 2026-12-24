import { limparFrase, fraseComoVeio, juntarNomes } from "@/lib/ticketeria/chat-de-tela";
import { MAX_DADOS, PECAS_DA_TELA_PROPRIA, idDoItem, lerDado, lerMontagem, lerPecas, nomeDoItem, receitaSimples, sobras, telaPropria, type ItemDaMontagem, type Montagem } from "@/lib/ticketeria/montagem";
import { nomeDeTela } from "@/lib/ticketeria/meu-espaco";
import type { Receita } from "@/lib/ticketeria/paineis";

// Criar uma tela do zero (Luan, 23/12/2026): a pessoa diz para que ela serve e escolhe entre PROPOSTAS prontas, vistas já com os números da casa (padrões Variations e
// Templates do shapeof.ai, no lugar de um chat passo a passo). Aqui, os modelos e a leitura da frase, sem IA; a frase que pede mais do que isso vai para
// telas-proprias-ia.ts, que só pode juntar estas mesmas peças. Testes: tests/ticketeria-telas-proprias.test.ts.

export type Proposta = { id: string; nome: string; /** Em que ela difere das outras. */ rotulo?: string; /** O que ela tem, em poucas palavras. */ mostra: string; montagem: Montagem };
export const RASCUNHO = telaPropria({ id: "minha", nome: "nova", padrao: [] });

const dado = (titulo: string, periodo: Receita["periodo"], blocos: Receita["blocos"]): Receita => ({ titulo, periodo, evento: null, blocos });
const num = (medida: "vendido" | "ingressos" | "pedidos" | "ticket_medio" | "compradores" | "aguardando" | "lugares_livres" | "ocupacao", comparar = true) => ({ tipo: "numero" as const, medida, comparar });
/** As peças em ordem, com os ids dos gráficos. */
export const montar = (itens: readonly (string | Receita)[]): Montagem => { let n = 0; return itens.map((i): ItemDaMontagem => (typeof i === "string" ? { peca: i } : { id: `d${++n}`, dado: i })); };
export const mostra = (m: Montagem) => { const t = juntarNomes(m.map(i => ("dado" in i ? i.dado.titulo.toLowerCase() : nomeDoItem(RASCUNHO, i)))); return t.charAt(0).toUpperCase() + t.slice(1); };

const HOJE = dado("Hoje", "hoje", [num("vendido"), num("ingressos"), num("aguardando", false)]);
const SEMANA = dado("Últimos 7 dias", "7d", [num("vendido"), num("ingressos"), num("ticket_medio")]);
const simples = (titulo: string, medida: Parameters<typeof receitaSimples>[0]["medida"], por: Parameters<typeof receitaSimples>[0]["por"], periodo: Receita["periodo"]) => receitaSimples({ titulo, medida, por, periodo })!;

export const MODELOS: readonly { id: string; nome: string; raizes: RegExp; itens: readonly (string | Receita)[] }[] = [
  { id: "dia", nome: "Dia de show", raizes: /\b(?:dia\s+d[eo]\s+(?:show|evento|peca|espetaculo|jogo|festa|sessao)|noite|hoje|na\s+porta|para\s+a\s+porta|producao|bilheteria|na\s+hora)\b/, itens: [HOJE, "sessoes", "fila"] },
  { id: "fechamento", nome: "Fechamento", raizes: /\b(?:fech\w*|caixa|acerto\w*|contador\w*|contabil\w*|financeir\w*|dinheiro|bordero|fim\s+do\s+mes|prestacao|repasse)\b/, itens: ["resumo", simples("Vendas por pagamento", "vendido", "pagamento", "30d"), simples("Vendas por evento", "vendido", "evento", "30d"), "reembolsos"] },
  { id: "reuniao", nome: "Reunião da semana", raizes: /\b(?:reuni\w*|semana\w*|equipe|soci[oa]s?|acompanh\w*|diretoria|andamento|geral|resum\w*)\b/, itens: [SEMANA, simples("Vendas por dia", "vendido", "dia", "7d"), "sessoes", simples("Ingressos por canal", "ingressos", "canal", "7d")] },
  { id: "publico", nome: "Quem compra", raizes: /\b(?:quem\s+compra|publico|plateia|clientes?|compradores|pessoas|fidelidade|perfil)\b/, itens: ["publico", simples("Compradores novos e de volta", "compradores", "fidelidade", "90d"), simples("Compras por hora", "pedidos", "hora", "90d"), simples("Compras por dia da semana", "pedidos", "dia_da_semana", "90d")] },
  { id: "divulgacao", nome: "Divulgação", raizes: /\b(?:divulg\w*|marketing|anunci\w*|campanha\w*|trafego|redes?|instagram)\b/, itens: [simples("Ingressos por canal", "ingressos", "canal", "30d"), simples("Gasto com divulgação por semana", "gasto", "semana", "90d"), simples("Vendas por dia", "vendido", "dia", "30d")] },
  { id: "abertura", nome: "Abertura de vendas", raizes: /\b(?:lancament\w*|lanc\w*|abertura|pre-?venda|estreia|virada\s+de\s+lote)\b/, itens: [HOJE, simples("Ingressos por hora", "ingressos", "hora", "hoje"), simples("Ingressos por tipo de ingresso", "ingressos", "tipo_ingresso", "7d"), "sessoes"] },
];
const doModelo = (m: (typeof MODELOS)[number]): Proposta => { const montagem = montar(m.itens); return { id: m.id, nome: m.nome, mostra: mostra(montagem), montagem }; };
export const TODOS_OS_MODELOS: readonly Proposta[] = MODELOS.map(doModelo);

/** Os gráficos que dá para pôr com um toque, enquanto se monta. */
export const GRAFICOS_PRONTOS: readonly Receita[] = [
  HOJE, SEMANA, simples("Vendas por dia", "vendido", "dia", "30d"), simples("Vendas por evento", "vendido", "evento", "30d"), simples("Ingressos por canal", "ingressos", "canal", "30d"),
  simples("Vendas por pagamento", "vendido", "pagamento", "30d"), simples("Ingressos por tipo de ingresso", "ingressos", "tipo_ingresso", "30d"), simples("Compras por hora", "pedidos", "hora", "30d"),
];
/** O que ainda cabe na tela que está sendo montada. */
export function paraPor(m: Montagem): { pecas: { id: string; nome: string }[]; graficos: Receita[] } {
  const tem = new Set(m.map(idDoItem)), titulos = new Set(m.flatMap(i => ("dado" in i ? [i.dado.titulo] : [])));
  return { pecas: PECAS_DA_TELA_PROPRIA.filter(p => !tem.has(p.id)).map(p => ({ id: p.id, nome: p.nome })), graficos: titulos.size >= MAX_DADOS ? [] : GRAFICOS_PRONTOS.filter(g => !titulos.has(g.titulo)) };
}

export type PedidoDeTela = { nome: string | null; /** O que a frase pediu e dá para montar aqui. */ montagem: Montagem; /** Para que serve, se é um dos modelos. */ modelo: Proposta | null; /** Ficou algo por entender: a IA ajuda. */ falta: boolean };

/** “para o fechamento com as sessões e vendas por canal, chamada Caixa”. */
export function lerPedidoDeTela(frase: string): PedidoDeTela {
  let veio = fraseComoVeio(frase), nome: string | null = null;
  const dita = /(?:^|[\s,])(?:chamad[ao]|(?:com|de|cujo)\s+(?:o\s+)?nome(?:\s+(?:de|e|é))?|que\s+se\s+chame|chame(?:\s+de|\s+ela\s+de)?)\s+(.+?)(?=\s+(?:com|para|pra|que|mostrando)\s|,|$)/iu.exec(veio);
  if (dita) { nome = nomeDeTela(dita[1]) || null; veio = `${veio.slice(0, dita.index)} ${veio.slice(dita.index + dita[0].length)}`; }
  const f = limparFrase(veio).replace(/^(?:[,:]\s*)?/, "");
  const itens: (string | Receita)[] = [];
  let falta = false;
  const semInicio = (t: string) => t.replace(/^(?:que\s+(?:mostre|tenha|traga|junte|mostra|tem)|mostrando|com|para\s+(?:ver|mostrar|acompanhar)|pra\s+(?:ver|mostrar|acompanhar)|so|apenas)\s+/, "");
  const partes = f.split(/\s*(?:[,;+]\s*(?:e\s+)?|\s+e\s+|\s+(?=com\s)|\s+(?=que\s+(?:mostre|tenha|traga|junte|mostra|tem)\s))/).map(p => semInicio(p.trim())).filter(Boolean);
  // “ingressos por hora e por canal” e “novos e os que voltaram” têm um “e” que não separa blocos: a IA lê melhor.
  for (const parte of partes) {
    const { receita, ehDado } = lerDado(parte);
    if (receita) { itens.push(receita); continue; }
    const { ids, resto } = lerPecas(parte, RASCUNHO, []);
    const visto = sobras(resto).filter(p => !/^(?:numeros?|quadro|todos|todas|proxim[ao]s?|lista)$/.test(p));
    if (ids.length && !visto.length && !ehDado) itens.push(...ids);
    else if (!MODELOS.some(m => m.raizes.test(parte)) || ehDado) falta = true;
  }
  const modelo = MODELOS.find(m => m.raizes.test(f));
  const unicos = itens.filter((i, n) => itens.findIndex(x => JSON.stringify(x) === JSON.stringify(i)) === n);
  const graficos = unicos.filter(i => typeof i !== "string");
  return { nome, montagem: montar(unicos.filter(i => typeof i === "string" || graficos.indexOf(i) < MAX_DADOS)), modelo: modelo ? doModelo(modelo) : null, falta };
}

const juntar = (a: Montagem, b: Montagem): Montagem => montar([...a, ...b].reduce<(string | Receita)[]>((l, i) => { const x = "dado" in i ? i.dado : i.peca; return l.some(y => (typeof x === "string" || typeof y === "string" ? x === y : x.titulo === y.titulo)) ? l : [...l, x]; }, []));

/** Três jeitos de montar a mesma tela, sem IA; vazio quando a frase não disse o bastante para isso. */
export function propostasDaqui(p: PedidoDeTela): Proposta[] {
  const nome = (padrao: string) => p.nome ?? padrao, outros = (menos: string[]) => TODOS_OS_MODELOS.filter(m => !menos.includes(m.id));
  if (p.montagem.length) {
    const primeiro = p.montagem[0], titulo = p.modelo?.nome ?? ("dado" in primeiro ? primeiro.dado.titulo : nomeDoItem(RASCUNHO, primeiro).replace(/^[ao]s? /, ""));
    const chama = nome(nomeDeTela(titulo)), exata: Proposta = { id: "pedida", nome: chama, rotulo: "Só o que você pediu", mostra: mostra(p.montagem), montagem: p.montagem };
    const base = p.modelo?.montagem ?? montar(["resumo", SEMANA, "sessoes"]), cheia = juntar(p.montagem, base), alta = juntar(montar([SEMANA]), p.montagem);
    const extras = [{ id: "cheia", nome: chama, rotulo: "Mais completa", montagem: cheia }, { id: "numeros", nome: chama, rotulo: "Números no alto", montagem: alta }].filter(x => JSON.stringify(x.montagem) !== JSON.stringify(p.montagem)).map(x => ({ ...x, mostra: mostra(x.montagem) }));
    return [exata, ...extras.filter((x, n) => extras.findIndex(y => y.mostra === x.mostra) === n)];
  }
  if (!p.modelo) return [];
  return [{ ...p.modelo, nome: nome(p.modelo.nome) }, ...outros([p.modelo.id]).slice(0, 2)];
}

/** Uma proposta vinda de fora (da IA), conferida: só as peças que existem. */
export function conferirProposta(o: { nome: string; itens: readonly (string | Receita | null)[] }, n: number): Proposta | null {
  const validos = o.itens.filter((i): i is string | Receita => i !== null && (typeof i !== "string" || PECAS_DA_TELA_PROPRIA.some(p => p.id === i)));
  const montagem = lerMontagem(RASCUNHO, montar(validos.filter((i, k) => validos.findIndex(x => JSON.stringify(x) === JSON.stringify(i)) === k)));
  const nome = nomeDeTela(o.nome);
  return montagem.length && nome ? { id: `ia${n}`, nome, mostra: mostra(montagem), montagem } : null;
}

/** As propostas da IA, sem repetição, cada uma com o que a separa das outras: três cartões com o mesmo nome não se escolhem. */
export function rotularPropostas(lista: readonly Proposta[]): Proposta[] {
  const unicas = lista.filter((p, n) => lista.findIndex(x => x.mostra === p.mostra) === n), base = unicas[0]?.montagem.length ?? 0;
  if (unicas.length < 2) return unicas;
  const usados = new Set<string>();
  return unicas.map((p, n) => {
    const rotulo = n === 0 ? "Como você pediu" : p.montagem.length > base ? "Mais completa" : p.montagem.length < base ? "Mais enxuta" : "Outro jeito";
    const livre = usados.has(rotulo) ? `${rotulo} ${n}` : rotulo;
    usados.add(livre);
    return { ...p, rotulo: livre };
  });
}

/** O que a IA achou para “e também…”, no fim da tela que já está montada: nada do que estava sai. O mesmo array, se tudo já estava. */
export function somarNaTela(atual: Montagem, achado: Montagem): Montagem {
  const conteudo = (i: Montagem[number]) => JSON.stringify("dado" in i ? i.dado : i.peca), tem = new Set(atual.map(conteudo)), novos = achado.filter(i => !tem.has(conteudo(i)));
  return novos.length ? lerMontagem(RASCUNHO, montar([...atual, ...novos].map(i => ("dado" in i ? i.dado : i.peca)))) : atual;
}

export type EntendidoNaTelaNova = { tipo: "criar" } | { tipo: "desistir" } | { tipo: "nome"; nome: string } | { tipo: "onde"; onde: "menu" | "alto" | "fora" } | { tipo: "escolher"; proposta: Proposta };
const ORDINAIS: readonly RegExp[] = [/\bprimeir[ao]\b|\b1\b/, /\bsegund[ao]\b|\b2\b/, /\bterceir[ao]\b|\b3\b/];
/** O que se diz enquanto a tela se monta: criar, desistir, o nome, o lugar no menu e qual proposta. O resto é bloco, ou um pedido novo (null). */
export function lerNaTelaNova(frase: string, { propostas, aberta }: { propostas: readonly Proposta[]; aberta: boolean }): EntendidoNaTelaNova | null {
  const f = limparFrase(frase), veio = fraseComoVeio(frase);
  if (/^(?:sim|ok|okay|isso|certo|pode\s+(?:criar|ser|salvar)|cri(?:e|a|ar)(?:\s+(?:a\s+)?(?:tela|assim|essa|esta|agora))?|salv(?:e|a|ar)|pronto|ficou\s+(?:bo[ma]|otim[ao])|e\s+(?:essa|esta)(?:\s+mesmo)?|manda\s+ver)$/.test(f)) return { tipo: "criar" };
  if (/^(?:nao|desist\w*|cancel\w*|deixa\s+(?:pra\s+la|quieto)|descart\w*|fech\w*|sair|voltar|apag\w*(?:\s+(?:tudo|(?:est|ess)a\s+tela))?)$/.test(f)) return { tipo: "desistir" };
  const nome = /^(?:(?:o\s+)?nome(?:\s+(?:dela|da\s+tela))?(?:\s+(?:é|e|vai\s+ser|fica))?\s*:?|(?:cham\p{L}+|renome\p{L}+|bati[zs]\p{L}+)(?:-a)?(?:\s+(?:ela|a\s+tela|(?:est|ess)a\s+tela|(?:est|ess)a))?(?:\s+(?:de|para|pra|como))?|(?:muda|mude|troca|troque)\s+o\s+nome\s+(?:para|pra))\s+(.+)$/iu.exec(veio);
  const n = nome && nomeDeTela(nome[1]);
  if (n) return { tipo: "nome", nome: n };
  if (/\bmenu\b/.test(f)) return { tipo: "onde", onde: /\b(?:fora|sem|nao|tir\w+)\b/.test(f) ? "fora" : /\b(?:topo|alto|comeco|primeir[ao]|cima)\b/.test(f) ? "alto" : "menu" };
  const modelo = /^(?:(?:o|use\s+o|quero\s+o|comece\s+pelo)\s+)?modelo\s+(?:d[eo]\s+)?(.+)$/.exec(f)?.[1] ?? f;
  const exato = [...propostas, ...TODOS_OS_MODELOS].find(p => limparFrase(p.rotulo ?? p.nome) === modelo) ?? TODOS_OS_MODELOS.find(p => limparFrase(p.nome) === modelo);
  if (exato) return { tipo: "escolher", proposta: exato };
  const pede = /^(?:(?:quero|use|usar|fic\w+|prefiro|gostei|pode\s+ser|vamos|vai|escolho|mostr\w+|abr\w+)\s+)?(?:com\s+|d)?(?:a|o|n?a)?\s*(?:proposta\s+|opcao\s+|versao\s+|mais\s+)?/;
  const resto = f.replace(pede, "").replace(/\s+(?:opcao|proposta|versao|tela|mesmo)$/, "");
  if (/\bmais\s+complet[ao]\b/.test(f) && f.split(" ").length <= 5) { const p = propostas.find(x => x.rotulo?.startsWith("Mais completa")) ?? [...propostas].sort((a, b) => b.montagem.length - a.montagem.length)[0]; return p ? { tipo: "escolher", proposta: p } : null; }
  if (/\bmais\s+(?:simples|enxut[ao]|curt[ao]|limp[ao])\b/.test(f) && f.split(" ").length <= 5) return { tipo: "escolher", proposta: [...propostas].sort((a, b) => a.montagem.length - b.montagem.length)[0] };
  const ordinal = ORDINAIS.findIndex(re => new RegExp(`^(?:${re.source})$`).test(resto));
  if (ordinal >= 0 && propostas[ordinal]) return { tipo: "escolher", proposta: propostas[ordinal] };
  if (/^(?:a\s+)?ultima$/.test(f) && propostas.length && aberta) return { tipo: "escolher", proposta: propostas[propostas.length - 1] };
  return null;
}

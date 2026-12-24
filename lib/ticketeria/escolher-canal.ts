// A escolha da forma de vender pelo chat (Luan, 18/12/2026: "são os canais, certo? queria transformar essa escolha em IA"). A pessoa diz
// como quer vender ("na porta, no dia do show", "já tenho um site no WordPress", "pelo Instagram") e o leitor aponta as caixas certas da
// página de Vendas, que viram as referências: uma galeria do que dá para fazer. Leitor local, sem custo de IA, e preparado para qualquer
// frase: o que ele não entende vira acompanhamento com respostas prontas, nunca um aviso escondido no campo.
// Sem tela e sem banco: roda nos testes (tests/ticketeria-escolher-canal.test.ts).

import type { EscolhasDaLoja } from "@/lib/ticketeria/menu";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { normalizar } from "@/lib/ticketeria/local-do-evento";
import { CAIXAS, estadoDaCaixa, type Caixa } from "@/lib/ticketeria/vender";

/** O que o chat de Vendas devolve: abrir uma caixa, ou o acompanhamento (com as caixas que ele achou em destaque na galeria). */
export type RespostaDeVendas = { abrir?: string; duvida?: Duvida; destaque?: string[]; /** Nunca vem: o que não se entende vira `duvida`. Existe só para caber no chat pequeno. */ aviso?: string };

/** Os sinais de cada caixa na frase (já sem acento e em minúsculas) e o peso de cada um: o mais forte decide quando dois servem. */
const SINAIS: Record<string, [RegExp, number][]> = {
  bilheteria: [[/\b(balcao|bilheteria|porta|no dia|na hora|na entrada|dinheiro|maquininha|presencial|pessoalmente)\b/, 2]],
  "qr-cartaz": [[/\b(cartaz|cartazes|qr|qrcode|panfleto|panfletos|flyer|flyers|poster|lambe)\b/, 2]],
  "site-cms": [[/\b(nao tenho (um )?site|criar (um )?site|fazer (um )?site|site proprio|loja online|site novo)\b/, 3], [/\b(sites?|pagina|dominio)\b/, 1]],
  "endereco-gratis": [[/\b(sem dominio|nao tenho dominio|endereco gratis|de graca|gratuito|gratis)\b/, 2]],
  rede: [[/\b(rede do jards|na rede do jards|jards social|marketplace|vitrine|catalogo|seguir|seguidor\w*|me encontr\w*|me descobr\w*|ser descobert\w*|varios produtores|outros produtores)\b/, 3]],
  widget: [[/\b(colar|wordpress|wix|webflow|squarespace|widget|embed|incorporar|ja tenho (um )?site|no meu site|meu site)\b/, 3]],
  "botao-avulso": [[/\bbotao\b/, 2]],
  janela: [[/\b(sem sair|janela|pop ?up|sobreposta)\b/, 4]],
  "link-sessao": [[/\b(instagram|insta|whatsapp|whats|zap|e ?mail|emails|redes|rede social|redes sociais|facebook|tiktok|bio|links?|story|stories|grupos?|mandar|compartilhar)\b/, 2]],
  passe: [[/\b(passe|passaporte|varios dias|todos os dias|festival|combo)\b/, 2]],
  assinatura: [[/\b(assinatura|assinantes?|temporada|socios?|associacao|associados?|mensal|mensalidade|ano todo|clube|fidelidade|recorrente)\b/, 2]],
  collab: [[/\b(collab|colab|coproducao|co producao|dois produtores|outro produtor|parceria|parceiros?|junto com)\b/, 2]],
  afiliados: [[/\b(afiliad\w*|promoters?|promotor\w*|revend\w*|comissao|comissoes|vendedor\w*|embaixador\w*|indicacao|indicar)\b/, 3]],
  "api-leitura": [[/\b(api|aplicativo|app|programador\w*|desenvolvedor\w*|dev|devs|integrar|integracao)\b/, 1], [/\b(ler|leitura|mostrar|disponibilidade)\b.*\b(api|app|aplicativo)\b/, 2]],
  "api-pedido": [[/\b(criar pedidos?|pedidos? de fora|meu sistema vend\w*|vender pelo (meu )?sistema|api de pedidos?)\b/, 3], [/\b(api|sistema)\b/, 1]],
  webhooks: [[/\b(webhooks?|notifica\w*|avis\w* (no|o|para o|pro) meu sistema|meu sistema sab\w*|cada venda)\b/, 3]],
};

/** Quando a caixa ainda não existe: o que dá para usar enquanto isso. */
const ENQUANTO: Partial<Record<string, string>> = {
  "qr-cartaz": "link-sessao", "endereco-gratis": "site-cms", rede: "link-sessao", "botao-avulso": "widget", janela: "widget",
  passe: "link-sessao", collab: "link-sessao", afiliados: "link-sessao", "api-pedido": "api-leitura",
};

/** As respostas prontas de quando a frase não aponta para nenhuma caixa: os jeitos mais comuns de começar. */
const COMECOS: Duvida["opcoes"] = [
  { rotulo: "No balcão, no dia", frase: "quero vender no balcão, no dia do evento" },
  { rotulo: "Num site meu", frase: "quero um site para vender" },
  { rotulo: "No Instagram e WhatsApp", frase: "vender pelo Instagram e WhatsApp" },
  { rotulo: "Com promotores", frase: "promotores que vendem e ganham comissão" },
];

/** Exemplos que se revezam no campo vazio do chat. */
export const DICA_DE_VENDAS = [
  "Quero vender na porta, no dia do show",
  "Já tenho um site no WordPress",
  "Vender pelo Instagram e WhatsApp",
  "Promotores que ganham comissão",
  "Temporada com sócios o ano todo",
] as const;

const curta = (frase: string) => (frase.length > 60 ? `${frase.slice(0, 57).trimEnd()}…` : frase);
const caixaPorId = (id: string) => CAIXAS.find(c => c.id === id);
const abrirFrase = (c: Caixa) => `abrir ${c.titulo}`;
const ABRIR = /^(abr[aeo]|abrir|ir para|ir pra|va para|vai para|usar|use|uso|ligar|ligue|ativar|ative|quero usar)\s+(a |o |as |os )?/;

/** "Bilheteria, Site próprio e Widget": a lista em português. */
function emLista(nomes: string[]): string {
  return nomes.length < 2 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/** A caixa com este nome ("abrir Bilheteria", o que os botões do acompanhamento mandam), ou null. */
function caixaPeloNome(resto: string): Caixa | null {
  const n = normalizar(resto);
  if (!n) return null;
  return CAIXAS.find(c => normalizar(c.titulo) === n) ?? CAIXAS.find(c => normalizar(c.titulo).startsWith(n) || n.startsWith(normalizar(c.titulo))) ?? null;
}

/** As caixas que a frase aponta, da mais forte para a mais fraca (no empate, na ordem da página). */
export function caixasDaFrase(frase: string): Caixa[] {
  const n = ` ${normalizar(frase)} `;
  const pontos = CAIXAS.map((c, i) => ({ c, i, p: (SINAIS[c.id] ?? []).reduce((soma, [sinal, peso]) => soma + (sinal.test(n) ? peso : 0), 0) }));
  return pontos.filter(x => x.p > 0).sort((a, b) => b.p - a.p || a.i - b.i).map(x => x.c);
}

/** Lê a frase do chat de Vendas. Sempre devolve algo para a pessoa: abrir uma caixa, ou o acompanhamento com as respostas prontas. */
export function lerPedidoDeVendas(frase: string, loja: EscolhasDaLoja): RespostaDeVendas {
  const f = frase.trim();
  const n = normalizar(f);
  const estado = (c: Caixa) => estadoDaCaixa(c, loja);

  // "abrir Bilheteria" (os botões mandam isso): abre se existe; se ainda não existe, diz e oferece o que dá para usar.
  const pedidoDeAbrir = ABRIR.exec(n);
  if (pedidoDeAbrir) {
    const caixa = caixaPeloNome(n.slice(pedidoDeAbrir[0].length));
    if (caixa && estado(caixa) !== "em_breve") return { abrir: caixa.id };
    if (caixa) return emBreve(f, caixa, loja);
  }

  // "onde já vendo?": as que estão em uso.
  if (/\b(ja uso|ja vendo|em uso|estou usando|uso hoje|vendo hoje|ativos?|ligados?)\b/.test(n)) {
    const emUso = CAIXAS.filter(c => estado(c) === "em_uso");
    if (emUso.length === 0) return { duvida: { frase: f, pergunta: "Nenhuma forma de vender em uso ainda. Por onde começar?", opcoes: COMECOS } };
    return {
      destaque: emUso.map(c => c.id),
      duvida: { frase: f, pergunta: `Em uso: ${emLista(emUso.map(c => c.titulo))}.`, opcoes: emUso.map(c => ({ rotulo: `Abrir ${c.titulo}`, frase: abrirFrase(c) })) },
    };
  }

  const achadas = caixasDaFrase(f);
  if (achadas.length === 0) {
    const pergunta = n.length === 0 ? "Por onde você quer vender?"
      : /^(quais|qual|o que|oque|como|onde|tem|existe|da pra|da para)\b/.test(n) ? "Dá para vender no balcão, no seu site, nas redes, com parceiros e por programadores. Por onde começar?"
        : `Não entendi “${curta(f)}”. Onde você quer vender?`;
    return { duvida: { frase: f, pergunta, opcoes: COMECOS } };
  }

  const prontas = achadas.filter(c => estado(c) !== "em_breve").slice(0, 3);
  const primeira = achadas[0];
  if (estado(primeira) === "em_breve") return emBreve(f, primeira, loja, prontas);
  const destaque = achadas.slice(0, 4).map(c => c.id);
  if (prontas.length === 1) {
    return { destaque, duvida: { frase: f, pergunta: `${primeira.titulo}: ${minuscula(primeira.descricao)}`, opcoes: [{ rotulo: `Abrir ${primeira.titulo}`, frase: abrirFrase(primeira) }] } };
  }
  return { destaque, duvida: { frase: f, pergunta: "Dá para vender assim:", opcoes: prontas.map(c => ({ rotulo: c.titulo, frase: abrirFrase(c) })) } };
}

const minuscula = (texto: string) => texto.charAt(0).toLowerCase() + texto.slice(1);

/** A caixa ainda não existe: diz isso e oferece o que já dá para usar (a alternativa dela e as outras que a frase apontou). */
function emBreve(frase: string, caixa: Caixa, loja: EscolhasDaLoja, outras: Caixa[] = []): RespostaDeVendas {
  const alternativa = ENQUANTO[caixa.id] ? caixaPorId(ENQUANTO[caixa.id] as string) : undefined;
  const opcoesDeCaixa = [...(alternativa ? [alternativa] : []), ...outras]
    .filter((c, i, todas) => estadoDaCaixa(c, loja) !== "em_breve" && todas.findIndex(o => o.id === c.id) === i)
    .slice(0, 3);
  const opcoes = opcoesDeCaixa.length > 0 ? opcoesDeCaixa.map(c => ({ rotulo: `Abrir ${c.titulo}`, frase: abrirFrase(c) })) : COMECOS;
  const pergunta = opcoesDeCaixa.length > 0 ? `${caixa.titulo} chega em breve. Por enquanto:` : `${caixa.titulo} chega em breve. Enquanto isso, por onde vender?`;
  return { destaque: [caixa.id, ...opcoesDeCaixa.map(c => c.id)], duvida: { frase, pergunta, opcoes } };
}

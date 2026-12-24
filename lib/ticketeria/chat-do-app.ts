import { limparFrase, fraseComoVeio, juntarNomes, type OpcaoDoChat } from "@/lib/ticketeria/chat-de-tela";
import { sobras } from "@/lib/ticketeria/montagem";
import { MAX_LEMBRANCAS, MAX_TELAS, enderecoDaTela, guardarMenu, lerMenu, menuDeFabrica, montarMenu, nomeDeTela, nomearNoMenu, nomeLivre, temDadoSensivel, type ItemDoMenu, type ItemGuardado, type Lembranca, type MeuEspaco } from "@/lib/ticketeria/meu-espaco";

// O que o chat atende em QUALQUER página da Ticketeria, antes do leitor dela: arrumar o menu, criar, abrir, renomear e apagar uma tela, e o que a IA guarda. Só entra o
// que é claramente disso; o resto segue para a página (null). Só lógica: quem faz é components/ticketeria/useChatDoApp.tsx. Testes: tests/ticketeria-chat-do-app.test.ts.

export type PedidoDoApp =
  | { tipo: "menu"; menu: ItemGuardado[]; texto: string } | { tipo: "arrumar_menu" }
  | { tipo: "criar_tela"; pedido: string } | { tipo: "abrir"; href: string; nome: string }
  | { tipo: "renomear_tela"; id: string; nome: string } | { tipo: "apagar_tela"; id: string; nome: string }
  | { tipo: "lembrar"; texto: string } | { tipo: "esquecer"; quais: Lembranca[] } | { tipo: "ver_memoria" }
  | { tipo: "duvida"; pergunta: string; opcoes: OpcaoDoChat[] }
  /** Cita o menu, mas este leitor não entendeu: a IA reescreve numa das formas (COMANDOS.menu). */
  | { tipo: "menu_ia" };
export type ContextoDoApp = { espaco: MeuEspaco; /** O endereço da página aberta. */ caminho: string };

const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const TIRAR = /\b(?:tir[aeo]\w*|retir\w*|remov\w*|escond\w*|ocult\w*|apag\w*|delet\w*|exclu\w*|sum[aei]\w*|some)\b|\bnao\s+(?:quero|preciso)(?:\s+(?:mais|ver|de|d[ao]))*\b|^sem\b/;
const POR = /\b(?:poe|ponh\w*|por(?=\s+[ao]s?\s)|coloc\w*|coloqu\w*|bot[ae]r?|adicion\w*|acrescent\w*|inclu\w*|traz\w*|trag\w*|volt[ae]r?(?:\s+com)?|quero|mostr\w*|fix[ae]r?|dev\w*)\b/;
const MOVER = /\b(?:sub[aei]\w*|sobe|desc\w*|desca|mov\w*|lev[aeo]\w*|pass[ae]r?|jog\w*|arrast\w*|mud\w*|deix[ae]r?|fic[ao]r?|fique)\b/;
const TOPO = /\b(?:(?:bem\s+|la\s+)?(?:n[oa]|pr[oa]|para\s+[oa]|ao|em|para|pra)\s+)?(?:topo|comeco|primeir[oa](?:\s+lugar)?|alto|cima(?:\s+de\s+tudo)?)\b/;
const FIM = /\b(?:(?:bem\s+|la\s+)?(?:n[oa]|pr[oa]|para\s+[oa]|ao|em|por|para|pra)\s+)?(?:fim|final|ultim[oa](?:\s+lugar)?|baixo|embaixo)\b/;
const ANTES = /\b(?:antes|acima|(?:em|por)\s+cima)\s+d[aeo]s?\s+(.+)$/, DEPOIS = /\b(?:depois|abaixo|embaixo|(?:em|por)\s+baixo|apos|logo\s+apos)\s+(?:d[aeo]s?\s+)?(.+)$/;
const DO_MENU = /\b(?:(?:n[oa]|d[oa]|para\s+[oa]|pr[oa]|ao|o|a|em|de)\s+)?(?:meu\s+)?(?:menu|barra\s+lateral)(?:\s+(?:lateral|principal|da\s+esquerda|do\s+lado|d[ao]\s+(?:jards|ticketeria|sistema)))?\b/g;
const sobrasDoMenu = (t: string) => sobras(t).filter(p => !/^(?:item|itens|opcao|opcoes|atalhos?|botao|botoes|links?|abas?|la|bem|menu|como|tem|ter|ve[rj]?a?)$/.test(p));

/** Os itens que o trecho cita, na ordem em que aparecem, e o que sobrou dele. */
function lerItens(t: string, itens: readonly ItemDoMenu[]): { achados: ItemDoMenu[]; resto: string } {
  let resto = ` ${t} `;
  const achados: { item: ItemDoMenu; em: number }[] = [];
  for (const { item, nome } of itens.flatMap(item => item.chamam.map(nome => ({ item, nome }))).sort((a, b) => b.nome.length - a.nome.length || Number(!!b.item.propria) - Number(!!a.item.propria))) {
    const i = resto.search(new RegExp(`(?<![\\p{L}\\p{N}])${nome.replace(/[^\p{L}\p{N}\s]/gu, ".")}(?![\\p{L}\\p{N}])`, "u"));
    if (i < 0) continue;
    resto = resto.slice(0, i) + " ".repeat(nome.length) + resto.slice(i + nome.length);
    if (!achados.some(a => a.item.href === item.href)) achados.push({ item, em: i });
  }
  return { achados: achados.sort((a, b) => a.em - b.em).map(a => a.item), resto };
}
const comArtigo = (itens: readonly ItemDoMenu[]) => juntarNomes(itens.map(i => i.rotulo));

/** O que a frase pede do menu; "menu_ia" quando cita o menu e não deu para entender aqui. */
export function entenderNoMenu(frase: string, espaco: MeuEspaco): PedidoDoApp {
  const f = limparFrase(frase), { dentro, fora } = montarMenu(espaco), itens = [...dentro, ...fora];
  const salvar = (hrefs: readonly string[], texto: string): PedidoDoApp => ({ tipo: "menu", menu: guardarMenu(espaco, hrefs), texto: maiuscula(texto) });
  const estaNo = (i: ItemDoMenu) => dentro.some(d => d.href === i.href);
  if (/\b(?:original|padrao|de\s+fabrica|como\s+(?:era|estava|veio|antes))\b/.test(f) || /^(?:restaur|reset)\w*\b/.test(f)) {
    return menuDeFabrica(espaco) ? { tipo: "duvida", pergunta: "O menu já está como veio.", opcoes: [{ rotulo: "Arrumar o menu", frase: "arrumar o menu" }] } : { tipo: "menu", menu: [], texto: "O menu voltou ao original" };
  }
  // “Chame Marketing de Divulgação no menu”, “renomeie Vendas para Vender no menu”: o nome vem como foi escrito.
  const escrita = fraseComoVeio(frase).replace(new RegExp(`\\s*,?\\s*${DO_MENU.source.replace(/\\b\(\?:\(\?:n/, "\\b(?:(?:n")}\\s*$`, "i"), "");
  const nomear = /^(?:renome\p{L}+|cham\p{L}+|troqu?\p{L}*\s+o\s+nome\s+d[aeo]|mud\p{L}+\s+o\s+nome\s+d[aeo])\s+(.+?)\s+(?:de|para|pra|como|por)\s+(.+)$/iu.exec(escrita);
  if (nomear) {
    const { achados, resto } = lerItens(limparFrase(nomear[1]), itens), nome = nomeDeTela(nomear[2]);
    if (achados.length === 1 && nome && !sobrasDoMenu(resto).length) {
      const [alvo] = achados;
      if (alvo.propria) return { tipo: "renomear_tela", id: alvo.href.split("/").pop()!, nome };
      return { tipo: "menu", menu: nomearNoMenu(lerMenu(espaco.menu, espaco.telas), espaco, alvo.href, nome), texto: `${alvo.rotulo} agora se chama ${nome} no menu` };
    }
  }
  let t = ` ${f} `.replace(DO_MENU, " ").replace(/\s+/g, " ").trim();
  if (!t || /\b(?:confus|bagunc|desorganiz|do\s+meu\s+jeito|como\s+eu\s+quero)\w*\b/.test(t) || (/\b(?:arrum|organiz|mostr|abr|edit|mex|personaliz|configur|mud|ajust|reorden|reorganiz|alter)\w*\b/.test(t) && !lerItens(t, itens).achados.length && !sobrasDoMenu(t.replace(/\b(?:arrum|organiz|mostr|abr|edit|mex|personaliz|configur|mud|ajust|reorden|reorganiz|alter)\w*\b/g, " ").replace(/\bordem\b/, " ")).length)) return { tipo: "arrumar_menu" };

  if (/\b(?:troc\w*|troqu\w*|invert\w*)\b/.test(t)) {
    const { achados, resto } = lerItens(t.replace(/\b(?:troc\w*|troqu\w*|invert\w*)\b/, " "), itens);
    if (achados.length === 2 && achados.every(estaNo) && !sobrasDoMenu(resto.replace(/\b(?:lugar|ordem|posicao|pel[oa])\b/g, " ")).length) {
      const [a, b] = achados.map(i => i.href);
      return salvar(dentro.map(i => (i.href === a ? b : i.href === b ? a : i.href)), `${comArtigo(achados)} trocaram de lugar no menu`);
    }
    return { tipo: "menu_ia" };
  }
  if (/\b(?:so|somente|apenas)\b/.test(t) && !TIRAR.test(t)) {
    const { achados, resto } = lerItens(t.replace(MOVER, " ").replace(POR, " "), itens);
    if (!achados.length || sobrasDoMenu(resto).length) return { tipo: "menu_ia" };
    const palitos = dentro.filter(i => i.fixa && !achados.includes(i)), ficam = [...palitos, ...achados];
    return salvar(ficam.map(i => i.href), `no menu, só ${comArtigo(ficam)}`);
  }
  const tirando = TIRAR.test(t);
  if (tirando) {
    const { achados, resto } = lerItens(t.replace(TIRAR, " "), itens);
    if (!achados.length || sobrasDoMenu(resto).length) return { tipo: "menu_ia" };
    const palito = achados.find(i => i.fixa);
    if (palito) return { tipo: "duvida", pergunta: palito.fixa!, opcoes: [{ rotulo: "Levar para o fim", frase: `leve ${palito.rotulo} para o fim do menu` }, ...(achados.length > 1 ? [{ rotulo: `Tirar só ${comArtigo(achados.filter(i => !i.fixa))}`, frase: `tire ${comArtigo(achados.filter(i => !i.fixa))} do menu` }] : [])] };
    const saem = achados.filter(estaNo);
    if (!saem.length) return { tipo: "duvida", pergunta: `${comArtigo(achados)} já não ${achados.length > 1 ? "estão" : "está"} no menu.`, opcoes: [{ rotulo: "Pôr no menu", frase: `ponha ${comArtigo(achados)} no menu` }] };
    return salvar(dentro.filter(i => !saem.includes(i)).map(i => i.href), `${comArtigo(saem)} ${saem.length > 1 ? "saíram" : "saiu"} do menu`);
  }
  let onde: { junto: ItemDoMenu; antes: boolean } | "topo" | "fim" | "sobe" | "desce" | null = null;
  for (const [re, antes] of [[ANTES, true], [DEPOIS, false]] as const) {
    const r = t.match(re);
    const alvo = r ? lerItens(r[1], dentro) : null;
    if (r && alvo?.achados.length === 1 && !sobrasDoMenu(alvo.resto).length) { onde = { junto: alvo.achados[0], antes }; t = t.replace(r[0], " "); break; }
  }
  if (!onde) for (const [re, q] of [[TOPO, "topo"], [FIM, "fim"]] as const) { const r = t.match(re); if (r) { onde = /\b(?:para|pra)\s+(?:cima|baixo)\b/.test(r[0]) && !/tudo/.test(r[0]) ? (q === "topo" ? "sobe" : "desce") : q; t = t.replace(re, " "); break; } }
  if (!onde && /\b(?:sub[aei]\w*|sobe)\b/.test(t)) onde = "sobe";
  if (!onde && /\bdesc\w*\b/.test(t)) onde = "desce";
  if (!onde && !POR.test(t) && !MOVER.test(t)) return { tipo: "menu_ia" };
  const { achados, resto } = lerItens(t.replace(POR, " ").replace(MOVER, " "), itens);
  if (!achados.length || sobrasDoMenu(resto).length) return { tipo: "menu_ia" };
  if (!onde && achados.every(estaNo)) return { tipo: "duvida", pergunta: `${comArtigo(achados)} já ${achados.length > 1 ? "estão" : "está"} no menu.`, opcoes: [{ rotulo: "Levar para o topo", frase: `leve ${comArtigo(achados)} para o topo do menu` }, { rotulo: "Arrumar o menu", frase: "arrumar o menu" }] };
  const hrefs = achados.map(i => i.href), outros = dentro.filter(i => !achados.includes(i)).map(i => i.href), estava = dentro.findIndex(i => i.href === hrefs[0]);
  // Sem lugar dito, entra antes das Configurações, que fecham o menu.
  const fecha = outros.indexOf("/ingressos/integracoes");
  const para = !onde ? (fecha < 0 ? outros.length : fecha) : onde === "topo" ? 0 : onde === "fim" ? outros.length : onde === "sobe" ? Math.max(0, (estava < 0 ? outros.length : estava) - 1) : onde === "desce" ? Math.min(outros.length, estava < 0 ? outros.length : estava + 1) : outros.indexOf(onde.junto.href) + (onde.antes ? 0 : 1);
  const ordem = [...outros.slice(0, para), ...hrefs, ...outros.slice(para)];
  if (JSON.stringify(ordem) === JSON.stringify(dentro.map(i => i.href))) return { tipo: "duvida", pergunta: `${comArtigo(achados)} já ${achados.length > 1 ? "estão" : "está"} nesse lugar.`, opcoes: [{ rotulo: "Arrumar o menu", frase: "arrumar o menu" }] };
  return salvar(ordem, achados.every(estaNo) ? `${comArtigo(achados)} ${achados.length > 1 ? "mudaram" : "mudou"} de lugar no menu` : `${comArtigo(achados)} ${achados.length > 1 ? "entraram" : "entrou"} no menu`);
}

// ─── A tela nova ────────────────────────────────────────────────────────────

const PEDE_TELA = /^(?:por\s+favor\s+)?(?:(?:eu\s+)?(?:quero|queria|preciso(?:\s+de)?|gostaria\s+de)\s+)?(?:(?:me\s+)?(?:cri\w+|mont\w+|faz\w*|faca|abr\w+|ger\w+|desenh\w+|ter|ver)\s+)?(?:(?:para|pra)\s+mim\s+)?(?:(?:uma\s+)?(?:nova|outra)\s+(?:tela|pagina)|uma\s+(?:tela|pagina)(?:\s+nova)?|(?:tela|pagina)\s+nova)\b/;
const CRIA_TELA = /^(?:por\s+favor\s+)?(?:me\s+)?(?:cri(?:e|a|ar)|mont(?:e|a|ar))\s+(?:tela|pagina)\b/;
const DEPOIS_DA_TELA = /^\s*(?:nova\s+)?(?:,\s*|:\s*)?/;

// ─── A memória ──────────────────────────────────────────────────────────────

const GUARDE = /^(?:por\s+favor\s+)?(?:guarde|guarda|guardar|memorize|memoriza|grave|grava)(?:\s+(?:na\s+(?:sua\s+)?memoria|isso|ai))?(?:\s*[:,]\s*(?:que\s+)?|\s+(?:de\s+)?que\s+)/;
const LEMBRE = /^(?:por\s+favor\s+)?(?:(?:se\s+)?lembr(?:e|a|ar)(?:-se)?|nao\s+(?:se\s+)?esque[cç]a|anot(?:e|a|ar))(?:\s+(?:sempre|disso|isso|ai))?(?:\s*[:,]\s*(?:que\s+)?|\s+(?:de\s+)?que\s+)/;
/** Aqui “lembre que…” é recado para a equipe da porta, não para a IA. */
const PAGINA_DE_RECADOS = /^\/ingressos\/(?:porta|eventos\/)/;
const VER_MEMORIA = /^(?:(?:me\s+)?(?:mostr\w*|abr\w*|ver|veja|quero\s+ver|lista\w*)\s+)?(?:(?:a\s+)?(?:sua\s+)?memoria(?:\s+d[aeo]\s+(?:ia|chat|jards))?|(?:as\s+)?(?:suas\s+)?lembrancas|(?:tudo\s+)?o\s+que\s+(?:voce|vc|a\s+ia|o\s+chat|tu)\s+(?:ja\s+)?(?:guard\w+|sabe|lembra\w*|memoriz\w+|anotou)(?:\s+(?:de|sobre|da|do)\s+(?:mim|minha\s+casa|casa|nos|gente|a\s+(?:casa|gente|minha\s+casa)))?|quais\s+(?:as\s+)?(?:suas\s+)?lembrancas)$/;
const ESQUECER = /^(?:por\s+favor\s+)?(?:pode\s+)?esque[cç](?:a|e|er)\s*(?:-se\s+)?(?:de\s+)?(.*)$/;
const TUDO = /^(?:tudo|de\s+tudo|tudo\s+(?:isso|o\s+que\s+.+)|as\s+lembrancas|todas(?:\s+as\s+lembrancas)?)$/;
const APAGAR_MEMORIA = /^(?:apag\w*|limp\w*|zer\w*|delet\w*)\s+(?:(?:toda\s+)?a\s+(?:sua\s+)?memoria(?:\s+d[aeo]\s+(?:ia|chat))?|(?:todas\s+)?as\s+lembrancas|(?:tudo\s+)?o\s+que\s+(?:voce|vc|a\s+ia)\s+(?:guard\w+|sabe))$/;
const palavras = (t: string) => sobras(limparFrase(t)).filter(p => p.length > 2 && !/^(?:que|disse|falei|sobre|sobr|isso|coisa|esqueca)$/.test(p));

/** O que a frase pede e vale em qualquer página; null = é com a página aberta. */
export function entenderNoApp(frase: string, { espaco, caminho }: ContextoDoApp): PedidoDoApp | null {
  const f = limparFrase(frase), veio = fraseComoVeio(frase), noSite = caminho.startsWith("/ingressos/site");
  if (!f) return null;
  const naNova = caminho === "/ingressos/minhas/nova";

  // “Menu” pode ser comida ou nome de evento: “Novo evento: Menu Degustação”.
  const outroMenu = /\bmenu\s+(?:d[oa]\s+(?:meu\s+)?(?:site|loja|bar|restaurante|evento|festival|jantar|chef|casa|dia)|degusta\w*|executiv\w*|fechad\w*|complet\w*|vegan\w*|vegetarian\w*|infantil|especial|a\s+la\s+carte)\b|\bcardapio\b/.test(f)
    || (/^(?:(?:crie|cria|criar|cadastr\w+|quero\s+criar|duplique|mude|troque|renomeie)\s+)?(?:um\s+|o\s+)?(?:nov[oa]\s+)?(?:evento|show|sessao|jantar|festa|peca)\b/.test(f));
  // ─── O menu ─── No Site, “o menu” é o do site: só o lateral é este.
  if ((noSite ? /\b(?:menu\s+(?:lateral|da\s+esquerda|d[ao]\s+(?:jards|ticketeria|sistema))|barra\s+lateral)\b/ : /\b(?:menu|barra\s+lateral)\b/).test(f) && !outroMenu && !/\?\s*$/.test(frase)) {
    if (!PEDE_TELA.test(f)) {
      const lido = entenderNoMenu(frase, espaco);
      // Na tela nova, “no topo do menu” e “deixa fora do menu” falam dela: só o que cita uma página é do menu.
      return naNova && (lido.tipo === "menu_ia" || lido.tipo === "duvida") ? null : lido;
    }
  }

  // ─── As telas criadas ───
  const minhas = espaco.telas, daqui = minhas.find(t => enderecoDaTela(t.id) === caminho) ?? null;
  const citada = (t: string) => { const alvo = limparFrase(t).replace(/^(?:a\s+)?(?:minha\s+)?(?:tela|pagina)\s+(?:(?:chamada|d[aeo]s?)\s+)?/, ""); return minhas.find(m => limparFrase(m.nome) === alvo) ?? minhas.find(m => limparFrase(m.nome) === limparFrase(t)) ?? null; };
  const EM_ESTA = /^(?:(?:n?est[ae]|n?ess[ae]|d?est[ae])\s+(?:tela|pagina)|a\s+tela)$/;
  const apaga = /^(?:apag\w*|delet\w*|exclu\w*|remov\w*)\s+(.+)$/.exec(f);
  if (apaga && /\b(?:tela|pagina)\b/.test(apaga[1]) && !noSite && !naNova) {
    const alvo = EM_ESTA.test(apaga[1]) ? daqui : citada(apaga[1]);
    if (alvo) return { tipo: "apagar_tela", id: alvo.id, nome: alvo.nome };
    if (EM_ESTA.test(apaga[1])) return { tipo: "duvida", pergunta: "Esta tela é do Jards e não se apaga. Dá para tirar os blocos dela ou tirá-la do menu.", opcoes: [{ rotulo: "Arrumar o menu", frase: "arrumar o menu" }, { rotulo: "Criar uma tela", frase: "tela nova" }] };
  }
  const nomeia = /^(?:renome\p{L}+|cham\p{L}+|(?:troqu?\p{L}*|mud\p{L}+)\s+o\s+nome\s+d(?:a|esta|essa))\s+((?:a\s+|est[ae]\s+|ess[ae]\s+)?(?:minha\s+)?tela(?:\s+.+?)?|.+?)\s+(?:de|para|pra|como|por)\s+(.+)$/iu.exec(veio);
  if (nomeia && !noSite) {
    const alvo = EM_ESTA.test(limparFrase(nomeia[1])) ? daqui : citada(nomeia[1]), nome = nomeDeTela(nomeia[2]);
    if (alvo && nome) return { tipo: "renomear_tela", id: alvo.id, nome: nomeLivre(nome, minhas, alvo.id) };
    const pagina = EM_ESTA.test(limparFrase(nomeia[1])) ? [...montarMenu(espaco).dentro, ...montarMenu(espaco).fora].find(i => i.href === caminho) : undefined;
    if (pagina && nome) return { tipo: "menu", menu: nomearNoMenu(lerMenu(espaco.menu, espaco.telas), espaco, pagina.href, nome), texto: `${pagina.rotulo} agora se chama ${nome} no menu` };
  }
  // O site e o que ele mostra são duas páginas que se chamam uma à outra; os outros nomes (“abra as vendas”) podem ser pedido da tela aberta.
  const entreAsDuas = /^(?:(?:me\s+)?(?:abr\w+|lev\w+)|volt\w+|v(?:a|ai|amos)|ir|quero\s+(?:abrir|ir))\s+(?:(?:para|pra|a|ate|em)\s+)?(?:(?:[ao]s?|tela|pagina)\s+)*(?:de\s+)?(conteudos(?:\s+da\s+casa)?|loja\s+online)$/.exec(f);
  if (entreAsDuas) {
    const pagina = entreAsDuas[1].startsWith("c") ? { href: "/ingressos/conteudos", nome: "Conteúdos" } : { href: "/ingressos/site", nome: "Loja online" };
    if (pagina.href !== caminho) return { tipo: "abrir", ...pagina };
  }
  const vai = /^(?:(?:me\s+)?(?:abr\w+|mostr\w+|lev\w+)|v(?:a|ai|amos|er)|ir|quero\s+ver)\s+(?:(?:para|pra|a|ate)\s+)?(?:[ao]\s+)?(.+)$/.exec(f);
  if (vai) {
    const alvo = citada(vai[1]);
    if (alvo) return { tipo: "abrir", href: enderecoDaTela(alvo.id), nome: alvo.nome };
    const pagina = /^(?:tela|pagina)\s+(?:d[aeo]s?\s+)?(.+)$/.exec(vai[1]);
    if (pagina && !noSite) {
      const { achados, resto } = lerItens(pagina[1], [...montarMenu(espaco).dentro, ...montarMenu(espaco).fora]);
      if (achados.length === 1 && !sobrasDoMenu(resto).length) return { tipo: "abrir", href: achados[0].href, nome: achados[0].rotulo };
    }
  }
  if ((PEDE_TELA.test(f) || CRIA_TELA.test(f)) && !(noSite && /\bpagina\b/.test(f))) {
    if (minhas.length >= MAX_TELAS) return { tipo: "duvida", pergunta: `Você já tem ${MAX_TELAS} telas. Apague uma para criar outra.`, opcoes: minhas.slice(0, 4).map(m => ({ rotulo: `Apagar ${m.nome}`, frase: `apague a tela ${m.nome}` })) };
    const inicio = (f.match(PEDE_TELA) ?? f.match(CRIA_TELA))![0].length;
    return { tipo: "criar_tela", pedido: veio.slice(inicio).replace(DEPOIS_DA_TELA, "").trim() };
  }

  // ─── A memória ───
  if (VER_MEMORIA.test(f)) return { tipo: "ver_memoria" };
  if (APAGAR_MEMORIA.test(f)) return espaco.memoria.length ? { tipo: "esquecer", quais: espaco.memoria } : NADA_GUARDADO;
  const guarda = f.match(GUARDE) ?? (PAGINA_DE_RECADOS.test(caminho) || noSite ? null : f.match(LEMBRE));
  if (guarda) {
    const texto = maiuscula(veio.slice(guarda[0].length).trim());
    if (texto.length < 3) return { tipo: "duvida", pergunta: "O que é para guardar?", opcoes: [{ rotulo: "Ver a memória", frase: "o que você guardou" }] };
    if (temDadoSensivel(texto)) return { tipo: "duvida", pergunta: "Senha, documento, conta, e-mail e telefone não ficam na memória da IA.", opcoes: [{ rotulo: "Ver a memória", frase: "o que você guardou" }] };
    if (espaco.memoria.length >= MAX_LEMBRANCAS) return { tipo: "duvida", pergunta: `Já há ${MAX_LEMBRANCAS} lembranças. Esqueça uma para guardar outra.`, opcoes: [{ rotulo: "Ver a memória", frase: "o que você guardou" }] };
    return { tipo: "lembrar", texto };
  }
  const esquece = ESQUECER.exec(f);
  if (esquece && !PAGINA_DE_RECADOS.test(caminho)) {
    if (!espaco.memoria.length) return NADA_GUARDADO;
    if (TUDO.test(esquece[1].trim())) return { tipo: "esquecer", quais: espaco.memoria };
    if (/^(?:isso|disso|a\s+ultima|o\s+ultimo)?$/.test(esquece[1].trim())) return { tipo: "esquecer", quais: espaco.memoria.slice(0, 1) };
    const busca = palavras(esquece[1]);
    const quais = busca.length ? espaco.memoria.filter(l => { const tem = palavras(l.texto); return busca.every(b => tem.some(x => x === b || (b.length > 3 && x.startsWith(b.slice(0, Math.max(4, b.length - 2)))))); }) : [];
    if (quais.length === 1) return { tipo: "esquecer", quais };
    return { tipo: "duvida", pergunta: quais.length ? "Qual delas?" : "Não achei isso na memória.", opcoes: [...quais.slice(0, 4).map(l => ({ rotulo: l.texto.length > 40 ? `${l.texto.slice(0, 38).trimEnd()}…` : l.texto, frase: `esqueça que ${l.texto}` })), { rotulo: "Ver a memória", frase: "o que você guardou" }] };
  }
  return null;
}
const NADA_GUARDADO: PedidoDoApp = { tipo: "duvida", pergunta: "Ainda não há nada guardado.", opcoes: [{ rotulo: "Ver a memória", frase: "o que você guardou" }] };

// O chat de Conteúdos: lê a frase sem IA. Cadastro novo (“quero cadastrar o elenco, com foto, papel e biografia”), item novo, lista de nomes, mudar um campo, pôr e tirar do ar,
// a ordem, o jeito e o menu do site. O que ele não lê vai para a IA, que só reescreve o pedido (lib/ticketeria/chat-de-tela.ts) ou monta a ficha (conteudos-ia.ts). Apagar só
// pergunta. Só lógica. Testes: tests/ticketeria-chat-dos-conteudos.test.ts.

import { aplicarForma, lerPedidoDeForma } from "@/lib/ticketeria/chat-da-forma";
import { acharPorNome, citadoNaFrase, ehNao, ehSim, escaparTexto, fraseComoVeio, juntarNomes, limparFrase, type ComumDoChat, type OpcaoDoChat } from "@/lib/ticketeria/chat-de-tela";
import { eventoCitado, lerLigacao, separarEvento, type EventoDaCasa, type LigacaoLida } from "@/lib/ticketeria/eventos-dos-conteudos";
import { lerLinhas, lerValor, MODELOS, montarCampos, singularDe, tipoPeloNome, type Campo, type Conteudo, type Ficha, type Imagem, type Item, type ItemLido, type Jeito, type Ordem, type TipoDeCampo } from "@/lib/ticketeria/conteudos";

export type ContextoDosConteudos = {
  conteudos: readonly Conteudo[]; /** O conteúdo que está na tela, com os itens dele. */ aberto: Conteudo | null; itens: readonly Item[]; /** O item aberto. */ item: Item | null;
  /** Há uma pergunta de sim ou não na tela. */ esperando: boolean; /** A ficha de um cadastro novo está na tela. */ ficha?: Ficha | null;
  /** Os eventos da casa. */ eventos?: readonly EventoDaCasa[]; /** A lista mostra só os deste evento… */ doEvento?: string | null; /** …e estes são todos os do cadastro. */ todos?: readonly Item[];
};
export type EntendidoNosConteudos = ComumDoChat
  | { tipo: "ficha"; ficha: Ficha } | { tipo: "ficha_ia" }
  /** Abre outro conteúdo; com `continuar`, a frase é lida de novo com os itens dele. */ | { tipo: "abrir"; id: string; continuar?: true }
  | { tipo: "item"; id: string } | { tipo: "novo"; titulo: string; valores: Record<string, string | Imagem>; eventos?: string[] } | { tipo: "lista"; itens: ItemLido[] | null; texto: string }
  /** Aparecer (ou não) na página de um evento, e ver só os de um. */ | Exclude<LigacaoLida, { tipo: "duvida" }>
  | { tipo: "valor"; id: string; campo: string; valor: string } | { tipo: "titulo"; id: string; titulo: string } | { tipo: "editar"; id: string; campo: string }
  | { tipo: "publicar"; ids: string[]; no_ar: boolean } | { tipo: "apagar_itens"; ids: string[] } | { tipo: "apagar_conteudo"; id: string }
  | { tipo: "campo_novo"; nome: string; campo: TipoDeCampo } | { tipo: "tirar_campo"; campo: string } | { tipo: "nome_do_campo"; campo: string; nome: string }
  | { tipo: "ajuste"; ajuste: Partial<Pick<Conteudo, "ordenar" | "jeito" | "no_menu" | "nome">> };

const MAX_DE_OPCOES = 4;
const inicial = (t: string) => t.charAt(0).toLocaleUpperCase("pt-BR") + t.slice(1);
const ARTIGO = "(?:o|a|os|as|um|uma|uns|umas|[mn]inh[ao]s?|meus?|noss[ao]s?)";
const PEDE = String.raw`(?:por\s+favor\s+)?(?:(?:eu\s+)?(?:quero|queria|preciso(?:\s+de)?|gostaria\s+de|vamos|da\s+para|pode)\s+)?(?:me\s+ajud\w+\s+a\s+)?`;
const CADASTRA = String.raw`(?:cadastr\w*|cri(?:e|a|ar)|mont(?:e|a|ar)|faz(?:er)?|faca|ter|guard(?:e|a|ar)|adicion\w*|acrescent\w*|coloc\w*|coloqu\w*|ponh\w*|por|bot(?:e|a|ar)|inclu\w*|registr\w*|comec\w*|organiz\w*)`;
const SECAO = String.raw`(?:cadastros?|conteudos?|colec(?:ao|oes)|sec(?:ao|oes)|lista|area|registros?|banco|galeria)`;

/** “foto, papel e uma biografia” → os nomes dos campos. */
const partesDe = (t: string) => t.split(/\s*[,;]\s*|\s+e\s+/i).map(p => p.replace(new RegExp(`^(?:e\\s+)?${ARTIGO}\\s+`, "i"), "").trim()).filter(p => p && p.length <= 40);
const CONFERE_CAMPOS = (nomes: string[]) => nomes.length > 0 && nomes.every(n => n.split(" ").length <= 4 && !/\d/.test(n));

const COM_CAMPOS = /^(.+?)\s*[,:(]?\s+(?:com|contendo|que\s+ten\w+|cada\s+(?:um|uma)\s+(?:com|tem)|tendo)\s+(?:os\s+campos\s+)?(.+?)\)?$/;
/** Um cadastro novo. `null` = a frase não pede um; `"ia"` = pede, mas o que é só a IA diz. */
export function lerPedidoDeFicha(frase: string): Ficha | "ia" | null {
  const f = limparFrase(frase), veio = fraseComoVeio(frase);
  const ini = new RegExp(`^${PEDE}${CADASTRA}\\s+(?:aqui\\s+)?(?:${ARTIGO}\\s+)?(?:nov[ao]s?\\s+)?(?:(${SECAO})\\s+)?(?:(?:chamad[ao]|com\\s+o\\s+nome)\\s+)?(?:(?:d[aeo]s?|para|pra)\\s+)?(?:${ARTIGO}\\s+)?`).exec(f)
    ?? new RegExp(`^(?:nov[ao]\\s+)?(${SECAO})\\s+(?:d[aeo]s?|para|chamad[ao])\\s+(?:${ARTIGO}\\s+)?`).exec(f);
  if (!ini) {
    // Só o nome: “notícias”, “elenco”.
    const so = MODELOS.find(m => new RegExp(`^(?:${ARTIGO}\\s+)?(?:${m.chamam.source.replace(/\\b/g, "")})$`).test(f));
    if (so) return so.ficha;
    // “Quero um blog”: um modelo pedido sem verbo de cadastro.
    const quer = new RegExp(`^(?:eu\\s+)?(?:quero|queria|preciso\\s+de)\\s+(?:${ARTIGO}\\s+)?(.+)$`).exec(f);
    return quer && quer[1].split(" ").length <= 4 ? MODELOS.find(m => m.chamam.test(quer[1]))?.ficha ?? null : null;
  }
  const resto = f.slice(ini[0].length), restoVeio = veio.slice(ini[0].length);
  if (!resto) return ini[1] ? "ia" : null;
  const m = COM_CAMPOS.exec(resto), nomeado = (m ? restoVeio.slice(0, m[1].length) : restoVeio).trim(), cru = m ? m[1] : resto;
  const campos = m ? partesDe(restoVeio.slice(resto.lastIndexOf(m[2]), resto.lastIndexOf(m[2]) + m[2].length)) : [];
  const modelo = MODELOS.find(x => x.chamam.test(cru));
  const curto = cru.split(" ").length <= 4;
  // “Cadastre uma notícia” e “cadastre Maria Silva” são um item, não um cadastro: quem chama já tentou os itens antes.
  if (m && CONFERE_CAMPOS(campos) && curto) {
    const nome = modelo && cru.split(" ").length <= 2 ? modelo.ficha.nome : inicial(nomeado).slice(0, 60);
    return { ...(modelo?.ficha ?? { jeito: campos.some(c => /papel|cargo|func|biografia|bio\b/i.test(c)) ? "retratos" : "cartoes", ordenar: campos.some(c => tipoPeloNome(c) === "data") ? "recentes" : "manual", no_menu: false }), nome, singular: modelo && nome === modelo.ficha.nome ? modelo.ficha.singular : singularDe(nome), campos: montarCampos(campos) } as Ficha;
  }
  // “Pedro Paulo no elenco” cita o elenco, mas é uma pessoa.
  if (modelo && !m && cru.split(" ").length <= 3 && modelo.chamam.exec(cru)?.index === 0) return modelo.ficha;
  return ini[1] || modelo || (m && curto) ? "ia" : null;
}

/** As palavras que dizem “um item” deste conteúdo: “notícia”, “pessoa do elenco”, “pessoa”, “ator”. */
const nomesDoItem = (c: Conteudo) => {
  const s = limparFrase(c.singular), pessoas = c.jeito === "retratos" ? ["pessoa", "ator", "atriz", "artista", "nome", "integrante"] : [];
  return [...new Set([s, singularDe(limparFrase(c.nome)), ...pessoas, "item", "registro"])].filter(Boolean).sort((a, b) => b.length - a.length).map(escaparTexto).join("|");
};
const opcoesDosItens = (itens: readonly Item[], frase: (i: Item) => string): OpcaoDoChat[] => itens.slice(0, MAX_DE_OPCOES).map(i => ({ rotulo: i.titulo, frase: frase(i) }));

export function entenderNosConteudos(frase: string, ctx: ContextoDosConteudos): EntendidoNosConteudos | null {
  const linhas = frase.split(/\r?\n/).filter(l => l.trim());
  if (linhas.length > 1 || frase.includes("\t")) return { tipo: "lista", itens: null, texto: frase };
  const f = limparFrase(frase), veio = fraseComoVeio(frase), { aberto, itens, item, conteudos } = ctx;
  if (!f) return null;
  if (ctx.esperando && ehSim(f)) return { tipo: "sim" };
  if ((ctx.esperando || item || ctx.ficha) && (ehNao(f) || /^(?:fech\w+|volt\w+)(?:\s+(?:para\s+)?a\s+lista)?$/.test(f))) return { tipo: "fechar" };
  const duvida = (pergunta: string, opcoes: OpcaoDoChat[] = []): EntendidoNosConteudos => ({ tipo: "duvida", pergunta, opcoes });
  /** O pedaço da frase como a pessoa escreveu, com acentos e maiúsculas. */
  const como = (pedaco: string) => { const i = f.lastIndexOf(pedaco); return i < 0 ? pedaco : veio.slice(i, i + pedaco.length).trim(); };

  // Outro conteúdo citado pelo nome: a frase vale nele.
  const nomeCitado = citadoNaFrase(f, conteudos.map(c => c.nome)), citado = conteudos.find(c => c.nome === nomeCitado) ?? null;
  const pelaPalavra = citado ?? (aberto && new RegExp(`\\b(?:${nomesDoItem(aberto)})\\b`).test(f) ? aberto : conteudos.find(c => new RegExp(`\\b${escaparTexto(limparFrase(c.singular))}\\b`).test(f))) ?? null;
  const NOME = nomeCitado ? escaparTexto(limparFrase(nomeCitado)) : null;
  if (NOME && new RegExp(`^(?:(?:me\\s+)?(?:abr\\w+|mostr\\w+|ver|veja|v(?:a|ai|amos)\\s+(?:para|pra|a)|ir\\s+para|quero\\s+ver|list\\w+)\\s+)?(?:${ARTIGO}\\s+)?${NOME}$`).test(f)) return { tipo: "abrir", id: citado!.id };

  // Apagar um conteúdo inteiro, antes de trocar de tela.
  if (NOME && new RegExp(`^(?:apag\\w*|exclu\\w*|delet\\w*|remov\\w*|tir[ae]\\w*)\\s+(?:${ARTIGO}\\s+)?(?:${SECAO}\\s+(?:d[aeo]s?\\s+)?(?:inteir[ao]\\s+)?)?${NOME}(?:\\s+inteir[ao])?$`).test(f)) return { tipo: "apagar_conteudo", id: citado!.id };

  // “crie notícias” quando Notícias já existe: abre.
  const pedida = lerPedidoDeFicha(frase);
  if (pedida && pedida !== "ia") {
    const ja = conteudos.find(c => limparFrase(c.nome) === limparFrase(pedida.nome));
    if (!ja && !(aberto && new RegExp(`\\b(?:uma?|nov[ao])\\s+(?:${nomesDoItem(aberto)})\\b`).test(f))) return { tipo: "ficha", ficha: pedida };
  }
  if (pelaPalavra && pelaPalavra !== aberto) return { tipo: "abrir", id: pelaPalavra.id, continuar: true };

  if (!aberto) {
    const jeitos: [RegExp, true][] = [[new RegExp(`^${PEDE}${CADASTRA}\\b`), true]];
    return pedida === "ia" || jeitos.some(([r]) => r.test(f)) ? { tipo: "ficha_ia" } : null;
  }

  // “Deixe em negrito prêmio Shell”: no item aberto ou, sem um aberto, no único que diz isso.
  const forma = lerPedidoDeForma(frase), longos = aberto.campos.filter(c => c.tipo === "longo");
  if (forma && longos.length) {
    const lidos = (item ? [item] : itens).flatMap(i => longos.flatMap(c => { const t = i.valores[c.id], r = typeof t === "string" ? aplicarForma(t, forma) : null; return r?.vezes ? [{ i, c, texto: r.texto, mudou: r.texto !== t }] : []; }));
    if (forma.semDestino) return duvida(forma.alvo ? `Para onde “${forma.alvo}” leva? Escreva, por exemplo: ponha um link em ${forma.alvo} para teatro.com.br` : "Em que palavras vai o link?");
    if (!lidos.length || forma.alvo === null && !item) return duvida(forma.alvo ? `“${forma.alvo}” não aparece ${item ? `em ${item.titulo}` : `nos textos de ${aberto.nome}`}.` : "Em que texto?", item ? [] : opcoesDosItens(itens, i => `abra ${i.titulo}`));
    if (lidos.length > 1 && !item) return duvida("Em qual deles?", opcoesDosItens([...new Set(lidos.map(l => l.i))], i => `abra ${i.titulo}`));
    const um = lidos.find(l => l.mudou);
    if (!um) return duvida("Já está assim.");
    return lerValor(um.c, um.texto).ok ? { tipo: "valor", id: um.i.id, campo: um.c.id, valor: um.texto } : duvida("Com essa mudança, o texto passa do tamanho do campo.");
  }

  const eventos = ctx.eventos ?? [], todos = ctx.todos ?? itens;
  const ligacao = lerLigacao(f, { aberto, itens, todos, item, eventos, doEvento: ctx.doEvento ?? null, nomesDoItem: nomesDoItem(aberto), como });
  if (ligacao) return ligacao;

  // ─── Os ajustes do conteúdo aberto ───
  if (/\bmenu\b/.test(f)) {
    if (/\b(?:tir[ae]\w*|remov\w*|sem|nao|fora|escond\w*)\b/.test(f)) return aberto.no_menu ? { tipo: "ajuste", ajuste: { no_menu: false } } : duvida(`${aberto.nome} não está no menu do site.`);
    if (/\b(?:ponh\w*|por|coloc\w*|coloqu\w*|lev[ae]\w*|mostr\w*|apare\w*|bot[ae]\w*|adicion\w*|acrescent\w*|entr\w*|quero)\b/.test(f)) return aberto.no_menu ? duvida(`${aberto.nome} já está no menu do site.`) : { tipo: "ajuste", ajuste: { no_menu: true } };
  }
  const muda = /\b(?:orden\w*|ordem|organiz\w*|classific\w*)\b/.test(f);
  const ordem: Ordem | null = !muda && !/\b(?:primeiro|em\s+cima)\b/.test(f) ? null : /\b(?:nome|alfabetic\w*|a\s*-?\s*z|letra)\b/.test(f) ? "nome" : /\b(?:recent\w*|nov[ao]s|data|cronologic\w*|ultim[ao]s)\b/.test(f) ? "recentes" : /\b(?:minha|manual\w*|mao|eu\s+(?:puser|quiser|escolher)|que\s+eu)\b/.test(f) ? "manual" : null;
  if (ordem) return { tipo: "ajuste", ajuste: { ordenar: ordem } };
  if (muda && f.split(" ").length < 6) return duvida("Em que ordem?", [{ rotulo: "Mais recentes primeiro", frase: "ordene pelos mais recentes" }, { rotulo: "Por nome", frase: "ordene por nome" }, { rotulo: "Na ordem que eu puser", frase: "ordene na minha ordem" }]);
  const jeito: Jeito | null = /\b(?:em|como|para|modo)\s+(?:cartoes|cartao|cards?|grade)\b/.test(f) ? "cartoes" : /\b(?:em|como|para|modo)\s+retratos?\b/.test(f) ? "retratos" : /\b(?:em|como|para|modo)\s+(?:uma\s+)?lista\b/.test(f) ? "lista" : null;
  if (jeito && /\b(?:mostr\w*|mud\w*|deix\w*|troqu\w*|coloqu\w*|ponh\w*|quero|apare\w*|exib\w*)\b/.test(f)) return { tipo: "ajuste", ajuste: { jeito } };
  const renomeia = new RegExp(`^(?:renome\\w*|cham\\w*|(?:troqu?\\w*|mud\\w*)\\s+o\\s+nome\\s+d(?:o|a|os|as|este|esta|esse|essa))\\s+(?:${ARTIGO}\\s+|est[ea]\\s+|ess[ea]\\s+)?(?:${escaparTexto(limparFrase(aberto.nome))}|${SECAO}|aqui|isso|isto)\\s+(?:de|para|pra|como|por)\\s+(.+)$`).exec(f);
  if (renomeia) return { tipo: "ajuste", ajuste: { nome: inicial(como(renomeia[1])).slice(0, 60) } };

  // ─── Os campos ───
  const { campos } = aberto, campoDito = (t: string): Campo | null => { const n = limparFrase(t).replace(new RegExp(`^${ARTIGO}\\s+`), ""); return campos.find(c => limparFrase(c.nome) === n) ?? campos.find(c => limparFrase(c.nome).split(" ")[0] === n) ?? null; };
  const campoNovo = new RegExp(`^${PEDE}${CADASTRA}\\s+(?:${ARTIGO}\\s+)?(?:nov[ao]\\s+)?campo\\s+(?:nov[ao]\\s+)?(?:(?:d[aeo]|para|chamad[ao])\\s+)?(?:${ARTIGO}\\s+)?(.+)$`).exec(f);
  if (campoNovo) {
    const nome = inicial(como(campoNovo[1])).slice(0, 40), ja = campoDito(nome);
    return ja ? duvida(`${aberto.nome} já tem o campo ${ja.nome}.`) : { tipo: "campo_novo", nome, campo: tipoPeloNome(nome) };
  }
  const tiraCampo = new RegExp(`^(?:tir[ae]\\w*|remov\\w*|apag\\w*|exclu\\w*)\\s+(?:${ARTIGO}\\s+)?campo\\s+(?:d[aeo]\\s+)?(.+)$`).exec(f);
  if (tiraCampo) { const c = campoDito(tiraCampo[1]); return c ? { tipo: "tirar_campo", campo: c.id } : duvida("Que campo é para tirar?", campos.slice(0, MAX_DE_OPCOES).map(x => ({ rotulo: x.nome, frase: `tire o campo ${x.nome}` }))); }
  const nomeDoCampo = /^(?:renome\w*|cham\w*|troqu?\w*|mud\w*)\s+(?:o\s+(?:nome\s+do\s+)?)?campo\s+(.+?)\s+(?:de|para|pra|por|como)\s+(.+)$/.exec(f);
  if (nomeDoCampo) { const c = campoDito(nomeDoCampo[1]); if (c) return { tipo: "nome_do_campo", campo: c.id, nome: inicial(como(nomeDoCampo[2])).slice(0, 40) }; }

  const buscar = (t: string) => acharPorNome(todos, t.replace(new RegExp(`^(?:${ARTIGO}\\s+)?(?:(?:${nomesDoItem(aberto)})\\s+)?(?:${ARTIGO}\\s+)?`), "") || t, i => [i.titulo]);
  const ESTE = new RegExp(`^(?:est[ea]|ess[ea]|isso|isto|[ao]|a\\s+pagina)?(?:\\s*(?:${nomesDoItem(aberto)}))?$`);

  // ─── No ar ───
  const publica = /^(?:por\s+favor\s+)?(?:public(?:a|ar)|publiqu\w+|(?:ponh\w*|por|coloqu\w*|coloc\w*|bot[ae]\w*|deix\w*|mand\w*)\s+(.*?)\s*(?:no\s+ar|no\s+site|online|pro\s+ar|para\s+o\s+ar))(?:\s+(.*))?$/.exec(f);
  const despublica = /^(?:por\s+favor\s+)?(?:despubli\w+|escond\w+|ocult\w+|(?:tir[ae]\w*|remov\w*)(?:\s+(.*?))?\s+d[oa]\s+(?:ar|site))(?:\s+(.*))?$/.exec(f);
  if (publica || despublica) {
    const no_ar = !despublica, alvo = ((publica ?? despublica)![1] || (publica ?? despublica)![2] || "").trim(), elegiveis = itens.filter(i => (no_ar ? true : i.no_ar));
    const falar = (i: Item) => (no_ar ? `publique ${i.titulo}` : `tire ${i.titulo} do ar`);
    if (!itens.length) return duvida(`Ainda não há nada em ${aberto.nome}.`);
    if (item && ESTE.test(alvo)) return { tipo: "publicar", ids: [item.id], no_ar };
    if (alvo === "" || new RegExp(`^(?:tudo|tod[ao]s?(?:\\s+.*)?|${ARTIGO}\\s+${escaparTexto(limparFrase(aberto.nome))}|${escaparTexto(limparFrase(aberto.nome))}|os\\s+rascunhos)$`).test(alvo)) return elegiveis.length ? { tipo: "publicar", ids: elegiveis.map(i => i.id), no_ar } : duvida("Nada disso está no ar.");
    const achados = buscar(alvo);
    return achados.length === 1 ? { tipo: "publicar", ids: [achados[0].id], no_ar } : duvida(achados.length ? "Qual deles?" : `Não achei “${como(alvo)}” em ${aberto.nome}.`, opcoesDosItens(achados.length ? achados : elegiveis, falar));
  }

  // ─── Mudar o que está escrito ───
  const nomesDosCampos = [...campos].sort((a, b) => b.nome.length - a.nome.length).map(c => escaparTexto(limparFrase(c.nome))).join("|");
  const TITULO = "nome|titulo|manchete";
  const mudar = new RegExp(`^(?:mud\\w*|troqu?\\w*|alter\\w*|corrij\\w*|corrig\\w*|coloqu\\w*|ponh\\w*|escrev\\w*|preench\\w*|edit\\w*|atualiz\\w*|abr\\w*)\\s+(?:${ARTIGO}\\s+)?(${[nomesDosCampos, TITULO].filter(Boolean).join("|")})(?:\\s+d(?:[aeo]s?|est[ea]|ess[ea])\\s+(.+?))?(?:\\s*(?:\\s(?:para|pra|por|como)\\s|:|=)\\s*(.+))?$`).exec(f)
    ?? new RegExp(`^(?:${ARTIGO}\\s+)?(${[nomesDosCampos, TITULO].filter(Boolean).join("|")})(?:\\s+d[aeo]s?\\s+(.+?))?\\s*(?:\\se\\s|:|=)\\s*(.+)$`).exec(f);
  if (mudar) {
    const c = new RegExp(`^(?:${TITULO})$`).test(mudar[1]) ? null : campoDito(mudar[1]), alvo = (mudar[2] ?? "").trim();
    const achados = alvo === "" || ESTE.test(alvo) ? (item ? [item] : itens.length === 1 ? [...itens] : []) : buscar(alvo);
    if (achados.length !== 1) return itens.length ? duvida(alvo === "" ? `${inicial(c?.nome ?? "título")} de quem?` : achados.length ? "Qual deles?" : `Não achei “${como(alvo)}” em ${aberto.nome}.`, opcoesDosItens(achados.length ? achados : itens, i => `mude ${c?.nome.toLocaleLowerCase("pt-BR") ?? "titulo"} de ${i.titulo}${mudar[3] ? ` para ${como(mudar[3])}` : ""}`)) : duvida(`Ainda não há nada em ${aberto.nome}.`);
    if (!mudar[3]) return { tipo: "editar", id: achados[0].id, campo: c?.id ?? "titulo" };
    const valor = como(mudar[3]);
    if (!c) return { tipo: "titulo", id: achados[0].id, titulo: valor.slice(0, 160) };
    return lerValor(c, valor).ok ? { tipo: "valor", id: achados[0].id, campo: c.id, valor } : { tipo: "editar", id: achados[0].id, campo: c.id };
  }

  if (item && /^(?:apag\w*|exclu\w*|delet\w*)$/.test(f)) return { tipo: "apagar_itens", ids: [item.id] };
  const apaga = /^(?:por\s+favor\s+)?(?:apag\w*|exclu\w*|delet\w*|remov\w*|tir[ae]\w*)\s+(.+?)(?:\s+d[aeo]\s+(?:lista|elenco|equipe))?$/.exec(f);
  if (apaga) {
    if (item && ESTE.test(apaga[1])) return { tipo: "apagar_itens", ids: [item.id] };
    if (/^(?:tudo|tod[ao]s?\b.*)$/.test(apaga[1])) return itens.length ? { tipo: "apagar_itens", ids: itens.map(i => i.id) } : duvida(`Ainda não há nada em ${aberto.nome}.`);
    const achados = buscar(apaga[1]);
    return achados.length === 1 ? { tipo: "apagar_itens", ids: [achados[0].id] } : duvida(achados.length ? "Qual deles é para apagar?" : `Não achei “${como(apaga[1])}” em ${aberto.nome}.`, opcoesDosItens(achados.length ? achados : itens, i => `apague ${i.titulo}`));
  }

  const abre = /^(?:(?:me\s+)?(?:abr\w+|mostr\w+)|ver|veja|quero\s+ver|edit\w+|mex\w+\s+(?:n[oa]|em))\s+(.+)$/.exec(f);
  if (abre) { const achados = buscar(abre[1]); if (achados.length === 1) return { tipo: "item", id: achados[0].id }; if (achados.length > 1) return duvida("Qual deles?", opcoesDosItens(achados, i => `abra ${i.titulo}`)); return null; }

  // ─── Item novo ───
  if (/^(?:col(?:e|a|ar)|import\w*|tra(?:zer|ga|z))\s+(?:(?:uma?|a|minha)\s+)?(?:lista|planilha|arquivo|excel|csv|texto)/.test(f)) return { tipo: "lista", itens: null, texto: "" };
  const umNovo = new RegExp(`^(?:${PEDE}(?:${CADASTRA}|escrev\\w*)\\s+)?(?:(?:mais\\s+)?(?:uma?|outr[ao])\\s+|[ao]\\s+)?(?:nov[ao]\\s+)?(?:${nomesDoItem(aberto)})(?:\\s+nov[ao])?(?:\\s+(?:chamad[ao]|com\\s+o\\s+(?:titulo|nome)(?:\\s+de)?|sobre))?(?:\\s*[:,-]\\s*|\\s+|$)(.*)$`).exec(f);
  const comeca = new RegExp(`^(?:${PEDE}(?:${CADASTRA}|escrev\\w*)\\b|(?:mais\\s+)?(?:uma?|outr[ao])\\s|nov[ao]\\s)`).test(f);
  if (umNovo && (comeca || (/:/.test(f) && umNovo[1]))) return novoItem(umNovo[1] ? como(umNovo[1]) : "", aberto, eventos);
  const poe = new RegExp(`^${PEDE}${CADASTRA}\\s+(.+)$`).exec(f);
  if (poe) {
    const limpo = como(poe[1]).replace(new RegExp(`^(?:o|a|os|as)\\s+`, "i"), "").replace(new RegExp(`\\s+(?:n[oa]s?|em|aos?|às?|para\\s+[oa]s?)\\s+(?:lista|${escaparTexto(aberto.nome)})$`, "i"), "");
    // Só vira item o que tem cara de nome: começa com maiúscula. O resto é conversa para a IA.
    if (/^\p{Lu}/u.test(limpo) && (!pedida || pedida === "ia")) return novoItem(limpo, aberto, eventos);
  }
  // “Quero guardar os figurinos históricos”: vários de outra coisa é outro cadastro.
  return pedida === "ia" || new RegExp(`^${PEDE}(?:cadastr|guard|registr|organiz)\\w*\\s+(?:os|as|[mn](?:eus|inhas|ossos|ossas))\\s`).test(f) ? { tipo: "ficha_ia" } : null;
}

/** “Maria Silva como Ofélia” → um item; “Maria Silva, João Souza e Ana Lima” → uma lista. */
function novoItem(inteiro: string, { campos, jeito }: Conteudo, eventos: readonly EventoDaCasa[]): EntendidoNosConteudos {
  // “Ana Lima como Ofélia em Hamlet”: o evento sai do nome e vira ligação. Numa notícia ele faz parte do título, e a ligação vem sugerida.
  const pessoa = jeito === "retratos", sep = pessoa ? separarEvento(limparFrase(inteiro), eventos) : null, dito = sep ? inteiro.slice(0, sep.ate).trim() : inteiro;
  const evento = sep?.evento ?? (pessoa ? null : eventoCitado(inteiro, eventos)), com = evento ? { eventos: [evento] } : {};
  if (dito === "") return { tipo: "novo", titulo: "", valores: {} };
  const partes = dito.split(/\s*,\s*(?:e\s+)?|\s+e\s+/), nomes = partes.length > 1 && partes.every(p => /^\p{Lu}[\p{L}'.-]*(?:\s+(?:d[aeo]s?\s+)?\p{Lu}[\p{L}'.-]*)+(?:\s*\(.+\)|\s+como\s+.+)?$/u.test(p));
  const lidos = nomes ? lerLinhas(partes.join("\n"), campos) : /\s+como\s+|\(.+\)$/i.test(dito) && campos.some(c => c.tipo === "curto") ? lerLinhas(dito, campos) : null;
  if (lidos && lidos.length > 1) return { tipo: "lista", itens: lidos.map(i => ({ ...i, ...com })), texto: partes.join("\n") };
  return { tipo: "novo", titulo: (lidos?.[0]?.titulo ?? inicial(dito)).slice(0, 160), valores: lidos?.[0]?.valores ?? {}, ...com };
}

export const nomesDosItens = (itens: readonly { titulo: string }[]) => (itens.length > 3 ? `${itens.slice(0, 2).map(i => i.titulo).join(", ")} e mais ${itens.length - 2}` : juntarNomes(itens.map(i => i.titulo)));

"use client";

import { useEffect, useRef, useState } from "react";
import { ClipboardList, Plus } from "lucide-react";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { ExemploDoChat } from "@/components/ticketeria/PeDoChat";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { CamposDoCadastro, CartaoDoItem, FichaDoCadastro, ItemAberto, ItemNovo, ListaColada, NovoCadastro } from "@/components/ticketeria/PecasDosConteudos";
import { CONTEUDO, SUPERFICIE } from "@/components/ticketeria/EstiloDaTela";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { LojaDoSite } from "@/components/ticketeria/MelhorarTexto";
import { AJUDAR, FAZER } from "@/components/ticketeria/NaPagina";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";
import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { perguntarATela, useReescrita } from "@/components/ticketeria/useReescrita";
import { plural } from "@/lib/ticketeria/chat-de-tela";
import { entenderNosConteudos, nomesDosItens, type ContextoDosConteudos, type EntendidoNosConteudos } from "@/lib/ticketeria/chat-dos-conteudos";
import { campoNovo, itensEmOrdem, lerValor, MAX_CAMPOS, MAX_CONTEUDOS, montarCampos, ROTULO_DA_ORDEM, situacaoDoItem, type Campo, type Conteudo, type Ficha, type Imagem, type Item, type ItemLido, type Jeito, type Ordem } from "@/lib/ticketeria/conteudos";
import { gruposDaLigacao, MAX_EVENTOS_DO_ITEM, type EventoDaCasa } from "@/lib/ticketeria/eventos-dos-conteudos";
import type { AcoesDosConteudos } from "@/lib/ticketeria/conteudos-cliente";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { ROTULO_DO_JEITO } from "@/lib/ticketeria/site";

type Pergunta = { tipo: "apagar_itens"; ids: string[] } | { tipo: "apagar_conteudo"; id: string };
type Folha = { tipo: "novo_cadastro" } | { tipo: "ficha"; ficha: Ficha; nota: string | null } | { tipo: "item_novo"; inicial: ItemLido; n: number } | { tipo: "lista"; inicial: { texto: string; itens: ItemLido[] | null; eventos: string[] }; n: number };
type Ajuste = Partial<Pick<Conteudo, "nome" | "campos" | "jeito" | "ordenar" | "no_menu">>;
const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const ABA = `inline-flex min-h-9 flex-none items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-[0.8125rem] transition ${FOCO}`;
const SEM_CADASTRO = ["Quero cadastrar o elenco, com foto, papel e biografia", "Crie as notícias da casa", "Guarde os patrocinadores com logo e link"];
const SAIDAS_VAZIAS = [{ rotulo: "Cadastrar notícias", frase: "crie notícias" }, { rotulo: "Cadastrar o elenco", frase: "crie o elenco" }];

/**
 * Conteúdos da casa (Luan, 23/12/2026: “um CMS poderoso”): a pessoa diz o que quer guardar e o cadastro se monta; preenche escrevendo no próprio texto, colando uma lista ou
 * pedindo ao chat. O que está no ar aparece no site onde for chamado, com uma página para cada item. O que é novo passa por conferência; o que já existe muda na hora, com Desfazer.
 */
export function ConteudosPeloChat({ lojaId, organizationId, siteId, conteudos: iniciais, itens: itensIniciais, eventos, eventoInicial, podeEditar, erro: erroInicial, acoes }: {
  lojaId: string; organizationId: string; /** Sem site, não há onde ver. */ siteId: string | null; conteudos: Conteudo[]; /** Os itens do primeiro cadastro. */ itens: Item[] | null; /** Os eventos da casa, para ligar. */ eventos: EventoDaCasa[]; /** Veio da tela de um evento: só o que é dele. */ eventoInicial?: string | null; podeEditar: boolean; erro: string | null; acoes: AcoesDosConteudos;
}) {
  const [conteudos, setConteudos] = useState(iniciais);
  const [abertoId, setAbertoId] = useState<string | null>(iniciais[0]?.id ?? null);
  const [itens, setItens] = useState<Record<string, Item[]>>(iniciais[0] && itensIniciais ? { [iniciais[0].id]: itensIniciais } : {});
  const [itemId, setItemId] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<string | null>(eventoInicial ?? null);
  const [abrirCampo, setAbrirCampo] = useState<{ campo: string; n: number } | null>(null);
  const [folha, setFolha] = useState<Folha | null>(null);
  const [erro, setErro] = useState<string | null>(erroInicial), [erroDaFolha, setErroDaFolha] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false), [pensando, setPensando] = useState(false);
  const [pergunta, setPergunta] = useState<Pergunta | null>(null);
  const [duvida, setDuvida] = useState<Duvida | null>(null), [marca, setMarca] = useState<Marca | null>(null);
  const vez = useRef(0), vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const aberto = conteudos.find(c => c.id === abertoId) ?? null, daqui = aberto ? itens[aberto.id] : undefined;
  // O filtro de um evento vale para todos os cadastros: quem prepara a página de Hamlet passa do elenco às notícias sem escolher de novo.
  const todos = aberto && daqui ? itensEmOrdem(daqui, aberto) : [], doEvento = eventos.find(e => e.id === filtro) ?? null;
  const lista = doEvento ? todos.filter(i => i.eventos.includes(doEvento.id)) : todos, item = todos.find(i => i.id === itemId) ?? null, ligados = doEvento ? [doEvento.id] : [];
  const comGente = eventos.filter(e => e.id === filtro || todos.some(i => i.eventos.includes(e.id)));
  const paraPublicar = aberto ? lista.filter(i => situacaoDoItem(i, aberto.campos) !== "no_ar") : [];
  const reescrever = useReescrita({
    perguntar: perguntarATela(lojaId, "conteudos"), avisarDuvida: setDuvida,
    saidas: aberto ? [{ rotulo: `Adicionar ${aberto.singular}`, frase: `mais um item` }, { rotulo: "Colar uma lista", frase: "cole uma lista" }, { rotulo: "Pôr tudo no ar", frase: "publique tudo" }] : SAIDAS_VAZIAS,
  });
  const limpar = () => { setDuvida(null); setMarca(null); setPergunta(null); setErro(null); };
  const abrirFolha = (f: Folha) => { setErroDaFolha(null); setItemId(null); setFolha(f); };
  const trocarItens = (id: string, muda: (l: Item[]) => Item[]) => setItens(t => ({ ...t, [id]: muda(t[id] ?? []) }));

  /** Abre um cadastro e traz os itens dele. */
  async function abrir(c: Conteudo): Promise<Item[] | null> {
    setAbertoId(c.id); setItemId(null); setFolha(null);
    if (itens[c.id]) return itens[c.id];
    const l = await acoes.itens(c);
    if (!vivo.current) return null;
    if (!l) { setErro("Não foi possível carregar. Tente de novo."); return null; }
    setItens(t => ({ ...t, [c.id]: l }));
    return l;
  }

  // ─── O cadastro ───
  function proporFicha(ficha: Ficha, nota: string | null = null) {
    const ja = conteudos.find(c => c.nome.toLowerCase() === ficha.nome.toLowerCase());
    if (ja) { void abrir(ja); return; }
    if (conteudos.length >= MAX_CONTEUDOS) { setDuvida({ frase: "", pergunta: `A casa já tem ${MAX_CONTEUDOS} cadastros. Apague um para criar outro.`, opcoes: [] }); return; }
    abrirFolha({ tipo: "ficha", ficha, nota });
  }
  /** O pedido que os modelos prontos não alcançam: a IA diz como é o cadastro; sem ela, começa por um simples. */
  async function pedirFicha(frase: string) {
    const lido = entenderNosConteudos(frase, { conteudos: [], aberto: null, itens: [], item: null, esperando: false });
    if (lido?.tipo === "ficha") { proporFicha(lido.ficha); return; }
    setPensando(true);
    const r = await acoes.lerFicha(frase);
    if (!vivo.current) return;
    setPensando(false);
    if (avisouTeto(r, frase)) return;
    if (r.ficha) { proporFicha({ ...r.ficha, campos: montarCampos(r.ficha.campos) }, "Montei pelo que você disse. Tire ou ponha o que quiser."); return; }
    if (r.aviso) { setDuvida({ frase, pergunta: r.aviso, opcoes: [{ rotulo: "Tentar de novo", frase }] }); return; }
    if (r.nada) { setDuvida({ frase, pergunta: "Não entendi o que é para guardar. Pode ser:", opcoes: SAIDAS_VAZIAS }); return; }
    proporFicha({ nome: "Novo cadastro", singular: "item", campos: montarCampos(["Foto", "Descrição"]), jeito: "cartoes", ordenar: "recentes", no_menu: false }, "Dê um nome e diga o que cada item tem.");
  }
  async function criar(ficha: Ficha) {
    setErroDaFolha(null); setOcupado(true);
    const r = await acoes.criar(ficha, conteudos);
    setOcupado(false);
    if ("erro" in r) { setErroDaFolha(r.erro); return; }
    setConteudos(l => [...l, r]); setItens(t => ({ ...t, [r.id]: [] })); setAbertoId(r.id); setFolha(null); limpar();
    setMarca({ texto: `${r.nome} pronto para preencher` });
  }
  /** Muda na hora, com Desfazer. */
  async function ajustar(c: Conteudo, m: Ajuste, texto: string, semMarca = false): Promise<string | null> {
    if (!semMarca) limpar();
    const antes = Object.fromEntries(Object.keys(m).map(k => [k, c[k as keyof Ajuste]])) as Ajuste;
    setConteudos(l => l.map(x => (x.id === c.id ? { ...x, ...m } : x)));
    const falha = await acoes.mudar(c.id, m);
    if (falha) { setConteudos(l => l.map(x => (x.id === c.id ? { ...x, ...antes } : x))); if (!semMarca) setErro(falha); return falha; }
    if (m.campos) { const l = await acoes.itens({ ...c, ...m }); if (l) setItens(t => ({ ...t, [c.id]: l })); }
    if (!semMarca) setMarca({ texto, volta: { rotulo: "Desfazer", fazer: () => ajustar({ ...c, ...m }, antes, "", true) } });
    return null;
  }
  const mudarCampos = (c: Conteudo, campos: Campo[], oQue: string) => ajustar(c, { campos }, oQue);
  async function apagarCadastro(c: Conteudo) {
    limpar(); setOcupado(true);
    const falha = await acoes.apagar(c.id);
    setOcupado(false);
    if (falha) { setErro(falha); return; }
    const resto = conteudos.filter(x => x.id !== c.id);
    setConteudos(resto); setItemId(null); setFolha(null);
    setMarca({ texto: `${c.nome} apagado` });
    if (resto[0]) void abrir(resto[0]); else setAbertoId(null);
  }

  // ─── Os itens ───
  async function criarItens(c: Conteudo, novos: readonly ItemLido[]) {
    setErroDaFolha(null); setOcupado(true);
    const r = await acoes.criarItens(c, novos, itens[c.id] ?? []);
    setOcupado(false);
    if ("erro" in r) { setErroDaFolha(r.erro); return; }
    trocarItens(c.id, l => [...l, ...r]); setFolha(null); limpar();
    if (r.length === 1) { setAbrirCampo(null); setItemId(r[0].id); }
    const ids = r.map(i => i.id);
    setMarca({ texto: r.length === 1 ? `${r[0].titulo} em rascunho` : `${r.length} em rascunho: ${nomesDosItens(r)}`, volta: { rotulo: "Desfazer", fazer: async () => { const f = await acoes.apagarItens(ids); if (!f) { trocarItens(c.id, l => l.filter(i => !ids.includes(i.id))); setItemId(null); } return f; } } });
  }
  async function mudarItem(c: Conteudo, i: Item, m: { titulo?: string; valores?: Item["valores"] }, texto: string, semMarca = false): Promise<string | null> {
    if (!semMarca) limpar();
    const falha = await acoes.mudarItem(i.id, m);
    if (falha) return falha;
    trocarItens(c.id, l => l.map(x => (x.id === i.id ? { ...x, ...m } : x)));
    const antes = { ...(m.titulo !== undefined ? { titulo: i.titulo } : {}), ...(m.valores ? { valores: i.valores } : {}) };
    if (!semMarca) setMarca({ texto, volta: { rotulo: "Desfazer", fazer: () => mudarItem(c, i, antes, "", true) } });
    return null;
  }
  const porTitulo = async (c: Conteudo, i: Item, bruto: string) => { const titulo = bruto.replace(/\s+/g, " ").trim(); return titulo === "" ? "Escreva um título." : titulo === i.titulo ? null : mudarItem(c, i, { titulo }, "Título salvo"); };
  async function porValor(c: Conteudo, i: Item, campo: Campo, bruto: string | Imagem | null) {
    const r = lerValor(campo, bruto);
    if (!r.ok) return r.erro;
    const valores = { ...i.valores };
    if (r.valor === null) delete valores[campo.id]; else valores[campo.id] = r.valor;
    return JSON.stringify(valores) === JSON.stringify(i.valores) ? null : mudarItem(c, i, { valores }, r.valor === null ? `${campo.nome} em branco` : `Salvo em ${campo.nome}${itemId === i.id ? "" : ` de ${i.titulo}`}${i.no_ar ? ". O site muda quando você puser no ar" : ""}`);
  }
  async function publicar(c: Conteudo, ids: readonly string[], noAr: boolean, semMarca = false): Promise<string | null> {
    if (!semMarca) limpar();
    const alvo = (itens[c.id] ?? []).filter(i => ids.includes(i.id) && (noAr ? situacaoDoItem(i, c.campos) !== "no_ar" : i.no_ar));
    if (!alvo.length) { setDuvida({ frase: "", pergunta: noAr ? "Já está no ar, igual ao rascunho." : "Já está fora do ar.", opcoes: [] }); return null; }
    setOcupado(true);
    const falha = await acoes.publicar(alvo.map(i => i.id), noAr);
    setOcupado(false);
    if (falha) { if (!semMarca) setErro(falha); return falha; }
    const agora = new Date().toISOString(), quais = new Set(alvo.map(i => i.id));
    trocarItens(c.id, l => l.map(i => (!quais.has(i.id) ? i : noAr ? { ...i, no_ar: { titulo: i.titulo, valores: i.valores, eventos: i.eventos }, no_ar_em: agora } : { ...i, no_ar: null, no_ar_em: null })));
    // Desfazer só quando volta igual: a versão que estava no ar antes de uma mudança não fica guardada.
    const volta = noAr ? alvo.every(i => !i.no_ar) : alvo.every(i => situacaoDoItem(i, c.campos) === "no_ar");
    if (!semMarca) setMarca({ texto: `${nomesDosItens(alvo)} ${noAr ? "no ar" : "fora do ar"}`, ...(volta ? { volta: { rotulo: "Desfazer", fazer: () => refazer.current(c.id, [...quais], !noAr) } } : {}) });
    return null;
  }
  // O Desfazer roda depois de a tela mudar: lê os itens de agora, não os de quando a marca nasceu.
  const refazer = useRef<(conteudo: string, ids: string[], noAr: boolean) => Promise<string | null>>(async () => null);
  useEffect(() => { refazer.current = async (id, ids, noAr) => { const c = conteudos.find(x => x.id === id); return c ? publicar(c, ids, noAr, true) : null; }; });
  async function apagarItens(c: Conteudo, ids: readonly string[]) {
    const nomes = nomesDosItens((itens[c.id] ?? []).filter(i => ids.includes(i.id)));
    limpar(); setOcupado(true);
    const falha = await acoes.apagarItens(ids);
    setOcupado(false);
    if (falha) { setErro(falha); return; }
    trocarItens(c.id, l => l.filter(i => !ids.includes(i.id))); setItemId(null);
    setMarca({ texto: `${nomes} ${ids.length > 1 ? "apagados" : "apagado do cadastro"}` });
  }
  /** Liga ou desliga de um evento, na hora e com Desfazer. O site muda quando o item for ao ar, como tudo no rascunho. */
  async function ligar(c: Conteudo, ids: readonly string[], evento: string, liga: boolean) {
    limpar();
    const e = eventos.find(x => x.id === evento), alvo = (itens[c.id] ?? []).filter(i => ids.includes(i.id));
    if (!e || !alvo.length) return;
    const grupos = gruposDaLigacao(alvo, evento, liga, eventos), mudam = alvo.filter(i => grupos.some(g => g.ids.includes(i.id)));
    if (!mudam.length) {
      const cheio = liga && alvo.some(i => !i.eventos.includes(evento));
      setDuvida({ frase: "", pergunta: cheio ? `Cada um pode aparecer em até ${MAX_EVENTOS_DO_ITEM} eventos.` : `${nomesDosItens(alvo)} já ${alvo.length > 1 ? "estão" : "está"} em ${e.nome}.`, opcoes: [] });
      return;
    }
    const gravar = async (gs: { ids: string[]; eventos: string[] }[]) => {
      const falha = await acoes.mudarEventos(gs);
      // Uma parte pode ter gravado antes de falhar: a tela mostra o que ficou.
      if (falha) { const l = await acoes.itens(c); if (l && vivo.current) setItens(x => ({ ...x, [c.id]: l })); return falha; }
      trocarItens(c.id, l => l.map(i => { const g = gs.find(x => x.ids.includes(i.id)); return g ? { ...i, eventos: g.eventos } : i; }));
      return null;
    };
    setOcupado(true);
    const falha = await gravar(grupos);
    setOcupado(false);
    if (falha) { setErro(falha); return; }
    const noSite = mudam.some(i => i.no_ar) ? ". O site muda quando você puser no ar" : "";
    setMarca({ texto: `${nomesDosItens(mudam)} ${liga ? (mudam.length > 1 ? "aparecem em" : "aparece em") : mudam.length > 1 ? "saíram de" : "saiu de"} ${e.nome}${noSite}`, volta: { rotulo: "Desfazer", fazer: () => gravar(mudam.map(i => ({ ids: [i.id], eventos: i.eventos }))) } });
  }
  async function mover(c: Conteudo, i: Item, passo: -1 | 1) {
    const de = lista.findIndex(x => x.id === i.id), para = de + passo;
    if (para < 0 || para >= lista.length) return;
    const nova = [...lista]; nova.splice(para, 0, ...nova.splice(de, 1));
    const mudou = nova.map((x, ordem) => ({ ...x, ordem })).filter(x => x.ordem !== lista.find(y => y.id === x.id)?.ordem), antes = itens[c.id];
    limpar();
    trocarItens(c.id, l => l.map(x => mudou.find(y => y.id === x.id) ?? x));
    const falhas = await Promise.all(mudou.map(x => acoes.mudarItem(x.id, { ordem: x.ordem })));
    const falha = falhas.find(Boolean);
    if (falha) { setItens(t => ({ ...t, [c.id]: antes })); setErro(falha); }
  }

  // ─── O chat ───
  async function aplicar(e: EntendidoNosConteudos, frase: string, ctx: ContextoDosConteudos): Promise<void> {
    const c = ctx.aberto, achar = (id: string) => (ctx.todos ?? ctx.itens).find(i => i.id === id), dizerFalha = (f: string | null) => { if (f) setErro(f); };
    const perguntar = (p: Pergunta, texto: string, sim: string) => { setPergunta(p); setDuvida({ frase, pergunta: texto, opcoes: [{ rotulo: sim, frase: "sim" }, { rotulo: "Manter", frase: "não" }] }); };
    switch (e.tipo) {
      case "sim": {
        const p = pergunta, alvo = p?.tipo === "apagar_conteudo" ? conteudos.find(x => x.id === p.id) : aberto;
        if (!p || !alvo) return;
        return p.tipo === "apagar_conteudo" ? apagarCadastro(alvo) : apagarItens(alvo, p.ids);
      }
      case "fechar": if (!pergunta) { setFolha(null); setItemId(null); } return;
      case "duvida": setDuvida({ frase, pergunta: e.pergunta, opcoes: e.opcoes }); return;
      case "ficha": proporFicha(e.ficha); return;
      case "ficha_ia": return pedirFicha(frase);
      case "abrir": {
        const outro = conteudos.find(x => x.id === e.id);
        if (!outro) return;
        const l = await abrir(outro);
        if (!e.continuar || !l) return;
        const novo: ContextoDosConteudos = { ...ctx, aberto: outro, itens: ctx.doEvento ? l.filter(i => i.eventos.includes(ctx.doEvento!)) : l, todos: l, item: null }, dentro = entenderNosConteudos(frase, novo);
        return dentro && !(dentro.tipo === "abrir" && dentro.continuar) ? aplicar(dentro, frase, novo) : undefined;
      }
    }
    if (!c) return;
    switch (e.tipo) {
      case "item": setFolha(null); setAbrirCampo(null); setItemId(e.id); return;
      case "novo": abrirFolha({ tipo: "item_novo", inicial: { titulo: e.titulo, valores: e.valores, eventos: [...new Set([...(e.eventos ?? []), ...ligados])] }, n: ++vez.current }); return;
      case "lista": abrirFolha({ tipo: "lista", inicial: { texto: e.texto, itens: e.itens, eventos: [...new Set([...(e.itens?.[0]?.eventos ?? []), ...ligados])] }, n: ++vez.current }); return;
      case "ligar": return ligar(c, e.ids, e.evento, e.liga);
      case "filtrar": setFolha(null); setItemId(null); setFiltro(e.evento); return;
      case "titulo": { const i = achar(e.id); if (i) dizerFalha(await porTitulo(c, i, e.titulo)); return; }
      case "valor": { const i = achar(e.id), campo = c.campos.find(x => x.id === e.campo); if (i && campo) dizerFalha(await porValor(c, i, campo, e.valor)); return; }
      case "editar": setFolha(null); setItemId(e.id); setAbrirCampo({ campo: e.campo, n: ++vez.current }); return;
      case "publicar": await publicar(c, e.ids, e.no_ar); return;
      case "apagar_itens": return perguntar({ tipo: "apagar_itens", ids: e.ids }, `Apagar ${nomesDosItens((ctx.todos ?? ctx.itens).filter(i => e.ids.includes(i.id)))}? Não dá para desfazer.`, "Apagar");
      case "apagar_conteudo": { const alvo = conteudos.find(x => x.id === e.id); if (alvo) perguntar({ tipo: "apagar_conteudo", id: alvo.id }, `Apagar ${alvo.nome} com tudo o que está dentro? Some também do site, e não dá para desfazer.`, `Apagar ${alvo.nome}`); return; }
      case "campo_novo": if (c.campos.length >= MAX_CAMPOS) { setDuvida({ frase, pergunta: `Cada cadastro tem até ${MAX_CAMPOS} informações.`, opcoes: [] }); return; } await mudarCampos(c, [...c.campos, campoNovo(e.nome, c.campos.map(x => x.id), e.campo)], `${e.nome} entrou no cadastro`); return;
      case "tirar_campo": await mudarCampos(c, c.campos.filter(x => x.id !== e.campo), `${c.campos.find(x => x.id === e.campo)?.nome} saiu do cadastro e do site`); return;
      case "nome_do_campo": await mudarCampos(c, c.campos.map(x => (x.id === e.campo ? { ...x, nome: e.nome } : x)), `Agora se chama ${e.nome}`); return;
      case "ajuste": await ajustar(c, e.ajuste, dizerAjuste(c, e.ajuste)); return;
    }
  }

  const contexto = (): ContextoDosConteudos => ({ conteudos, aberto, itens: lista, todos, item, eventos, doEvento: doEvento?.id ?? null, esperando: pergunta !== null, ficha: folha?.tipo === "ficha" ? folha.ficha : null });
  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (ocupado || pensando) return { aviso: "Espere um instante." };
    const ctx = contexto();
    const e = entenderNosConteudos(frase, ctx);
    limpar();
    if (e) { await aplicar(e, frase, ctx); return {}; }
    // Apagar pela IA continua perguntando: ela só escreve a frase.
    return reescrever(frase, { nomes: [...conteudos.map(c => c.nome), ...(aberto?.campos.map(c => `campo ${c.nome}`) ?? []), ...lista.slice(0, 25).map(i => i.titulo), ...eventos.slice(0, 15).map(e => `evento ${e.nome}`)], tentar: async c => { const x = entenderNosConteudos(c, { ...ctx, esperando: false }); if (!x || x.tipo === "sim") return false; await aplicar(x, x.tipo === "ficha_ia" ? frase : c, ctx); return true; } });
  }
  function aoColar(texto: string) {
    if (!aberto || !daqui) return false;
    limpar(); abrirFolha({ tipo: "lista", inicial: { texto, itens: null, eventos: ligados }, n: ++vez.current });
    return true;
  }

  const jeitos = (["cartoes", "retratos", "lista"] as Jeito[]).map(j => ({ value: j, label: ROTULO_DO_JEITO[j].nome.toLowerCase() }));
  const umEvento = (doEvento ?? eventos[0])?.titulo;
  const dica = !aberto ? SEM_CADASTRO : item ? [`Mude o título para…`, ...(umEvento ? [`Aparece em ${umEvento}`] : []), "Ponha no ar", "Volte à lista"] : umEvento && todos.length && !todos.some(i => i.eventos.length) ? [`Ligue todos ao ${umEvento}`, `Quem está em ${umEvento}?`, "Publique tudo"] : aberto.jeito === "retratos"
    ? ["Cadastre Ana Lima como Ofélia", "Cole aqui a ficha técnica do programa", "Ordene por nome", "Publique tudo"] : [`Escreva o título de ${aberto.singular === "notícia" ? "uma notícia" : "um item"} novo`, "Cole aqui uma lista", "Acrescente o campo vídeo", "Publique tudo"];
  return (
    <LojaDoSite.Provider value={lojaId}>
      <ListPageHeader title="Conteúdos" />
      <main className={CONTEUDO}>
        {erro && <p role="alert" className="mb-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p>}
        {conteudos.length > 0 && (
          <nav aria-label="Cadastros" className="-ml-3 mb-5 flex gap-1 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {conteudos.map(c => <button key={c.id} type="button" aria-current={c.id === abertoId ? "page" : undefined} onClick={() => { limpar(); void abrir(c); }} className={`${ABA} ${c.id === abertoId ? "bg-black/[.06] text-[#282525]" : "text-black/55 hover:bg-black/[.03] hover:text-[#282525]"}`}>{c.nome}</button>)}
            {podeEditar && <button type="button" onClick={() => { limpar(); abrirFolha({ tipo: "novo_cadastro" }); }} className={`${ABA} text-black/55 hover:bg-black/[.03] hover:text-[#282525]`}><Plus size={14} aria-hidden="true" />Novo cadastro</button>}
          </nav>
        )}
        {folha?.tipo === "ficha" ? <FichaDoCadastro ficha={folha.ficha} nota={folha.nota} erro={erroDaFolha} criando={ocupado} onMudar={ficha => setFolha({ ...folha, ficha })} onCriar={() => void criar(folha.ficha)} onFechar={() => setFolha(null)} />
          : (!conteudos.length || folha?.tipo === "novo_cadastro") ? (podeEditar && !erroInicial ? <NovoCadastro jaTem={conteudos.map(c => c.nome)} primeiro={!conteudos.length} pensando={pensando} onEscolher={f => { limpar(); proporFicha(f); }} onFechar={() => setFolha(null)} /> : !erroInicial && <p className="text-[0.875rem] text-black/55">A casa ainda não cadastrou nenhum conteúdo.</p>)
            : aberto && !daqui ? <TelaCarregando />
              : aberto && folha?.tipo === "lista" ? <ListaColada key={folha.n} conteudo={aberto} eventos={eventos} inicial={folha.inicial} criando={ocupado} erro={erroDaFolha} lerTexto={t => acoes.lerTexto(t, aberto)} onCriar={l => void criarItens(aberto, l)} onFechar={() => setFolha(null)} />
                : aberto && item ? <ItemAberto key={item.id} conteudo={aberto} item={item} eventos={eventos} onLigar={(e, liga) => void ligar(aberto, [item.id], e, liga)} abrirCampo={abrirCampo} ocupado={ocupado} podeEditar={podeEditar} organizationId={organizationId} previa={siteId ? `/previa-site/${siteId}/${aberto.slug}/${item.slug}` : null}
                  onTitulo={t => porTitulo(aberto, item, t)} onValor={(campo, v) => porValor(aberto, item, campo, v)} onPublicar={noAr => void publicar(aberto, [item.id], noAr)} onApagar={() => void apagarItens(aberto, [item.id])} onFechar={() => { setItemId(null); setAbrirCampo(null); }} />
                  : aberto && (
                    <section aria-label={aberto.nome}>
                      {folha?.tipo === "item_novo" && <div className="mb-6"><ItemNovo key={folha.n} conteudo={aberto} eventos={eventos} inicial={folha.inicial} criando={ocupado} erro={erroDaFolha} onCriar={i => void criarItens(aberto, [i])} onFechar={() => setFolha(null)} /></div>}
                      {podeEditar && folha?.tipo !== "item_novo" && (
                        <div className="mb-6 flex flex-wrap items-center gap-2">
                          <button type="button" onClick={() => { limpar(); abrirFolha({ tipo: "item_novo", inicial: { titulo: "", valores: {}, eventos: ligados }, n: ++vez.current }); }} className={`${lista.length && paraPublicar.length ? AJUDAR : FAZER} inline-flex items-center gap-1.5`}><Plus size={15} aria-hidden="true" />Adicionar {aberto.singular}</button>
                          <button type="button" onClick={() => { limpar(); abrirFolha({ tipo: "lista", inicial: { texto: "", itens: null, eventos: ligados }, n: ++vez.current }); }} className={`${AJUDAR} inline-flex items-center gap-1.5`}><ClipboardList size={15} aria-hidden="true" />Vários de uma vez</button>
                          {paraPublicar.length > 0 && <button type="button" disabled={ocupado} onClick={() => void publicar(aberto, paraPublicar.map(i => i.id), true)} className={FAZER}>{ocupado ? "Pondo no ar…" : `Pôr ${paraPublicar.length} no ar`}</button>}
                        </div>
                      )}
                      {comGente.length > 0 && folha?.tipo !== "item_novo" && (
                        <div role="group" aria-label="Mostrar os de um evento" className="mb-4 flex flex-wrap gap-1.5">
                          {[{ id: null, nome: "Todos" }, ...comGente].map(e => <button key={e.id ?? "todos"} type="button" aria-pressed={(doEvento?.id ?? null) === e.id} onClick={() => { limpar(); setFiltro(e.id); }} className={`min-h-9 rounded-full border px-3 py-1 text-left text-[0.8125rem] leading-tight text-[#282525] transition [overflow-wrap:anywhere] ${(doEvento?.id ?? null) === e.id ? "border-[#7259B5]/60 bg-[#7259B5]/[.1]" : "border-black/[.12] bg-white hover:border-black/25"} ${FOCO}`}>{e.nome}</button>)}
                        </div>
                      )}
                      {lista.length > 0 ? (
                        <ul className={`grid gap-3 ${aberto.jeito === "retratos" ? "[grid-template-columns:repeat(auto-fill,minmax(min(100%,9.5rem),1fr))]" : "[grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr))]"}`}>
                          {lista.map((i, n) => <CartaoDoItem key={i.id} item={i} conteudo={aberto} eventos={eventos} primeiro={n === 0} ultimo={n === lista.length - 1} onAbrir={() => { limpar(); setFolha(null); setAbrirCampo(null); setItemId(i.id); }} onMover={podeEditar && aberto.ordenar === "manual" && !doEvento && lista.length > 1 ? p => void mover(aberto, i, p) : undefined} />)}
                        </ul>
                      ) : <p className={`px-4 py-10 text-center text-[0.875rem] text-black/55 ${SUPERFICIE}`}>{doEvento && todos.length ? <>Nada de {aberto.nome} aparece em {doEvento.nome} ainda.{podeEditar && <> Peça assim: <ExemploDoChat frase={`Ligue todos ao ${doEvento.titulo}`} /></>}</> : <>Nada em {aberto.nome} ainda.</>}</p>}
                      <div className="mt-10">
                        <FraseComLacunas travada={!podeEditar} className="text-[0.9375rem] sm:text-[1rem]" aoMudar={(k, v) => { const m = (k === "no_menu" ? { no_menu: v === "sim" } : { [k]: v }) as Ajuste; void ajustar(aberto, m, dizerAjuste(aberto, m)); }}
                          partes={[`No site, ${aberto.nome} aparece em `, { chave: "jeito", rotulo: "Como aparece", valor: aberto.jeito, opcoes: jeitos, vazio: "cartões" }, ", ", { chave: "ordenar", rotulo: "Em que ordem", valor: aberto.ordenar, opcoes: (Object.keys(ROTULO_DA_ORDEM) as Ordem[]).map(o => ({ value: o, label: ROTULO_DA_ORDEM[o] })), vazio: "ordem" }, ", e ", { chave: "no_menu", rotulo: "No menu do site", valor: aberto.no_menu ? "sim" : "nao", opcoes: [{ value: "sim", label: "entra no menu" }, { value: "nao", label: "fica fora do menu" }], vazio: "menu" }, "."]} />
                        <p className="mb-2 mt-5 text-[0.75rem] text-black/50">Além do {aberto.jeito === "retratos" ? "nome" : "título"}, cada um tem</p>
                        <CamposDoCadastro campos={aberto.campos} travado={!podeEditar} onMudar={(campos, oQue) => void mudarCampos(aberto, campos, oQue)} />
                        <p className="mt-5 max-w-[40rem] text-[0.8125rem] leading-relaxed text-black/55">{siteId ? <>Tudo o que está no ar abre em <a href={`/previa-site/${siteId}/${aberto.slug}`} target="_blank" rel="noopener noreferrer" className={`rounded underline underline-offset-2 hover:text-[#282525] ${FOCO}`}>/{aberto.slug}</a>. Para pôr numa página, peça na <a href="/ingressos/site" className={`rounded underline underline-offset-2 hover:text-[#282525] ${FOCO}`}>Loja online</a>: “mostre {aberto.nome.toLowerCase()} aqui”.</> : <>Para o público ver, a casa precisa de um site: <a href="/ingressos/site" className={`rounded underline underline-offset-2 hover:text-[#282525] ${FOCO}`}>criar na Loja online</a>.</>}</p>
                        {podeEditar && <div className="mt-4"><ConfirmarAqui rotulo={`Apagar ${aberto.nome}`} pergunta={`Apagar ${aberto.nome} com ${todos.length ? plural(todos.length, "item", "itens") : "tudo"}? Some também do site, e não dá para desfazer.`} sim="Apagar" ocupado={ocupado} onSim={() => void apagarCadastro(aberto)} className={`min-h-9 rounded text-[0.8125rem] text-black/50 underline-offset-2 transition hover:text-[#B23B3B] hover:underline ${FOCO}`} /></div>}
                      </div>
                    </section>
                  )}
      </main>
      {podeEditar && !erroInicial && <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Conteúdos", respondendo: pergunta !== null, daTela: f => { const e = entenderNosConteudos(f, contexto()); return e !== null && e.tipo !== "duvida"; } }} dica={dica} etiqueta={item?.titulo ?? doEvento?.nome ?? null} aoLimpar={() => { limpar(); if (item) setItemId(null); else setFiltro(null); }} aoColar={aoColar}
        duvida={duvida} aoFecharDuvida={() => { setDuvida(null); setPergunta(null); }} marca={marca} aoMudarMarca={setMarca} />}
    </LojaDoSite.Provider>
  );
}

function dizerAjuste(c: Conteudo, a: Ajuste): string {
  if (a.nome) return `${c.nome} agora se chama ${a.nome}`;
  if (a.jeito) return `${c.nome} aparece em ${ROTULO_DO_JEITO[a.jeito].nome.toLowerCase()}`;
  if (a.ordenar) return `${c.nome}: ${ROTULO_DA_ORDEM[a.ordenar]}`;
  return a.no_menu ? `${c.nome} entra no menu do site` : `${c.nome} saiu do menu do site`;
}

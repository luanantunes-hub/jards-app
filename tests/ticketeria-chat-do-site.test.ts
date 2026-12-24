import { test } from "node:test";
import assert from "node:assert/strict";
import { comOTexto, entenderNoSite, nomeDoBloco, trocarNosBlocos, type ContextoDoSite } from "../lib/ticketeria/chat-do-site";
import type { Bloco } from "../lib/ticketeria/site";
import { lerPedidoDeTexto, sugestaoServe } from "../lib/ticketeria/texto-do-site";

// O chat do site: frases como as pessoas escrevem, na tela do site e dentro do editor. O que o leitor não entende (null) vai para a IA.

const CAPA: Bloco = { tipo: "capa", layout: "tela_cheia", titulo: "Hamlet", subtitulo: "Com 14 atores", imagem: "", botao_rotulo: "", botao_url: "", botao2_rotulo: "", botao2_url: "", chamada: "", info: "", slides: [] };
const BLOCOS: Bloco[] = [CAPA, { tipo: "titulo", texto: "Nossa história" }, { tipo: "texto", texto: "O Teatro Central nasceu em 1987, na Rua das Flores." }, { tipo: "mapa", titulo: "", endereco: "Rua das Flores, 100" }, { tipo: "texto", texto: "Os cursos abrem em março." }, { tipo: "agenda", titulo: "Em cartaz", layout: "grade" }];
const editor: ContextoDoSite = { noEditor: true, paginas: [{ titulo: "Início", slug: "inicio" }, { titulo: "Elenco", slug: "elenco" }, { titulo: "Quem somos", slug: "quem-somos" }], atual: "inicio", blocos: BLOCOS, aberto: null, esperando: false, eventos: [{ id: "e1", titulo: "Hamlet" }], espacos: [] };
const tela: ContextoDoSite = { ...editor, noEditor: false, paginas: [], blocos: [] };
const ed = (f: string, c: Partial<ContextoDoSite> = {}) => entenderNoSite(f, { ...editor, ...c }), st = (f: string, c: Partial<ContextoDoSite> = {}) => entenderNoSite(f, { ...tela, ...c });

test("na tela do site: aparência, domínio, no ar; o que é de página abre o editor", () => {
  const casos: [string, unknown][] = [
    ["mude o tema para noite", { tipo: "tema", tema: "noite" }], ["quero o site mais escuro", { tipo: "tema", tema: "noite" }], ["tema editorial", { tipo: "tema", tema: "editorial" }], ["mude o tema", { tipo: "abrir_aparencia", qual: "tema" }],
    ["menu centralizado", { tipo: "menu", layout: "centralizado" }], ["quero o menu com o nome no meio", { tipo: "menu", layout: "centralizado" }], ["rodapé em colunas", { tipo: "rodape", layout: "colunas" }], ["coloque o instagram no rodapé", { tipo: "abrir_aparencia", qual: "rodape" }],
    ["mude a cor para vinho", { tipo: "cor", cor: "#7B1E3A" }], ["vinho", { tipo: "cor", cor: "#7B1E3A" }], ["cor #1E5BB8", { tipo: "cor", cor: "#1e5bb8" }], ["troque a cor do cabeçalho para azul marinho", { tipo: "cor", cor: "#1E3A6E" }],
    ["mude o título para Teatro Novo", { tipo: "titulo_do_site", texto: "Teatro Novo" }], ["o nome do site é outro, mude o nome do site para Casa do Jazz", { tipo: "titulo_do_site", texto: "Casa do Jazz" }],
    ["ponha o site no ar", { tipo: "no_ar", publicado: true }], ["publique", { tipo: "no_ar", publicado: true }], ["tira o site do ar", { tipo: "no_ar", publicado: false }], ["apague o site", { tipo: "apagar_site" }],
    ["conecte o domínio www.teatrocentral.com.br", { tipo: "dominio", dominio: "www.teatrocentral.com.br" }], ["quero ligar meu domínio", { tipo: "dominio", dominio: null }], ["abra o editor", { tipo: "abrir_editor" }], ["editar as páginas", { tipo: "abrir_editor" }],
    ["acrescente um mapa", { tipo: "no_editor" }], ["crie uma página de elenco", { tipo: "no_editor" }], ["suba o mapa", { tipo: "no_editor" }], ["troque Teatro Central por Teatro Novo", { tipo: "no_editor" }],
    ["faz um café", null], ["como ponho o site no ar?", null], ["não apague o site", null],
  ];
  for (const [f, e] of casos) assert.deepEqual(st(f), e, f);
  assert.equal(st("mude a cor")?.tipo, "duvida");
  assert.deepEqual(st("crie um site de festival chamado Som da Serra", { semSite: true }), { tipo: "criar_site", modelo: "festival", nome: "Som da Serra" });
  assert.deepEqual(st("site da companhia chamado Teatro do Absurdo", { semSite: true }), { tipo: "criar_site", modelo: "companhia", nome: "Teatro do Absurdo" });
});

test("no editor: acrescentar, já com o conteúdo e o lugar", () => {
  const novo = (f: string) => { const e = ed(f); assert.equal(e?.tipo, "bloco_novo", `${f}: ${JSON.stringify(e)}`); return e as Extract<typeof e, { tipo: "bloco_novo" }>; };
  assert.deepEqual(novo("acrescente um título Nossos cursos"), { tipo: "bloco_novo", tipoDeBloco: "titulo", inicial: { tipo: "titulo", texto: "Nossos cursos" }, posicao: null });
  assert.deepEqual(novo("acrescente um texto dizendo: A casa abre uma hora antes. O bar fica no térreo.").inicial, { tipo: "texto", texto: "A casa abre uma hora antes. O bar fica no térreo." });
  assert.deepEqual(novo("coloque o vídeo https://www.youtube.com/watch?v=dQw4w9WgXcQ antes do mapa"), { tipo: "bloco_novo", tipoDeBloco: "video", inicial: { tipo: "video", titulo: "", provedor: "youtube", id: "dQw4w9WgXcQ" }, posicao: 3 });
  assert.deepEqual(novo("põe um botão Comprar ingressos para https://x.com.br/i").inicial, { tipo: "botao", rotulo: "Comprar ingressos", url: "https://x.com.br/i" });
  assert.deepEqual(novo("quero um mapa da Rua Augusta, 500").inicial, { tipo: "mapa", titulo: "", endereco: "Rua Augusta, 500" });
  assert.deepEqual(novo("adicione os ingressos do Hamlet").inicial, { tipo: "ingressos", titulo: "Ingressos", evento_id: "e1" });
  assert.equal(novo("coloque perguntas frequentes no fim").tipoDeBloco, "faq");
  assert.equal(novo("nova galeria de fotos no começo").posicao, 0);
  assert.equal(novo("coloque uma foto depois do destaque").posicao, 1);
  assert.deepEqual(ed("acrescente um bloco"), { tipo: "escolher_bloco" });
  assert.equal(ed("acrescente os ingressos", { eventos: [] })?.tipo, "duvida");
});

test("no editor: mover, tirar, duplicar, mudar; com dois iguais, pergunta qual", () => {
  const casos: [string, unknown, Partial<ContextoDoSite>?][] = [
    ["suba o mapa", { tipo: "mover", de: 3, para: 2 }], ["desça o mapa", { tipo: "mover", de: 3, para: 4 }], ["leve o mapa para o fim", { tipo: "mover", de: 3, para: 5 }], ["coloque a agenda no começo", { tipo: "mover", de: 5, para: 0 }],
    ["coloque o mapa antes do título", { tipo: "mover", de: 3, para: 1 }], ["passe a agenda para depois do destaque", { tipo: "mover", de: 5, para: 1 }], ["leve o segundo texto para o começo", { tipo: "mover", de: 4, para: 0 }], ["pode subir o mapa?", { tipo: "mover", de: 3, para: 2 }],
    ["tire o mapa", { tipo: "tirar", indice: 3 }], ["apague o texto dos cursos", { tipo: "tirar", indice: 4 }], ["remove o último bloco", { tipo: "tirar", indice: 5 }], ["tire o bloco 2", { tipo: "tirar", indice: 1 }], ["duplique o destaque", { tipo: "duplicar", indice: 0 }],
    ["abra o destaque", { tipo: "abrir_bloco", indice: 0 }], ["mude o mapa", { tipo: "abrir_bloco", indice: 3 }], ["mude o título para Quem faz", { tipo: "trocar", indice: 1, bloco: { tipo: "titulo", texto: "Quem faz" } }],
    ["mude o título do destaque para Macbeth", { tipo: "trocar", indice: 0, bloco: { ...CAPA, titulo: "Macbeth" } }], ["mude a agenda para lista", { tipo: "trocar", indice: 5, bloco: { tipo: "agenda", titulo: "Em cartaz", layout: "lista" } }], ["deixe o destaque dividido", { tipo: "trocar", indice: 0, bloco: { ...CAPA, layout: "dividido" } }],
    ["troque Teatro Central por Teatro Novo", { tipo: "trocar_palavra", de: "Teatro Central", para: "Teatro Novo" }], ["encurte o texto da história", { tipo: "duvida" }], ["encurte o texto dos cursos", { tipo: "melhorar", indice: 4, jeito: "curto" }], ["deixe esse texto mais caloroso", { tipo: "melhorar", indice: 2, jeito: "caloroso" }, { aberto: 2 }],
    ["corrija o bloco 3", { tipo: "melhorar", indice: 2, jeito: "corrigir" }], ["não tire o mapa", null], ["faz um café", null], ["sim", null], ["sim", { tipo: "sim" }, { esperando: true }], ["mude o título do site para Casa Nova", { tipo: "titulo_do_site", texto: "Casa Nova" }], ["tema noite", { tipo: "tema", tema: "noite" }],
  ];
  for (const [f, e, c] of casos) { const r = ed(f, c); if (e && (e as { tipo: string }).tipo === "duvida") assert.equal(r?.tipo, "duvida", f); else assert.deepEqual(r, e, f); }
  const qual = ed("tire o texto");
  assert.ok(qual?.tipo === "duvida" && qual.opcoes.length === 2 && qual.opcoes[1].frase === "tire o bloco 5");
  assert.deepEqual(ed(qual.opcoes[1].frase), { tipo: "tirar", indice: 4 }, "a resposta pronta resolve");
  const falta = ed("tire a galeria");
  assert.ok(falta?.tipo === "duvida" && ed(falta.opcoes[0].frase)?.tipo === "bloco_novo");
});

test("no editor: as páginas; publicar e apagar", () => {
  const casos: [string, unknown][] = [
    ["crie a página Imprensa", { tipo: "pagina_nova", titulo: "Imprensa" }], ["nova página chamada Como chegar", { tipo: "pagina_nova", titulo: "Como chegar" }], ["crie a página Elenco", { tipo: "ir_pagina", slug: "elenco" }], ["vá para Quem somos", { tipo: "ir_pagina", slug: "quem-somos" }], ["abra a página do Elenco", { tipo: "ir_pagina", slug: "elenco" }],
    ["duplique a página", { tipo: "duplicar_pagina", slug: "inicio" }], ["apague a página Elenco", { tipo: "apagar_pagina", slug: "elenco" }], ["publique a página", { tipo: "publicar_pagina", slug: "inicio" }], ["publicar", { tipo: "publicar_pagina", slug: "inicio" }], ["ponha o site no ar", { tipo: "no_ar", publicado: true }],
    ["quero ver as versões", { tipo: "versoes" }], ["volte para a versão anterior", { tipo: "versoes" }], ["mostre no celular", { tipo: "previa", modo: "celular" }], ["como aparece no google", { tipo: "seo" }],
  ];
  for (const [f, e] of casos) assert.deepEqual(ed(f), e, f);
  assert.equal(ed("apague a página")?.tipo, "duvida", "o início não sai");
});

test("trocar uma palavra mexe só no que se lê; endereços de link e imagem ficam", () => {
  const r = trocarNosBlocos([{ tipo: "texto", texto: "O teatro central e o Teatro Central." }, { tipo: "botao", rotulo: "Central", url: "https://central.com" }, { tipo: "faq", titulo: "", itens: [{ pergunta: "Onde fica o Teatro Central?", resposta: "Centralizado" }] }], "Teatro Central", "Teatro Novo");
  assert.equal(r.vezes, 3);
  assert.deepEqual(r.blocos[1], { tipo: "botao", rotulo: "Central", url: "https://central.com" });
  assert.equal(comOTexto(BLOCOS[3], "Como chegar")?.tipo, "mapa");
  assert.equal(comOTexto({ tipo: "contato", email: "", telefone: "", endereco: "" }, "x"), null);
  assert.equal(nomeDoBloco(BLOCOS[1]), "Título: Nossa história");
});

test("a sugestão da IA: não passa número nem endereço que não estava no texto", () => {
  const t = "A casa abre às 19h e tem 300 lugares, desde 1987.";
  assert.ok(sugestaoServe(t, "Desde 1987, a casa abre às 19h, com 300 lugares.", 5000));
  assert.ok(!sugestaoServe(t, "Há mais de 35 anos, a casa abre às 19h.", 5000));
  assert.ok(!sugestaoServe(t, "Veja em https://x.com", 5000));
  assert.ok(!sugestaoServe(t, "A casa abre às 19h.", 10) && !sugestaoServe(t, "  ", 5000));
  assert.deepEqual(lerPedidoDeTexto({ texto: ` ${t} `, jeito: "curto", max: 300 }), { texto: t, jeito: "curto", max: 300 });
  for (const ruim of [null, { texto: t, jeito: "poema" }, { texto: "curto", jeito: "curto" }, { texto: "x".repeat(5001), jeito: "curto" }]) assert.equal(lerPedidoDeTexto(ruim), null);
});

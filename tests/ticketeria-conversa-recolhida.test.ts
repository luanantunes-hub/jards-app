import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { CAMPO_DO_CHAT, abrirConversa, conversaAberta, escreverNoChat, focarChat, ouvirConversa, ouvirFrase, recolherConversa } from "@/lib/ticketeria/conversa-aberta";

// A conversa recolhida num botão pequeno, em todas as telas da Ticketeria (Luan, 24/12/2026).

const COMP = "components/ticketeria/", PAG = "app/(dashboard)/ingressos/";
const ler = (f: string) => readFileSync(f, "utf8");
const arquivos = () => [...readdirSync(COMP).filter(f => f.endsWith(".tsx")).map(f => COMP + f), ...(readdirSync(PAG, { recursive: true }) as string[]).filter(f => f.endsWith(".tsx")).map(f => PAG + f)];

let focos = 0, campoAVista = false;
beforeEach(() => {
  recolherConversa(); focos = 0; campoAVista = false;
  // O campo fica montado e escondido enquanto a conversa está recolhida.
  const campo = { getClientRects: () => (campoAVista || conversaAberta() ? [{}] : []), focus: () => { focos++; } };
  Object.assign(globalThis, { document: { getElementById: (id: string) => (id === CAMPO_DO_CHAT ? campo : null) }, requestAnimationFrame: (f: () => void) => { f(); return 0; } });
});

test("um botão da tela abre a conversa recolhida e leva o foco ao campo", () => {
  let avisos = 0;
  const parar = ouvirConversa(() => { avisos++; });
  focarChat();
  assert.equal(conversaAberta(), true);
  assert.equal(focos, 1);
  assert.equal(avisos, 1);
  abrirConversa();
  assert.equal(avisos, 1, "abrir de novo não redesenha a tela");
  parar();
});

test("com um cartão que já mostra o campo, só o foco: ao fechar o cartão a conversa volta a ficar recolhida", () => {
  campoAVista = true;
  focarChat();
  assert.equal(conversaAberta(), false);
  assert.equal(focos, 1);
});

test("o exemplo tocado chega escrito ao campo", () => {
  const frases: string[] = [];
  const parar = ouvirFrase(f => frases.push(f));
  escreverNoChat("Guarde que a casa fecha às segundas");
  parar();
  escreverNoChat("depois de sair da tela");
  assert.deepEqual(frases, ["Guarde que a casa fecha às segundas"]);
  assert.equal(conversaAberta(), true);
});

test("nenhuma tela põe o campo do chat no pé por conta própria", () => {
  const comCampo = arquivos().filter(f => /<AssistentePequeno\b/.test(ler(f))).sort();
  assert.deepEqual(comCampo, [PAG + "eventos/page.tsx", PAG + "vender/page.tsx", COMP + "ChatDaTela.tsx", COMP + "ChatDoEvento.tsx"].sort());
  for (const f of comCampo.filter(f => !f.endsWith("ChatDoEvento.tsx"))) assert.match(ler(f), /<PeDoChat\b/, f);
  for (const f of arquivos().filter(f => !/\/(PeDoChat|ChatDoEvento)\.tsx$/.test(f))) assert.doesNotMatch(ler(f), /sticky bottom-0[^"]*bg-white/, f);
});

test("o foco no campo passa por conversa-aberta: direto, ele não abriria a conversa", () => {
  for (const f of arquivos().filter(f => !/ChatDoEvento\.tsx$|eventos\/\[id\]\/page\.tsx$/.test(f))) assert.doesNotMatch(ler(f), /getElementById\("assistente-programacao"\)/, f);
});

test("nenhum texto manda escrever num chat que não está à vista", () => {
  // No rascunho do evento o campo está sempre aberto.
  for (const f of arquivos().filter(f => !f.endsWith("RascunhoDoEvento.tsx"))) assert.doesNotMatch(ler(f), /(?:[Ee]screva|[Dd]iga|[Pp]eça) (?:no|ao) chat/, f);
});

test("recolhida, a tela ainda mostra o que mudou, o recorte com o × e o limite de tokens", () => {
  const pe = ler(COMP + "PeDoChat.tsx");
  assert.match(pe, /!visivel && temCartao/);
  assert.match(pe, /Boolean\(recado \|\| marca \|\| etiqueta\)/);
  assert.match(pe, /<div className="pointer-events-auto">\{teto\}/);
  assert.match(ler(COMP + "AssistenteDaProgramacao.tsx"), /!visivel && ouvindo\) parar\(\)/, "o microfone não fica ligado escondido");
});

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { CAMPO_DO_CHAT, abrirConversa, conversaAberta, escreverNoChat, focarChat, ouvirConversa, ouvirFrase, recolherConversa, voltarAoLugar } from "@/lib/ticketeria/conversa-aberta";

// A conversa sem botão próprio, em todas as telas da Ticketeria (Luan, 24/12/2026: “tire o botão pedir”). Quem a abre é um botão do assunto.

const COMP = "components/ticketeria/", PAG = "app/(dashboard)/ingressos/";
const ler = (f: string) => readFileSync(f, "utf8");
const arquivos = () => [...readdirSync(COMP).filter(f => f.endsWith(".tsx")).map(f => COMP + f), ...(readdirSync(PAG, { recursive: true }) as string[]).filter(f => f.endsWith(".tsx")).map(f => PAG + f)];

let focos = 0, campoAVista = false;
beforeEach(() => {
  recolherConversa(); focos = 0; campoAVista = false;
  // O campo fica montado e escondido enquanto a conversa está recolhida.
  const campo = { getClientRects: () => (campoAVista || conversaAberta() ? [{}] : []), focus: () => { focos++; } };
  Object.assign(globalThis, { HTMLElement: class {}, document: { activeElement: null, getElementById: (id: string) => (id === CAMPO_DO_CHAT ? campo : null) }, requestAnimationFrame: (f: () => void) => { f(); return 0; } });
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

test("ao recolher, o foco volta ao botão que abriu a conversa, se ele ainda existe", () => {
  let voltas = 0;
  const botao = Object.assign(new (globalThis.HTMLElement as unknown as new () => HTMLElement)(), { isConnected: true, focus: () => { voltas++; } });
  Object.assign(document, { activeElement: botao });
  focarChat();
  recolherConversa(); voltarAoLugar();
  assert.equal(voltas, 1);
  voltarAoLugar();
  assert.equal(voltas, 1, "só uma vez");
  focarChat(); Object.assign(botao, { isConnected: false }); voltarAoLugar();
  assert.equal(voltas, 1, "o botão saiu da tela");
});

test("nenhuma tela tem o botão “Pedir” solto no pé", () => {
  for (const f of arquivos()) assert.doesNotMatch(ler(f), /abrir-conversa|BOTAO_DO_CHAT/, f);
});

test("o que só a conversa fazia tem lugar para tocar: buscar uma compra, trazer de volta o que saiu, pôr um dado", () => {
  assert.match(ler(COMP + "VendasView.tsx"), /role="search"/);
  assert.match(ler(COMP + "PedidosPeloChat.tsx"), /onBuscar=/);
  const montavel = ler(COMP + "TelaMontavel.tsx");
  assert.match(montavel, /tiradas\.map/);
  assert.match(montavel, /Número ou gráfico/);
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

test("em Eventos a barra fica sempre aberta, sem botão de recolher", () => {
  assert.match(ler(PAG + "eventos/page.tsx"), /<PeDoChat sangra preso acoes=/);
  const pe = ler(COMP + "PeDoChat.tsx");
  assert.match(pe, /campo !== null && \(aberta \|\| preso/);
  assert.match(pe, /\{!preso && <button type="button" onClick=\{recolher\}/);
  assert.match(pe, /visivel && !preso && e\.key === "Escape"/);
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

test("o botão do cartaz diz o que faz: Luan não soube o que era “Ler um cartaz” (24/12/2026)", () => {
  const eventos = ler(PAG + "eventos/page.tsx");
  assert.match(eventos, /rotulo: "Criar pelo cartaz"/);
  for (const f of arquivos()) assert.doesNotMatch(ler(f), /Ler um cartaz/, f);
});

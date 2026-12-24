"use client";

import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { ehNao, ehSim, type OpcaoDoChat } from "@/lib/ticketeria/chat-de-tela";
import { entenderNoApp, entenderNoMenu, type PedidoDoApp } from "@/lib/ticketeria/chat-do-app";
import { enderecoDaTela, montarMenu, novoId, type MeuEspaco, type ParteDoEspaco } from "@/lib/ticketeria/meu-espaco";
import { arrumarOMenu, carregarEspaco, espacoAgora, guardarParte, pedirTela } from "@/lib/ticketeria/meu-espaco-guardado";
import { perguntarATela } from "@/lib/ticketeria/perguntar-a-tela";

// Faz o que o chat atende em qualquer página da Ticketeria (lib/ticketeria/chat-do-app.ts) e guarda a resposta, que aparece em cima do campo de qualquer chat
// (components/ticketeria/RespostaDoApp.tsx) e acompanha a pessoa quando o pedido a leva a outra página.

export type Recado = {
  texto: string; /** A página em que ele aparece. */ em: string; opcoes?: OpcaoDoChat[]; volta?: () => Promise<boolean>; /** O que só se faz com o sim da pessoa. */ sim?: { rotulo: string; fazer: () => Promise<void> };
};
let recado: Recado | null = null, navegar: ((href: string) => void) | null = null;
const ouvintes = new Set<() => void>();
export const recadoAgora = () => recado;
export const ouvirRecado = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const mudarRecado = (r: Recado | null) => { if (r !== recado) { recado = r; ouvintes.forEach(f => f()); } };
export const ligarNavegacao = (f: (href: string) => void) => { navegar = f; return () => { if (navegar === f) navegar = null; }; };
const aqui = () => window.location.pathname;
const NAO_GUARDOU = "Não deu para guardar. Tente de novo.";

/** Troca uma parte do espaço e diz o que mudou, com “Desfazer”. */
export async function trocarNoEspaco<Q extends ParteDoEspaco>(qual: Q, valor: MeuEspaco[Q], texto: string, em = aqui()): Promise<boolean> {
  const antes = espacoAgora().espaco[qual];
  mudarRecado({ texto, em, volta: () => guardarParte(qual, antes) });
  const ok = await guardarParte(qual, valor);
  if (!ok) mudarRecado({ texto: NAO_GUARDOU, em: aqui() });
  return ok;
}

/** Apaga uma tela criada; quem está nela vai para o Início. */
export async function apagarTela(id: string, nome: string): Promise<void> {
  const nela = aqui() === enderecoDaTela(id), telas = espacoAgora().espaco.telas;
  if (nela) navegar?.("/ingressos");
  await trocarNoEspaco("telas", telas.filter(t => t.id !== id), `A tela ${nome} foi apagada`, nela ? "/ingressos" : aqui());
}

async function aplicar(p: PedidoDoApp, frase: string, daIA: boolean): Promise<boolean> {
  const { espaco, lojaId } = espacoAgora(), em = aqui();
  switch (p.tipo) {
    case "duvida": mudarRecado({ texto: p.pergunta, em, opcoes: p.opcoes }); return true;
    case "menu": await trocarNoEspaco("menu", p.menu, p.texto); return true;
    case "arrumar_menu": arrumarOMenu(true); mudarRecado({ texto: "O menu está aberto para arrumar: arraste, tire e ponha páginas", em }); return true;
    case "criar_tela": pedirTela(p.pedido); navegar?.("/ingressos/minhas/nova"); return true;
    case "abrir": navegar?.(p.href); return true;
    case "renomear_tela": await trocarNoEspaco("telas", espaco.telas.map(t => (t.id === p.id ? { ...t, nome: p.nome } : t)), `A tela agora se chama ${p.nome}`); return true;
    case "apagar_tela": mudarRecado({ texto: `Apagar a tela ${p.nome}? As vendas e os outros dados continuam onde estão.`, em, sim: { rotulo: "Apagar a tela", fazer: () => apagarTela(p.id, p.nome) } }); return true;
    case "ver_memoria": navegar?.("/ingressos/memoria"); return true;
    case "lembrar": await trocarNoEspaco("memoria", [{ id: novoId(), texto: p.texto, em: new Date().toISOString() }, ...espaco.memoria], `Guardado: “${p.texto}”`); return true;
    case "esquecer": {
      const ids = new Set(p.quais.map(l => l.id)), ficam = espaco.memoria.filter(l => !ids.has(l.id));
      if (p.quais.length === 1) await trocarNoEspaco("memoria", ficam, `Esquecido: “${p.quais[0].texto}”`);
      else mudarRecado({ texto: `Esquecer as ${p.quais.length} lembranças?`, em, sim: { rotulo: "Esquecer tudo", fazer: async () => { await trocarNoEspaco("memoria", ficam, "A memória está vazia"); } } });
      return true;
    }
    case "menu_ia": {
      if (daIA || !lojaId) return false;
      const { dentro, fora } = montarMenu(espaco);
      const r = await perguntarATela(lojaId, "menu")(frase, [...dentro.map(i => i.rotulo), ...fora.map(i => `${i.rotulo} (fora do menu)`)], null);
      if (avisouTeto(r, frase)) return true;
      const lido = r.comando ? entenderNoMenu(r.comando, espaco) : null;
      if (lido && lido.tipo !== "menu_ia") return aplicar(lido, frase, true);
      const falta = r.nao_da ? `Não dá para “${r.nao_da}” no menu.` : r.aviso ?? "Não entendi o que mudar no menu.";
      mudarRecado({ texto: falta, em, opcoes: [{ rotulo: "Arrumar o menu", frase: "arrumar o menu" }, { rotulo: "Voltar o menu ao original", frase: "volte o menu ao original" }] });
      return true;
    }
  }
}

/** Atende a frase, se ela vale em qualquer página; false = é com a tela aberta. `daIA`: a frase veio reescrita, e o “sim” dela não vale. */
export async function tentarNoApp(frase: string, daIA = false): Promise<boolean> {
  const { orgId } = espacoAgora();
  if (!orgId) return false;
  const pendente = recado?.sim && recado.em === aqui() ? recado.sim : null;
  if (pendente && !daIA) {
    if (ehSim(frase)) { mudarRecado(null); await pendente.fazer(); return true; }
    if (ehNao(frase)) { mudarRecado(null); return true; }
  }
  mudarRecado(null);
  if (!espacoAgora().carregado) await carregarEspaco(orgId);
  if (espacoAgora().falhou) return false;
  const p = entenderNoApp(frase, { espaco: espacoAgora().espaco, caminho: aqui() });
  return p ? aplicar(p, frase, daIA) : false;
}

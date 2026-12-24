"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { CATALOGO, type Periodo, type Receita } from "@/lib/ticketeria/paineis";

// As visualizações do Início da Ticketeria: as prontas do catálogo e as que a pessoa criou perguntando. Ficam no banco, de cada pessoa
// em cada loja (/api/ticketeria/lojas/{id}/visualizacoes), e dois lugares leem a mesma lista: o Início (components/ticketeria/PaineisView.tsx)
// e o menu lateral (components/ticketeria/VisualizacoesDoMenu.tsx). Arquivar só tira da lista; o grupo "Arquivadas" devolve.
// A lembrança das perguntas já feitas (pergunta → visualização, para não perguntar à IA de novo) é só um atalho e fica neste navegador.

export type Criada = { id: string; titulo: string; receita: Receita; arquivada: boolean };
export type Lembrado = { id?: string; receita?: Receita; periodo?: Periodo; evento?: string | null };
type Estado = { /** A lista do menu da última vez, até o banco responder. */ copia: NoMenu[] | null; orgId: string | null; lojaId: string | null; carregado: boolean; /** Não deu para ler do banco. */ falhou: boolean; criadas: Criada[]; prontasArquivadas: string[] };

/** A identidade de uma visualização no endereço (`/ingressos?v=…`): o id do catálogo, ou `seu:` e o id da criada. */
export const idDoSeu = (id: string) => `seu:${id}`;
export const PRONTAS = CATALOGO.filter(c => !c.precisaEvento).map(c => ({ id: c.id, titulo: c.receita.titulo }));

const INICIAL: Estado = { copia: null, orgId: null, lojaId: null, carregado: false, falhou: false, criadas: [], prontasArquivadas: [] };
let estado = INICIAL;
let carregando: Promise<void> | null = null;
let pessoa = "";
const ouvintes = new Set<() => void>();
const definir = (parcial: Partial<Estado>) => {
  estado = { ...estado, ...parcial };
  // Só guarda o que veio do banco (com a loja lida); sem rede, a cópia antiga fica.
  if (estado.carregado && estado.lojaId && !estado.falhou && estado.orgId && pessoa) { try { localStorage.setItem(chaveDoMenu(estado.orgId, pessoa), JSON.stringify(visualizacoesAtivas(estado).map(({ id, titulo }) => ({ id, titulo })))); } catch { /* sem armazenamento */ } }
  ouvintes.forEach(f => f());
};
const ouvir = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
// Uma cópia só da lista do menu (nome e id, sem as receitas), por pessoa: o menu abre já como ela o deixou, sem mostrar as prontas e trocar depois. O banco é quem vale.
export type NoMenu = { id: string; titulo: string };
const chaveDoMenu = (orgId: string, pessoa: string) => `ticketeria-visualizacoes:${orgId}:${pessoa}`;
export function lerCopiaDoMenu(bruto: string | null): NoMenu[] | null {
  try { const l: unknown = JSON.parse(bruto ?? "null"); return Array.isArray(l) ? l.filter((x): x is NoMenu => typeof x?.id === "string" && typeof x?.titulo === "string") : null; } catch { return null; }
}
const url = () => `/api/ticketeria/lojas/${estado.lojaId}/visualizacoes`;

function carregar(orgId: string): Promise<void> {
  if (estado.orgId === orgId && (estado.carregado || carregando)) return carregando ?? Promise.resolve();
  definir({ ...INICIAL, orgId });
  const atual = (async () => {
    try {
      const supabase = createClient();
      const { data: sessao } = await supabase.auth.getSession();
      if (estado.orgId !== orgId) return;
      pessoa = sessao.session?.user.id ?? "";
      try { definir({ copia: lerCopiaDoMenu(localStorage.getItem(chaveDoMenu(orgId, pessoa))) }); } catch { /* sem armazenamento: o menu espera o banco */ }
      const { data: loja } = await clienteDaTicketeria(supabase).from("ticketeria_lojas").select("id").eq("organization_id", orgId).maybeSingle();
      if (!loja?.id || estado.orgId !== orgId) return;
      definir({ lojaId: loja.id });
      const r = await fetch(url(), { cache: "no-store" });
      const j = r.ok ? ((await r.json()) as { criadas?: Criada[]; prontas_arquivadas?: string[] }) : null;
      if (estado.orgId !== orgId) return;
      definir({ carregado: true, falhou: !j, criadas: j?.criadas ?? [], prontasArquivadas: j?.prontas_arquivadas ?? [] });
    } catch { /* sem rede: a lista fica só com as prontas */ } finally {
      // Deu certo ou não, a lista está decidida (sem rede, só as prontas): o Início não fica esperando para sempre.
      if (estado.orgId === orgId) { carregando = null; if (!estado.carregado) definir({ carregado: true, falhou: true }); }
    }
  })();
  carregando = atual;
  return atual;
}

/** A lista de visualizações da organização aberta (carrega uma vez e é a mesma para o menu e o Início). */
export function useVisualizacoes(orgId: string | null) {
  const v = useSyncExternalStore(ouvir, () => estado, () => INICIAL);
  useEffect(() => { if (orgId) void carregar(orgId); }, [orgId]);
  return v;
}

/** Guarda uma visualização criada (ou acha a mesma já guardada) e devolve a identidade dela no endereço; null se não deu. */
export async function guardarVisualizacao(receita: Receita): Promise<string | null> {
  if (!estado.lojaId && carregando) await carregando;
  if (!estado.lojaId) return null;
  try {
    const r = await fetch(url(), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ receita }) });
    const j = (await r.json()) as { visualizacao?: Criada };
    if (!r.ok || !j.visualizacao) return null;
    const c = j.visualizacao;
    definir({ criadas: [c, ...estado.criadas.filter(x => x.id !== c.id)] });
    return idDoSeu(c.id);
  } catch { return null; }
}

/** O mesmo, de uma tela que pode ainda não ter lido a lista (levar um gráfico de Pedidos ou de Marketing para o Início). */
export async function guardarVisualizacaoEm(orgId: string, receita: Receita): Promise<string | null> {
  await carregar(orgId);
  return guardarVisualizacao(receita);
}

/** Troca a receita de uma criada (blocos arrastados, tirados ou ajustados pelo chat): na hora na tela; volta atrás se o banco recusar. */
export async function atualizarVisualizacao(vid: string, receita: Receita): Promise<boolean> {
  if (!estado.lojaId || !vid.startsWith("seu:")) return false;
  const id = vid.slice(4);
  const antes = estado.criadas;
  definir({ criadas: estado.criadas.map(c => (c.id === id ? { ...c, receita, titulo: receita.titulo } : c)) });
  try {
    const r = await fetch(url(), { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, receita }) });
    if (!r.ok) { definir({ criadas: antes }); return false; }
    return true;
  } catch { definir({ criadas: antes }); return false; }
}

/** Arquiva ou desarquiva (na hora na tela; volta atrás se o banco recusar). */
export async function arquivarVisualizacao(vid: string, arquivada: boolean) {
  if (!estado.lojaId) return;
  const antes = { criadas: estado.criadas, prontasArquivadas: estado.prontasArquivadas };
  const criadaId = vid.startsWith("seu:") ? vid.slice(4) : null;
  if (criadaId) definir({ criadas: estado.criadas.map(c => (c.id === criadaId ? { ...c, arquivada } : c)) });
  else definir({ prontasArquivadas: arquivada ? [...estado.prontasArquivadas.filter(p => p !== vid), vid] : estado.prontasArquivadas.filter(p => p !== vid) });
  try {
    const r = await fetch(url(), { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(criadaId ? { id: criadaId, arquivada } : { pronta: vid, arquivada }) });
    if (!r.ok) definir(antes);
  } catch { definir(antes); }
}

export const estaArquivada = (v: Estado, vid: string) =>
  vid.startsWith("seu:") ? Boolean(v.criadas.find(c => idDoSeu(c.id) === vid)?.arquivada) : v.prontasArquivadas.includes(vid);

/** O que o menu mostra: antes do banco, a cópia deste navegador (ou nada, na primeira vez); depois, a lista de verdade. */
export const visualizacoesDoMenu = (v: Estado): NoMenu[] => (v.carregado ? visualizacoesAtivas(v) : v.copia ?? []);

/** Uma visualização da lista: a pronta só com o id; a criada leva a receita. */
export type Visualizacao = { id: string; titulo: string; receita?: Receita };
/** As visualizações que não estão arquivadas, na ordem do menu e do Início: as criadas (mais novas em cima) e depois as prontas. */
export function visualizacoesAtivas(v: Estado): Visualizacao[] {
  return [...v.criadas.map(c => ({ id: idDoSeu(c.id), titulo: c.titulo, receita: c.receita })), ...PRONTAS].filter(i => !estaArquivada(v, i.id));
}

const chaveDaLembranca = (orgId: string) => `ticketeria-perguntas:${orgId}`;
export function lembrado(orgId: string, pergunta: string): Lembrado | undefined {
  try { return (JSON.parse(localStorage.getItem(chaveDaLembranca(orgId)) ?? "{}") as Record<string, Lembrado>)[pergunta]; } catch { return undefined; }
}
export function lembrar(orgId: string, pergunta: string, m: Lembrado) {
  try {
    const todas = JSON.parse(localStorage.getItem(chaveDaLembranca(orgId)) ?? "{}") as Record<string, Lembrado>;
    const chaves = Object.keys(todas);
    // Guarda as 200 mais recentes: é só um atalho.
    if (chaves.length >= 200) delete todas[chaves[0]];
    localStorage.setItem(chaveDaLembranca(orgId), JSON.stringify({ ...todas, [pergunta]: m }));
  } catch { /* sem armazenamento: pergunta de novo */ }
}

/** As perguntas lembradas neste navegador, da mais nova para a mais antiga. */
export function perguntasLembradas(orgId: string): string[] {
  try { return Object.keys(JSON.parse(localStorage.getItem(chaveDaLembranca(orgId)) ?? "{}") as Record<string, Lembrado>).reverse(); } catch { return []; }
}
/** Esquece uma pergunta, ou todas (null). Os painéis que elas criaram ficam. */
export function esquecerPerguntas(orgId: string, qual: string | null) {
  try {
    if (qual === null) return localStorage.removeItem(chaveDaLembranca(orgId));
    const todas = JSON.parse(localStorage.getItem(chaveDaLembranca(orgId)) ?? "{}") as Record<string, Lembrado>;
    delete todas[qual];
    localStorage.setItem(chaveDaLembranca(orgId), JSON.stringify(todas));
  } catch { /* sem armazenamento, não há o que esquecer */ }
}

/** O id, na página, do painel de uma visualização no Início. */
export const idDoPainel = (vid: string) => `painel-${vid}`;

/** Rola a página até o painel de uma visualização no Início (sem animação para quem pediu menos movimento). Devolve se achou. */
export function irAoPainel(vid: string, suave = true): boolean {
  const alvo = document.getElementById(idDoPainel(vid));
  if (!alvo) return false;
  const calmo = !suave || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  alvo.scrollIntoView({ behavior: calmo ? "auto" : "smooth", block: "start" });
  return true;
}

// A lista de visualizações aberta ou recolhida sob "Início" no menu (lembrada neste navegador; começa aberta).
const CHAVE_DO_MENU = "ticketeria-menu-visualizacoes";
const ouvintesDoMenu = new Set<() => void>();
export function useListaAberta() {
  const aberta = useSyncExternalStore(
    f => { ouvintesDoMenu.add(f); return () => { ouvintesDoMenu.delete(f); }; },
    () => { try { return localStorage.getItem(CHAVE_DO_MENU) !== "fechada"; } catch { return true; } },
    () => true,
  );
  const alternar = () => {
    try { localStorage.setItem(CHAVE_DO_MENU, aberta ? "fechada" : "aberta"); } catch { /* sem armazenamento: só nesta visita não lembra */ }
    ouvintesDoMenu.forEach(f => f());
  };
  return [aberta, alternar] as const;
}

"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { VAZIO, lerMenu, lerTelas, lerParte, type MeuEspaco, type ParteDoEspaco } from "@/lib/ticketeria/meu-espaco";

// O menu, as telas criadas e a memória da pessoa (lib/ticketeria/meu-espaco.ts), numa lista só para o menu lateral, o chat e as páginas. O banco é quem vale; uma cópia
// do menu e das telas neste navegador faz o menu abrir já arrumado, sem piscar. A memória não tem cópia aqui.

type Estado = {
  orgId: string | null; lojaId: string | null; pessoa: string; /** Já se sabe o que o banco guarda. */ carregado: boolean; /** Não deu para ler: nada se grava por cima. */ falhou: boolean;
  espaco: MeuEspaco; /** As telas do Jards que a pessoa arrumou. */ arrumadas: string[];
  /** O menu está aberto para arrumar. */ arrumando: boolean; /** O pedido de uma tela nova, até a página dela o ler. */ pedidoDeTela: { texto: string; n: number } | null;
};
const INICIAL: Estado = { orgId: null, lojaId: null, pessoa: "", carregado: false, falhou: false, espaco: VAZIO, arrumadas: [], arrumando: false, pedidoDeTela: null };
let estado = INICIAL;
let carregando: Promise<void> | null = null;
let fila: Promise<unknown> = Promise.resolve();
const ouvintes = new Set<() => void>();
const definir = (parcial: Partial<Estado>) => { estado = { ...estado, ...parcial }; ouvintes.forEach(f => f()); };
const ouvir = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
export const espacoAgora = () => estado;

const chave = () => `ticketeria-espaco:${estado.orgId}:${estado.pessoa}`;
function copiar() { try { localStorage.setItem(chave(), JSON.stringify({ menu: estado.espaco.menu, telas: estado.espaco.telas })); } catch { /* sem armazenamento: o menu espera o banco */ } }
function lerCopia(): MeuEspaco {
  try { const c = JSON.parse(localStorage.getItem(chave()) ?? "{}") as Partial<MeuEspaco>, telas = lerTelas(c.telas); return { ...VAZIO, telas, menu: lerMenu(c.menu, telas) }; } catch { return VAZIO; }
}

export function carregarEspaco(orgId: string): Promise<void> {
  if (estado.orgId === orgId && (estado.carregado || carregando)) return carregando ?? Promise.resolve();
  definir({ ...INICIAL, orgId });
  const daVez = () => estado.orgId === orgId;
  const atual = (async () => {
    try {
      const supabase = createClient();
      const { data: sessao } = await supabase.auth.getSession();
      if (!daVez()) return;
      definir({ pessoa: sessao.session?.user.id ?? "" });
      definir({ espaco: lerCopia() });
      const { data: loja } = await clienteDaTicketeria(supabase).from("ticketeria_lojas").select("id").eq("organization_id", orgId).maybeSingle();
      if (!daVez()) return;
      if (!loja?.id) return definir({ carregado: true, falhou: true });
      definir({ lojaId: loja.id });
      const r = await fetch(`/api/ticketeria/lojas/${loja.id}/meu-espaco`, { cache: "no-store" });
      const j = r.ok ? ((await r.json()) as MeuEspaco & { arrumadas?: string[] }) : null;
      if (!daVez()) return;
      if (!j) return definir({ carregado: true, falhou: true, ...(r.status === 403 ? { espaco: VAZIO } : {}) });
      const telas = lerTelas(j.telas);
      definir({ carregado: true, espaco: { telas, menu: lerMenu(j.menu, telas), memoria: lerParte.memoria(j.memoria) }, arrumadas: j.arrumadas ?? [] });
      copiar();
    } catch { if (daVez()) definir({ carregado: true, falhou: true }); } finally { if (daVez()) carregando = null; }
  })();
  carregando = atual;
  return atual;
}

/** O espaço da pessoa na organização aberta: um só para o menu, o chat e as páginas. */
export function useMeuEspaco(orgId: string | null) {
  const e = useSyncExternalStore(ouvir, () => estado, () => INICIAL);
  useEffect(() => { if (orgId) void carregarEspaco(orgId); }, [orgId]);
  return e;
}

/** Troca uma parte: na hora na tela; volta atrás se o banco recusar. */
export async function guardarParte<Q extends ParteDoEspaco>(qual: Q, valor: MeuEspaco[Q]): Promise<boolean> {
  const { lojaId, orgId, falhou } = estado;
  if (!lojaId || falhou) return false;
  const antes = estado.espaco[qual];
  definir({ espaco: { ...estado.espaco, [qual]: valor } });
  const vez = fila.then(async () => {
    try {
      const r = await fetch(`/api/ticketeria/lojas/${lojaId}/meu-espaco`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ qual, valor }) });
      return r.ok && !((await r.json()) as { indisponivel?: boolean }).indisponivel;
    } catch { return false; }
  });
  fila = vez;
  const ok = await vez;
  if (estado.orgId !== orgId) return ok;
  if (!ok && estado.espaco[qual] === valor) definir({ espaco: { ...estado.espaco, [qual]: antes } });
  copiar();
  return ok;
}

export const arrumarOMenu = (arrumando: boolean) => definir({ arrumando });
let pedidos = 0;
export const pedirTela = (texto: string) => definir({ pedidoDeTela: { texto, n: ++pedidos } });
export const pedidoLido = () => { if (estado.pedidoDeTela) definir({ pedidoDeTela: null }); };
/** A tela voltou ao original, ou o desfazer a trouxe de volta. */
export const naoArrumada = (tela: string, voltou: boolean) => definir({ arrumadas: [...estado.arrumadas.filter(t => t !== tela), ...(voltou ? [] : [tela])] });

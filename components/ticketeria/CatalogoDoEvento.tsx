"use client";

import { rotuloDoSetor, temVariasSalas, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import { useEffect, useMemo, useState } from "react";
import { EyeOff, Plus } from "lucide-react";
import { SecondaryListAction } from "@/components/list/ListPagePrimitives";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import type { CategoriaDoIngresso } from "@/lib/ticketeria/estados";
import { quandoDaSessao } from "@/lib/ticketeria/eventos";
import { ROTULO_DA_CATEGORIA, loteDaVez, precoParaMostrar, situacaoDoLote } from "@/lib/ticketeria/catalogo";
import type { FocoDoCatalogo } from "@/lib/ticketeria/chat-dos-ingressos";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";

// O catálogo do evento (T3): os ingressos por setor e os lotes de cada um. Sem janelas ("tudo vira chat", 18/12/2026): Novo ingresso,
// Editar, + Lote e cada lote põem o foco no chat do evento (components/ticketeria/ChatDoEvento.tsx), que grava com Desfazer.

type Local = { id: string; nome: string; fuso: string; arquivado: boolean };
type Setor = { id: string; local_id: string; sala_id: string; nome: string; lugares: number; arquivado: boolean };
export type IngressoDoCatalogo = { id: string; setor_id: string; nome: string; categoria: CategoriaDoIngresso; limite_por_pedido: number; publico: boolean; ordem: number; arquivado: boolean; meia_de: string | null };
export type LoteDoCatalogo = { id: string; ingresso_id: string; nome: string; ordem: number; preco_centavos: number; quantidade: number; vendas_inicio: string | null; vendas_fim: string | null };
type SessaoDoEvento = { id: string; local_id: string; inicio: string; cancelada_em: string | null };
type PrecoDaSessao = { sessao_id: string; lote_id: string; preco_centavos: number };
export type DadosDoCatalogo = { salas: SalaDoEspaco[]; locais: Local[]; setores: Setor[]; ingressos: IngressoDoCatalogo[]; lotes: LoteDoCatalogo[]; sessoes: SessaoDoEvento[]; precos: PrecoDaSessao[] };
type Ingresso = IngressoDoCatalogo;
type Lote = LoteDoCatalogo;

/** Os dados do catálogo, lidos uma vez para a lista e para o chat; `erro` quando não deu para ler. */
export function useCatalogoDoEvento(organizationId: string | null, eventoId: string, versao: number): { dados: DadosDoCatalogo | null; erro: string | null } {
  const [estado, setEstado] = useState<{ dados: DadosDoCatalogo | null; erro: string | null }>({ dados: null, erro: null });
  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const ticketeria = clienteDaTicketeria(createClient());
      const [lo, se, ing, ses, sa] = await Promise.all([
        ticketeria.from("ticketeria_locais").select("id, nome, fuso, arquivado").eq("organization_id", organizationId).order("nome"),
        ticketeria.from("ticketeria_setores").select("id, local_id, sala_id, nome, lugares, arquivado").eq("organization_id", organizationId).order("ordem").order("nome"),
        ticketeria.from("ticketeria_ingressos").select("id, setor_id, nome, categoria, limite_por_pedido, publico, ordem, arquivado, meia_de").eq("evento_id", eventoId).order("ordem"),
        ticketeria.from("ticketeria_sessoes").select("id, local_id, inicio, cancelada_em").eq("evento_id", eventoId).order("inicio"),
        ticketeria.from("ticketeria_salas").select("id, local_id, nome, ordem, arquivado").eq("organization_id", organizationId),
      ]);
      const ids = (ing.data ?? []).map(ingresso => ingresso.id);
      const lt = ids.length > 0 ? await ticketeria.from("ticketeria_lotes").select("id, ingresso_id, nome, ordem, preco_centavos, quantidade, vendas_inicio, vendas_fim").in("ingresso_id", ids).order("ordem") : { data: [], error: null };
      // Os preços próprios das sessões: se faltar o que ler, o catálogo segue sem eles (cada sessão cobra o preço do lote).
      const loteIds = (lt.data ?? []).map(lote => lote.id);
      const pr = loteIds.length > 0 ? await ticketeria.from("ticketeria_precos_da_sessao").select("sessao_id, lote_id, preco_centavos").in("lote_id", loteIds) : { data: [], error: null };
      if (!ativo) return;
      setEstado({
        dados: { salas: (sa.data ?? []) as SalaDoEspaco[], locais: (lo.data ?? []) as Local[], setores: (se.data ?? []) as Setor[], ingressos: (ing.data ?? []) as Ingresso[], lotes: (lt.data ?? []) as Lote[], sessoes: (ses.data ?? []) as SessaoDoEvento[], precos: (pr.data ?? []) as PrecoDaSessao[] },
        erro: lo.error || se.error || ing.error || lt.error ? "Não foi possível carregar os ingressos. Recarregue a página." : null,
      });
    })();
    return () => { ativo = false; };
  }, [organizationId, eventoId, versao]);
  return estado;
}

const numero = (n: number) => n.toLocaleString("pt-BR");
const DICA_DE_INGRESSO_NOVO = ["Inteira na Plateia, R$ 50, 200 por sessão, com meia", "Cortesia no Balcão, 20 por sessão", "Ingresso social na Plateia, R$ 10"];
const dicaDoIngresso = (ingresso: Ingresso, temMeia: boolean) => [
  ...(ingresso.categoria === "inteira" || ingresso.categoria === "outra" ? [temMeia ? "Sem meia" : "Com meia"] : []),
  "Até 4 por pedido", ingresso.publico ? "Esconda do público" : "Apareça ao público", "Renomeie para …", "Lote 2 R$ 60", "Apague",
];
const dicaDeLoteNovo = (quantos: number, gratis: boolean) => [`Lote ${quantos + 1}${gratis ? "" : " R$ 60"}, 100 por sessão`, `Lote ${quantos + 1}${gratis ? "" : " R$ 60"}, a partir de 10/01`];
const dicaDoLote = (variasSessoes: boolean) => ["R$ 60", "150 por sessão", "Até 20/12 às 23h", "Abre 10/12 às 10h", "Sem período", ...(variasSessoes ? ["R$ 70 na de sábado"] : []), "Renomeie para Promocional", "Apague"];
const PEQUENO = "h-8 rounded-xl px-2.5 text-[0.6875rem] font-normal text-black/55 transition hover:bg-black/[.05] focus-visible:outline-2 focus-visible:outline-[#7259B5]";

// ─── A seção ────────────────────────────────────────────────────────────────

/** Os ingressos do evento, agrupados por setor, com os lotes e os lugares de cada setor. Editar é pelo chat: `aoPedir` põe o foco nele. */
export function CatalogoDoEvento({ dados, erro, podeEditar, foco, aoPedir }: {
  dados: DadosDoCatalogo | null; erro: string | null; podeEditar: boolean; foco: FocoDoCatalogo | null;
  aoPedir: (dica: readonly string[], foco: FocoDoCatalogo | null) => void;
}) {
  const grupos = useMemo(() => {
    if (!dados) return [];
    const setoresComIngresso = [...new Set(dados.ingressos.map(ingresso => ingresso.setor_id))];
    return setoresComIngresso.map(setorId => {
      const setor = dados.setores.find(item => item.id === setorId);
      const local = dados.locais.find(item => item.id === setor?.local_id);
      return {
        setor, local,
        lugares: setor ? setor.lugares : null,
        // A meia ligada à inteira não é um item à parte: aparece sob a inteira, como o desconto dela.
        ingressos: dados.ingressos.filter(ingresso => ingresso.setor_id === setorId && !ingresso.meia_de).map(ingresso => {
          const meia = dados.ingressos.find(outro => outro.meia_de === ingresso.id && !outro.arquivado);
          const loteDaMeia = meia ? loteDaVez(dados.lotes.filter(lote => lote.ingresso_id === meia.id)) : null;
          return { ingresso, lotes: dados.lotes.filter(lote => lote.ingresso_id === ingresso.id), meia: meia ?? null, precoDaMeia: loteDaMeia?.preco_centavos ?? null };
        }),
      };
    });
  }, [dados]);

  const fusoDo = (ingresso: Ingresso) => dados?.locais.find(local => local.id === dados.setores.find(setor => setor.id === ingresso.setor_id)?.local_id)?.fuso ?? "America/Sao_Paulo";

  function janela(lote: Lote, fuso: string): string {
    const situacao = situacaoDoLote(lote);
    if (situacao === "antes" && lote.vendas_inicio) return `abre ${quandoDaSessao(lote.vendas_inicio, fuso)}`;
    if (situacao === "encerrado") return "vendas encerradas";
    return lote.vendas_fim ? `até ${quandoDaSessao(lote.vendas_fim, fuso)}` : "até a sessão";
  }

  return (
    <section aria-labelledby="ingressos-do-evento" className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="ingressos-do-evento" className="text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">Ingressos</h2>
        {podeEditar && dados && <SecondaryListAction onClick={() => aoPedir(DICA_DE_INGRESSO_NOVO, null)}><Plus size={13} aria-hidden="true" /> Novo ingresso</SecondaryListAction>}
      </div>
      {erro && <div className="mb-3"><Aviso texto={erro} /></div>}
      {dados === null ? (
        <div className="h-24 rounded-xl border bg-black/[.02] motion-safe:animate-pulse" style={{ borderColor: "rgba(13,13,13,.06)" }} />
      ) : grupos.length === 0 ? (
        <div className="rounded-xl border bg-white px-5 py-8 text-center" style={{ borderColor: "rgba(13,13,13,.08)" }}>
          <p className="text-[0.8125rem] font-normal text-black/55">Nenhum ingresso ainda</p>
          <p className="mx-auto mt-1 max-w-sm text-[0.75rem] text-black/45">Cada ingresso é de um setor (Inteira na Plateia, Meia no Balcão) e tem lotes com preço, quantidade por sessão e período de venda.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {grupos.map(({ setor, local, lugares, ingressos }) => (
            <div key={setor?.id ?? "sem-setor"} className="overflow-hidden rounded-xl border bg-white" style={{ borderColor: "rgba(13,13,13,.08)" }}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b bg-black/[.015] px-4 py-2.5" style={{ borderColor: "rgba(13,13,13,.06)" }}>
                <p className="text-[0.75rem] font-normal text-[#282525]">{rotuloDoSetor({ espaco: local?.nome, sala: dados.salas.find(sala => sala.id === setor?.sala_id)?.nome, setor: setor?.nome ?? "Setor", variasSalas: temVariasSalas(dados.salas, setor?.local_id ?? "") })}</p>
                {lugares !== null && <p className="text-[0.6875rem] tabular-nums text-black/50">{numero(lugares)} lugares para todos os ingressos</p>}
              </div>
              <ul className="divide-y divide-black/[.06]">
                {ingressos.map(({ ingresso, lotes, meia, precoDaMeia: precoDaMeiaNaVez }) => {
                  const fuso = fusoDo(ingresso);
                  return (
                    <li key={ingresso.id} className={`px-4 py-3 transition-colors ${foco?.tipo === "ingresso" && foco.id === ingresso.id ? "bg-[#7259B5]/[.06]" : ""}`}>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="min-w-0 flex-1 basis-48">
                          <span className={`block text-[0.8125rem] font-normal ${ingresso.arquivado ? "text-black/40 line-through" : "text-[#282525]"}`}>{ingresso.nome}</span>
                          <span className="flex items-center gap-1.5 text-[0.6875rem] text-black/45">
                            {[ingresso.nome === ROTULO_DA_CATEGORIA[ingresso.categoria] ? null : ROTULO_DA_CATEGORIA[ingresso.categoria], `até ${ingresso.limite_por_pedido} por pedido`].filter(Boolean).join(" · ")}
                            {!ingresso.publico && <><EyeOff size={12} aria-hidden="true" className="text-black/40" /> não aparece ao público</>}
                          </span>
                        </span>
                        {podeEditar && (
                          <span className="flex items-center gap-1">
                            <button type="button" onClick={() => aoPedir(dicaDoIngresso(ingresso, Boolean(meia)), { tipo: "ingresso", id: ingresso.id })} className={PEQUENO}>Editar</button>
                            <button type="button" onClick={() => aoPedir(dicaDeLoteNovo(lotes.length, ingresso.categoria === "cortesia" || ingresso.categoria === "gratuito"), { tipo: "ingresso", id: ingresso.id })} className={PEQUENO}>+ Lote</button>
                          </span>
                        )}
                      </div>
                      {meia && <p className="mt-1 text-[0.6875rem] text-black/45">{meia.nome} · 50% de desconto{precoDaMeiaNaVez !== null ? `, ${precoParaMostrar(precoDaMeiaNaVez)}` : ""} · mesmos lugares e lotes da inteira</p>}
                      {lotes.length === 0 ? (
                        <p className="mt-2 text-[0.6875rem] text-black/45">Sem lote: ponha o primeiro, com o preço e a quantidade por sessão.</p>
                      ) : (
                        <ul className="mt-2 flex flex-wrap gap-2">
                          {lotes.map(lote => (
                            <li key={lote.id}>
                              <button type="button" disabled={!podeEditar} onClick={() => aoPedir(dicaDoLote(dados.sessoes.filter(s => !s.cancelada_em).length > 1), { tipo: "lote", id: lote.id })} className={`rounded-xl border ${foco?.tipo === "lote" && foco.id === lote.id ? "border-[#7259B5]/50 bg-[#7259B5]/[.06]" : "border-black/[.12] bg-white"} px-2.5 py-1.5 text-left text-[0.6875rem] transition enabled:hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-[#7259B5] ${situacaoDoLote(lote) === "encerrado" ? "text-black/40" : "text-black/65"}`}>
                                <span className="block font-normal text-[#282525]">{lote.nome} · {precoParaMostrar(lote.preco_centavos)}</span>
                                <span className="block tabular-nums">{numero(lote.quantidade)} por sessão · {janela(lote, fuso)}{(() => { const n = dados.precos.filter(p => p.lote_id === lote.id).length; return n > 0 ? ` · preço próprio em ${n} ${n === 1 ? "sessão" : "sessões"}` : ""; })()}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

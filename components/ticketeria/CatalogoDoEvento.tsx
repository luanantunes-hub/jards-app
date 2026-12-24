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
import { SUPERFICIE } from "@/components/ticketeria/EstiloDaTela";
import type { QuadroDoEvento } from "@/lib/ticketeria/precificacao";
import { IngressoAberto, LoteAberto, NovoIngresso } from "@/components/ticketeria/IngressosPorToque";
import type { Marca } from "@/components/ticketeria/acoes-do-evento";

// O catálogo do evento (T3): os ingressos por setor e os lotes de cada um. Sem janelas: tocar num ingresso ou num lote o abre ali mesmo
// (components/ticketeria/IngressosPorToque.tsx), e o que foge disso se pede no chat do evento, já com o item em foco.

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
const dicaDoLote = (variasSessoes: boolean) => ["R$ 60", "150 por sessão", "Até 20/12 às 23h", "Abre 10/12 às 10h", "Sem período", ...(variasSessoes ? ["R$ 70 na de sábado"] : []), "Renomeie para Promocional", "Apague"];

// ─── A seção ────────────────────────────────────────────────────────────────

/** Os ingressos do evento, agrupados por setor, com os lotes e os lugares de cada setor. Tocar abre; `aoPedir` abre a conversa com o item em foco. */
export function CatalogoDoEvento({ dados, quadro = null, erro, podeEditar, foco, aoPedir, organizationId, eventoId, aoFazer, aoConfirmar }: {
  organizationId: string; eventoId: string; aoFazer: (m: Marca) => void; aoConfirmar: (c: { tipo: "apagar-ingresso"; id: string; nome: string }) => void;
  dados: DadosDoCatalogo | null; /** Para a régua de preço dos lotes. */ quadro?: QuadroDoEvento | null; erro: string | null; podeEditar: boolean; foco: FocoDoCatalogo | null;
  aoPedir: (dica: readonly string[], foco: FocoDoCatalogo | null) => void;
}) {
  const [aberto, setAberto] = useState<{ tipo: "novo" | "ingresso" | "lote" | "lote-novo"; id: string } | null>(null);
  const abrir = (tipo: "novo" | "ingresso" | "lote" | "lote-novo", id = "") => setAberto(a => (a?.tipo === tipo && a.id === id ? null : { tipo, id }));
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

  const conversar = (f: FocoDoCatalogo | null) => {
    const i = f?.tipo === "ingresso" ? dados?.ingressos.find(x => x.id === f.id) : null;
    aoPedir(!f ? DICA_DE_INGRESSO_NOVO : i ? dicaDoIngresso(i, Boolean(dados?.ingressos.some(x => x.meia_de === i.id && !x.arquivado))) : dicaDoLote((dados?.sessoes.filter(x => !x.cancelada_em).length ?? 0) > 1), f);
    setAberto(null);
  };
  const ambiente = dados && { dados, quadro, organizationId, eventoId, aoFazer, aoConfirmar, aoConversar: conversar, aoFechar: () => setAberto(null) };

  return (
    <section aria-labelledby="ingressos-do-evento" className="mt-10">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="ingressos-do-evento" className="text-[0.9375rem] font-medium tracking-[-.01em] text-[#282525]">Ingressos</h2>
        {podeEditar && dados && <SecondaryListAction onClick={() => abrir("novo")}><Plus size={13} aria-hidden="true" /> Novo ingresso</SecondaryListAction>}
      </div>
      {erro && <div className="mb-3"><Aviso texto={erro} /></div>}
      {podeEditar && ambiente && aberto?.tipo === "novo" && <div className="mb-6"><NovoIngresso {...ambiente} /></div>}
      {dados === null ? (
        <div className={`h-24 motion-safe:animate-pulse ${SUPERFICIE}`} />
      ) : grupos.length === 0 ? (
        <div className={`px-5 py-8 text-center ${SUPERFICIE}`}>
          <p className="text-[0.8125rem] font-normal text-black/55">Nenhum ingresso ainda</p>
          <p className="mx-auto mt-1 max-w-sm text-[0.75rem] text-black/45">Cada ingresso é de um setor (Inteira na Plateia, Meia no Balcão) e tem lotes com preço, quantidade por sessão e período de venda.</p>
        </div>
      ) : (
        <div className="space-y-8">
          {grupos.map(({ setor, local, lugares, ingressos }) => (
            <div key={setor?.id ?? "sem-setor"}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-1">
                <p className="text-[0.75rem] text-black/55">{rotuloDoSetor({ espaco: local?.nome, sala: dados.salas.find(sala => sala.id === setor?.sala_id)?.nome, setor: setor?.nome ?? "Setor", variasSalas: temVariasSalas(dados.salas, setor?.local_id ?? "") })}</p>
                {lugares !== null && <p className="text-[0.6875rem] tabular-nums text-black/50">{numero(lugares)} lugares para todos os ingressos</p>}
              </div>
              <ul className="-mx-3">
                {ingressos.map(({ ingresso, lotes, meia, precoDaMeia: precoDaMeiaNaVez }) => {
                  const fuso = fusoDo(ingresso);
                  return (
                    <li key={ingresso.id} className={`rounded-xl px-3 py-3 transition-colors ${foco?.tipo === "ingresso" && foco.id === ingresso.id ? "bg-[#7259B5]/[.06]" : ""}`}>
                      {(() => {
                        const conteudo = (
                          <>
                            <span className={`block text-[0.8125rem] font-normal ${ingresso.arquivado ? "text-black/40 line-through" : "text-[#282525]"}`}>{ingresso.nome}</span>
                            <span className="flex flex-wrap items-center gap-x-1.5 text-[0.6875rem] text-black/50">
                              {[ingresso.nome === ROTULO_DA_CATEGORIA[ingresso.categoria] ? null : ROTULO_DA_CATEGORIA[ingresso.categoria], `até ${ingresso.limite_por_pedido} por pedido`].filter(Boolean).join(" · ")}
                              {!ingresso.publico && <span className="inline-flex items-center gap-1"><EyeOff size={12} aria-hidden="true" className="text-black/40" /> não aparece ao público</span>}
                            </span>
                          </>
                        );
                        return podeEditar
                          ? <button type="button" aria-expanded={aberto?.tipo === "ingresso" && aberto.id === ingresso.id} onClick={() => abrir("ingresso", ingresso.id)} className="-mx-2 block w-[calc(100%+1rem)] rounded-lg px-2 py-1 text-left transition hover:bg-black/[.03] focus-visible:outline-2 focus-visible:outline-[#7259B5] aria-expanded:bg-[#7259B5]/[.08]">{conteudo}</button>
                          : <div>{conteudo}</div>;
                      })()}
                      {ambiente && aberto?.tipo === "ingresso" && aberto.id === ingresso.id && <IngressoAberto key={ingresso.limite_por_pedido} {...ambiente} ingresso={ingresso} aoNovoLote={() => abrir("lote-novo", ingresso.id)} />}
                      {meia && <p className="mt-1 text-[0.6875rem] text-black/45">{meia.nome} · 50% de desconto{precoDaMeiaNaVez !== null ? `, ${precoParaMostrar(precoDaMeiaNaVez)}` : ""} · mesmos lugares e lotes da inteira</p>}
                      {lotes.length === 0 ? (
                        podeEditar
                          ? <button type="button" onClick={() => abrir("lote-novo", ingresso.id)} className="mt-2 min-h-9 rounded-xl bg-[#F7F7F5] px-3 text-[0.75rem] text-[#282525] transition hover:bg-black/[.05] focus-visible:outline-2 focus-visible:outline-[#7259B5]">Pôr o primeiro lote</button>
                          : <p className="mt-2 text-[0.6875rem] text-black/50">Sem lote</p>
                      ) : (
                        <ul className="mt-2 flex flex-wrap gap-2">
                          {lotes.map(lote => (
                            <li key={lote.id}>
                              <button type="button" disabled={!podeEditar} aria-expanded={podeEditar ? aberto?.tipo === "lote" && aberto.id === lote.id : undefined} onClick={() => abrir("lote", lote.id)} className={`rounded-xl border ${(foco?.tipo === "lote" && foco.id === lote.id) || (aberto?.tipo === "lote" && aberto.id === lote.id) ? "border-[#7259B5]/50 bg-[#7259B5]/[.06]" : "border-transparent bg-[#F7F7F5]"} px-3 py-2 text-left text-[0.6875rem] transition enabled:hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-[#7259B5] ${situacaoDoLote(lote) === "encerrado" ? "text-black/40" : "text-black/65"}`}>
                                <span className="block font-normal text-[#282525]">{lote.nome} · {precoParaMostrar(lote.preco_centavos)}</span>
                                <span className="block tabular-nums">{numero(lote.quantidade)} por sessão · {janela(lote, fuso)}{(() => { const n = dados.precos.filter(p => p.lote_id === lote.id).length; return n > 0 ? ` · preço próprio em ${n} ${n === 1 ? "sessão" : "sessões"}` : ""; })()}</span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      {ambiente && lotes.filter(l => aberto?.tipo === "lote" && aberto.id === l.id).map(l => <LoteAberto key={`${l.id}|${l.preco_centavos}|${l.quantidade}`} {...ambiente} lote={l} ingresso={ingresso} />)}
                      {ambiente && aberto?.tipo === "lote-novo" && aberto.id === ingresso.id && <LoteAberto {...ambiente} novo lote={null} ingresso={ingresso} />}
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

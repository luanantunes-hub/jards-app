"use client";

import { X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { precoDaMeia } from "@/lib/ticketeria/comecar";
import { lerEvento, lerLocal, lerSessao, mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";
import { salaDaSessao } from "@/lib/ticketeria/salas";
import type { EspacoConhecido, EventoExtraido } from "@/lib/ticketeria/extrair-evento";
import { garantirLoja } from "@/components/ticketeria/FolhasDosEventos";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";

/**
 * O evento novo como rascunho NA LISTA, feito pelo chat ("tudo vira chat", dono, 18/12/2026): sem janela nem formulário. A pessoa
 * descreve no chat, o rascunho aparece no alto da lista com o que foi entendido, e as frases seguintes o corrigem (emendarEvento).
 * "Criar" (o botão ou "pode criar" no chat) grava o evento em rascunho e, com o que houver: o espaço novo, as sessões e os
 * ingressos (inteira e meia, por setor do espaço). O que faltar é dito numa linha, como pedido ao chat.
 */

export type LocalDoRascunho = EspacoConhecido & { fuso: string; arquivado: boolean };

const FUSO_PADRAO = "America/Sao_Paulo";
const dinheiro = (centavos: number) => `R$ ${(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: centavos % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const rotuloDoDia = (dia: string) => new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "").replace(" de ", " ");

/** O que dá para criar com o rascunho, e a próxima coisa a dizer no chat. */
export function planoDoRascunho(r: EventoExtraido, locais: readonly LocalDoRascunho[]) {
  const local = r.espaco ? locais.find(l => l.id === r.espaco) ?? null : null;
  const temOnde = Boolean(local || r.espacoNovo);
  const sessoes = temOnde && r.hora ? r.datas.length : 0;
  const falta = !r.titulo ? "Diga o nome do evento."
    : !r.datas.length ? "Diga quando: \"dia 20/12 às 20h\"."
    : !temOnde ? "Diga onde: \"no Teatro Guaíra\"."
    : !r.hora ? "Diga a hora: \"às 20h\"."
    : r.preco === null ? "Diga o preço: \"R$ 50 com meia\" ou \"gratuito\"."
    : r.espacoNovo && !r.lugares ? "Diga quantos lugares: \"300 lugares\"."
    : null;
  return { local, sessoes, falta };
}

/** Grava o rascunho. Devolve o id do evento (o resto que não der fica para a página do evento) ou o erro. */
export async function criarDoRascunho(r: EventoExtraido, locais: readonly LocalDoRascunho[], organizationId: string, nomeDaOrganizacao: string): Promise<{ evento: string } | { erro: string }> {
  const ev = lerEvento({ titulo: r.titulo ?? "", descricao: "", imagem: "", classificacao: "" });
  if (!ev.ok) return { erro: "Diga o nome do evento." };
  const ticketeria = clienteDaTicketeria(createClient());
  const loja = await garantirLoja(ticketeria, organizationId, nomeDaOrganizacao);
  if (typeof loja !== "string") return loja;
  const criado = await ticketeria.from("ticketeria_eventos").insert({ organization_id: organizationId, loja_id: loja, ...ev.valor }).select("id").single();
  if (criado.error || !criado.data) return { erro: mensagemDoErroDoEvento(criado.error ?? {}) };
  const evento = criado.data.id;
  const { local, sessoes } = planoDoRascunho(r, locais);
  if (!sessoes || !r.hora) return { evento };

  let localId = local?.id ?? "";
  let fuso = local?.fuso ?? FUSO_PADRAO;
  if (!local && r.espacoNovo) {
    const l = lerLocal({ nome: r.espacoNovo, endereco: "", cidade: r.cidade ?? "", uf: r.uf ?? "", fuso: FUSO_PADRAO });
    if (!l.ok) return { evento };
    const novo = await ticketeria.from("ticketeria_locais").insert({ organization_id: organizationId, loja_id: loja, ...l.valor }).select("id, fuso").single();
    if (novo.error || !novo.data) return { evento };
    localId = novo.data.id;
    fuso = novo.data.fuso;
  }
  const [setores, salas] = local
    ? await Promise.all([
        ticketeria.from("ticketeria_setores").select("id, sala_id, lugares, arquivado").eq("local_id", localId),
        ticketeria.from("ticketeria_salas").select("id, local_id, nome, ordem, arquivado").eq("local_id", localId),
      ]).then(([s, sa]) => [s.data ?? [], sa.data ?? []] as const)
    : [[], []] as const;
  const sala = local ? salaDaSessao(salas, localId) : "";
  for (const dia of r.datas) {
    const s = lerSessao({ dia, hora: r.hora, fim: "", portas: "" }, fuso);
    if (s.ok) await ticketeria.from("ticketeria_sessoes").insert({ organization_id: organizationId, evento_id: evento, local_id: localId, ...(sala ? { sala_id: sala } : {}), ...s.valor });
  }
  if (r.preco === null) return { evento };

  let alvo = setores.filter(s => !s.arquivado && (!sala || !s.sala_id || s.sala_id === sala)).map(s => ({ id: s.id, lugares: s.lugares }));
  if (!alvo.length) {
    if (!r.lugares) return { evento };
    const geral = await ticketeria.from("ticketeria_setores").insert({ organization_id: organizationId, local_id: localId, nome: "Geral", lugares: r.lugares, ...(sala ? { sala_id: sala } : {}) }).select("id, lugares").single();
    if (geral.error || !geral.data) return { evento };
    alvo = [geral.data];
  }
  for (const [i, setor] of alvo.entries()) {
    const gratis = r.preco === 0;
    const inteira = await ticketeria.from("ticketeria_ingressos").insert({ organization_id: organizationId, evento_id: evento, setor_id: setor.id, nome: gratis ? "Gratuito" : "Inteira", categoria: gratis ? "gratuito" : "inteira", ordem: i * 2 }).select("id").single();
    if (inteira.error || !inteira.data) return { evento };
    await ticketeria.from("ticketeria_lotes").insert({ organization_id: organizationId, ingresso_id: inteira.data.id, nome: "Lote 1", preco_centavos: r.preco, quantidade: setor.lugares });
    // A meia é o desconto da inteira: o banco espelha o lote (metade do preço).
    if (r.meia && !gratis) await ticketeria.from("ticketeria_ingressos").insert({ organization_id: organizationId, evento_id: evento, setor_id: setor.id, nome: "Meia-entrada", categoria: "meia", ordem: i * 2 + 1, meia_de: inteira.data.id });
  }
  return { evento };
}

/** A linha do rascunho, no estilo da lista: o nome e, abaixo, o que foi entendido; o que falta, em cinza claro. */
export function RascunhoDoEvento({ rascunho: r, locais, criando, erro, onCriar, onDescartar }: {
  rascunho: EventoExtraido; locais: readonly LocalDoRascunho[]; criando: boolean; erro: string | null; onCriar: () => void; onDescartar: () => void;
}) {
  const { local, falta } = planoDoRascunho(r, locais);
  const onde = local ? local.titulo : r.espacoNovo ? `${r.espacoNovo}${r.cidade ? ` · ${r.cidade}` : ""}${r.uf ? `/${r.uf}` : ""} (novo)` : null;
  const preco = r.preco === null ? null : r.preco === 0 ? "Gratuito" : `${dinheiro(r.preco)}${r.meia ? ` · meia ${dinheiro(precoDaMeia(r.preco))}` : ""}`;
  const partes: { texto: string | null; vazio: string }[] = [
    { texto: r.datas.length ? r.datas.map(rotuloDoDia).join(", ") : null, vazio: "sem data" },
    { texto: r.hora, vazio: "sem hora" },
    { texto: onde, vazio: "sem lugar" },
    { texto: preco, vazio: "sem preço" },
    ...(r.espacoNovo ? [{ texto: r.lugares ? `${r.lugares.toLocaleString("pt-BR")} lugares` : null, vazio: "sem lotação" }] : []),
  ];
  return (
    <section aria-label="Evento novo, em rascunho" className="painel-entra -mx-2 rounded bg-[#7259B5]/[.045] px-2 py-2.5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.9375rem] text-[#282525]">{r.titulo ?? <span className="text-black/35">Evento novo</span>}<span className="ml-2 text-[0.6875rem] text-[#5B4596]">Rascunho</span></p>
          <p className="mt-0.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[0.75rem] tabular-nums">
            {partes.map((p, i) => <span key={i} className={p.texto ? "text-black/60" : "text-black/30"}>{p.texto ?? p.vazio}</span>)}
          </p>
          <p role="status" aria-live="polite" className={`mt-1 text-[0.75rem] ${erro ? "text-[#B23B3B]" : "text-black/40"}`}>{erro ?? falta ?? "Tudo certo. Diga \"pode criar\" ou toque em Criar."}</p>
        </div>
        <div className="flex flex-none items-center gap-1">
          {criando ? <PolvoCarregando tamanho={24} rotulo="Criando o evento" /> : (
            <>
              <button type="button" onClick={onDescartar} aria-label="Descartar o rascunho" title="Descartar"
                className="grid size-7 place-items-center rounded text-black/35 transition hover:bg-black/[.05] hover:text-black/65 focus-visible:outline-2 focus-visible:outline-[#7259B5]"><X size={14} aria-hidden="true" /></button>
              <button type="button" onClick={onCriar} disabled={!r.titulo}
                className="h-7 rounded bg-[#1C0E33] px-3 text-[0.75rem] text-white transition hover:bg-[#2a1748] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-40">Criar</button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

"use client";

import { type ClienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";

// O que as telas da Ticketeria têm em comum: os campos, o aviso, a loja da organização e os tipos de evento, sessão e espaço. (As folhas laterais saíram em 23/12/2026.)

export const CAMPO = "h-10 w-full rounded-xl border border-black/[.12] bg-white px-3 text-[0.8125rem] text-[#282525] outline-none transition placeholder:text-black/30 focus:border-[#7259B5]/40 focus:ring-2 focus:ring-[#7259B5]/10 disabled:opacity-50";
export const AREA = "w-full rounded-xl border border-black/[.12] bg-white px-3 py-2.5 text-[0.8125rem] text-[#282525] outline-none transition placeholder:text-black/30 focus:border-[#7259B5]/40 focus:ring-2 focus:ring-[#7259B5]/10 disabled:opacity-50";
export const ROTULO = "mb-1.5 block text-[0.6875rem] font-normal text-black/55";

export const Aviso = ({ texto }: { texto: string }) => <p role="alert" className="rounded-xl border bg-white px-3 py-2 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{texto}</p>;

/** A loja da organização; cria com o nome da organização se ainda não houver (a loja nasce do primeiro evento ou local). */
export async function garantirLoja(ticketeria: ClienteDaTicketeria, organizationId: string, nome: string): Promise<string | { erro: string }> {
  const { data } = await ticketeria.from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle();
  if (data) return data.id;
  const { data: nova, error } = await ticketeria.from("ticketeria_lojas").insert({ organization_id: organizationId, nome: nome.trim().slice(0, 120) || "Loja" }).select("id").single();
  if (error || !nova) return { erro: mensagemDoErroDoEvento(error ?? {}) };
  return nova.id;
}

export type EventoEditavel = { id: string; titulo: string; descricao: string | null; imagem_url: string | null; classificacao: string | null; artista?: string | null; loja_id?: string };
export type LocalDaSessao = { id: string; nome: string; fuso: string; arquivado: boolean };
export type SessaoEditavel = { id: string; local_id: string; sala_id: string; inicio: string; fim: string | null; abertura_portas: string | null };
export type LocalEditavel = { id: string; nome: string; endereco: string | null; cidade: string | null; uf: string | null; fuso: string; arquivado: boolean };

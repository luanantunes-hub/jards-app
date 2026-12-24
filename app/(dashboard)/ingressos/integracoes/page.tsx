"use client";

import { useCallback, useEffect, useState } from "react";
import { Plug } from "lucide-react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import { ListContent, ListEmptyState, ListPageHeader, ListTableSurface } from "@/components/list/ListPagePrimitives";
import { DetailPageSkeleton } from "@/components/ui/DetailPagePrimitives";
import { IntegracoesPeloChat } from "@/components/ticketeria/IntegracoesPeloChat";
import type { ChaveDaLoja } from "@/components/ticketeria/IntegracoesView";
import { lerPixels, type Pixels } from "@/lib/ticketeria/pixels";
import { lerWebhooks, type WebhookDaLista } from "@/lib/ticketeria/webhooks-tela";

type Estado = { lojaId: string | null; chave: ChaveDaLoja | null; webhooks: WebhookDaLista[]; pixels: Pixels; erro: string | null };
const VAZIO: Estado = { lojaId: null, chave: null, webhooks: [], pixels: {}, erro: null };
const lerDaRota = (lojaId: string) => fetch(`/api/ticketeria/lojas/${lojaId}/webhooks`, { cache: "no-store" }).then(async r => (r.ok ? lerWebhooks(await r.json()) : null)).catch(() => null);

/** Integrações: a chave pública da loja, o código para o site, os avisos para outros sistemas e os pixels. Lê e muda pela rota do servidor, que confere quem edita a Ticketeria. */
export default function IntegracoesPage() {
  const organizationId = useOrganizationId();
  const podeEditar = podeEditarATicketeria(useOrganizationRole());
  const [estado, setEstado] = useState<Estado | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    const por = (e: Estado) => { if (ativo) setEstado(e); };
    void (async () => {
      const { data: loja, error } = await clienteDaTicketeria(createClient()).from("ticketeria_lojas").select("id, pixels").eq("organization_id", organizationId).maybeSingle();
      if (error) return por({ ...VAZIO, erro: "Não foi possível carregar as integrações. Recarregue a página." });
      if (!loja) return por(VAZIO);
      const pixels = lerPixels(loja.pixels);
      try {
        const r = await fetch(`/api/ticketeria/lojas/${loja.id}/integracao`, { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        por({ lojaId: loja.id, chave: (await r.json()) as ChaveDaLoja, webhooks: (await lerDaRota(loja.id)) ?? [], pixels, erro: null });
      } catch {
        por({ lojaId: loja.id, chave: null, webhooks: [], pixels, erro: "Não foi possível carregar as integrações. Só quem edita a Ticketeria vê esta página." });
      }
    })();
    return () => { ativo = false; };
  }, [organizationId]);

  const lojaId = estado?.lojaId ?? null;
  const reler = useCallback(async () => (lojaId ? lerDaRota(lojaId) : null), [lojaId]);
  const gravarPixels = useCallback(async (pixels: Pixels) => {
    const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_lojas").update({ pixels }).eq("id", lojaId ?? "").select("id");
    if (error) return "Não foi possível salvar os pixels. Tente de novo.";
    return data?.length ? null : "Só quem edita a Ticketeria pode mudar os pixels.";
  }, [lojaId]);

  if (!estado || !organizationId) return <DetailPageSkeleton />;
  if (!estado.lojaId) return (
    <>
      <ListPageHeader title="Integrações" />
      <ListContent>{estado.erro ? <p role="alert" className="rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{estado.erro}</p>
        : <ListTableSurface><ListEmptyState icon={Plug} title="Crie a loja da Ticketeria para ligar o seu site" /></ListTableSurface>}</ListContent>
    </>
  );
  return <div className="flex min-h-full flex-col"><IntegracoesPeloChat key={estado.lojaId} lojaId={estado.lojaId} chave={estado.chave} webhooks={estado.webhooks} pixels={estado.pixels} erro={estado.erro} origem={window.location.origin} podeEditar={podeEditar} reler={reler} gravarPixels={gravarPixels} /></div>;
}

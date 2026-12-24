"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { Plus, Ticket } from "lucide-react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { ListContent, ListEmptyState, ListPageHeader, ListTableSurface } from "@/components/list/ListPagePrimitives";
import { DetailPageSkeleton } from "@/components/ui/DetailPagePrimitives";
import { PaineisView } from "@/components/ticketeria/PaineisView";

/** A página inicial da Ticketeria: o campo que vira painel e os painéis da loja (components/ticketeria/PaineisView.tsx). */
export default function IngressosInicioPage() {
  const organizationId = useOrganizationId();
  const [loja, setLoja] = useState<{ id: string | null; pessoa: string } | undefined>(undefined);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const supabase = createClient();
      const [{ data, error }, { data: sessao }] = await Promise.all([clienteDaTicketeria(supabase).from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle(), supabase.auth.getSession()]);
      if (!ativo) return;
      setErro(Boolean(error));
      setLoja({ id: data?.id ?? null, pessoa: sessao.session?.user.id ?? "" });
    })();
    return () => { ativo = false; };
  }, [organizationId]);

  if (loja === undefined || !organizationId) return <DetailPageSkeleton />;
  if (loja.id) return <Suspense fallback={<DetailPageSkeleton />}><PaineisView lojaId={loja.id} pessoa={loja.pessoa} orgId={organizationId} /></Suspense>;
  return (
    <>
      <ListPageHeader title="Início" />
      <ListContent>
        {erro ? (
          <p role="alert" className="mb-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>Não foi possível carregar a página. Recarregue.</p>
        ) : (
          <ListTableSurface>
            <ListEmptyState icon={Ticket} title="Seu primeiro evento" description="Três perguntas e ele fica pronto para você conferir e publicar." action={<Link href="/ingressos/comecar" className="inline-flex items-center gap-1.5 rounded-xl bg-[#6450D2] px-4 py-2.5 text-[0.75rem] text-white transition hover:bg-[#5342BA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]"><Plus size={13} aria-hidden="true" /> Começar</Link>} />
          </ListTableSurface>
        )}
      </ListContent>
    </>
  );
}

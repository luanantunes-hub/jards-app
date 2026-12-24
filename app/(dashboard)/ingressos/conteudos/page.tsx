"use client";

import { useEffect, useMemo, useState } from "react";
import { Newspaper } from "lucide-react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import { ListContent, ListEmptyState, ListPageHeader, ListTableSurface } from "@/components/list/ListPagePrimitives";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";
import { ConteudosPeloChat } from "@/components/ticketeria/ConteudosPeloChat";
import { lerConteudo, type Conteudo, type Item } from "@/lib/ticketeria/conteudos";
import type { EventoDaCasa } from "@/lib/ticketeria/eventos-dos-conteudos";
import { acoesDosConteudos, DE_CONTEUDO, lerEventosDaCasa, semTabela } from "@/lib/ticketeria/conteudos-cliente";

type Estado = { lojaId: string | null; siteId: string | null; paginas: string[]; conteudos: Conteudo[]; itens: Item[] | null; eventos: EventoDaCasa[]; erro: string | null };
const VAZIO: Estado = { lojaId: null, siteId: null, paginas: [], conteudos: [], itens: null, eventos: [], erro: null };

/** Conteúdos da casa: o que o site mostra em mais de um lugar (notícias, elenco…). Lê e grava com as regras de acesso de quem está logado. */
export default function ConteudosPage() {
  const organizationId = useOrganizationId();
  const podeEditar = podeEditarATicketeria(useOrganizationRole());
  const [estado, setEstado] = useState<Estado | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    const por = (e: Estado) => { if (ativo) setEstado(e); };
    void (async () => {
      const t = clienteDaTicketeria(createClient());
      const { data: loja, error } = await t.from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle();
      if (error) return por({ ...VAZIO, erro: "Não foi possível carregar. Recarregue a página." });
      if (!loja) return por(VAZIO);
      const [conteudos, site, eventos] = await Promise.all([
        t.from("ticketeria_conteudos").select(DE_CONTEUDO).eq("loja_id", loja.id).order("ordem").order("created_at"),
        t.from("ticketeria_sites").select("id, ticketeria_site_paginas(slug)").eq("loja_id", loja.id).maybeSingle(),
        lerEventosDaCasa(loja.id).catch(() => []),
      ]);
      const base = { ...VAZIO, lojaId: loja.id, siteId: site.data?.id ?? null, paginas: (site.data?.ticketeria_site_paginas ?? []).map(p => p.slug) };
      if (conteudos.error) return por({ ...base, erro: semTabela(conteudos.error) ? "Conteúdos ainda não está disponível nesta conta." : "Não foi possível carregar os conteúdos. Recarregue a página." });
      const lidos = (conteudos.data ?? []).map(lerConteudo);
      const itens = lidos[0] ? await acoesDosConteudos({ lojaId: loja.id, organizationId, paginas: [] }).itens(lidos[0]) : null;
      por({ ...base, conteudos: lidos, itens, eventos });
    })();
    return () => { ativo = false; };
  }, [organizationId]);

  const lojaId = estado?.lojaId, paginas = estado?.paginas;
  const acoes = useMemo(() => (lojaId && paginas && organizationId ? acoesDosConteudos({ lojaId, organizationId, paginas }) : null), [lojaId, paginas, organizationId]);

  if (!estado || !organizationId) return <TelaCarregando />;
  if (!estado.lojaId || !acoes) return (
    <>
      <ListPageHeader title="Conteúdos" />
      <ListContent>{estado.erro ? <p role="alert" className="rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{estado.erro}</p>
        : <ListTableSurface><ListEmptyState icon={Newspaper} title="Crie a loja da Ticketeria para cadastrar notícias e elenco" /></ListTableSurface>}</ListContent>
    </>
  );
  return <div className="flex min-h-full flex-col"><ConteudosPeloChat key={estado.lojaId} lojaId={estado.lojaId} organizationId={organizationId} siteId={estado.siteId} conteudos={estado.conteudos} itens={estado.itens} eventos={estado.eventos} eventoInicial={new URLSearchParams(window.location.search).get("evento")} podeEditar={podeEditar} erro={estado.erro} acoes={acoes} /></div>;
}

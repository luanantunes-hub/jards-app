// O ingresso que alguém passou para outra pessoa (sem login): /ingresso/{acesso}. O acesso é um UUID sorteado pelo banco ao passar o ingresso e vai só para o
// e-mail de quem recebeu: quem tem o link vê. Fora do índice dos buscadores e sem cache.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TelaIngressoRecebido } from "@/components/ticketeria/CompraView";
import { createAdminClient } from "@/lib/supabase/admin";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { diaEHoraDoEvento } from "@/lib/ticketeria/pagamento/ingressos";
import type { IngressoRecebido } from "@/lib/ticketeria/transferencia";
import { siteDaLoja } from "@/lib/ticketeria/vitrine-servidor";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const metadata: Metadata = { title: "Seu ingresso", robots: { index: false, follow: false } };

export default async function PaginaDoIngressoRecebido({ params }: { params: Promise<{ acesso: string }> }) {
  const { acesso } = await params;
  if (!UUID.test(acesso)) notFound();
  const admin = createAdminClient();
  const { data } = await clienteDaTicketeria(admin).rpc("fn_ticketeria_ingresso_do_titular", { p_acesso: acesso.toLowerCase() });
  const r = data as IngressoRecebido | null;
  if (!r) notFound();
  const site = await siteDaLoja(admin, r.loja_id);
  const quando = diaEHoraDoEvento(r.inicio, r.fuso);
  return (
    <TelaIngressoRecebido
      site={site}
      evento={{ titulo: r.evento, quando: quando.charAt(0).toUpperCase() + quando.slice(1), local: [r.local, [r.cidade, r.uf].filter(Boolean).join("/")].filter(Boolean).join(", ") }}
      titular={r.titular_nome.split(" ")[0]}
      deQuem={r.comprador_nome.split(" ")[0]}
      ingresso={{ codigo: r.ingresso.codigo, nome: r.ingresso.nome, assento: r.ingresso.assento, usado: r.ingresso.usado, cancelado: r.ingresso.cancelado }}
      sessaoCancelada={r.sessao_cancelada}
      pdf={!r.sessao_cancelada && !r.ingresso.cancelado && !r.ingresso.usado ? `/api/ticketeria/ingresso/${acesso.toLowerCase()}/pdf` : null}
    />
  );
}

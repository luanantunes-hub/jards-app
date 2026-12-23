"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { plural } from "@/lib/ticketeria/chat-de-tela";
import type { EsperaDaLoja } from "@/lib/ticketeria/espera";
import { acoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { EsperaPeloChat, type AcoesDaEspera } from "@/components/ticketeria/EsperaPeloChat";
import { TelaEsperando } from "@/components/ticketeria/TelaEsperando";
import { perguntarATela } from "@/components/ticketeria/useReescrita";

/** A lista de espera da loja: quem espera cada ingresso esgotado, e avisar quando voltam lugares. Lê da rota do servidor, que confere quem edita a Ticketeria. */
export default function EsperaPage() {
  const organizationId = useOrganizationId();
  const podeEditar = podeEditarATicketeria(useOrganizationRole());
  const [estado, setEstado] = useState<{ lojaId: string; pessoa: string; espera: EsperaDaLoja } | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  const lojaId = estado?.lojaId ?? "";

  const ler = useCallback(async (id: string) => {
    const r = await fetch(`/api/ticketeria/lojas/${id}/espera`, { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as EsperaDaLoja;
  }, []);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const supabase = createClient();
      const [{ data: loja, error }, { data: sessao }] = await Promise.all([clienteDaTicketeria(supabase).from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle(), supabase.auth.getSession()]);
      if (!ativo) return;
      if (error) return setAviso({ texto: "Não foi possível carregar a lista de espera. Recarregue a página.", erro: true });
      if (!loja) return setAviso({ texto: "Ninguém na lista de espera" });
      try {
        const espera = await ler(loja.id);
        if (ativo) { setAviso(null); setEstado({ lojaId: loja.id, pessoa: sessao.session?.user.id ?? "", espera }); }
      } catch { if (ativo) setAviso({ texto: "Não foi possível carregar a lista de espera. Só quem edita a Ticketeria vê esta página.", erro: true }); }
    })();
    return () => { ativo = false; };
  }, [organizationId, ler]);

  const acoes = useMemo<AcoesDaEspera>(() => ({
    ...acoesDaMontagem(lojaId, organizationId ?? ""),
    perguntarAIA: perguntarATela(lojaId, "espera"),
    recarregar: () => ler(lojaId).then(espera => setEstado(e => (e ? { ...e, espera } : e))).catch(() => undefined),
    async avisar(a, quantas) {
      try {
        const r = await fetch(`/api/ticketeria/lojas/${lojaId}/espera/avisar`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessao_id: a.sessao, ingresso_id: a.ingresso, quantas }) });
        const d = (await r.json().catch(() => ({}))) as { avisadas?: number; falharam?: number; mensagem?: string };
        if (!r.ok) return { erro: d.mensagem ?? (r.status === 429 ? "Muitas tentativas. Espere um instante." : "Não foi possível avisar agora. Tente de novo em instantes.") };
        const ok = d.avisadas ?? 0, falhas = d.falharam ?? 0;
        return { texto: `${plural(ok, "pessoa avisada", "pessoas avisadas")} por e-mail${falhas ? `. ${plural(falhas, "e-mail não saiu", "e-mails não saíram")}: ${falhas === 1 ? "essa pessoa continua" : "essas pessoas continuam"} na vez` : ""}` };
      } catch { return { erro: "Sem conexão. Tente de novo." }; }
    },
  }), [lojaId, organizationId, ler]);

  if (!estado) return <TelaEsperando titulo="Lista de espera" aviso={aviso} carregando="Carregando a lista de espera" />;
  return <div className="flex min-h-full flex-col"><EsperaPeloChat lojaId={estado.lojaId} pessoa={estado.pessoa} hoje={hojeEmBrasilia()} sessoes={estado.espera.sessoes} podeEditar={podeEditar} acoes={acoes} /></div>;
}

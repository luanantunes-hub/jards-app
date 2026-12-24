"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import { ENTRADA_DA_BILHETERIA, lerListaDeBilheteiros, mensagemDoErroDoCadastro, type BilheteiroParaLista } from "@/lib/ticketeria/bilheteria";
import { acoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { BilheteriaPeloChat, type AcoesDaBilheteria } from "@/components/ticketeria/BilheteriaPeloChat";
import { TelaEsperando } from "@/components/ticketeria/TelaEsperando";
import { perguntarATela } from "@/components/ticketeria/useReescrita";

async function chamar(metodo: "POST" | "PATCH", endereco: string, corpo: object): Promise<string | null> {
  try {
    const r = await fetch(endereco, { method: metodo, headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
    if (r.ok) return null;
    const d = (await r.json().catch(() => ({}))) as { error?: string; mensagem?: string };
    return d.mensagem ?? (r.status === 429 ? "Muitas tentativas seguidas. Espere um minuto." : mensagemDoErroDoCadastro(d.error));
  } catch { return "Sem conexão. Tente de novo."; }
}

/** A bilheteria da loja: quem vende ingressos na porta. Lê e grava pelas rotas do servidor, que conferem quem edita a Ticketeria. */
export default function BilheteriaPage() {
  const organizationId = useOrganizationId();
  const podeEditar = podeEditarATicketeria(useOrganizationRole());
  const [loja, setLoja] = useState<{ id: string; pessoa: string } | null>(null);
  const [lista, setLista] = useState<BilheteiroParaLista[] | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  const lojaId = loja?.id ?? "";

  const ler = useCallback(async (id: string) => {
    const r = await fetch(`/api/ticketeria/lojas/${id}/bilheteiros`, { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    return lerListaDeBilheteiros(await r.json());
  }, []);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const supabase = createClient();
      const [{ data, error }, { data: sessao }] = await Promise.all([clienteDaTicketeria(supabase).from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle(), supabase.auth.getSession()]);
      if (!ativo) return;
      if (error) return setAviso({ texto: "Não foi possível carregar a bilheteria. Recarregue a página.", erro: true });
      if (!data) return setAviso({ texto: "Crie um evento primeiro: a bilheteria vende os ingressos dele." });
      try {
        const l = await ler(data.id);
        if (ativo) { setAviso(null); setLista(l); setLoja({ id: data.id, pessoa: sessao.session?.user.id ?? "" }); }
      } catch { if (ativo) setAviso({ texto: "Não foi possível carregar a bilheteria. Só quem edita a Ticketeria vê esta página.", erro: true }); }
    })();
    return () => { ativo = false; };
  }, [organizationId, ler]);

  const acoes = useMemo<AcoesDaBilheteria>(() => {
    const base = `/api/ticketeria/lojas/${lojaId}/bilheteiros`;
    return {
      ...acoesDaMontagem(lojaId, organizationId ?? ""),
      perguntarAIA: perguntarATela(lojaId, "bilheteria"),
      cadastrar: p => chamar("POST", base, p),
      mudar: (id, m) => chamar("PATCH", `${base}/${id}`, m),
      recarregar: () => ler(lojaId).then(setLista).catch(() => undefined),
    };
  }, [lojaId, organizationId, ler]);

  if (!loja || !lista) return <TelaEsperando titulo="Bilheteria" aviso={aviso} carregando="Carregando a bilheteria" />;
  return <div className="flex min-h-full flex-col"><BilheteriaPeloChat lojaId={loja.id} pessoa={loja.pessoa} endereco={`${window.location.origin}${ENTRADA_DA_BILHETERIA}`} bilheteiros={lista} podeEditar={podeEditar} acoes={acoes} /></div>;
}

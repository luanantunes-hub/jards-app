"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { frasesDoDesfazer, horaNoFuso, resultadoDaBusca, resultadoDoDesfazer, type ResumoDaPorta } from "@/lib/ticketeria/porta";
import { lerPortaBlocos } from "@/lib/ticketeria/porta-blocos";
import { ajustarPagina, desfazerPagina } from "@/components/ticketeria/PaginaDeCompraDoEvento";
import type { LinkDaEquipe } from "@/components/ticketeria/PortaExtrasView";
import { PortaPeloChat, type AcoesDaPorta, type SessaoDaTela } from "@/components/ticketeria/PortaPeloChat";
import type { ResultadoDaConferencia } from "@/components/ticketeria/PortaView";
import { TelaEsperando } from "@/components/ticketeria/TelaEsperando";
import { perguntarATela } from "@/components/ticketeria/useReescrita";

const SEM_CONEXAO = "Sem conexão. Tente de novo.";
const enviar = (corpo: object): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });

/** A porta: quem confere os ingressos na entrada do evento. Lê o QR Code pela câmera, o código ou o nome, marca como usado uma vez só e mostra o resultado em verde, âmbar ou vermelho. */
export default function PortaPage() {
  const organizationId = useOrganizationId();
  const { push } = useRouter();
  const [estado, setEstado] = useState<{ lojaId: string; sessoes: SessaoDaTela[]; inicial: string } | null>(null);
  const [aviso, setAviso] = useState<{ texto: string; erro?: boolean } | null>(null);
  const lojaId = estado?.lojaId ?? "";

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const t = clienteDaTicketeria(createClient());
      const falhou = () => { if (ativo) setAviso({ texto: "Não foi possível carregar as sessões. Recarregue a página.", erro: true }); };
      const { data: loja, error } = await t.from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle();
      if (error) return falhou();
      if (!loja) { if (ativo) setAviso({ texto: "Nenhuma sessão para conferir" }); return; }
      const desde = new Date(Date.now() - 12 * 3600e3).toISOString();
      const [{ data: sessoes, error: semSessoes }, { data: eventos }, { data: locais }] = await Promise.all([
        t.from("ticketeria_sessoes").select("id, evento_id, local_id, inicio").eq("organization_id", organizationId).is("cancelada_em", null).gte("inicio", desde).order("inicio").limit(40),
        t.from("ticketeria_eventos").select("id, titulo").eq("loja_id", loja.id),
        t.from("ticketeria_locais").select("id, fuso").eq("loja_id", loja.id),
      ]);
      if (semSessoes) return falhou();
      if (!ativo) return;
      const titulo = new Map((eventos ?? []).map(e => [e.id, e.titulo]));
      const fuso = new Map((locais ?? []).map(l => [l.id, l.fuso]));
      const lista = (sessoes ?? []).map(s => {
        const z = fuso.get(s.local_id) ?? "America/Sao_Paulo";
        const dia = new Intl.DateTimeFormat("pt-BR", { timeZone: z, weekday: "short", day: "2-digit", month: "2-digit" }).format(new Date(s.inicio)).replace(".", "");
        return { id: s.id, eventoId: s.evento_id, inicio: Date.parse(s.inicio), rotulo: `${titulo.get(s.evento_id) ?? "Evento"} · ${dia[0].toUpperCase()}${dia.slice(1)} às ${horaNoFuso(s.inicio, z)}` };
      });
      if (!lista.length) return setAviso({ texto: "Nenhuma sessão para conferir" });
      // A sessão mais próxima de agora.
      const agora = Date.now();
      const perto = [...lista].sort((a, b) => Math.abs(a.inicio - agora) - Math.abs(b.inicio - agora))[0];
      setAviso(null); setEstado({ lojaId: loja.id, sessoes: lista, inicial: perto.id });
    })();
    return () => { ativo = false; };
  }, [organizationId]);

  const acoes = useMemo<AcoesDaPorta>(() => {
    const base = `/api/ticketeria/lojas/${lojaId}/porta`;
    const links = async (pedido: Promise<Response>, falha: string) => {
      try {
        const r = await pedido, d = (await r.json().catch(() => ({}))) as { links?: LinkDaEquipe[]; mensagem?: string };
        return r.ok && d.links ? d.links : { erro: d.mensagem ?? falha };
      } catch { return { erro: SEM_CONEXAO }; }
    };
    return {
      perguntarAIA: perguntarATela(lojaId, "porta"),
      abrir: push,
      async resumo(sessao) {
        // O resumo se atualiza na próxima conferência.
        try { const r = await fetch(`${base}?sessao=${sessao}`, { cache: "no-store" }); if (!r.ok) return null; const c = (await r.json()) as ResumoDaPorta & { blocos?: unknown }; return { ...c, blocos: lerPortaBlocos(c.blocos) }; } catch { return null; }
      },
      async conferir(sessao, codigo) {
        try {
          const r = await fetch(base, enviar({ sessao_id: sessao, codigo })), d = (await r.json().catch(() => ({}))) as ResultadoDaConferencia;
          return r.ok && "tipo" in d ? d : { erro: r.status === 403 ? "Só quem edita a Ticketeria confere ingressos." : "Não foi possível conferir agora. Tente de novo." };
        } catch { return { erro: SEM_CONEXAO }; }
      },
      async buscar(sessao, nome) {
        try {
          const r = await fetch(`${base}/buscar?sessao=${sessao}&q=${encodeURIComponent(nome)}`, { cache: "no-store" });
          return (r.ok ? resultadoDaBusca(await r.json().catch(() => null))?.achados : null) ?? { erro: "Não foi possível buscar agora. Tente de novo." };
        } catch { return { erro: SEM_CONEXAO }; }
      },
      async desfazer(sessao, codigo) {
        try {
          const r = await fetch(`${base}/desfazer`, enviar({ sessao_id: sessao, codigo })), d = r.ok ? resultadoDoDesfazer(await r.json().catch(() => null)) : null;
          return d ? frasesDoDesfazer(d) : r.status === 403 ? "Só quem edita a Ticketeria desfaz entradas." : "Não foi possível desfazer agora. Tente de novo.";
        } catch { return SEM_CONEXAO; }
      },
      links: sessao => links(fetch(`${base}/links?sessao=${sessao}`, { cache: "no-store" }), "Não foi possível carregar os links. Tente de novo."),
      criarLink: sessao => links(fetch(`${base}/links`, enviar({ sessao_id: sessao })), "Não foi possível criar o link. Tente de novo."),
      async desligarLink(id) { try { return (await fetch(`${base}/links/${id}`, { method: "DELETE" })).ok ? null : "Não foi possível desligar o link. Tente de novo."; } catch { return SEM_CONEXAO; } },
      ajustar: (evento, frase) => ajustarPagina(lojaId, evento, frase, "porta-blocos"),
      voltarAjuste: (evento, antes) => desfazerPagina(lojaId, evento, antes, "porta-blocos"),
    };
  }, [lojaId, push]);

  if (!estado) return <TelaEsperando titulo="Controle de entrada" aviso={aviso} carregando="Carregando as sessões" />;
  return <div className="flex min-h-full flex-col"><PortaPeloChat lojaId={estado.lojaId} hoje={hojeEmBrasilia()} sessoes={estado.sessoes} inicial={estado.inicial} acoes={acoes} /></div>;
}

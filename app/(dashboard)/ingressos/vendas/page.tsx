"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { temRecorte } from "@/lib/ticketeria/chat-dos-pedidos";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { PedidosPeloChat, type AcoesDosPedidos, type PaginaDeCompras } from "@/components/ticketeria/PedidosPeloChat";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import type { Receita } from "@/lib/ticketeria/paineis";
import type { PainelCalculado } from "@/lib/ticketeria/paineis-calculo";
import type { VendasDaLoja } from "@/lib/ticketeria/vendas";

type Estado = { lojaId: string; pessoa: string; vendas: VendasDaLoja & { ha_mais?: boolean }; abrir: PaginaDeCompras["compras"][number] | null };

/**
 * Os pedidos da loja: o que entrou, o que já pode sacar, as sessões e as compras, com o chat para achar, recortar, reenviar ingressos e pedir reembolso. Lê da rota do
 * servidor, que confere quem edita a Ticketeria. O resumo e as sessões vêm somados do banco; a lista de compras vem de 50 em 50, com o recorte aplicado no servidor.
 */
export default function VendasPage() {
  const organizationId = useOrganizationId();
  const [estado, setEstado] = useState<Estado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [semLoja, setSemLoja] = useState(false);

  const lerVendas = useCallback(async (lojaId: string) => {
    const r = await fetch(`/api/ticketeria/lojas/${lojaId}/vendas`, { cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    return (await r.json()) as Estado["vendas"];
  }, []);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const supabase = createClient();
      const [{ data: loja, error }, { data: sessao }] = await Promise.all([clienteDaTicketeria(supabase).from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle(), supabase.auth.getSession()]);
      if (!ativo) return;
      if (error) { setErro("Não foi possível carregar os pedidos. Recarregue a página."); return; }
      if (!loja) { setSemLoja(true); return; }
      try {
        // A busca do topo leva a ?compra=<id>: a página já abre com ela. Se não está entre as mais recentes, lê só essa compra.
        const id = new URLSearchParams(window.location.search).get("compra");
        const vendas = await lerVendas(loja.id);
        let abrir = id ? vendas.compras.find(c => c.id === id) ?? null : null;
        if (id && !abrir) {
          const r = await fetch(`/api/ticketeria/lojas/${loja.id}/vendas/compras?id=${encodeURIComponent(id)}`, { cache: "no-store" });
          if (r.ok) abrir = ((await r.json()) as PaginaDeCompras).compras[0] ?? null;
        }
        if (ativo) { setErro(null); setEstado({ lojaId: loja.id, pessoa: sessao.session?.user.id ?? "", vendas, abrir }); }
      } catch {
        if (ativo) setErro("Não foi possível carregar os pedidos. Só quem edita a Ticketeria vê esta página.");
      }
    })();
    return () => { ativo = false; };
  }, [organizationId, lerVendas]);

  const lojaId = estado?.lojaId ?? "";
  const acoes = useMemo<AcoesDosPedidos>(() => {
    const base = `/api/ticketeria/lojas/${lojaId}`;
    const enviar = async (endereco: string): Promise<{ ok: true } | { erro: string }> => {
      try {
        const r = await fetch(endereco, { method: "POST" });
        if (r.ok) return { ok: true };
        const d = (await r.json().catch(() => ({}))) as { aviso?: string };
        return { erro: d.aviso ?? (r.status === 429 ? "Muitos pedidos seguidos. Espere um minuto." : "Não deu agora. Tente de novo em instantes.") };
      } catch {
        return { erro: "Sem conexão. Tente de novo." };
      }
    };
    return {
      async buscar(recorte, pagina) {
        try {
          const endereco = `${base}/vendas/compras`;
          const r = temRecorte(recorte)
            ? await fetch(endereco, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ recorte, pagina }) })
            : await fetch(`${endereco}?${new URLSearchParams({ pagina: String(pagina), filtro: recorte.situacao })}`, { cache: "no-store" });
          return r.ok ? ((await r.json()) as PaginaDeCompras) : null;
        } catch {
          return null;
        }
      },
      reenviar: compra => enviar(`${base}/vendas/compras/${compra}/reenviar`),
      abrirReembolso: compra => enviar(`${base}/vendas/compras/${compra}/reembolso`),
      async tentarDeNovo(reembolso) {
        let resultado: { ok: true } | { erro: string };
        try {
          const r = await fetch(`${base}/reembolsos/${reembolso}/tentar-de-novo`, { method: "POST" });
          const d = (await r.json().catch(() => ({}))) as { reembolso?: string };
          // A rota responde 200 também quando o estorno falha de novo: só "estornado" é dinheiro devolvido.
          resultado = r.ok && d.reembolso === "estornado" ? { ok: true }
            : { erro: r.ok ? "O estorno não saiu desta vez. Veja a situação em Reembolsos." : r.status === 409 ? "Este reembolso não pode mais ser tentado de novo." : r.status === 503 ? "O estorno ainda não está disponível. Fale com o suporte do Jards." : "Não foi possível tentar de novo. Tente mais tarde." };
        } catch {
          resultado = { erro: "Sem conexão. Tente de novo." };
        }
        // O reembolso mudou a compra, os totais e a fila: lê tudo de novo.
        await lerVendas(lojaId).then(vendas => setEstado(e => (e ? { ...e, vendas } : e))).catch(() => undefined);
        return resultado;
      },
      async perguntarAIA(frase, recorte, aberta, montagem) {
        try {
          const r = await fetch(`${base}/vendas/chat`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ frase, recorte: { ...recorte, busca: null }, aberta, montagem }) });
          return r.ok ? await r.json() : { aviso: "Não deu agora. Tente de novo." };
        } catch {
          return { aviso: "Sem conexão. Tente de novo." };
        }
      },
      async calcular(receitas) {
        try {
          const r = await fetch(`${base}/paineis`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lista: receitas.map(receita => ({ receita })) }) });
          return r.ok ? ((await r.json()) as { paineis: ({ painel: PainelCalculado } | null)[] }).paineis.map(p => p?.painel ?? null) : null;
        } catch {
          return null;
        }
      },
      async perguntarPainel(pergunta) {
        try {
          const r = await fetch(`${base}/paineis`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pergunta }) });
          const d = (await r.json().catch(() => ({}))) as { receita?: Receita; id?: string; painel?: PainelCalculado; falta?: { motivo: string; alternativas: string[] }; erro?: string };
          // O período e o evento ditos na pergunta valem mais do que os do painel pronto.
          if (r.ok && d.receita && d.painel) return { receita: { ...d.receita, periodo: d.painel.periodo, evento: d.painel.evento?.id ?? null }, pronto: Boolean(d.id) };
          if (d.falta) return { aviso: d.falta.motivo, alternativas: d.falta.alternativas };
          return { aviso: r.status === 429 || d.erro === "ocupada" ? "Muitos pedidos seguidos. Espere um minuto." : d.erro === "desligada" ? "A IA está desligada. Dá para trazer vendas, ingressos ou compras, por dia, evento ou canal." : "Não consegui montar esse dado. Diga o que medir e o período." };
        } catch {
          return { aviso: "Sem conexão. Tente de novo." };
        }
      },
    };
  }, [lojaId, lerVendas]);

  return (
    <div className="flex min-h-full flex-col">
      <ListPageHeader title="Pedidos" />
      {erro ? <p role="alert" className="mx-4 mt-4 rounded border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B] md:mx-8" style={{ borderColor: "#B23B3B47" }}>{erro}</p>
        : semLoja ? <p className="mx-4 mt-5 rounded border bg-white px-4 py-16 text-center text-[0.875rem] text-black/55 md:mx-8" style={{ borderColor: "rgba(13,13,13,.08)" }}>Nenhuma venda ainda</p>
        : !estado ? <div aria-busy="true" className="grid flex-1 place-items-center py-16"><PolvoCarregando tamanho={72} rotulo="Carregando os pedidos" /></div>
        : <PedidosPeloChat lojaId={estado.lojaId} pessoa={estado.pessoa} vendas={estado.vendas} haMais={Boolean(estado.vendas.ha_mais)} hoje={hojeEmBrasilia()} enderecoDoPedido={id => `${window.location.origin}/pedido/${id}`} abrirCompra={estado.abrir} acoes={acoes} />}
    </div>
  );
}

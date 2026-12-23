"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { mensagemDoErroDeGravarCupom, situacaoDoCupom } from "@/lib/ticketeria/cupom";
import { instanteNoFuso } from "@/lib/ticketeria/eventos";
import { lerDadosDosCupons, type DadosDosCupons } from "@/lib/ticketeria/cupons-dados";
import type { CupomDoChat, MudancaNoCupom } from "@/lib/ticketeria/chat-dos-cupons";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { CuponsPeloChat, type AcoesDosCupons } from "@/components/ticketeria/CuponsPeloChat";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";

type Tudo = DadosDosCupons & { usos: Record<string, number>; loja: string | null };

/** Vale até o fim do dia escolhido, no horário de Brasília. */
const fimDoDia = (d: string | null) => (d ? instanteNoFuso(d, "23:59", "America/Sao_Paulo") : null);

/** Os cupons de desconto da loja, criados e mudados pelo chat: o código que o comprador digita, o desconto, a que vale, quantas vezes foi usado e até quando. */
export default function CuponsPage() {
  const organizationId = useOrganizationId();
  const podeEditar = podeEditarATicketeria(useOrganizationRole());
  const [dados, setDados] = useState<Tudo | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const ler = useCallback(async (): Promise<Tudo | null> => {
    if (!organizationId) return null;
    const t = clienteDaTicketeria(createClient());
    const [d, pe, lo] = await Promise.all([
      lerDadosDosCupons(t, organizationId),
      t.from("ticketeria_pedidos").select("cupom_id, situacao, reservado_ate").eq("organization_id", organizationId).not("cupom_id", "is", null),
      t.from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle(),
    ]);
    if (!d || pe.error) return null;
    const agora = Date.now();
    const usos: Record<string, number> = {};
    for (const p of pe.data ?? []) if (p.cupom_id && (p.situacao === "pago" || (p.situacao === "aguardando_pagamento" && Date.parse(p.reservado_ate) > agora))) usos[p.cupom_id] = (usos[p.cupom_id] ?? 0) + 1;
    return { ...d, usos, loja: lo.data?.id ?? null };
  }, [organizationId]);

  const mostrar = useCallback((d: Tudo | null) => {
    if (d) setDados(d);
    setErro(d ? null : "Não foi possível carregar os cupons. Recarregue a página.");
  }, []);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void ler().then(d => { if (ativo) mostrar(d); });
    return () => { ativo = false; };
  }, [organizationId, ler, mostrar]);

  const loja = dados?.loja ?? null;
  const acoes = useMemo<AcoesDosCupons>(() => ({
    async criar(r, codigo) {
      if (!organizationId || !r.desconto || !r.evento) return { erro: "Falta o desconto ou o evento." };
      const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_cupons")
        .insert({ organization_id: organizationId, evento_id: r.evento, ingresso_id: r.ingresso, codigo, tipo: r.desconto.tipo, valor: r.desconto.valor, limite_usos: r.limite, valido_ate: fimDoDia(r.ate) }).select("id").single();
      if (error || !data) return { erro: mensagemDoErroDeGravarCupom(error ?? {}) };
      mostrar(await ler());
      return { id: data.id };
    },
    async mudar(id: string, m: MudancaNoCupom) {
      const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_cupons").update({
        ...(m.desconto ? { tipo: m.desconto.tipo, valor: m.desconto.valor } : {}), ...(m.ingresso !== undefined ? { ingresso_id: m.ingresso } : {}),
        ...(m.limite !== undefined ? { limite_usos: m.limite } : {}), ...(m.ate !== undefined ? { valido_ate: fimDoDia(m.ate) } : {}), ...(m.ativo !== undefined ? { ativo: m.ativo } : {}),
      }).eq("id", id).select("id");
      if (error) return mensagemDoErroDeGravarCupom(error);
      if (!data?.length) return "Você não pode mudar a Ticketeria desta organização.";
      mostrar(await ler());
      return null;
    },
    async perguntarAIA(frase, rascunho, foco) {
      if (!loja) return { fora: true };
      try {
        const r = await fetch(`/api/ticketeria/lojas/${loja}/cupons`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ frase, rascunho, foco }) });
        return r.ok ? await r.json() : { aviso: "Não deu agora. Tente de novo." };
      } catch {
        return { aviso: "Sem conexão. Tente de novo." };
      }
    },
  }), [organizationId, loja, ler, mostrar]);

  const situacaoDe = (c: CupomDoChat) => situacaoDoCupom({ ativo: c.ativo, valido_ate: fimDoDia(c.ate), limite_usos: c.limite, usos: dados?.usos[c.id] ?? 0 });

  return (
    <div className="flex min-h-full flex-col">
      <ListPageHeader title="Cupons" />
      {erro && <p role="alert" className="mx-4 mt-4 rounded border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B] md:mx-8" style={{ borderColor: "#B23B3B47" }}>{erro}</p>}
      {dados === null ? !erro && (
        <div aria-busy="true" className="grid flex-1 place-items-center py-16"><PolvoCarregando tamanho={72} rotulo="Carregando os cupons" /></div>
      ) : dados.eventos.length === 0 && dados.cupons.length === 0 ? (
        <main className="px-4 py-5 md:px-8 md:py-6"><p className="rounded border bg-white px-4 py-10 text-center text-[0.8125rem] text-black/55" style={{ borderColor: "rgba(13,13,13,.08)" }}>Crie um evento primeiro: o cupom vale para os ingressos de um evento.</p></main>
      ) : (
        <CuponsPeloChat lojaId={loja} dados={dados} usos={dados.usos} situacaoDe={situacaoDe} hoje={hojeEmBrasilia()} podeEditar={podeEditar} acoes={acoes} />
      )}
    </div>
  );
}

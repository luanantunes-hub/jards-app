"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { TelaEsperando } from "@/components/ticketeria/TelaEsperando";
import { TelaNova, type AcoesDaTelaNova } from "@/components/ticketeria/TelaNova";
import { MAX_TELAS, enderecoDaTela, guardarMenu, montarMenu, nomeLivre, novoId } from "@/lib/ticketeria/meu-espaco";
import { espacoAgora, guardarParte, pedidoLido, useMeuEspaco } from "@/lib/ticketeria/meu-espaco-guardado";
import { acoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { trocarNoEspaco } from "@/lib/ticketeria/pedir-ao-app";
import type { Proposta } from "@/lib/ticketeria/telas-proprias";

/** Criar uma tela só da pessoa. O pedido pode vir do chat de qualquer página (lib/ticketeria/pedir-ao-app.ts). */
export default function TelaNovaPage() {
  const organizationId = useOrganizationId(), router = useRouter();
  const { carregado, falhou, lojaId, pessoa, pedidoDeTela, espaco } = useMeuEspaco(organizationId);
  // O pedido sai da fila assim que a página o recebe; ela guarda o dela.
  const [pedido, setPedido] = useState(pedidoDeTela);
  if (pedidoDeTela && pedidoDeTela !== pedido) setPedido(pedidoDeTela);
  useEffect(() => { if (carregado && pedidoDeTela) pedidoLido(); }, [carregado, pedidoDeTela]);

  const acoes = useMemo<AcoesDaTelaNova>(() => ({
    ...acoesDaMontagem(lojaId ?? "", organizationId ?? ""),
    desistir: () => router.push("/ingressos"),
    async propor(frase) {
      try {
        const r = await fetch(`/api/ticketeria/lojas/${lojaId}/telas/propor`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ frase }) });
        return r.ok ? ((await r.json()) as { propostas?: Proposta[]; nao_da?: string; teto?: boolean; desligada?: boolean }) : { aviso: "Não deu agora. Tente de novo." };
      } catch { return { aviso: "Sem conexão. Tente de novo." }; }
    },
    async criar(nome, montagem, onde) {
      const telas = espacoAgora().espaco.telas;
      if (telas.length >= MAX_TELAS) return `Você já tem ${MAX_TELAS} telas. Apague uma para criar outra.`;
      const nova = { id: novoId("minha-"), nome: nomeLivre(nome, telas), padrao: montagem }, href = enderecoDaTela(nova.id);
      if (!(await trocarNoEspaco("telas", [...telas, nova], `A tela ${nova.nome} foi criada`, href))) return "Não deu para criar a tela. Tente de novo.";
      if (onde !== "menu") {
        const depois = espacoAgora().espaco, outros = montarMenu(depois).dentro.map(i => i.href).filter(h => h !== href);
        await guardarParte("menu", guardarMenu(depois, onde === "fora" ? outros : [outros[0], href, ...outros.slice(1)]));
      }
      router.push(href);
      return null;
    },
  }), [lojaId, organizationId, router]);

  if (!carregado || !organizationId) return <TelaEsperando titulo="Tela nova" aviso={null} carregando="Carregando" />;
  if (falhou || !lojaId) return <TelaEsperando titulo="Tela nova" aviso={{ texto: "Só quem edita a Ticketeria cria telas. Se é o seu caso, recarregue a página.", erro: true }} carregando="" />;
  return <div className="flex min-h-full flex-col"><TelaNova lojaId={lojaId} pessoa={pessoa} pedido={pedido} nomesUsados={n => nomeLivre(n, espaco.telas)} acoes={acoes} /></div>;
}

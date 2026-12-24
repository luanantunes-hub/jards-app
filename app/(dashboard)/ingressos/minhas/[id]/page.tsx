"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { MinhaTelaPeloChat } from "@/components/ticketeria/MinhaTelaPeloChat";
import { TelaEsperando } from "@/components/ticketeria/TelaEsperando";
import { perguntarATela } from "@/components/ticketeria/useReescrita";
import { useMeuEspaco } from "@/lib/ticketeria/meu-espaco-guardado";
import { telaPropria } from "@/lib/ticketeria/montagem";
import { acoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { apagarTela } from "@/lib/ticketeria/pedir-ao-app";

/** Uma tela que a pessoa criou (lib/ticketeria/meu-espaco.ts). Só ela a vê. */
export default function MinhaTelaPage() {
  const organizationId = useOrganizationId(), { id } = useParams<{ id: string }>();
  const { espaco, carregado, falhou, lojaId, pessoa } = useMeuEspaco(organizationId);
  const minha = espaco.telas.find(t => t.id === id), assinatura = minha ? JSON.stringify(minha) : "";
  const tela = useMemo(() => (assinatura ? telaPropria(JSON.parse(assinatura)) : null), [assinatura]);
  const acoes = useMemo(() => ({ ...acoesDaMontagem(lojaId ?? "", organizationId ?? ""), perguntarAIA: perguntarATela(lojaId ?? "", "minha") }), [lojaId, organizationId]);

  if (tela && minha && lojaId && carregado && !falhou) return <div className="flex min-h-full flex-col"><MinhaTelaPeloChat key={id} tela={tela} nome={minha.nome} lojaId={lojaId} pessoa={pessoa} acoes={acoes} aoApagar={() => void apagarTela(minha.id, minha.nome)} /></div>;
  if (!carregado || !organizationId) return <TelaEsperando titulo={minha?.nome ?? "Minha tela"} aviso={null} carregando="Carregando a tela" />;
  if (falhou) return <TelaEsperando titulo="Minha tela" aviso={{ texto: "Não foi possível carregar esta tela. Recarregue a página.", erro: true }} carregando="" />;
  return (
    <div className="flex min-h-full flex-col">
      <ListPageHeader title="Tela não encontrada" />
      <div className="mx-4 mt-5 grid justify-items-center gap-3 rounded-xl border border-black/[.08] bg-white px-4 py-16 text-center text-[0.875rem] text-black/55 md:mx-8">
        <p className="m-0">Esta tela foi apagada, ou é de outra pessoa: cada um só vê as que criou.</p>
        <Link href="/ingressos/minhas/nova" className="rounded-xl bg-[#1C0E33] px-4 py-2 text-[0.8125rem] text-white transition hover:bg-[#2D1A53]">Criar uma tela</Link>
      </div>
    </div>
  );
}

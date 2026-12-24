"use client";

import { TetoDaIA } from "@/components/ticketeria/TetoDaIA";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { DetailPageSkeleton } from "@/components/ui/DetailPagePrimitives";
import { VenderView } from "@/components/ticketeria/VenderView";
import { AssistentePequeno } from "@/components/ticketeria/AssistenteDaProgramacao";
import { DuvidaDoChat } from "@/components/ticketeria/DuvidaDoChat";
import { depoisDeAdicionar, type EscolhasDaLoja } from "@/lib/ticketeria/menu";
import { CAIXAS, type Caixa } from "@/lib/ticketeria/vender";
import { DICA_DE_VENDAS, lerPedidoDeVendas, type RespostaDeVendas } from "@/lib/ticketeria/escolher-canal";
import { ConversaDoChat } from "@/components/ticketeria/ConversaDoChat";
import { useConversa } from "@/components/ticketeria/useConversa";
import { pedePainel } from "@/lib/ticketeria/conversa";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { PeDoChat } from "@/components/ticketeria/PeDoChat";
import { abrirConversa, conversaAberta, focarChat } from "@/lib/ticketeria/conversa-aberta";

const TUDO: EscolhasDaLoja = { canais: null, usaEspacos: null };

/**
 * Vendas: as formas de vender, em caixas (a Bilheteria, o site, o widget, o link de cada sessão e as que vêm por aí). Abrir uma caixa leva à página dela; se a caixa é
 * um canal que a loja ainda não usava (a Bilheteria, o site), abrir a adiciona, como o "+" da barra de abas fazia.
 * A escolha também é pelo chat (Luan, 18/12/2026: "transformar essa escolha em IA"): a pessoa diz como quer vender, as caixas
 * certas ganham destaque (viram as referências) e o acompanhamento em cima do chat oferece abrir. O que o leitor não entende vira acompanhamento.
 */
export default function VenderPage() {
  const organizationId = useOrganizationId();
  const router = useRouter();
  const [loja, setLoja] = useState<{ id: string; escolhas: EscolhasDaLoja } | null | undefined>(undefined);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [destaque, setDestaque] = useState<string[]>([]);

  const conversa = useConversa(loja?.id ?? null, "Vendas");

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const { data } = await clienteDaTicketeria(createClient()).from("ticketeria_lojas").select("id, canais, usa_espacos").eq("organization_id", organizationId).maybeSingle();
      if (ativo) setLoja(data ? { id: data.id, escolhas: { canais: data.canais, usaEspacos: data.usa_espacos } } : null);
    })();
    return () => { ativo = false; };
  }, [organizationId]);

  async function abrir(caixa: Caixa) {
    if (!caixa.href) return;
    if (loja && caixa.canal && loja.escolhas.canais !== null && !loja.escolhas.canais.includes(caixa.canal)) {
      const novas = depoisDeAdicionar(loja.escolhas, { rotulo: caixa.titulo, href: caixa.href, grava: { canal: caixa.canal } });
      const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_lojas").update({ canais: novas.canais, usa_espacos: novas.usaEspacos }).eq("id", loja.id);
      if (!error) setLoja({ id: loja.id, escolhas: novas });
    }
    router.push(caixa.href);
  }

  /** O chat de Vendas: lê a frase aqui mesmo (sem custo de IA) e responde sempre, abrindo a caixa ou com o acompanhamento. */
  const pedir = (frase: string): Promise<RespostaDeVendas> => {
    setDuvida(null);
    if (conversa.tentar(frase)) { abrirConversa(); setDestaque([]); return Promise.resolve({}); }
    conversa.fechar();
    return Promise.resolve(lerPedidoDeVendas(frase, loja?.escolhas ?? TUDO));
  };
  const responder = (r: RespostaDeVendas) => {
    const caixa = r.abrir ? CAIXAS.find(c => c.id === r.abrir) : undefined;
    if (caixa) { void abrir(caixa); return; }
    setDuvida(r.duvida ?? null);
    setDestaque(r.destaque ?? []);
    // Leva a galeria até a primeira caixa apontada, para a referência ficar à vista.
    const primeira = r.destaque?.[0];
    if (primeira) requestAnimationFrame(() => document.querySelector(`[data-caixa="${primeira}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  const limpar = () => { setDuvida(null); setDestaque([]); };

  if (!organizationId || loja === undefined) return <DetailPageSkeleton />;
  return (
    <div className="flex min-h-full flex-col">
      <h1 className="sr-only">Vendas</h1>
      {/* Como na Programação: a galeria acima e o chat recolhido no pé da área, na mesma largura (até 68rem, encostado à esquerda). */}
      <div className="flex flex-1 flex-col px-4 pt-6 md:pl-8 md:pr-12 md:pt-8">
        <div className="flex w-full max-w-[68rem] flex-1 flex-col gap-6">
          <VenderView loja={loja?.escolhas ?? TUDO} onAbrir={caixa => void abrir(caixa)} destaque={destaque} />
          <PeDoChat sangra temConversa={conversa.turnos.length > 0} aoFecharDuvida={duvida ? limpar : undefined}
            conversa={<ConversaDoChat conversa={conversa} aoSeguir={frase => { if (pedePainel(frase)) void pedir(frase).then(responder); else conversa.perguntar(frase); focarChat(); }} />}
            teto={<TetoDaIA aoRepetir={frase => { void pedir(frase).then(responder); focarChat(); }} />}
            duvida={duvida && <DuvidaDoChat duvida={duvida} aoFechar={limpar} aoResponder={frase => { void pedir(frase).then(responder); if (conversaAberta()) focarChat(); }} />}
            campo={visivel => <AssistentePequeno pedir={pedir} dica={DICA_DE_VENDAS} etiqueta={null} aoLimpar={limpar} aoResponder={responder} aoAtender={limpar} className="w-full" visivel={visivel} />} />
        </div>
      </div>
    </div>
  );
}

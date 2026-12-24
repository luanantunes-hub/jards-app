"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import { ReembolsosDeVendas, ResumoDeVendas, SessoesDeVendas } from "@/components/ticketeria/VendasView";
import type { VendasDaLoja } from "@/lib/ticketeria/vendas";

const NOMES = { resumo: "o resumo das vendas", sessoes: "as sessões", reembolsos: "os reembolsos" } as const;
export const VAZIAS = { sessoes: "Nenhuma sessão com vendas até agora.", reembolsos: "Nenhum pedido de reembolso até agora." } as const;

/** O desenho dos blocos de Pedidos fora de Pedidos. `vendas`: undefined = carregando, null = não deu. */
export function partesDePedidos(vendas: VendasDaLoja | null | undefined, abrirReembolso: (id: string) => void): Record<keyof typeof NOMES, ReactNode> {
  const caixa = (id: keyof typeof NOMES, dentro: ReactNode) => <section aria-label={NOMES[id]} aria-busy={vendas === undefined} className="grid min-h-[7rem] place-items-center rounded-xl border border-black/[.08] bg-white px-6 py-6 text-center text-[0.8125rem] text-black/55">{dentro}</section>;
  if (!vendas) {
    const espera = (id: keyof typeof NOMES) => caixa(id, vendas === undefined ? <PolvoCarregando tamanho={48} rotulo={`Carregando ${NOMES[id]}`} /> : `Não foi possível carregar ${NOMES[id]}`);
    return { resumo: espera("resumo"), sessoes: espera("sessoes"), reembolsos: espera("reembolsos") };
  }
  return {
    resumo: <ResumoDeVendas resumo={vendas.resumo} />,
    sessoes: vendas.sessoes.length ? <SessoesDeVendas sessoes={vendas.sessoes} /> : caixa("sessoes", VAZIAS.sessoes.slice(0, -1)),
    reembolsos: vendas.reembolsos.length ? <ReembolsosDeVendas reembolsos={vendas.reembolsos} onTentarDeNovo={abrirReembolso} /> : caixa("reembolsos", VAZIAS.reembolsos.slice(0, -1)),
  };
}

/** Os blocos de Pedidos em outra tela: as vendas só são lidas quando há um deles. O reembolso que falhou se resolve em Pedidos, onde está a confirmação. */
export function usePecasDePedidos(lojaId: string, ligado: boolean): Record<keyof typeof NOMES, ReactNode> {
  const router = useRouter();
  const [vendas, setVendas] = useState<VendasDaLoja | null | undefined>(undefined);
  const falta = ligado && vendas === undefined;
  useEffect(() => {
    if (!falta) return;
    let ativo = true;
    void fetch(`/api/ticketeria/lojas/${lojaId}/vendas`, { cache: "no-store" }).then(r => (r.ok ? (r.json() as Promise<VendasDaLoja>) : null)).catch(() => null).then(v => { if (ativo) setVendas(v); });
    return () => { ativo = false; };
  }, [falta, lojaId]);
  return partesDePedidos(vendas, id => {
    const codigo = vendas?.reembolsos.find(r => r.id === id)?.codigo;
    const compra = vendas?.compras.find(c => c.codigo === codigo);
    router.push(compra ? `/ingressos/vendas?compra=${encodeURIComponent(compra.id)}` : "/ingressos/vendas");
  });
}

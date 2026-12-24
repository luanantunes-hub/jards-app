"use client";

import { useEffect, useState, type ReactNode } from "react";
import { EsperaDaLoja } from "@/components/ticketeria/ListaDeEsperaView";
import { usePecasDePedidos } from "@/components/ticketeria/PecasDePedidos";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import { NumerosDoPublico } from "@/components/ticketeria/PublicoView";
import type { EsperaDaLoja as Espera } from "@/lib/ticketeria/espera";
import { temPecaDePedidos, type Montagem } from "@/lib/ticketeria/montagem";
import type { PublicoDaLoja } from "@/lib/ticketeria/publico";

/** Lê só quando há o bloco na tela. undefined = carregando; null = não deu. */
function useLeitura<T>(endereco: string, ligado: boolean): T | null | undefined {
  const [lido, setLido] = useState<{ endereco: string; valor: T | null } | null>(null);
  const falta = ligado && lido?.endereco !== endereco;
  useEffect(() => {
    if (!falta) return;
    let ativo = true;
    void fetch(endereco, { cache: "no-store" }).then(r => (r.ok ? (r.json() as Promise<T>) : null)).catch(() => null).then(valor => { if (ativo) setLido({ endereco, valor }); });
    return () => { ativo = false; };
  }, [falta, endereco]);
  return lido?.endereco === endereco ? lido.valor : undefined;
}
const Caixa = ({ nome, falhou }: { nome: string; falhou: boolean }) => (
  <section aria-label={nome} aria-busy={!falhou} className="grid min-h-[7rem] place-items-center rounded-xl border border-black/[.08] bg-white px-6 py-6 text-center text-[0.8125rem] text-black/55">
    {falhou ? `Não foi possível carregar ${nome}` : <PolvoCarregando tamanho={48} rotulo={`Carregando ${nome}`} />}
  </section>
);

/** O desenho dos blocos de uma tela criada pela pessoa: os mesmos das telas de origem, só para ver. */
export function usePecasDaTelaPropria(lojaId: string, montagem: Montagem): Record<string, ReactNode> {
  const tem = (id: string) => montagem.some(i => "peca" in i && i.peca === id);
  const vendas = usePecasDePedidos(lojaId, temPecaDePedidos(montagem));
  const publico = useLeitura<PublicoDaLoja>(`/api/ticketeria/lojas/${lojaId}/publico`, tem("publico"));
  const espera = useLeitura<Espera>(`/api/ticketeria/lojas/${lojaId}/espera`, tem("fila"));
  return {
    ...vendas,
    publico: publico ? <NumerosDoPublico resumo={publico.resumo} /> : <Caixa nome="os números do público" falhou={publico === null} />,
    fila: espera ? <EsperaDaLoja sessoes={espera.sessoes} /> : <Caixa nome="a fila de espera" falhou={espera === null} />,
  };
}

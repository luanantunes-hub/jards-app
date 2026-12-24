"use client";

import { useEffect, useState } from "react";
import { ouvirLugares } from "@/components/ticketeria/lugares-mudaram";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import type { Casa } from "@/lib/ticketeria/costume-da-casa";
import { emPaginas, porIds } from "@/lib/ticketeria/paginas";

/** Quanto do passado basta para saber o jeito da casa. */
const SESSOES = 300, INGRESSOS = 200;

const SEM_PASSADO: Casa = { eventos: [], locais: [], salas: [], setores: [], sessoes: [], ingressos: [], lotes: [] };

/** O que a casa fez por último, para o que é novo já vir posto. Null enquanto não chegou; se não deu para ler, vem sem passado, e a tela pergunta como antes. */
export function useCasa(organizationId: string | null, ligado = true): Casa | null {
  const [casa, setCasa] = useState<Casa | null>(null);
  useEffect(() => {
    if (!organizationId || !ligado) return;
    let ativo = true;
    const ler = async () => {
      const t = clienteDaTicketeria(createClient());
      const [locais, salas, setores, sessoes, ingressos] = await Promise.all([
        t.from("ticketeria_locais").select("id, nome, fuso, arquivado").eq("organization_id", organizationId).order("nome"),
        t.from("ticketeria_salas").select("id, local_id, nome, ordem, arquivado").eq("organization_id", organizationId).order("ordem"),
        emPaginas<Casa["setores"][number]>((de, ate) => t.from("ticketeria_setores").select("id, local_id, sala_id, nome, lugares, arquivado").eq("organization_id", organizationId).order("ordem").order("id").range(de, ate)),
        t.from("ticketeria_sessoes").select("evento_id, local_id, sala_id, inicio, fim, abertura_portas").eq("organization_id", organizationId).is("cancelada_em", null).order("inicio", { ascending: false }).limit(SESSOES),
        t.from("ticketeria_ingressos").select("id, evento_id, setor_id, nome, categoria, limite_por_pedido, publico, ordem, arquivado, meia_de").eq("organization_id", organizationId).eq("arquivado", false).order("created_at", { ascending: false }).limit(INGRESSOS),
      ]);
      // Cheia, a leitura pode ter cortado o evento mais antigo no meio: ele fica de fora.
      const lidos = (ingressos.data ?? []) as Casa["ingressos"][number][], cortado = lidos.length === INGRESSOS ? lidos.at(-1)!.evento_id : null, inteiros = lidos.filter(i => i.evento_id !== cortado);
      const [lotes, eventos] = await Promise.all([
        porIds(inteiros.map(i => i.id), (ids, de, ate) => t.from("ticketeria_lotes").select("id, ingresso_id, nome, ordem, preco_centavos, quantidade, vendas_inicio, vendas_fim").in("ingresso_id", ids).order("id").range(de, ate)),
        porIds([...new Set(inteiros.map(i => i.evento_id))], (ids, de, ate) => t.from("ticketeria_eventos").select("id, titulo").in("id", ids).order("id").range(de, ate)),
      ]);
      if (![locais, salas, setores, sessoes, ingressos, lotes, eventos].some(r => r.error)) { if (ativo) setCasa({ locais: locais.data ?? [], salas: salas.data ?? [], setores: setores.data, sessoes: sessoes.data ?? [], ingressos: inteiros, lotes: lotes.data, eventos: eventos.data }); } else throw new Error("leitura");
    };
    const tentar = () => void ler().catch(() => { if (ativo) setCasa(c => c ?? SEM_PASSADO); });
    tentar();
    const parar = ouvirLugares(tentar);
    return () => { ativo = false; parar(); };
  }, [organizationId, ligado]);
  return casa;
}

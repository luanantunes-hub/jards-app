"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { ehElenco } from "@/lib/ticketeria/conteudos";
import { juntarNomes } from "@/lib/ticketeria/chat-de-tela";

const LINK = "rounded underline underline-offset-2 hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]";

/** Na tela do evento: o que a página dele mostra sozinha (elenco, notícias…), com o caminho para ligar mais. Só aparece quando a casa já tem cadastros. */
export function ConteudosDoEvento({ lojaId, eventoId }: { lojaId: string; eventoId: string }) {
  const [cadastros, setCadastros] = useState<{ nome: string; quantos: number }[] | null>(null);
  useEffect(() => {
    let ativo = true;
    void (async () => {
      const t = clienteDaTicketeria(createClient());
      const { data: conteudos } = await t.from("ticketeria_conteudos").select("id, nome").eq("loja_id", lojaId).order("ordem").order("created_at");
      if (!conteudos?.length) return;
      const { data: itens } = await t.from("ticketeria_conteudo_itens").select("conteudo_id").in("conteudo_id", conteudos.map(c => c.id)).contains("eventos", [eventoId]).limit(1000);
      if (ativo && itens) setCadastros(conteudos.map(c => ({ nome: c.nome, quantos: itens.filter(i => i.conteudo_id === c.id).length })));
    })();
    return () => { ativo = false; };
  }, [lojaId, eventoId]);

  if (!cadastros) return null;
  const com = cadastros.filter(c => c.quantos), primeiro = cadastros.find(c => ehElenco(c.nome)) ?? cadastros[0];
  return (
    <p className="mb-6 max-w-2xl text-[0.8125rem] leading-relaxed text-black/55">
      {com.length ? <>Ligados a este evento: {juntarNomes(com.map(c => `${c.nome} (${c.quantos})`))}. </> : <>{primeiro.nome} pode aparecer na página deste evento. </>}
      <a href={`/ingressos/conteudos?evento=${eventoId}`} className={LINK}>{com.length ? "Ver em Conteúdos" : "Ligar em Conteúdos"}</a>
    </p>
  );
}

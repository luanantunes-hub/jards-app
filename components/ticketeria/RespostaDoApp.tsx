"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { useMeuEspaco } from "@/lib/ticketeria/meu-espaco-guardado";
import { ligarNavegacao, mudarRecado, ouvirRecado, recadoAgora, tentarNoApp } from "@/lib/ticketeria/pedir-ao-app";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]";

/** O que está em cima do campo quando o pedido foi sobre o menu, uma tela da pessoa ou a memória: o que mudou com “Desfazer”, uma pergunta com respostas prontas, ou o que espera um sim. */
export function useRecadoDoApp() {
  const router = useRouter(), caminho = usePathname();
  useMeuEspaco(useOrganizationId());
  useEffect(() => ligarNavegacao(href => router.push(href)), [router]);
  const recado = useSyncExternalStore(ouvirRecado, recadoAgora, () => null);
  return recado?.em === caminho ? recado : null;
}

export function RespostaDoApp({ className = "mb-2" }: { className?: string }) {
  const recado = useRecadoDoApp();
  const [ocupado, setOcupado] = useState(false);
  if (!recado) return null;
  const fazer = async (f: () => Promise<unknown>) => { setOcupado(true); await f(); setOcupado(false); };
  const voltar = () => fazer(async () => { const ok = await recado.volta!(); mudarRecado(ok ? null : { texto: "Não deu para desfazer. Tente de novo.", em: recado.em }); });
  if (!recado.opcoes && !recado.sim) {
    return (
      <p role="status" aria-live="polite" className={`painel-entra flex items-center gap-1 text-left text-[0.75rem] ${className}`}>
        <span className="min-w-0 text-[#5B4596] [overflow-wrap:anywhere]">{recado.texto}</span>
        {recado.volta && <button type="button" disabled={ocupado} onClick={() => void voltar()} className={`h-6 flex-none rounded-full px-2 text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-50 ${FOCO}`}>Desfazer</button>}
      </p>
    );
  }
  const PILULA = `min-h-7 rounded-full border bg-white px-3 py-0.5 text-[0.75rem] transition disabled:opacity-50 ${FOCO}`;
  return (
    <section aria-label="Acompanhamento do chat" className={`painel-entra rounded border border-black/10 bg-white px-4 py-3 text-left ${className}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <p role="status" aria-live="polite" className="m-0 mr-1 text-[0.8125rem] text-[#282525] [overflow-wrap:anywhere]">{recado.texto}</p>
        {recado.sim && <button type="button" disabled={ocupado} onClick={() => { mudarRecado(null); void fazer(recado.sim!.fazer); }} className={`${PILULA} border-[#B23B3B]/35 text-[#B23B3B] hover:bg-[#B23B3B]/[.06]`}>{recado.sim.rotulo}</button>}
        {recado.sim && <button type="button" onClick={() => mudarRecado(null)} className={`${PILULA} border-transparent text-black/60 hover:bg-black/[.04] hover:text-[#282525]`}>Manter</button>}
        {recado.opcoes?.map(o => <button key={o.frase} type="button" onClick={() => void tentarNoApp(o.frase)} className={`${PILULA} border-black/12 text-[#282525] hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06]`}>{o.rotulo}</button>)}
        {recado.opcoes && <button type="button" onClick={() => mudarRecado(null)} className={`ml-auto h-7 px-1 text-[0.75rem] text-black/35 transition hover:text-black/60 ${FOCO}`}>Fechar</button>}
      </div>
    </section>
  );
}

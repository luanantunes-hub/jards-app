"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BarChart3, Plus } from "lucide-react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import { ROTULO_DA_TELA, TELAS, lerTela, type Tela } from "@/lib/ticketeria/assistente-programacao";
import { ComoCadaDiaVende, usePrevisaoDaSessao } from "@/components/ticketeria/PrevisaoDeSessaoView";
import { AssistentePequeno, pedirAProgramacao, type AlcaDaTela, type RespostaDaProgramacao, type RespostaDosEspacos, type RespostaDosEventos } from "@/components/ticketeria/AssistenteDaProgramacao";
import { EventosDaProgramacao } from "@/components/ticketeria/EventosDaProgramacao";
import { EspacosDaProgramacao } from "@/components/ticketeria/EspacosDaProgramacao";
import { ListContent, ListEmptyState, ListTableSurface, PrimaryListAction } from "@/components/list/ListPagePrimitives";

const DICA: Record<Tela, string> = {
  eventos: "Ex.: sessão de Hamlet domingo 20h",
  espacos: "Ex.: setor Plateia com 300 lugares no Teatro X",
  vendas: "Ex.: espaços, rascunhos, criar evento Hamlet",
};

/**
 * A Programação gira em torno do chat (pedido do dono, 18/12/2026). Toda resposta é uma tela: Eventos, Espaços ou Vendas por dia. A
 * frase leva a uma tela ("espaços") ou cria e muda algo ("sessão de Hamlet domingo 20h"), e aí mostra a tela onde a mudança
 * aparece. Os atalhos abaixo do campo são as mesmas telas, para quem prefere tocar. A tela fica no endereço (?v=espacos);
 * /ingressos/locais leva para cá.
 */
export default function ProgramacaoPage() {
  return <Suspense fallback={null}><Programacao /></Suspense>;
}

function Programacao() {
  const organizationId = useOrganizationId();
  const podeEditar = podeEditarATicketeria(useOrganizationRole());
  const router = useRouter();
  const tela = lerTela(useSearchParams().get("v"));
  const [lojaId, setLojaId] = useState<string | null>(null);
  const [etiquetas, setEtiquetas] = useState<Partial<Record<Tela, string | null>>>({});
  const eventos = useRef<AlcaDaTela<RespostaDosEventos>>(null);
  const espacos = useRef<AlcaDaTela<RespostaDosEspacos>>(null);
  // Como cada dia vende na casa: só quem edita a Ticketeria lê.
  const previsao = usePrevisaoDaSessao(podeEditar ? lojaId : null, null);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void clienteDaTicketeria(createClient()).from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle().then(({ data }) => { if (ativo) setLojaId(data?.id ?? null); });
    return () => { ativo = false; };
  }, [organizationId]);

  const irPara = useCallback((t: Tela) => router.replace(t === "eventos" ? "/ingressos/eventos" : `/ingressos/eventos?v=${t}`, { scroll: false }), [router]);
  const criarEvento = useCallback(() => router.push("/ingressos/eventos/novo"), [router]);

  const responder = (r: RespostaDaProgramacao) => {
    if (!r.alvo) return;
    if (r.eventos) { const e = eventos.current?.responder(r.eventos) ?? null; setEtiquetas(atual => ({ ...atual, eventos: e })); }
    if (r.espacos) { const e = espacos.current?.responder(r.espacos) ?? null; setEtiquetas(atual => ({ ...atual, espacos: e })); }
    if (r.alvo !== tela) irPara(r.alvo);
  };
  const limpar = () => {
    if (tela === "eventos") eventos.current?.limpar();
    if (tela === "espacos") espacos.current?.limpar();
    setEtiquetas(atual => ({ ...atual, [tela]: null }));
  };

  const novo = !podeEditar ? undefined : tela === "espacos"
    ? <PrimaryListAction onClick={() => espacos.current?.novo()}><Plus size={13} aria-hidden="true" /> Novo local</PrimaryListAction>
    : <PrimaryListAction onClick={criarEvento}><Plus size={13} aria-hidden="true" /> Novo evento</PrimaryListAction>;
  const telas = TELAS.filter(t => t !== "vendas" || podeEditar);

  return (
    <>
      <header className="shrink-0 px-4 pt-6 md:px-8 md:pt-8">
        <h1 className="sr-only">Programação</h1>
        <div className="flex items-center gap-3">
          {podeEditar && lojaId && (
            <AssistentePequeno pedir={pergunta => pedirAProgramacao(lojaId, { pergunta })} dica={DICA[tela]} etiqueta={etiquetas[tela] ?? null}
              aoLimpar={limpar} aoResponder={responder} className="min-w-0 flex-1 sm:max-w-xl" />
          )}
          <div className="ml-auto flex-none">{novo}</div>
        </div>
        <nav aria-label="Telas da Programação" className="mt-3 flex items-center gap-1 overflow-x-auto">
          {telas.map(t => (
            <button key={t} type="button" onClick={() => irPara(t)} aria-pressed={t === tela}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-[0.8125rem] font-normal transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] ${t === tela ? "bg-black/[.06] text-[#282525]" : "text-black/45 hover:bg-black/[.04] hover:text-black/70"}`}>
              {ROTULO_DA_TELA[t]}
            </button>
          ))}
        </nav>
      </header>
      <ListContent>
        {/* As duas listas ficam montadas: o chat responde na tela certa mesmo antes de ela aparecer. */}
        <div hidden={tela !== "eventos"}><EventosDaProgramacao ref={eventos} lojaId={lojaId} novo={novo} aoCriar={criarEvento} /></div>
        <div hidden={tela !== "espacos"}><EspacosDaProgramacao ref={espacos} lojaId={lojaId} podeEditar={podeEditar} novo={novo} /></div>
        {tela === "vendas" && (previsao && previsao.dias.length > 0
          ? <ComoCadaDiaVende dias={previsao.dias} frase={previsao.frase} />
          : <ListTableSurface><ListEmptyState icon={BarChart3} title="Ainda sem vendas para mostrar" /></ListTableSurface>)}
      </ListContent>
    </>
  );
}

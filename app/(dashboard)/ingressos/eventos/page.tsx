"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { useOrganizationId, useOrganizationRole } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { podeEditarATicketeria } from "@/lib/ticketeria/permissoes";
import { ROTULO_DA_TELA, TELAS, lerTela, type Tela } from "@/lib/ticketeria/assistente-programacao";
import { AssistentePequeno, pedirAProgramacao, type AlcaDaTela, type RespostaDaProgramacao, type RespostaDosEspacos, type RespostaDosEventos } from "@/components/ticketeria/AssistenteDaProgramacao";
import { EventosDaProgramacao } from "@/components/ticketeria/EventosDaProgramacao";
import { EspacosDaProgramacao } from "@/components/ticketeria/EspacosDaProgramacao";
import { PrimaryListAction } from "@/components/list/ListPagePrimitives";

// O campo vazio mostra, um de cada vez, o que o chat faz: criar, editar, informar e moldar a lista (filtro e colunas).
const DICA: Record<Tela, readonly string[]> = {
  eventos: ["Crie o evento Festa Junina", "Sessão de Hamlet domingo 20h", "Como está o Hamlet?", "Renomeie Hamlet para Hamlet 2027", "Só os rascunhos, do mais vendido", "Mostre quantas sessões", "Tire a coluna onde"],
  espacos: ["Crie o espaço Teatro Guaíra", "Setor Plateia com 300 lugares no Teatro X", "Mostre os arquivados"],
};

/**
 * A Programação gira em torno do chat (pedido do dono, 18/12/2026), numa barra discreta presa ao pé da tela. Toda resposta é uma tela: Eventos ou
 * Espaços. A frase leva a uma tela ("espaços") ou cria e muda algo ("sessão de Hamlet domingo 20h"), e aí mostra a tela onde a
 * mudança aparece. Logo acima do chat, as mesmas telas para quem prefere tocar. "Vendas por dia" leva ao Início (a visualização
 * "Quando compram"). A tela fica no endereço (?v=espacos); /ingressos/locais leva para cá.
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
    if (r.alvo === "vendas") router.push("/ingressos?v=quando");
    else if (r.alvo !== tela) irPara(r.alvo);
  };
  const limpar = () => {
    if (tela === "eventos") eventos.current?.limpar();
    if (tela === "espacos") espacos.current?.limpar();
    setEtiquetas(atual => ({ ...atual, [tela]: null }));
  };

  // Criar mora dentro do chat, à esquerda do microfone (pedido do dono, 18/12/2026), e muda com a tela. No celular, só o "+".
  const criarNaTela = tela === "espacos" ? () => espacos.current?.novo() : criarEvento;
  const rotuloDeCriar = tela === "espacos" ? "Novo espaço" : "Novo evento";
  const criar = !podeEditar ? undefined : (
    <button type="button" onClick={criarNaTela} aria-label={rotuloDeCriar} title={rotuloDeCriar}
      className="flex h-7 flex-none items-center gap-1 rounded-full px-1.5 text-[0.8125rem] text-black/45 transition-colors hover:bg-black/[.04] hover:text-black/70 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5] sm:px-3">
      <Plus size={14} aria-hidden="true" /><span className="max-sm:hidden">{rotuloDeCriar}</span>
    </button>
  );
  // Quando a lista está vazia, o convite a criar aparece também no meio dela.
  const novo = !podeEditar ? undefined : <PrimaryListAction onClick={criarNaTela}><Plus size={13} aria-hidden="true" /> {rotuloDeCriar}</PrimaryListAction>;

  return (
    <div className="flex min-h-full flex-col">
      <h1 className="sr-only">Programação</h1>
      {/* O chat fica preso ao pé da área da lista (centrado nela, não na janela): com lista curta, desce até o fim da tela; com lista
          longa, acompanha a rolagem. Quem rola é a área principal do painel, por isso aqui não há rolagem própria. */}
      <div className="flex flex-1 flex-col px-4 pt-6 md:px-8 md:pt-8">
        <div className="flex flex-1 flex-col gap-6">
          {/* As duas listas ficam montadas: o chat responde na tela certa mesmo antes de ela aparecer. */}
          <div hidden={tela !== "eventos"}><EventosDaProgramacao ref={eventos} lojaId={lojaId} novo={novo} aoCriar={criarEvento} /></div>
          <div hidden={tela !== "espacos"}><EspacosDaProgramacao ref={espacos} lojaId={lojaId} podeEditar={podeEditar} novo={novo} /></div>
          {/* A barra do chat: presa ao pé, com espaço próprio (a lista rola acima dela, nunca por baixo de algo flutuando). Sem linha
              divisória (teste pedido pelo dono, 18/12/2026): o fundo branco basta para separar. */}
          <div className="sticky bottom-0 z-20 -mx-4 mt-auto bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 md:-mx-8 md:px-8">
            <nav aria-label="Telas da Programação" className="mb-2 flex items-center gap-1">
              {TELAS.map(t => (
                <button key={t} type="button" onClick={() => irPara(t)} aria-pressed={t === tela}
                  className={`flex h-7 items-center rounded-full px-3 text-[0.8125rem] font-normal transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] ${t === tela ? "bg-black/[.06] text-[#282525]" : "text-black/45 hover:bg-black/[.04] hover:text-black/70"}`}>
                  {ROTULO_DA_TELA[t]}
                </button>
              ))}
            </nav>
            {podeEditar && lojaId && (
              <AssistentePequeno pedir={pergunta => pedirAProgramacao(lojaId, { pergunta, tela })} dica={DICA[tela]} etiqueta={etiquetas[tela] ?? null}
                aoLimpar={limpar} aoResponder={responder} className="sm:max-w-2xl" acao={criar} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { usePecasDaTelaPropria } from "@/components/ticketeria/PecasDaTelaPropria";
import { TelaMontavel } from "@/components/ticketeria/TelaMontavel";
import { useReescrita, type PerguntarATela } from "@/components/ticketeria/useReescrita";
import { useTelaPeloChat } from "@/components/ticketeria/useTelaPeloChat";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import type { Tela } from "@/lib/ticketeria/montagem";
import type { AcoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { CONTEUDO } from "@/components/ticketeria/EstiloDaTela";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";

const ACAO = "min-h-9 rounded-xl px-3 py-1.5 text-[0.8125rem] text-black/55 transition hover:bg-black/[.04] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";

/** Uma tela que a pessoa criou: os blocos que ela escolheu, todos móveis. Nome, blocos, versões e apagar são pelo chat, com atalhos no alto. */
export function MinhaTelaPeloChat({ tela, nome, lojaId, pessoa, acoes, aoApagar }: { tela: Tela; nome: string; lojaId: string; pessoa: string; acoes: AcoesDaMontagem & { perguntarAIA: PerguntarATela }; aoApagar: () => void }) {
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const t = useTelaPeloChat({ tela, lojaId, pessoa, acoes, avisarDuvida: setDuvida, avisarMarca: setMarca });
  const partes = usePecasDaTelaPropria(lojaId, t.montagem);
  const reescrever = useReescrita({ perguntar: acoes.perguntarAIA, avisarDuvida: setDuvida, saidas: [{ rotulo: "Pôr as vendas por dia", frase: "ponha as vendas por dia" }, { rotulo: "Pôr as sessões", frase: "ponha as sessões" }, { rotulo: "Ver as versões", frase: "mostre as versões" }] });
  const limpar = () => { setDuvida(null); setMarca(null); };
  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (await t.pedir(frase, marca, limpar)) return {};
    limpar();
    return reescrever(frase, { montagem: t.montagem, montarPelaIA: t.montarPelaIA, tentar: c => t.pedir(c, null, limpar) });
  }
  return (
    <>
      <ListPageHeader title={nome} actions={<div className="-mx-3 flex flex-wrap items-center gap-x-1 gap-y-1.5 lg:mx-0">
        <button type="button" onClick={() => (t.versoes ? t.versoes.fechar() : void t.pedir("mostre as versões", null, limpar))} aria-expanded={Boolean(t.versoes)} className={ACAO}>Versões</button>
        <ConfirmarAqui rotulo="Apagar tela" pergunta={`Apagar a tela ${nome}? As vendas e os outros dados continuam onde estão.`} sim="Apagar" onSim={aoApagar} className={ACAO} />
      </div>} />
      <main className={`${CONTEUDO} ${t.pronta ? "" : "invisible"}`}>
        {/* A arrumação da pessoa ainda está chegando: o polvo continua até a tela poder aparecer já no lugar certo. */}
        {!t.pronta && <TelaCarregando />}
        <TelaMontavel versoes={t.versoes} tela={tela} montagem={t.montagem} dados={t.dados} onTrocar={(m, texto) => { limpar(); t.montar(m, texto); }} partes={partes} />
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: nome }} dica={["Ponha as vendas por hora", "Tire o último bloco", "Chame esta tela de Fechamento", "Volte como estava ontem", "Leve as sessões para o topo"]} aoLimpar={limpar}
        duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={marca} aoMudarMarca={setMarca} />
    </>
  );
}

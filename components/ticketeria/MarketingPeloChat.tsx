"use client";

import { useState, type ReactNode } from "react";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { usePecasDePedidos } from "@/components/ticketeria/PecasDePedidos";
import { TelaMontavel, idNaTela } from "@/components/ticketeria/TelaMontavel";
import { irPara, useTelaPeloChat } from "@/components/ticketeria/useTelaPeloChat";
import { normalizar } from "@/lib/ticketeria/assistente";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { TELA_DE_DIVULGACAO, temPecaDePedidos } from "@/lib/ticketeria/montagem";
import type { AcoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";

const DICAS = ["Ingressos por canal no mês", "Traga as sessões de Pedidos", "Crie um link de divulgação", "Abra as conexões", "Quanto as casas gastam com divulgação no mercado?"];
const ABAS: Record<string, RegExp> = { origem: /^(?:de onde vieram|origem)$/, acoes: /^(?:acoes(?: e gastos?)?|gastos?)$/, conexoes: /^conex(?:oes|ao)$/, historico: /^historico$/, modelo: /^modelo$/ };

/** "Abra as conexões", "histórico": a aba pedida, só quando a frase inteira é isso. */
export function abaPedida(frase: string): string | null {
  const f = normalizar(frase).replace(/[.!?]+$/, "").replace(/\s+/g, " ").trim().replace(/^(?:quero\s+)?(?:(?:mostr\w*|abr\w*|ver|veja|va|vai|ir)\s+)?(?:(?:para|pra|as?|os?|na|no|em)\s+)*(?:aba\s+(?:d[aeo]s?\s+)?)?/, "");
  return Object.entries(ABAS).find(([, re]) => re.test(f))?.[0] ?? null;
}
export const pedeLink = (frase: string) => /^(?:quero\s+)?(?:cri\w*|ger\w*|faca|fazer|faz|novo)\b.*\blinks?\b/.test(normalizar(frase).trim());

/** Marketing com o chat no pé: os blocos e gráficos que a pessoa trouxe, o conteúdo de sempre (as abas), e o que dá para pedir por escrito. */
export function MarketingPeloChat({ lojaId, pessoa, acoes, conteudo, onAba, onCriarLink }: {
  lojaId: string; pessoa: string; acoes: AcoesDaMontagem; conteudo: ReactNode;
  onAba: (aba: string) => void; onCriarLink: () => void;
}) {
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const limpar = () => { setDuvida(null); setMarca(null); };
  const tela = useTelaPeloChat({
    tela: TELA_DE_DIVULGACAO, lojaId, pessoa, acoes, avisarDuvida: setDuvida, avisarMarca: setMarca,
    opcoesDoAviso: a => (a.conectar ? [{ rotulo: "Abrir Conexões", frase: "abra as conexões" }] : a.alternativas?.length ? [] : [{ rotulo: "Ingressos por canal", frase: "ponha ingressos por canal" }, { rotulo: "Criar um link", frase: "crie um link de divulgação" }]),
  });
  const pecas = usePecasDePedidos(lojaId, temPecaDePedidos(tela.montagem));
  async function pedir(frase: string): Promise<{ aviso?: string }> {
    if (await tela.pedir(frase, marca, limpar)) return {};
    limpar();
    const aba = abaPedida(frase);
    if (aba) { onAba(aba); irPara(idNaTela(TELA_DE_DIVULGACAO, "conteudo")); }
    else if (pedeLink(frase)) onCriarLink();
    // O resto é pergunta sobre os dados: a resposta entra na tela como gráfico.
    else await tela.trazer(frase, null, frase);
    return {};
  }
  return (
    <>
      <main className={`min-w-0 flex-1 px-4 pb-5 pt-8 md:px-8 md:pb-6 ${tela.pronta ? "" : "invisible"}`}>
        <TelaMontavel tela={TELA_DE_DIVULGACAO} montagem={tela.montagem} dados={tela.dados} onTrocar={(m, t) => tela.montar(m, t)} partes={{ ...pecas, conteudo }} />
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Marketing" }} dica={DICAS} aoLimpar={limpar} duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={marca} aoMudarMarca={setMarca} />
    </>
  );
}

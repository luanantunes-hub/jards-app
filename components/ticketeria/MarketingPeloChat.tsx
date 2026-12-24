"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { usePecasDePedidos } from "@/components/ticketeria/PecasDePedidos";
import { TelaMontavel } from "@/components/ticketeria/TelaMontavel";
import { useReescrita, type PerguntarATela } from "@/components/ticketeria/useReescrita";
import { useTelaPeloChat } from "@/components/ticketeria/useTelaPeloChat";
import { ehNao, ehSim, limparFrase } from "@/lib/ticketeria/chat-de-tela";
import { entenderNoMarketing, pareceFato, type AbertoNoMarketing, type ContextoDoMarketing, type EntendidoNoMarketing } from "@/lib/ticketeria/chat-do-marketing";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { TELA_DE_DIVULGACAO, temPecaDePedidos } from "@/lib/ticketeria/montagem";
import type { AcoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { CONTEUDO } from "@/components/ticketeria/EstiloDaTela";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";

/** O que a tela responde a um pedido: nada (feito), uma pergunta com saídas, ou uma pergunta que espera o sim da pessoa (`confirmar`). */
export type RespostaDoMarketing = { pergunta: string; opcoes: Duvida["opcoes"]; confirmar?: true } | null;

const DICAS_DO_ABERTO: Record<NonNullable<AbertoNoMarketing>, readonly string[]> = {
  acao_nova: ["Foi no WhatsApp", "Gastei R$ 200", "Terminou ontem", "Pode registrar"], acao: ["O gasto foi 200", "Terminou ontem", "Voltar"], link: ["No WhatsApp", "Com o nome Grupo do bairro", "Voltar"],
  data: ["Dia 20/01", "O nome é Festa da cidade", "Pode adicionar"], simular: ["500 por semana", "Voltar"], planejar: ["Com R$ 3000", "A partir de amanhã", "Voltar"], importar: ["Voltar"], conta: ["Voltar"], curva: ["Voltar"],
};

/** Marketing: os blocos e gráficos que a pessoa trouxe, o conteúdo de sempre (as abas), e o chat no pé como mais um caminho para o que os botões e as frases da tela já fazem. */
export function MarketingPeloChat({ lojaId, pessoa, acoes, conteudo, contexto, fazer, aberto, marca, aoMudarMarca, perguntarAIA }: {
  lojaId: string; pessoa: string; acoes: AcoesDaMontagem; conteudo: ReactNode; contexto: ContextoDoMarketing; perguntarAIA: PerguntarATela;
  fazer: (e: EntendidoNoMarketing) => Promise<RespostaDoMarketing>; /** O que está aberto na página, para a etiqueta do chat. */ aberto: { rotulo: string; fechar: () => void } | null;
  marca: Marca | null; aoMudarMarca: (m: Marca | null) => void;
}) {
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  // O que espera o sim da pessoa (apagar uma ação, desconectar). Some com a próxima frase.
  const esperaSim = useRef<EntendidoNoMarketing | null>(null);
  const titulos = [...new Set(contexto.sessoes.map(s => s.evento))];
  const limpar = () => { esperaSim.current = null; setDuvida(null); aoMudarMarca(null); };
  const tela = useTelaPeloChat({
    tela: TELA_DE_DIVULGACAO, lojaId, pessoa, acoes, avisarDuvida: setDuvida, avisarMarca: aoMudarMarca,
    opcoesDoAviso: a => (a.conectar ? [{ rotulo: "Abrir Conexões", frase: "abra as conexões" }] : a.alternativas?.length ? [] : [{ rotulo: "Ingressos por canal", frase: "ponha ingressos por canal" }, { rotulo: "Criar um link", frase: "crie um link de divulgação" }]),
  });
  const pecas = usePecasDePedidos(lojaId, temPecaDePedidos(tela.montagem));
  const reescrever = useReescrita({ perguntar: perguntarAIA, avisarDuvida: setDuvida, saidas: [{ rotulo: "Registrar uma ação", frase: "registre uma ação" }, { rotulo: "Criar um link", frase: "crie um link de divulgação" }, { rotulo: "Ingressos por canal", frase: "ponha ingressos por canal" }] });

  async function aplicar(e: EntendidoNoMarketing, frase: string): Promise<void> {
    const r = e.tipo === "duvida" ? { pergunta: e.pergunta, opcoes: e.opcoes } : await fazer(e);
    if (!r) return;
    if ("confirmar" in r && r.confirmar && "certo" in e) esperaSim.current = { ...e, certo: true };
    setDuvida({ frase, pergunta: r.pergunta, opcoes: r.opcoes });
  }
  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    const f = limparFrase(frase), espera = esperaSim.current;
    if (espera && (ehSim(f) || /^sim\b/.test(f))) { limpar(); await aplicar(espera, frase); return {}; }
    if (!contexto.aberto && ehNao(f)) { limpar(); return {}; }
    const e = entenderNoMarketing(frase, contexto);
    if (!e && await tela.pedir(frase, marca, limpar)) return {};
    limpar();
    if (e) { await aplicar(e, frase); return {}; }
    // Pergunta sobre os dados: a resposta entra na tela como gráfico. Fato ou pedido que o leitor não entendeu: a IA o reescreve.
    if (!pareceFato(frase)) { await tela.trazer(frase, null, frase); return {}; }
    return reescrever(frase, {
      nomes: titulos, montagem: tela.montagem, montarPelaIA: tela.montarPelaIA,
      // A IA nunca diz sim pela pessoa: nem registra, nem apaga, nem desconecta.
      tentar: async c => { const x = entenderNoMarketing(c, contexto); if (!x || x.tipo === "sim") return false; await aplicar("certo" in x ? { ...x, certo: false } : x, frase); return true; },
    });
  }
  return (
    <>
      <main className={`${CONTEUDO} ${tela.pronta ? "" : "invisible"}`}>
        {/* A arrumação da pessoa ainda está chegando: o polvo continua até a tela poder aparecer já no lugar certo. */}
        {!tela.pronta && <TelaCarregando />}
        <TelaMontavel versoes={tela.versoes} tela={TELA_DE_DIVULGACAO} montagem={tela.montagem} dados={tela.dados} onTrocar={(m, t) => tela.montar(m, t)} partes={{ ...pecas, conteudo }} />
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Marketing", titulos, respondendo: contexto.aberto !== null, daTela: f => ["simular", "planejar"].includes(entenderNoMarketing(f, contexto)?.tipo ?? "") }} dica={contexto.aberto ? DICAS_DO_ABERTO[contexto.aberto] : ["Gastei R$ 50 no Instagram ontem", "Ingressos por canal no mês", titulos[0] ? `Crie um link de ${titulos[0]}` : "Crie um link de divulgação", "Traga as sessões de Pedidos", "Quanto as casas gastam com divulgação no mercado?"]}
        etiqueta={aberto?.rotulo ?? null} aoLimpar={() => { limpar(); aberto?.fechar(); }} duvida={duvida} aoFecharDuvida={() => { esperaSim.current = null; setDuvida(null); }} marca={marca} aoMudarMarca={aoMudarMarca} />
    </>
  );
}

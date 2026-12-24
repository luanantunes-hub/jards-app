"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, Wallet } from "lucide-react";
import { ListEmptyState, ListPageHeader, PrimaryListAction } from "@/components/list/ListPagePrimitives";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { CadastroDaConta, CartaoDaConta, TrocaDaConta, type ContaCadastrada } from "@/components/ticketeria/ContaDeRecebimento";
import { AJUDAR, FAZER } from "@/components/ticketeria/NaPagina";
import { CartaoDoParcelamento } from "@/components/ticketeria/ParcelamentoDoCartao";
import { usePecasDePedidos } from "@/components/ticketeria/PecasDePedidos";
import { TelaMontavel, idNaTela } from "@/components/ticketeria/TelaMontavel";
import { useReescrita, type PerguntarATela } from "@/components/ticketeria/useReescrita";
import { irPara, useTelaPeloChat } from "@/components/ticketeria/useTelaPeloChat";
import { entenderNosRecebimentos, temDadoDeConta, type EntendidoNosRecebimentos, type SituacaoDosRecebimentos } from "@/lib/ticketeria/chat-dos-recebimentos";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { TELA_DE_RECEBIMENTOS as TELA, entenderMontagem, idDoItem, temPecaDePedidos } from "@/lib/ticketeria/montagem";
import type { EstadoDaTroca } from "@/lib/ticketeria/pagamento/troca-de-conta-textos";
import type { AcoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { ESCOLHAS_DE_PARCELAS, rotuloDaEscolha } from "@/lib/ticketeria/parcelas";
import { CONTEUDO, SUPERFICIE } from "@/components/ticketeria/EstiloDaTela";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";

export type AcoesDosRecebimentos = AcoesDaMontagem & {
  /** Grava em até quantas vezes; null = deu certo. */ parcelar: (n: number) => Promise<string | null>;
  cancelarTroca: () => Promise<string | null>; perguntarAIA: PerguntarATela;
};
type Troca = EstadoDaTroca & { minha?: boolean };

const NO_FORMULARIO = "Os dados da conta entram nos campos, não no chat: o que se escreve aqui pode ir para a IA.";
const LIBERACAO = "O valor de cada evento é liberado às 18h do dia seguinte a ele";
const SAIDAS = [{ rotulo: "Mudar o parcelamento", frase: "mudar o parcelamento" }, { rotulo: "Ver quando o dinheiro cai", frase: "quando o dinheiro cai" }, { rotulo: "Trocar a conta", frase: "trocar a conta" }];
const DICAS = ["Parcele em até 3x", "Quando o dinheiro cai?", "Quanto tenho a receber", "Trocar a conta para saques", "Ponha as vendas por mês", "Só à vista"];

/** Recebimentos sem janela: a conta e o parcelamento em blocos, o formulário na própria página e o chat no pé. O chat abre o formulário, mas nunca recebe os dados da conta. */
export function RecebimentosPeloChat({ lojaId, pessoa, conta, troca, parcelasMax, podeEditar, organizationId, nomeDaOrganizacao, acoes, recarregar }: {
  lojaId: string; pessoa: string; conta: ContaCadastrada | null; troca: Troca | null; parcelasMax: number; podeEditar: boolean; organizationId: string; nomeDaOrganizacao: string; acoes: AcoesDosRecebimentos; recarregar: () => void;
}) {
  const [aberto, setAberto] = useState<SituacaoDosRecebimentos["aberto"]>(null);
  const [cancelando, setCancelando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  // A escolha aparece no toque; se o banco recusar, volta.
  const [escolhida, setEscolhida] = useState<number | null>(null);
  const parcelas = escolhida ?? parcelasMax;
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const tela = useTelaPeloChat({ tela: TELA, lojaId, pessoa, acoes, avisarDuvida: setDuvida, avisarMarca: setMarca, versao: conta });
  const { montagem, pronta } = tela;
  const vendas = usePecasDePedidos(lojaId, temPecaDePedidos(montagem));
  const reescrever = useReescrita({ perguntar: acoes.perguntarAIA, avisarDuvida: setDuvida, saidas: conta ? SAIDAS : [{ rotulo: "Cadastrar a conta", frase: "cadastrar a conta" }, SAIDAS[1]] });
  const aprovada = conta?.situacao === "aprovada";
  const ctx: SituacaoDosRecebimentos = {
    conta: !conta ? null : aprovada ? "aprovada" : conta.situacao === "bloqueada" ? "bloqueada" : "pendente",
    troca: !troca ? null : troca.confirmada ? "confirmada" : "sem_codigo", minha: Boolean(troca?.minha), aberto, cancelando,
  };

  const limpar = () => { setDuvida(null); setMarca(null); };
  function abrir(o: NonNullable<SituacaoDosRecebimentos["aberto"]>) { setCancelando(false); setAberto(o); }
  function mostrar(peca: string, frase: string) {
    if (montagem.some(i => idDoItem(i) === peca)) return void irPara(idNaTela(TELA, peca));
    void tela.aplicar(entenderMontagem(`ponha ${TELA.pecas.find(p => p.id === peca)!.nome}`, TELA, montagem), frase);
  }

  async function parcelar(n: number) {
    limpar();
    const antes = parcelas;
    if (n === antes) return setMarca({ texto: n === 1 ? "O cartão já é só à vista" : `O cartão já divide em até ${n}x` });
    setEscolhida(n);
    const erro = await acoes.parcelar(n);
    if (!vivo.current) return;
    if (erro) { setEscolhida(antes); return setMarca({ texto: erro }); }
    setMarca({ texto: n === 1 ? "O cartão agora é só à vista" : `O cartão agora divide em até ${n}x`, volta: { rotulo: "Desfazer", fazer: async () => { const e = await acoes.parcelar(antes); if (!e) setEscolhida(antes); return e; } } });
  }

  async function cancelar() {
    setOcupado(true);
    const erro = await acoes.cancelarTroca();
    if (!vivo.current) return;
    setOcupado(false); setCancelando(false); setAberto(null);
    setMarca({ texto: erro ?? "Troca cancelada: os saques seguem para a conta atual" });
    recarregar();
  }

  /** Por que a conta não pode ser mexida agora; null = pode. */
  const barra = (): string | null => !podeEditar ? "Só quem edita a Ticketeria mexe na conta de recebimento."
    : conta && !aprovada ? "A conta para saques só muda depois que o Asaas ativar o cadastro. O que falta está no bloco da conta."
      : null;

  async function aplicar(e: EntendidoNosRecebimentos, frase: string): Promise<void> {
    const dizer = (pergunta: string, opcoes: Duvida["opcoes"] = []) => setDuvida({ frase, pergunta, opcoes });
    switch (e.tipo) {
      case "sim": return cancelar();
      case "fechar": setCancelando(false); return setAberto(null);
      case "duvida": return dizer(e.pergunta, e.opcoes);
      case "seguro": {
        const nao = barra();
        if (e.abrir && !nao) abrir(e.abrir);
        // A frase não é repetida em lugar nenhum da tela.
        return setDuvida({ frase: "", pergunta: `${NO_FORMULARIO}${nao ? ` ${nao}` : e.abrir ? " Abri os campos para você." : ""}`, opcoes: [] });
      }
      case "cadastrar": { const nao = barra(); return nao ? dizer(nao) : abrir("cadastro"); }
      case "trocar": {
        const nao = barra();
        if (nao) { dizer(nao); return mostrar("conta", frase); }
        if (troca) return dizer(troca.confirmada ? "Já há uma troca de conta em andamento." : "Já há uma troca de conta esperando o código.", [...(ctx.troca === "sem_codigo" && ctx.minha ? [{ rotulo: "Digitar o código", frase: "digitar o código" }] : []), { rotulo: "Cancelar a troca", frase: "cancelar a troca" }]);
        return abrir("conta");
      }
      case "codigo":
        if (ctx.troca === "sem_codigo" && ctx.minha && podeEditar) return abrir("codigo");
        return dizer(ctx.troca === "sem_codigo" ? "O código foi para o e-mail de quem pediu a troca." : "Nenhuma troca de conta está esperando código.", troca || !aprovada || !podeEditar ? [] : [{ rotulo: "Trocar a conta", frase: "trocar a conta" }]);
      case "cancelar_troca":
        if (!troca) return dizer("Não há troca de conta em andamento.");
        if (!podeEditar) return dizer(barra() ?? "");
        setAberto(null); setCancelando(true); return mostrar("conta", frase);
      case "ver_conta": return mostrar("conta", frase);
      case "quando": setMarca({ texto: LIBERACAO }); return conta ? mostrar("conta", frase) : undefined;
      case "vendas": return mostrar("resumo", frase);
      case "ver_parcelas":
      case "parcelas":
        if (!podeEditar) return dizer("Só quem edita a Ticketeria muda o parcelamento.");
        if (!aprovada) return dizer(conta ? "O parcelamento abre quando o Asaas ativar a conta de recebimento." : "Antes de parcelar, cadastre a conta que recebe o valor das vendas.", conta ? [] : [{ rotulo: "Cadastrar a conta", frase: "cadastrar a conta" }]);
        if (e.tipo === "parcelas") return parcelar(e.n);
        mostrar("parcelamento", frase);
        return dizer("Em até quantas vezes o comprador pode dividir?", ESCOLHAS_DE_PARCELAS.filter(n => n !== parcelas).map(n => ({ rotulo: rotuloDaEscolha(n), frase: n === 1 ? "só à vista" : `parcele em até ${n}x` })));
    }
  }

  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (ocupado) return { aviso: "Espere um instante." };
    const e = entenderNosRecebimentos(frase, ctx);
    if (!e && await tela.pedir(frase, marca, limpar)) return {};
    limpar();
    if (e) { await aplicar(e, frase); return {}; }
    return reescrever(frase, { montagem, montarPelaIA: tela.montarPelaIA, tentar: async c => { const x = entenderNosRecebimentos(c, ctx); if (x) await aplicar(x, frase); return Boolean(x); } });
  }

  const partes: Record<string, ReactNode> = {
    ...vendas,
    conta: conta ? (
      <>
        <CartaoDaConta conta={conta} troca={troca} podeEditar={podeEditar} onAlterar={() => { limpar(); abrir(ctx.troca === "sem_codigo" && ctx.minha ? "codigo" : "conta"); }} onCancelarTroca={() => { limpar(); setAberto(null); setCancelando(true); }} />
        {cancelando && (
          <div role="group" aria-label="Cancelar a troca" className="painel-entra mt-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[#7259B5]/25 bg-[#FBFAFD] px-4 py-3">
            <p className="mr-auto text-[0.875rem] text-[#282525]">Cancelar a troca de conta?</p>
            <button type="button" onClick={() => setCancelando(false)} disabled={ocupado} className={AJUDAR}>Manter a troca</button>
            <button type="button" onClick={() => void cancelar()} disabled={ocupado} className={FAZER}>{ocupado ? "Cancelando…" : "Cancelar a troca"}</button>
          </div>
        )}
      </>
    ) : aberto === "cadastro" ? null : <SemConta aoCadastrar={podeEditar ? () => { limpar(); abrir("cadastro"); } : undefined} />,
    parcelamento: aprovada ? <CartaoDoParcelamento parcelasMax={parcelas} podeEditar={podeEditar} onEscolher={n => void parcelar(n)} /> : null,
  };

  return (
    <>
      <ListPageHeader title="Recebimentos" />
      <main className={`${CONTEUDO} ${pronta ? "" : "invisible"}`}>
        {/* A arrumação da pessoa ainda está chegando: o polvo continua até a tela poder aparecer já no lugar certo. */}
        {!pronta && <TelaCarregando />}
        {aberto && (
          <div className="mb-12 max-w-[44rem] scroll-mt-8">
            {aberto === "cadastro"
              ? <CadastroDaConta organizationId={organizationId} nomeDaOrganizacao={nomeDaOrganizacao} onClose={() => setAberto(null)} onSaved={() => { setAberto(null); setMarca({ texto: "Conta cadastrada" }); recarregar(); }} />
              : <TrocaDaConta key={aberto === "codigo" && ctx.troca === "sem_codigo" ? "codigo" : "conta"} lojaId={lojaId} retomar={aberto === "codigo"} onPasso={p => { if (p === "codigo") recarregar(); }} onClose={() => setAberto(null)} onDone={() => { setAberto(null); setMarca({ texto: "Troca confirmada" }); recarregar(); }} />}
          </div>
        )}
        <TelaMontavel versoes={tela.versoes} tela={TELA} montagem={montagem} dados={tela.dados} onTrocar={(m, t) => { limpar(); tela.montar(m, t); }} partes={partes} />
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Recebimentos", respondendo: cancelando, guardar: temDadoDeConta }} dica={conta ? DICAS : ["Cadastrar a conta", ...DICAS.slice(1, 3)]} etiqueta={null} aoLimpar={limpar}
        duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={marca} aoMudarMarca={setMarca} />
    </>
  );
}

const SemConta = ({ aoCadastrar }: { aoCadastrar?: () => void }) => <section aria-label="Conta de recebimento" className={SUPERFICIE}><ListEmptyState icon={Wallet} title="Receba o valor das suas vendas" description="Cadastre a conta da casa. O dinheiro de cada sessão fica disponível no dia seguinte ao evento." action={aoCadastrar && <PrimaryListAction onClick={aoCadastrar}><Plus size={13} aria-hidden="true" /> Cadastrar conta</PrimaryListAction>} /></section>;

/** A organização que ainda não tem casa na Ticketeria: só o cadastro, que cria a casa junto. */
export function RecebimentosSemCasa({ podeEditar, organizationId, nomeDaOrganizacao, recarregar }: { podeEditar: boolean; organizationId: string; nomeDaOrganizacao: string; recarregar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  async function pedir(frase: string) {
    const e = entenderNosRecebimentos(frase, { conta: null, troca: null, minha: false, aberto: aberto ? "cadastro" : null, cancelando: false });
    setDuvida(null);
    if (e?.tipo === "fechar") setAberto(false);
    else if (!podeEditar) setDuvida({ frase: "", pergunta: "Só quem edita a Ticketeria cadastra a conta de recebimento.", opcoes: [] });
    else if (e?.tipo === "cadastrar") setAberto(true);
    else if (e?.tipo === "seguro") { setAberto(true); setDuvida({ frase: "", pergunta: `${NO_FORMULARIO} Abri os campos para você.`, opcoes: [] }); }
    else setDuvida({ frase, pergunta: e?.tipo === "quando" ? `${LIBERACAO}. Falta cadastrar a conta que recebe.` : "Aqui tudo começa pela conta que recebe o valor das vendas.", opcoes: [{ rotulo: "Cadastrar a conta", frase: "cadastrar a conta" }] });
    return {};
  }
  return (
    <>
      <ListPageHeader title="Recebimentos" />
      <main className={CONTEUDO}>
        {aberto ? <div className="max-w-[44rem]"><CadastroDaConta organizationId={organizationId} nomeDaOrganizacao={nomeDaOrganizacao} onClose={() => setAberto(false)} onSaved={recarregar} /></div> : <SemConta aoCadastrar={podeEditar ? () => { setDuvida(null); setAberto(true); } : undefined} />}
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId: null, tela: "Recebimentos", guardar: temDadoDeConta }} dica={["Cadastrar a conta", "Quando o dinheiro cai?"]} aoLimpar={() => setDuvida(null)} duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={null} aoMudarMarca={() => undefined} />
    </>
  );
}

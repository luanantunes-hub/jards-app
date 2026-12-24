"use client";

import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { useEffect, useRef, useState } from "react";
import { CartaoDeConferencia } from "@/components/ticketeria/CartaoDeConferencia";
import { ehPergunta } from "@/lib/ticketeria/conversa";
import { ChatDaTela, focarChat, type Marca } from "@/components/ticketeria/ChatDaTela";
import { TelaMontavel, idNaTela } from "@/components/ticketeria/TelaMontavel";
import { ComprasDeVendas, EtiquetaDaCompra, IngressosDaCompra, ReembolsosDeVendas, ResumoDeVendas, SessoesDeVendas, camposDaCompra, type FiltroDasCompras, type SomaDasCompras } from "@/components/ticketeria/VendasView";
import {
  SEM_RECORTE, entenderNosPedidos, impedimentoDoReembolso, impedimentoDoReenvio, recorteEmTexto, sessoesDosPedidos, temRecorte,
  type AcaoNoPedido, type ContextoDosPedidos, type EntendidoNosPedidos, type RecorteDosPedidos,
} from "@/lib/ticketeria/chat-dos-pedidos";
import type { PerguntaDoCartao } from "@/lib/ticketeria/cartao";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { irPara, useTelaPeloChat } from "@/components/ticketeria/useTelaPeloChat";
import { TELA_DE_PEDIDOS, entenderMontagem, idDoItem, type Montagem } from "@/lib/ticketeria/montagem";
import type { AcoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";
import type { VendasDaLoja } from "@/lib/ticketeria/vendas";
import { CONTEUDO } from "@/components/ticketeria/EstiloDaTela";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";

type Compra = VendasDaLoja["compras"][number];
export type PaginaDeCompras = { compras: Compra[]; ha_mais: boolean; soma?: SomaDasCompras };
type Feito = { ok: true } | { erro: string };
/** O que a página sabe fazer com os pedidos; aqui não se fala com o servidor. */
export type AcoesDosPedidos = AcoesDaMontagem & {
  buscar: (recorte: RecorteDosPedidos, pagina: number) => Promise<PaginaDeCompras | null>;
  reenviar: (compra: string) => Promise<Feito>;
  /** Manda o link de confirmação a quem comprou; não devolve dinheiro. */ abrirReembolso: (compra: string) => Promise<Feito>;
  /** Refaz um estorno que falhou, já confirmado por quem comprou. */ tentarDeNovo: (reembolso: string) => Promise<Feito>;
  perguntarAIA: (frase: string, recorte: RecorteDosPedidos, aberta: boolean, montagem: Montagem) => Promise<{ entendido?: EntendidoNosPedidos; montar?: { ordem: string[]; trazer: string; nao_da: string }; fora?: boolean; teto?: boolean; desligada?: boolean; aviso?: string }>;
};
type Passo = "reenviar" | "reembolsar" | "tentar";

const DICAS = ["A compra da Ana Souza", "Compras pagas de ontem", "Reenvie os ingressos da Ana", "Tire as sessões", "Ponha as compras no topo", "Traga as vendas da semana para cá", "Leve os reembolsos para o Marketing", "Quanto vendi esta semana?", "Por que as vendas caíram?"];
const DICAS_DA_COMPRA = ["Reenvie os ingressos", "Peça o reembolso", "Compras de hoje"];
const VERBO: Record<Exclude<AcaoNoPedido, "abrir">, string> = { reenviar: "reenvie os ingressos de", reembolsar: "peça o reembolso de" };
const limpo = (t: string) => t.replace(/\u00a0/g, " ");

/**
 * Os pedidos sem janela (Luan, 23/12/2026): os números, a lista e, preso ao pé, o chat. Achar e recortar valem na hora; o que sai do Jards (o e-mail dos
 * ingressos, o link do reembolso, um estorno refeito) abre o cartão da compra com a pergunta, e só acontece depois do botão ou do “sim”.
 */
export function PedidosPeloChat({ lojaId, pessoa, vendas, haMais, hoje, enderecoDoPedido, abrirCompra, acoes }: {
  lojaId: string; /** De quem é a montagem da tela. */ pessoa: string; vendas: VendasDaLoja; haMais: boolean; hoje: string; enderecoDoPedido: (id: string) => string; /** A compra que a busca do topo pediu. */ abrirCompra?: Compra | null; acoes: AcoesDosPedidos;
}) {
  const [recorte, setRecorte] = useState(SEM_RECORTE);
  const [lista, setLista] = useState<PaginaDeCompras>({ compras: vendas.compras, ha_mais: haMais });
  const [paginas, setPaginas] = useState(1);
  const [buscando, setBuscando] = useState(false);
  const [compra, setCompra] = useState<Compra | null>(abrirCompra ?? null);
  const [passo, setPasso] = useState<Passo | null>(null);
  const [espera, setEspera] = useState<AcaoNoPedido | null>(null);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const semIA = useRef(false);
  // A última busca pedida: a resposta de uma anterior, que chega depois, não vale.
  const vez = useRef(0);
  const montado = useRef(true);
  useEffect(() => { montado.current = true; return () => { montado.current = false; }; }, []);

  const tela = useTelaPeloChat({
    tela: TELA_DE_PEDIDOS, lojaId, pessoa, acoes, avisarDuvida: setDuvida, avisarMarca: setMarca, versao: vendas, vazias: vendas.reembolsos.length ? {} : { reembolsos: "Aparecem quando houver um pedido de reembolso." },
    irAte: id => void irAteAPeca(id),
    aoMontar: foco => { setEspera(null); setCompra(null); if (foco) void irAteAPeca(foco); else if (temRecorte(recorte)) void recortar(SEM_RECORTE); },
  });
  const { montagem, pronta, dados } = tela;

  const sessoes = sessoesDosPedidos(vendas.sessoes);
  const eventos = [...new Map(vendas.sessoes.flatMap(s => (s.evento_id ? [[s.evento_id, { id: s.evento_id, titulo: s.evento }] as const] : []))).values()];
  const ctx: ContextoDosPedidos = { eventos, sessoes, recorte, hoje, aberta: compra !== null, confirmando: passo !== null, espera };
  const reembolsoQueFalhou = compra ? vendas.reembolsos.find(r => r.codigo === compra.codigo && r.situacao === "falhou") ?? null : null;
  const limparRecados = () => { setDuvida(null); setNota(null); setErro(null); setMarca(null); setPasso(null); };

  async function buscar(r: RecorteDosPedidos, pagina = 0): Promise<PaginaDeCompras | null> {
    const minha = ++vez.current;
    setBuscando(true);
    const p = await acoes.buscar(r, pagina);
    if (!montado.current || minha !== vez.current) return null;
    setBuscando(false);
    if (!p) setMarca({ texto: "Não foi possível buscar as compras. Tente de novo." });
    return p;
  }

  async function recortar(r: RecorteDosPedidos, pronta?: PaginaDeCompras): Promise<boolean> {
    const p = pronta ?? await buscar(r);
    if (!p) return false;
    setRecorte(r); setLista(p); setPaginas(1); setCompra(null);
    return true;
  }

  async function verMais() {
    const p = await buscar(recorte, paginas);
    if (!p) return;
    setLista(l => ({ ...p, compras: [...l.compras, ...p.compras.filter(n => !l.compras.some(c => c.id === n.id))] }));
    setPaginas(n => n + 1);
  }

  /** Abre a compra no cartão; com uma ação, já na pergunta de confirmação (ou com o motivo de não dar). */
  function abrir(c: Compra, acao: AcaoNoPedido = "abrir", sobra = "") {
    setEspera(null); setDuvida(null); setErro(null); setMarca(null); setCompra(c);
    const falhou = vendas.reembolsos.some(r => r.codigo === c.codigo && r.situacao === "falhou");
    const dados = { ...c.detalhe, reembolsoFalhou: null };
    const motivo = acao === "reenviar" ? impedimentoDoReenvio(dados) : acao === "reembolsar" && !falhou ? impedimentoDoReembolso(dados) : null;
    setPasso(acao === "abrir" || motivo ? null : acao === "reembolsar" && falhou ? "tentar" : acao);
    setNota(motivo ?? (sobra ? (acao === "reembolsar" ? `Não dá para “${sobra}”: o reembolso é do valor inteiro da compra.` : `Não dá para fazer “${sobra}” por aqui.`) : null));
  }

  async function acharCompra(frase: string, acao: AcaoNoPedido, busca: string, onde: RecorteDosPedidos, sobra: string) {
    const r = { ...onde, busca: busca || null };
    const p = await buscar(r);
    if (!p) return;
    const pagas = p.compras.filter(c => c.situacao === "pago");
    const candidatas = acao === "abrir" || pagas.length === 0 ? p.compras : pagas;
    if (candidatas.length === 1 && !p.ha_mais) return abrir(candidatas[0], acao, sobra);
    if (candidatas.length === 0) return setDuvida({ frase, pergunta: busca ? `Não achei compra de “${busca}”. Procure pelo nome, pelo e-mail ou pelo código.` : "Não achei compra assim.", opcoes: temRecorte(recorte) ? [{ rotulo: "Ver todas", frase: "mostre todas" }] : [] });
    await recortar(r, p);
    if (acao === "abrir") return;
    // Mais de uma: pergunta qual. Tocar na linha também responde.
    setEspera(acao);
    setDuvida({ frase, pergunta: "Achei mais de uma compra. Qual delas?", opcoes: candidatas.slice(0, 5).map(c => ({ rotulo: `${c.comprador}, ${c.evento}, ${c.codigo}`, frase: `${VERBO[acao]} ${c.codigo}` })) });
  }

  async function executar() {
    if (!compra || !passo || ocupado) return;
    const { email } = compra;
    setOcupado(true); setErro(null); setNota(null);
    const r = passo === "reenviar" ? await acoes.reenviar(compra.id) : passo === "reembolsar" ? await acoes.abrirReembolso(compra.id) : reembolsoQueFalhou ? await acoes.tentarDeNovo(reembolsoQueFalhou.id) : { erro: "Esse reembolso não está mais na fila." };
    if (!montado.current) return;
    setOcupado(false); setPasso(null);
    if ("erro" in r) return setErro(r.erro);
    // O estorno feito cancela a compra: a lista e o cartão antigos já não valem.
    if (passo === "tentar") await recortar(recorte);
    setMarca({ texto: passo === "reenviar" ? `Ingressos mandados para ${email}` : passo === "reembolsar" ? `Link do reembolso mandado para ${email}` : `Reembolso de ${limpo(formatarMoeda(compra.valor_centavos))} feito` });
  }

  async function aplicar(e: EntendidoNosPedidos, frase: string): Promise<void> {
    if (e.tipo === "sim") return executar();
    if (e.tipo === "nao") return setPasso(null);
    if (e.tipo === "duvida") return setDuvida({ frase, pergunta: e.pergunta, opcoes: e.opcoes });
    if (e.tipo === "qual") { setEspera(e.acao); return setDuvida({ frase, pergunta: "De qual compra? Escreva o nome, o e-mail ou o código, ou toque nela na lista.", opcoes: [] }); }
    if (e.tipo === "compra") return e.busca === null ? (compra ? abrir(compra, e.acao, e.sobra) : undefined) : acharCompra(frase, e.acao, e.busca, e.onde, e.sobra);
    setEspera(null);
    if (e.tipo === "secao") {
      if (e.secao === "reembolsos" && vendas.reembolsos.length === 0) return setMarca({ texto: "Nenhum pedido de reembolso até agora" });
      // "Quanto vendi?" com o resumo fora da tela: ele volta, com “Desfazer”.
      if (!montagem.some(i => idDoItem(i) === e.secao)) return tela.aplicar(entenderMontagem(`ponha ${e.secao === "resumo" ? "o resumo" : "os reembolsos"}`, TELA_DE_PEDIDOS, montagem), frase);
      return irAteAPeca(e.secao);
    }
    if (await recortar(e.recorte)) irPara(temRecorte(e.recorte) || e.recorte.situacao !== "todas" ? idNaTela(TELA_DE_PEDIDOS, "compras") : idNaTela(TELA_DE_PEDIDOS, idDoItem(montagem[0])));
  }

  async function irAteAPeca(id: string) {
    if (temRecorte(recorte) && !(await recortar(SEM_RECORTE))) return;
    setCompra(null);
    irPara(idNaTela(TELA_DE_PEDIDOS, id));
  }

  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    // A resposta a uma confirmação vem antes de tudo; depois, montar a tela; depois, os pedidos.
    const resposta = passo ? entenderNosPedidos(frase, ctx) : null;
    if (resposta?.tipo !== "sim" && resposta?.tipo !== "nao") {
      if (await tela.pedir(frase, marca, limparRecados)) return {};
    }
    const local = resposta ?? entenderNosPedidos(frase, ctx);
    if (local?.tipo !== "sim") limparRecados();
    let entendido = local;
    let aviso: string | null = null;
    if (!local && !semIA.current) {
      const r = await acoes.perguntarAIA(frase, recorte, compra !== null, montagem);
      if (avisouTeto(r, frase)) return {};
      if (r.montar && await tela.montarPelaIA(r.montar, frase)) return {};
      if (r.desligada) semIA.current = true;
      entendido = r.entendido ?? null;
      aviso = r.aviso ?? null;
    }
    if (entendido) await aplicar(entendido, frase);
    else if (aviso) setDuvida({ frase, pergunta: aviso, opcoes: [{ rotulo: "Tentar de novo", frase }] });
    else if (ehPergunta(frase)) return { conversar: true };
    else {
      const curta = frase.length > 60 ? `${frase.slice(0, 57).trimEnd()}…` : frase;
      setDuvida({ frase, pergunta: `Não entendi “${curta}”. Era para:`, opcoes: compra ? [{ rotulo: "Reenviar os ingressos", frase: "reenvie os ingressos" }, { rotulo: "Pedir o reembolso", frase: "peça o reembolso" }] : [{ rotulo: "Ver as compras de hoje", frase: "compras de hoje" }, { rotulo: "Ver as pagas", frase: "compras pagas" }] });
    }
    return {};
  }

  /** O “Tentar de novo” da lista de reembolsos devolve dinheiro: abre a compra já na pergunta de confirmação. */
  function tentarPelaLista(id: string) {
    const r = vendas.reembolsos.find(x => x.id === id);
    if (!r) return;
    limparRecados();
    void acharCompra(`peça o reembolso de ${r.codigo}`, "reembolsar", r.codigo, SEM_RECORTE, "");
  }

  const texto = temRecorte(recorte) ? recorteEmTexto(recorte, ctx) : null;
  const validos = compra?.detalhe.ingressos.filter(i => !i.cancelado && !i.titular).length ?? 0;
  const quantos = validos === 1 ? "o ingresso" : `os ${validos} ingressos`;
  const reais = compra ? limpo(formatarMoeda(compra.valor_centavos)) : "";
  const pergunta: PerguntaDoCartao | null = !compra ? null
    : passo === "reenviar" ? { pergunta: `Mandar ${quantos} de novo para ${compra.email}?`, opcoes: [] }
    : passo === "reembolsar" ? { pergunta: `Mandar o link do reembolso de ${reais} para ${compra.email}? O dinheiro volta e ${validos === 1 ? "o ingresso é cancelado" : "os ingressos são cancelados"} só quando a pessoa confirmar pelo link.`, opcoes: [] }
    : passo === "tentar" ? { pergunta: `A pessoa já confirmou, mas o estorno de ${reais} falhou. Tentar de novo agora? Se der certo, o dinheiro volta na hora e não dá para desfazer.`, opcoes: [] }
    : compra.situacao === "pago" && !duvida ? { pergunta: "", opcoes: [{ rotulo: "Reenviar os ingressos", frase: "reenvie os ingressos" }, reembolsoQueFalhou ? { rotulo: "Tentar o reembolso de novo", frase: "peça o reembolso" } : { rotulo: "Pedir o reembolso", frase: "peça o reembolso" }] } : null;

  const compras = (
    <ComprasDeVendas compras={lista.compras} filtro={recorte.situacao} onFiltrar={(f: FiltroDasCompras) => { limparRecados(); void recortar({ ...recorte, situacao: f }); }} busca={recorte.busca} onBuscar={b => { limparRecados(); void recortar({ ...recorte, busca: b || null }); }} haMais={lista.ha_mais} onVerMais={() => void verMais()} carregando={buscando}
      onAbrir={id => { const c = lista.compras.find(x => x.id === id); if (c) { limparRecados(); abrir(c, espera ?? "abrir"); } }} marcada={compra?.id ?? null} recorte={texto} soma={lista.soma ?? null} sem={montagem.flatMap(i => ("peca" in i && i.peca === "compras" ? i.sem ?? [] : []))} />
  );

  return (
    <>
      <main className={`${CONTEUDO} ${pronta ? "" : "invisible"}`}>
        {/* A arrumação da pessoa ainda está chegando: o polvo continua até a tela poder aparecer já no lugar certo. */}
        {!pronta && <TelaCarregando />}
        {texto ? compras : (
          <TelaMontavel versoes={tela.versoes} tela={TELA_DE_PEDIDOS} montagem={montagem} dados={dados} onTrocar={(m, t) => { limparRecados(); tela.montar(m, t); }} partes={{
            resumo: <ResumoDeVendas resumo={vendas.resumo} />,
            sessoes: vendas.sessoes.length > 0 && <SessoesDeVendas sessoes={vendas.sessoes} />,
            reembolsos: vendas.reembolsos.length > 0 && <ReembolsosDeVendas reembolsos={vendas.reembolsos} onTentarDeNovo={tentarPelaLista} />,
            compras,
          }} />
        )}
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Pedidos", titulos: eventos.map(e => e.titulo), respondendo: passo !== null }} dica={compra ? DICAS_DA_COMPRA : DICAS} etiqueta={compra ? compra.comprador : texto} aoLimpar={() => { limparRecados(); setEspera(null); if (compra) setCompra(null); else void recortar(SEM_RECORTE); }}
        duvida={duvida} aoFecharDuvida={() => { setDuvida(null); setEspera(null); }} marca={marca} aoMudarMarca={setMarca}>
        {compra && (
          <CartaoDeConferencia key={compra.id} titulo={`${compra.comprador} · ${compra.codigo}`} situacao={<EtiquetaDaCompra situacao={compra.situacao} />} campos={camposDaCompra({ ...compra.detalhe, endereco_do_pedido: "" }).slice(0, passo ? 3 : undefined)} pergunta={pergunta} nota={nota} erro={erro} ocupado={ocupado}
            confirmar={passo ? { rotulo: passo === "reenviar" ? "Reenviar" : passo === "reembolsar" ? "Mandar o link" : "Tentar de novo", pronto: true, fazer: () => void executar() } : undefined}
            acao={passo ? { rotulo: "Voltar", fazer: () => { setPasso(null); setNota(null); } } : undefined}
            onResponder={f => { void pedir(f); focarChat(); }} onFechar={() => { limparRecados(); setCompra(null); }}>
            {/* Na hora de confirmar, só o que a pessoa precisa conferir: a pergunta não pode ficar escondida abaixo da rolagem no celular. */}
            {!passo && <IngressosDaCompra compra={{ ...compra.detalhe, endereco_do_pedido: enderecoDoPedido(compra.id) }} />}
          </CartaoDeConferencia>
        )}
      </ChatDaTela>
    </>
  );
}

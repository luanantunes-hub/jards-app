"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { Miniatura } from "@/components/ticketeria/Miniatura";
import { usePecasDaTelaPropria } from "@/components/ticketeria/PecasDaTelaPropria";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import { TelaMontavel } from "@/components/ticketeria/TelaMontavel";
import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { irPara, useTelaPeloChat } from "@/components/ticketeria/useTelaPeloChat";
import { limparFrase } from "@/lib/ticketeria/chat-de-tela";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { MAX_DO_NOME, nomeDeTela } from "@/lib/ticketeria/meu-espaco";
import type { Montagem } from "@/lib/ticketeria/montagem";
import type { AcoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { RASCUNHO, TODOS_OS_MODELOS, lerNaTelaNova, lerPedidoDeTela, montar, paraPor, propostasDaqui, somarNaTela, type Proposta } from "@/lib/ticketeria/telas-proprias";
import { CONTEUDO } from "@/components/ticketeria/EstiloDaTela";

export type Onde = "menu" | "alto" | "fora";
export type AcoesDaTelaNova = AcoesDaMontagem & {
  /** A frase que os modelos prontos não alcançam. null: não deu, ou a IA está desligada. */ propor: (frase: string) => Promise<{ propostas?: Proposta[]; nao_da?: string; teto?: boolean; desligada?: boolean; aviso?: string }>;
  /** Cria e abre a tela; a frase do erro, se não deu. */ criar: (nome: string, montagem: Montagem, onde: Onde) => Promise<string | null>; desistir: () => void;
};
const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const PILULA = `inline-flex min-h-8 items-center gap-1 rounded-full border border-black/[.12] bg-white px-3 py-1 text-left text-[0.8125rem] leading-tight text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] ${FOCO}`;

/**
 * Criar uma tela do zero (Luan, 23/12/2026: vários jeitos de IA, não só o chat). A pessoa diz para que serve, ou começa por um modelo, e escolhe entre propostas em
 * miniatura. A escolhida abre embaixo com os números da casa: dali se arrasta, se tira e se põe. Nada existe até “Criar tela”.
 */
export function TelaNova({ lojaId, pessoa, pedido, nomesUsados, acoes }: { lojaId: string; pessoa: string; /** O que já foi pedido em outra página. */ pedido: { texto: string; n: number } | null; nomesUsados: (nome: string) => string; acoes: AcoesDaTelaNova }) {
  const [descricao, setDescricao] = useState("");
  const [propostas, setPropostas] = useState<readonly Proposta[]>(TODOS_OS_MODELOS);
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [montagem, setMontagem] = useState<Montagem>([]);
  const [nome, setNome] = useState(""), [onde, setOnde] = useState<Onde>("menu");
  const [pensando, setPensando] = useState(false), [criando, setCriando] = useState(false);
  const [duvida, setDuvida] = useState<Duvida | null>(null), [marca, setMarca] = useState<Marca | null>(null);
  const vivo = useRef(true), vez = useRef(0), aVista = useRef(montagem);
  useEffect(() => { aVista.current = montagem; }, [montagem]);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const rascunho = useMemo(() => ({ montagem, trocar: setMontagem }), [montagem]);
  const t = useTelaPeloChat({ tela: RASCUNHO, lojaId, pessoa, acoes, avisarDuvida: setDuvida, avisarMarca: setMarca, rascunho });
  const partes = usePecasDaTelaPropria(lojaId, montagem);
  const limpar = () => { setDuvida(null); setMarca(null); };
  const aberta = escolhida !== null, cabe = paraPor(montagem);

  // O nome que a pessoa deu fica, mesmo que ela troque de proposta.
  const nomeDela = useRef(false);
  const nomear = (n: string) => { nomeDela.current = true; setNome(n); };
  function escolher(p: Proposta, rolar = true) {
    limpar(); setEscolhida(p.id); setMontagem(p.montagem); if (!nomeDela.current) setNome(nomesUsados(p.nome));
    if (rolar) void irPara("tela-em-montagem");
  }
  /** `mais`: a frase pede algo além da tela que já está montada; se não der, ela fica como está. */
  async function propor(frase: string, mais = false) {
    const minha = ++vez.current;
    limpar(); if (!mais) setDescricao(frase);
    const lido = lerPedidoDeTela(frase), daqui = mais ? [] : propostasDaqui(lido);
    const mostrar = (l: Proposta[]) => { setPropostas(l); escolher(l[0], false); };
    if (daqui.length && !lido.falta) return mostrar(daqui);
    // Pedir mais uma coisa não apaga o que está à vista: só o campo mostra que está pensando.
    if (!mais) setPensando(true);
    const r = await acoes.propor(frase);
    if (!vivo.current || minha !== vez.current) return;
    setPensando(false);
    if (mais) {
      // A tela pode ter mudado de ordem enquanto a IA pensava: vale a que está à vista.
      const antes = aVista.current, nova = r.propostas?.length ? somarNaTela(antes, r.propostas[0].montagem) : antes;
      if (nova !== antes) {
        t.montar(nova, nova.length - antes.length === 1 ? "Mais um bloco entrou na tela" : `Mais ${nova.length - antes.length} blocos entraram na tela`);
        if (r.nao_da) setDuvida({ frase, pergunta: `Não dá para mostrar “${r.nao_da}”. O resto entrou.`, opcoes: [] });
      } else if (r.propostas?.length && !r.nao_da) setMarca({ texto: "Isso já está na tela" });
      else if (!avisouTeto(r, frase)) setDuvida({ frase, pergunta: r.aviso ?? (r.nao_da ? `Não dá para mostrar “${r.nao_da}”. A tela ficou como estava.` : `Não entendi “${frase}”. A tela ficou como estava.`), opcoes: r.aviso ? [{ rotulo: "Tentar de novo", frase }] : [...cabe.pecas.slice(0, 2).map(p => ({ rotulo: `Pôr ${p.nome}`, frase: `ponha ${p.nome}` })), { rotulo: "Criar assim", frase: "pode criar" }] });
      return;
    }
    if (avisouTeto(r, frase) && !daqui.length) return;
    const naoDa = r.nao_da ? `Não dá para mostrar “${r.nao_da}”.` : "";
    if (r.propostas?.length) { mostrar(r.propostas.map(p => (lido.nome ? { ...p, nome: lido.nome } : p))); if (naoDa) setDuvida({ frase, pergunta: `${naoDa} O resto está na tela.`, opcoes: [] }); return; }
    // Sem a IA, entra o que se entendeu, e ela diz que faltou uma parte.
    if (daqui.length) { mostrar(daqui); setDuvida({ frase, pergunta: `${naoDa || "Uma parte do pedido eu não entendi."} O resto está na tela.`, opcoes: [] }); return; }
    setPropostas(TODOS_OS_MODELOS); setEscolhida(null); setMontagem([]); if (lido.nome) nomear(lido.nome);
    setDuvida({ frase, pergunta: r.aviso ?? `${naoDa || "Não achei como montar isso."} Comece por um modelo ou diga o que ela deve mostrar:`, opcoes: r.aviso ? [{ rotulo: "Tentar de novo", frase }] : [{ rotulo: "Vendas por dia e as sessões", frase: "com as vendas por dia e as sessões" }, { rotulo: "Quem compra", frase: "para ver quem compra" }, { rotulo: "Fechamento do mês", frase: "para o fechamento do mês" }] });
  }
  // O pedido feito em outra página (“crie uma tela para…”) chega pronto; o vazio só mostra os modelos.
  const lidos = useRef(0), proporAgora = useRef(propor);
  useEffect(() => { proporAgora.current = propor; });
  useEffect(() => {
    if (!pedido || pedido.n <= lidos.current) return;
    lidos.current = pedido.n;
    const texto = pedido.texto;
    if (texto) queueMicrotask(() => void proporAgora.current(texto));
  }, [pedido]);

  async function criar() {
    if (criando) return;
    if (!aberta || !montagem.length) return setDuvida({ frase: "criar", pergunta: "O que a tela vai mostrar?", opcoes: TODOS_OS_MODELOS.slice(0, 4).map(m => ({ rotulo: m.nome, frase: `modelo ${m.nome}` })) });
    limpar(); setCriando(true);
    const erro = await acoes.criar(nomeDeTela(nome) || "Tela nova", montagem, onde);
    if (!vivo.current) return;
    setCriando(false);
    if (erro) setDuvida({ frase: "criar", pergunta: erro, opcoes: [{ rotulo: "Tentar de novo", frase: "pode criar" }] });
  }

  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (criando) return { aviso: "Criando a tela. Espere um instante." };
    const e = lerNaTelaNova(frase, { propostas, aberta });
    if (e?.tipo === "criar") { await criar(); return {}; }
    if (e?.tipo === "desistir") { acoes.desistir(); return {}; }
    if (e?.tipo === "nome") { limpar(); nomear(e.nome); setMarca({ texto: `A tela vai se chamar ${e.nome}` }); return {}; }
    if (e?.tipo === "onde") { limpar(); setOnde(e.onde); return {}; }
    if (e?.tipo === "escolher") { escolher(e.proposta); return {}; }
    if (aberta && await t.pedir(frase, marca, limpar)) return {};
    // Com uma tela já à vista, a frase completa o pedido de antes; sem ela, é o pedido.
    await propor(frase, aberta && montagem.length > 0 && !/^(?:crie|monte|faca|quero\s+(?:uma|outra)|uma|outra|para)\b/.test(limparFrase(frase)));
    return {};
  }

  return (
    <>
      <ListPageHeader title="Tela nova" description={descricao ? `“${descricao.charAt(0).toUpperCase()}${descricao.slice(1)}”` : "Diga embaixo para que ela serve, ou comece por um destes modelos"}
        actions={<button type="button" onClick={acoes.desistir} className={`-ml-3 min-h-9 lg:ml-0 rounded-xl px-3 py-1.5 text-[0.8125rem] text-black/55 transition hover:bg-black/[.04] hover:text-[#282525] ${FOCO}`}>Desistir</button>} />
      <main className={CONTEUDO}>
        {pensando ? <div className="grid place-items-center gap-3 py-16 text-[0.8125rem] text-black/55"><PolvoCarregando tamanho={72} rotulo="Montando as propostas" /><span aria-hidden="true">Montando as propostas</span></div> : (
          <div role="group" aria-label={propostas === TODOS_OS_MODELOS ? "Modelos" : "Propostas"} className="grid max-w-miolo grid-cols-1 gap-3 min-[30rem]:grid-cols-2 lg:grid-cols-3">
            {propostas.map(p => {
              const esta = p.id === escolhida;
              return (
                <button key={p.id} type="button" aria-pressed={esta} onClick={() => escolher(p)} className={`flex min-w-0 items-start gap-3 rounded-xl border bg-white p-2.5 text-left transition ${esta ? "border-[#7259B5]" : "border-black/[.08] hover:border-[#7259B5]/40"} ${FOCO}`}>
                  <Miniatura montagem={p.montagem} className="h-24 w-20 flex-none" />
                  <span className="min-w-0 flex-1 py-1">
                    <span className="block text-[0.875rem] font-medium text-[#282525] [overflow-wrap:anywhere]">{p.rotulo ?? p.nome}</span>
                    <span className="mt-1 block text-[0.75rem] leading-relaxed text-black/55 [overflow-wrap:anywhere]">{p.mostra}</span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {aberta && !pensando && (
          <section id="tela-em-montagem" aria-label="A tela em montagem" className="painel-entra mt-10 max-w-miolo scroll-mt-6">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              <div className="min-w-0 flex-1 basis-72">
                <FraseComLacunas travada={criando} aoMudar={(chave, v) => { limpar(); if (chave === "nome") nomear(nomeDeTela(v)); else setOnde(v as Onde); }}
                  partes={["A tela se chama ", { chave: "nome", rotulo: "Nome da tela", valor: nome, opcoes: [], vazio: "dê um nome", campo: { tipo: "texto", max: MAX_DO_NOME, exemplo: "Fechamento" } }, " e ", { chave: "onde", rotulo: "Onde ela fica", valor: onde, vazio: "", opcoes: [{ value: "menu", label: "entra no menu" }, { value: "alto", label: "fica no alto do menu" }, { value: "fora", label: "fica fora do menu" }] }]} />
              </div>
              <button type="button" onClick={() => void criar()} disabled={criando || !montagem.length} className={`min-h-10 rounded-xl bg-[#1C0E33] px-4 py-2 text-[0.875rem] text-white transition hover:bg-[#2D1A53] disabled:opacity-50 ${FOCO}`}>{criando ? "Criando…" : "Criar tela"}</button>
            </div>
            {(cabe.pecas.length > 0 || cabe.graficos.length > 0) && (
              <div role="group" aria-label="Pôr na tela" className="mt-4 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[0.8125rem] text-black/45">Pôr na tela</span>
                {cabe.pecas.map(p => <button key={p.id} type="button" disabled={criando} onClick={() => t.montar([...montagem, { peca: p.id }], `${p.nome.charAt(0).toUpperCase()}${p.nome.slice(1)} ${/^os |^as /.test(p.nome) ? "entraram" : "entrou"} na tela`, p.id)} className={PILULA}><Plus size={13} aria-hidden="true" className="flex-none text-black/40" />{p.nome.replace(/^[ao]s? /, "").replace(/^./, c => c.toUpperCase())}</button>)}
                {cabe.graficos.map(g => <button key={g.titulo} type="button" disabled={criando} onClick={() => { const nova = montar([...montagem.map(i => ("dado" in i ? i.dado : i.peca)), g]); const ultimo = nova.at(-1)!; t.montar(nova, `“${g.titulo}” entrou na tela`, "dado" in ultimo ? ultimo.id : null); }} className={PILULA}><Plus size={13} aria-hidden="true" className="flex-none text-black/40" />{g.titulo}</button>)}
              </div>
            )}
            <div className="mt-10"><TelaMontavel semConvite tela={RASCUNHO} montagem={montagem} dados={t.dados} onTrocar={(m, texto) => { limpar(); t.montar(m, texto); }} partes={partes} /></div>
          </section>
        )}
      </main>
      <ChatDaTela fixa pedir={pedir} conversa={{ lojaId, tela: "Tela nova", daTela: f => !/\?\s*$/.test(f), respondendo: true }} dica={aberta ? ["Pode criar", "Ponha as vendas por hora", "Chame de Caixa", "A terceira"] : ["Para o dia do show, com as sessões e a fila", "Para fechar o mês com o contador", "Com vendas por canal e quem mais compra"]} aoLimpar={limpar}
        duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={marca} aoMudarMarca={setMarca} />
    </>
  );
}

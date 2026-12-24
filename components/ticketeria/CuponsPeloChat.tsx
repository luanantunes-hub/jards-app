"use client";

import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import { PrimaryListAction } from "@/components/list/ListPagePrimitives";
import { CartaoDeConferencia } from "@/components/ticketeria/CartaoDeConferencia";
import { ehPergunta } from "@/lib/ticketeria/conversa";
import { ChatDaTela, focarChat, type Marca } from "@/components/ticketeria/ChatDaTela";
import { CuponsDaLoja, EtiquetaDoCupom, type CupomDaLista } from "@/components/ticketeria/CuponsView";
import {
  RASCUNHO_VAZIO, camposDoCartao, codigoDoRascunho, emendar, entenderNosCupons, impedimento, juntar, lerCampoDoCartao, mudancaEmTexto, mudancaReal, proximaPergunta, rascunhoDoCupom, recorteEmTexto,
  type ContextoDosCupons, type CupomDoChat, type Entendido, type MudancaNoCupom, type RascunhoDoCupom, type RecorteDosCupons,
} from "@/lib/ticketeria/chat-dos-cupons";
import type { DadosDosCupons } from "@/lib/ticketeria/cupons-dados";
import { descontoEmTexto, type SituacaoDoCupom } from "@/lib/ticketeria/cupom";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { CONTEUDO } from "@/components/ticketeria/EstiloDaTela";

/** O que a página sabe fazer com os cupons; aqui não se fala com o banco. */
export type AcoesDosCupons = {
  criar: (r: RascunhoDoCupom, codigo: string) => Promise<{ id: string } | { erro: string }>;
  /** Devolve o erro, ou null se gravou. */ mudar: (id: string, muda: MudancaNoCupom) => Promise<string | null>;
  perguntarAIA: (frase: string, rascunho: RascunhoDoCupom | null, foco: string | null) => Promise<{ entendido?: Entendido; fora?: boolean; teto?: boolean; desligada?: boolean; aviso?: string }>;
};

const SEM_RECORTE: RecorteDosCupons = { situacao: null, evento: null };
const DICAS = ["20% para estudante até sexta, 50 usos", "R$ 10 para os 100 primeiros", "Só os ativos", "Desative o AMIGOS20", "Vale a pena dar desconto na estreia?"];
const DICAS_DO_RASCUNHO = ["30%", "Até 30/12", "100 usos", "Código AMIGOS20", "Pode criar"];
const DICAS_DO_CUPOM = ["Aumente o limite para 100", "Até o fim do mês", "Sem prazo", "Desative"];
const dia = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/**
 * Os cupons sem janela (Luan, 23/12/2026): a lista e, preso ao pé, o chat. A frase vira um rascunho no cartão de conferência, que só vale depois de
 * “Criar”; tocar num cupom da lista abre o mesmo cartão, e aí cada mudança grava na hora, com “Desfazer”.
 */
export function CuponsPeloChat({ lojaId, dados, usos, situacaoDe, hoje, podeEditar, acoes }: {
  lojaId: string | null; dados: DadosDosCupons; usos: Readonly<Record<string, number>>; situacaoDe: (c: CupomDoChat) => SituacaoDoCupom; hoje: string; podeEditar: boolean; acoes: AcoesDosCupons;
}) {
  const { cupons, eventos, ingressos } = dados;
  const [rascunho, setRascunho] = useState<RascunhoDoCupom | null>(null);
  const [foco, setFoco] = useState<string | null>(null);
  const [mudado, setMudado] = useState<string | null>(null);
  const [recorte, setRecorte] = useState(SEM_RECORTE);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const [nota, setNota] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Sem a chave da IA, a primeira resposta já diz; aí não se pergunta de novo.
  const semIA = useRef(false);
  const aberto = cupons.find(c => c.id === foco) ?? null;
  const ctx: ContextoDosCupons = { cupons, eventos, ingressos, rascunho, foco: aberto?.id ?? null, hoje };
  const limparRecados = () => { setDuvida(null); setNota(null); setErro(null); setMarca(null); };

  const lista: CupomDaLista[] = cupons.filter(c => (!recorte.situacao || situacaoDe(c) === recorte.situacao) && (!recorte.evento || c.evento === recorte.evento)).map(c => ({
    id: c.id, codigo: c.codigo, desconto: descontoEmTexto(c.tipo, c.valor), usos: usos[c.id] ?? 0, limite: c.limite, validade: c.ate ? dia(c.ate) : null, situacao: situacaoDe(c),
    alcance: `${eventos.find(e => e.id === c.evento)?.titulo ?? "Evento"} · ${c.ingresso ? ingressos.find(i => i.id === c.ingresso)?.nome ?? "um ingresso" : "todos os ingressos"}`,
  }));

  function novo() { limparRecados(); setFoco(null); setRascunho(r => r ?? emendar(RASCUNHO_VAZIO, {}, ctx)); focarChat(); }
  function abrir(id: string) { limparRecados(); setRascunho(null); setFoco(id); }
  function fechar() { limparRecados(); setRascunho(null); setFoco(null); }

  async function mudar(id: string, pedida: MudancaNoCupom): Promise<string | null> {
    const c = cupons.find(x => x.id === id);
    if (!c) return "Esse cupom não está mais na lista.";
    const muda = mudancaReal(c, pedida);
    setMudado(id);
    if (!Object.keys(muda).length) { setMarca({ texto: `${c.codigo} já está assim` }); return null; }
    setOcupado(true);
    const problema = await acoes.mudar(id, muda);
    setOcupado(false);
    if (problema) return problema;
    const antes: MudancaNoCupom = {
      ...(muda.desconto ? { desconto: { tipo: c.tipo, valor: c.valor } } : {}), ...(muda.ingresso !== undefined ? { ingresso: c.ingresso } : {}), ...(muda.limite !== undefined ? { limite: c.limite } : {}),
      ...(muda.ate !== undefined ? { ate: c.ate } : {}), ...(muda.ativo !== undefined ? { ativo: c.ativo } : {}),
    };
    const so = Object.keys(muda).length === 1 && muda.ativo !== undefined;
    setMarca({ texto: so ? `${c.codigo} ${muda.ativo ? "reativado" : "desativado"}` : `${c.codigo}: ${mudancaEmTexto(muda, ingressos)}`, volta: { rotulo: "Desfazer", fazer: () => acoes.mudar(id, antes) } });
    return null;
  }

  async function criar() {
    if (!rascunho || ocupado) return;
    const falta = impedimento(rascunho, ctx);
    if (falta) return;
    limparRecados();
    setOcupado(true);
    const codigo = codigoDoRascunho(rascunho, ctx);
    const r = await acoes.criar(rascunho, codigo);
    setOcupado(false);
    if ("erro" in r) { setErro(r.erro); return; }
    setRascunho(null);
    setRecorte(SEM_RECORTE);
    setMudado(r.id);
    setMarca({ texto: `Cupom ${codigo} criado`, volta: { rotulo: "Desativar", fazer: () => acoes.mudar(r.id, { ativo: false }) } });
  }

  async function aplicar(e: Entendido, frase: string) {
    if (e.tipo === "criar") return criar();
    if (e.tipo === "descartar") return fechar();
    if (e.tipo === "duvida") return setDuvida({ frase, pergunta: e.pergunta, opcoes: e.opcoes });
    if (e.tipo === "abrir") return abrir(e.cupom);
    if (e.tipo === "recorte") { setFoco(null); setMudado(null); return setRecorte(e.recorte); }
    if (e.tipo === "rascunho") { setFoco(null); setRascunho(e.rascunho); return setNota(e.sobra ? `Não entrou no cupom: “${e.sobra}”` : null); }
    // Um cupom que já vale não muda pela metade: com uma parte de fora, pergunta antes.
    if (e.sobra) {
      const texto = mudancaEmTexto(e.muda, ingressos);
      setFoco(e.cupom);
      return setDuvida({ frase, pergunta: `Não dá para fazer “${e.sobra}” no cupom. Faço só o resto?`, opcoes: [{ rotulo: texto[0].toUpperCase() + texto.slice(1), frase: texto }] });
    }
    const problema = await mudar(e.cupom, e.muda);
    if (problema) setDuvida({ frase, pergunta: problema, opcoes: [] });
  }

  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    limparRecados();
    const local = entenderNosCupons(frase, ctx);
    let entendido = local;
    let aviso: string | null = null;
    if (!semIA.current && (!local || ("sobra" in local && local.sobra))) {
      const r = await acoes.perguntarAIA(frase, rascunho, ctx.foco);
      if (avisouTeto(r, frase)) return {};
      if (r.desligada) semIA.current = true;
      if (r.entendido) entendido = juntar(local, r.entendido, ctx);
      aviso = r.aviso ?? null;
    }
    if (entendido) await aplicar(entendido, frase);
    else if (aviso) setDuvida({ frase, pergunta: aviso, opcoes: [{ rotulo: "Tentar de novo", frase }] });
    else if (ehPergunta(frase)) return { conversar: true };
    else {
      const curta = frase.length > 60 ? `${frase.slice(0, 57).trimEnd()}…` : frase;
      setDuvida({ frase, pergunta: `Não entendi “${curta}”. Era para:`, opcoes: rascunho ? [{ rotulo: "Criar o cupom", frase: "pode criar" }, { rotulo: "Descartar", frase: "descarta" }] : [{ rotulo: "Criar um cupom", frase: "novo cupom" }, { rotulo: "Ver todos", frase: "mostre todos" }] });
    }
    return {};
  }

  async function corrigir(chave: string, texto: string): Promise<string | null> {
    setNota(null); setErro(null); setMarca(null);
    if (rascunho) {
      const r = lerCampoDoCartao(chave, texto, rascunho);
      if ("erro" in r) return r.erro;
      setRascunho(emendar(rascunho, r.campos, ctx));
      return null;
    }
    if (!aberto) return null;
    const r = lerCampoDoCartao(chave, texto, rascunhoDoCupom(aberto));
    if ("erro" in r) return r.erro;
    const { desconto, ingresso, limite, ate } = r.campos;
    return mudar(aberto.id, { ...(desconto ? { desconto } : {}), ...(ingresso !== undefined ? { ingresso } : {}), ...(limite !== undefined ? { limite } : {}), ...(ate !== undefined ? { ate } : {}) });
  }

  const etiqueta = aberto ? aberto.codigo : recorteEmTexto(recorte, eventos);
  const botaoNovo = (
    <button type="button" onClick={novo} aria-label="Novo cupom" title="Novo cupom" className="flex h-7 flex-none items-center gap-1 rounded-full px-1.5 text-[0.8125rem] text-black/45 transition-colors hover:bg-black/[.04] hover:text-black/70 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5] sm:px-3">
      <Plus size={14} aria-hidden="true" /><span className="max-sm:hidden">Novo cupom</span>
    </button>
  );

  return (
    <>
      <main className={CONTEUDO}>
        <div className="w-full max-w-[68rem]">
          <CuponsDaLoja cupons={lista} onEditar={podeEditar ? abrir : undefined} marcado={aberto?.id ?? mudado} recortada={cupons.length > 0}
            convite={podeEditar && cupons.length === 0 && !rascunho ? <PrimaryListAction onClick={novo}><Plus size={13} aria-hidden="true" /> Novo cupom</PrimaryListAction> : undefined} />
        </div>
      </main>
      {podeEditar && (
        <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Cupons", titulos: eventos.map(e => e.titulo), respondendo: rascunho !== null }} dica={rascunho ? DICAS_DO_RASCUNHO : aberto ? DICAS_DO_CUPOM : DICAS} etiqueta={etiqueta} aoLimpar={() => { setFoco(null); if (!aberto) setRecorte(SEM_RECORTE); }} acao={botaoNovo}
          duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={marca} aoMudarMarca={setMarca}>
          {rascunho ? (
            <CartaoDeConferencia titulo="Cupom novo" campos={camposDoCartao(rascunho, ctx)} pergunta={duvida ? null : proximaPergunta(rascunho, ctx)} nota={nota} erro={erro} ocupado={ocupado}
              confirmar={{ rotulo: "Criar", pronto: impedimento(rascunho, ctx) === null, fazer: () => void criar() }} onMudar={corrigir} onResponder={f => { void pedir(f); focarChat(); }} onFechar={fechar} rotuloDeFechar="Descartar" />
          ) : aberto && (
            <CartaoDeConferencia key={aberto.id} titulo={aberto.codigo} situacao={<EtiquetaDoCupom situacao={situacaoDe(aberto)} />} campos={camposDoCartao(rascunhoDoCupom(aberto), ctx, true)} ocupado={ocupado} erro={erro}
              acao={{ rotulo: aberto.ativo ? "Desativar" : "Reativar", fazer: () => void mudar(aberto.id, { ativo: !aberto.ativo }).then(setErro) }} onMudar={corrigir} onResponder={f => void pedir(f)} onFechar={fechar} />
          )}
        </ChatDaTela>
      )}
    </>
  );
}

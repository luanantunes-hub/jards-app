"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { SUPERFICIE } from "@/components/ticketeria/EstiloDaTela";
import { FAZER_TOQUE, Grupo, OPCAO, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { ReguaDasSessoes } from "@/components/ticketeria/ReguaDePreco";
import { abrirSessao, abrirVendas, avisarFila, mudarPreco, type ResultadoDaDecisao } from "@/components/ticketeria/acoes-da-decisao";
import type { Decisoes } from "@/components/ticketeria/useDecisoes";
import type { Decisao, DecisaoDePreco } from "@/lib/ticketeria/decisoes";
import { efeitoDoPreco, type MudancaDePreco } from "@/lib/ticketeria/toque-nas-sessoes";

export const ID_DAS_DECISOES = "decidir";
/** O cartão seguinte nasce no lugar do anterior: o segundo toque de um toque duplo não pode responder a ele. */
const RESPIRO_MS = 600;
const MAX_SESSOES_A_VISTA = 4;
const SETA = "grid size-10 flex-none place-items-center rounded-full text-black/55 transition hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5]";

/**
 * Decidir (Luan, 24/12/2026): o Jards deixa o trabalho pronto e mostra um assunto por vez. A pergunta, o porquê em números da casa e o botão que diz o que faz.
 * Sim vale na hora, com Desfazer; o que manda e-mail mostra o e-mail antes. "Agora não" guarda o assunto por uma semana. Sem assunto, não aparece nada.
 */
export function Decidir({ lojaId, organizationId, decisoes }: { lojaId: string; organizationId: string; decisoes: Decisoes }) {
  const { lista, agora, ler, tirar, devolver, deixarParaDepois } = decisoes;
  const [vez, setVez] = useState<string | null>(null), [ocupado, setOcupado] = useState(false);
  const [feito, setFeito] = useState<{ texto: string; erro?: boolean; desfazer?: () => void } | null>(null);
  const caixa = useRef<HTMLElement>(null), trocouEm = useRef(0);
  if (!lista || (!lista.length && !feito)) return null;
  const i = Math.max(0, lista.findIndex(d => d.id === vez)), d = lista[i] as Decisao | undefined;

  /** O cartão respondido some com o botão que tinha o foco: o foco vai para a seção, e o teclado segue dali. */
  const trocar = (id: string | null) => { trocouEm.current = Date.now(); setVez(id); caixa.current?.focus({ preventScroll: true }); };
  const seguinte = () => lista[i + 1]?.id ?? lista[0]?.id ?? null;
  const cedo = () => Date.now() - trocouEm.current < RESPIRO_MS;

  async function responder(atual: Decisao, pedido: () => Promise<ResultadoDaDecisao>) {
    if (ocupado || cedo()) return;
    const depois = seguinte();
    setOcupado(true); setFeito(null);
    const r = await pedido().catch((): ResultadoDaDecisao => ({ aviso: "Não deu certo. Tente de novo." }));
    setOcupado(false);
    if ("aviso" in r) {
      setFeito({ texto: r.aviso, erro: true });
      if (r.mudou) { tirar(atual.id); trocar(depois); void ler(); }
      return;
    }
    const { desfazer } = r;
    tirar(atual.id);
    trocar(depois);
    setFeito({ texto: r.texto, desfazer: desfazer && (() => void voltar(atual, desfazer)) });
  }
  async function voltar(atual: Decisao, desfazer: () => Promise<string | null>) {
    setOcupado(true);
    const erro = await desfazer().catch(() => "Não foi possível desfazer. Tente de novo.");
    setOcupado(false);
    if (erro) { setFeito(f => ({ texto: erro, erro: true, desfazer: f?.desfazer })); return; }
    devolver(atual);
    trocar(atual.id);
    setFeito({ texto: "Desfeito" });
  }
  function agoraNao(atual: Decisao) {
    if (ocupado || cedo()) return;
    const volta = deixarParaDepois(atual);
    trocar(seguinte());
    setFeito({ texto: "Fica para a semana que vem", desfazer: () => { volta(); trocar(atual.id); setFeito(null); } });
  }

  return (
    <section ref={caixa} id={ID_DAS_DECISOES} tabIndex={-1} aria-label="Para decidir" aria-busy={ocupado || undefined} className="mx-auto w-full max-w-miolo-com-margem scroll-mt-6 px-[clamp(1rem,4vw,2.5rem)] pt-[clamp(1.5rem,4vw,3rem)] outline-none">
      <div className={`${SUPERFICIE} px-[clamp(1.125rem,3vw,2.25rem)] py-[clamp(1.125rem,2.6vw,2rem)]`}>
        <div className="flex min-h-10 items-center gap-x-3">
          <p className="min-w-0 flex-1 text-[0.8125rem] text-black/60">{d ? "Para decidir" : "Nada mais para decidir"}</p>
          {d && lista.length > 1 && (
            <div className="-mr-2 flex flex-none items-center">
              <button type="button" aria-label="Decisão anterior" title="Anterior" disabled={ocupado} onClick={() => setVez(lista[(i + lista.length - 1) % lista.length].id)} className={SETA}><ChevronLeft size={18} aria-hidden="true" /></button>
              <span className="min-w-12 text-center text-[0.8125rem] tabular-nums text-black/60" aria-live="polite">{i + 1} de {lista.length}</span>
              <button type="button" aria-label="Próxima decisão" title="Próxima" disabled={ocupado} onClick={() => setVez(lista[(i + 1) % lista.length].id)} className={SETA}><ChevronRight size={18} aria-hidden="true" /></button>
            </div>
          )}
        </div>
        <div role="status" aria-live="polite">
          {feito && (
            <p className={`painel-entra mt-2 flex flex-wrap items-center gap-x-2 rounded-xl bg-white px-3.5 py-1.5 text-[0.8125rem] ${feito.erro ? "text-[#A3262A]" : "text-[#282525]"}`}>
              <span className="min-w-0 py-1.5 [overflow-wrap:anywhere]">{feito.texto}</span>
              {feito.desfazer && <button type="button" disabled={ocupado} onClick={feito.desfazer} className="min-h-10 rounded-lg px-2 text-[#7259B5] underline-offset-4 hover:underline disabled:opacity-50">Desfazer</button>}
            </p>
          )}
        </div>
        {d && <Cartao key={d.id} {...{ d, agora, ocupado }} agoraNao={() => agoraNao(d)}
          mudarPreco={(m, efeito) => d.tipo === "preco" && void responder(d, () => mudarPreco(organizationId, d, m, efeito))}
          abrirSessao={n => d.tipo === "sessao" && void responder(d, () => abrirSessao(organizationId, d, d.opcoes[n]))}
          abrirVendas={() => d.tipo === "abrir" && void responder(d, () => abrirVendas(d))}
          avisar={() => d.tipo === "espera" && void responder(d, () => avisarFila(lojaId, d))} />}
      </div>
    </section>
  );
}

type Respostas = { agoraNao: () => void; mudarPreco: (m: MudancaDePreco[], efeito: string) => void; abrirSessao: (opcao: number) => void; abrirVendas: () => void; avisar: () => void };

function Cartao({ d, agora, ocupado, agoraNao, ...r }: { d: Decisao; agora: number; ocupado: boolean } & Respostas) {
  const [opcao, setOpcao] = useState(0), [aberto, setAberto] = useState(false);
  const escolhida = d.tipo === "sessao" ? d.opcoes[opcao] : null, sobram = d.sessoes.length - MAX_SESSOES_A_VISTA;
  const dizerSim = () => (d.tipo === "preco" ? r.mudarPreco(d.mudancas, efeitoDoPreco(d.mudancas)) : d.tipo === "sessao" ? r.abrirSessao(opcao) : d.tipo === "abrir" ? r.abrirVendas() : r.avisar());
  return (
    <div className={`painel-entra ${d.sessoes.length ? "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:gap-x-12" : ""}`}>
     <div className="min-w-0">
      <h2 className="mt-1 max-w-[44rem] text-balance text-[clamp(1.375rem,3.2vw,2.125rem)] font-medium leading-[1.12] tracking-[-.03em] text-[#282525] [overflow-wrap:anywhere]">{d.pergunta}</h2>
      <p className="mt-3 max-w-[44rem] text-[0.9375rem] leading-relaxed text-[#282525]">{d.porque}</p>
      {d.conta && !aberto && <p className="mt-3 max-w-[44rem] text-[0.8125rem] leading-relaxed text-black/60">{d.conta}</p>}
      {d.tipo === "sessao" && (
        <div className="mt-4">
          <Grupo rotulo="Quando" desabilitado={ocupado} opcoes={d.opcoes.map((o, n) => ({ v: n, r: o.rotulo }))} valor={opcao} aoEscolher={setOpcao} />
          <p className="mt-2 text-[0.8125rem] tabular-nums text-[#282525]" aria-live="polite">Deve vender {escolhida!.previsao}</p>
        </div>
      )}
      {d.tipo === "espera" && aberto && <EmailDaFila d={d} />}
      {d.tipo === "preco" && aberto && <Regua {...{ d, agora, ocupado }} aoGravar={r.mudarPreco} />}
      {d.aviso && <p className="mt-4 max-w-[44rem] text-[0.8125rem] leading-relaxed text-black/60">{d.aviso}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {/* O que manda e-mail tem dois tempos: primeiro se vê o que vai sair, depois se manda. */}
        {d.tipo === "espera" && !aberto ? <button type="button" disabled={ocupado} onClick={() => setAberto(true)} className={FAZER_TOQUE}>Ver o e-mail</button>
          : !(d.tipo === "preco" && aberto) && <button type="button" disabled={ocupado} onClick={dizerSim} className={FAZER_TOQUE}>{escolhida ? `Abrir ${escolhida.rotulo}` : d.sim}</button>}
        {d.tipo === "preco" && <button type="button" disabled={ocupado} aria-expanded={aberto} onClick={() => setAberto(a => !a)} className={OPCAO}>{aberto ? "Fechar a régua" : "Outro preço"}</button>}
        <button type="button" disabled={ocupado} onClick={agoraNao} className={`${SOLTO} min-h-10 px-3 text-[0.8125rem]`}>Agora não</button>
        <Link href={`/ingressos/eventos/${d.evento.id}`} prefetch={false} className={`${SOLTO} inline-flex min-h-10 items-center px-3 text-[0.8125rem]`}>Ver o evento</Link>
      </div>
     </div>
     {d.sessoes.length > 0 && (
      <ul aria-label={d.sessoes.length === 1 ? "A sessão" : "As sessões"} className="mt-5 min-w-0 space-y-3 self-start max-lg:max-w-[28rem] lg:mt-3">
        {d.sessoes.slice(0, sobram > 1 ? MAX_SESSOES_A_VISTA : d.sessoes.length).map(s => (
          <li key={s.quando} className="text-[0.8125rem] tabular-nums text-[#282525]">
            <span className="flex flex-wrap justify-between gap-x-4"><span className="min-w-0 [overflow-wrap:anywhere]">{s.quando}</span>{s.venda && <span className="text-black/60">{s.venda.vendidos.toLocaleString("pt-BR")} de {s.venda.lugares.toLocaleString("pt-BR")}</span>}</span>
            {s.venda && <span aria-hidden="true" className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-black/[.07]"><span className="block h-full rounded-full bg-[#1C0E33]" style={{ width: `${Math.min(100, (s.venda.vendidos / s.venda.lugares) * 100)}%` }} /></span>}
          </li>
        ))}
        {sobram > 1 && <li className="text-[0.8125rem] text-black/60">e mais {sobram}</li>}
      </ul>
     )}
    </div>
  );
}

function Regua({ d, agora, ocupado, aoGravar }: { d: DecisaoDePreco; agora: number; ocupado: boolean; aoGravar: (m: MudancaDePreco[], efeito: string) => void }) {
  return (
    <div data-faixa tabIndex={-1} className="painel-entra mt-4 rounded-2xl bg-white px-4 py-4 outline-none">
      <ReguaDasSessoes tocadas={d.tocadas} catalogo={d.catalogo} quadro={{ linhas: d.linhas, noites: d.noites, referencia: null }} agora={agora} ocupado={ocupado} aoGravar={aoGravar}
        sugestao={{ tipo: "preco", rotulo: d.sim, efeito: efeitoDoPreco(d.mudancas), mudancas: d.mudancas, forte: true }} />
    </div>
  );
}

function EmailDaFila({ d }: { d: Extract<Decisao, { tipo: "espera" }> }) {
  const mostrar = d.quem.slice(0, 5), resto = d.quem.length - mostrar.length;
  return (
    <div className="painel-entra mt-4 max-w-[44rem] rounded-2xl bg-white px-4 py-3.5 text-[0.8125rem] leading-relaxed text-[#282525]">
      <p className="text-black/60 [overflow-wrap:anywhere]">Para {mostrar.join(", ")}{resto > 0 ? ` e mais ${resto}` : ""}</p>
      <p className="mt-2 font-medium [overflow-wrap:anywhere]">Voltaram ingressos: {d.evento.titulo}</p>
      <p className="mt-1 text-black/65">Você pediu para ser avisado: voltaram lugares de {d.nomeDoIngresso}. Os ingressos não ficam reservados para você: quem comprar primeiro leva.</p>
      <p className="mt-1 text-black/65">Vai com o link para comprar e o link para sair da lista.</p>
    </div>
  );
}

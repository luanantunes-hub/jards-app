"use client";

import { useEffect, useState } from "react";
import { SecondaryListAction } from "@/components/list/ListPagePrimitives";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { Aviso, ROTULO } from "@/components/ticketeria/FolhasDosEventos";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";
import { PONTOS_DO_ACEITE, REGRA_PADRAO, lerRegraDaTela } from "@/lib/ticketeria/preco-dinamico";
import { PrecoDinamicoView, horasDe, pctDe } from "@/components/ticketeria/PrecoDinamicoView";
import { InfoDaFaixa } from "@/components/ticketeria/EvidenciasDoPrecoDinamico";
import { FAIXAS_PRONTAS } from "@/lib/ticketeria/preco-dinamico-evidencias";
import type { FatorDaSessao, RegraDoEvento } from "@/lib/ticketeria/preco-dinamico-servidor";
import { SUPERFICIE } from "@/components/ticketeria/EstiloDaTela";

// A adesão do evento ao preço dinâmico (plano da Ticketeria, seção 11, P2b). Só aparece quando a plataforma liberou o recurso (o texto do aceite ainda é um rascunho para o advogado).
// O produtor liga com piso, teto, passo e intervalo, depois de ler e aceitar os pontos; desliga quando quiser (o preço volta ao preço-base). Quem move o preço é o atualizador do servidor.

type RegraOuNada = RegraDoEvento | null;
/** O ingresso de exemplo dos cartões: R$ 100 deixa a conta à vista. */
const EXEMPLO_CENTAVOS = 10000;
const noExemplo = (pct: string, sinal: 1 | -1) => formatarMoeda(Math.round(EXEMPLO_CENTAVOS * (1 + (sinal * Number(pct.replace(",", "."))) / 100)));
const LACUNAS = { piso: { exemplo: "20", depois: "%" }, teto: { exemplo: "30", depois: "%" }, passo: { exemplo: "10", depois: "%" }, horas: { exemplo: "6", depois: " h" } } as const;

type Resposta = { liberado: boolean; regra: RegraOuNada; fatores: FatorDaSessao[] };

/** Aderir ou configurar, embaixo do cartão: três faixas lado a lado para comparar, a mesma regra numa frase para ajustar, e os pontos do aceite. */
export function AdesaoAoPrecoDinamico({ lojaId, eventoId, regra, onClose, onSaved }: { lojaId: string; eventoId: string; regra: RegraOuNada; onClose: () => void; onSaved: () => void }) {
  const inicial = regra ?? { ...REGRA_PADRAO, ativo: false };
  const [piso, setPiso] = useState(pctDe(inicial.pisoBps));
  const [teto, setTeto] = useState(pctDe(inicial.tetoBps));
  const [passo, setPasso] = useState(pctDe(inicial.passoBps));
  const [horas, setHoras] = useState(horasDe(inicial.intervaloMinutos));
  const [aceito, setAceito] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const ligado = regra?.ativo === true;
  const lida = lerRegraDaTela({ piso, teto, passo, intervaloHoras: horas });

  async function gravar(ativo: boolean) {
    const leitura = lerRegraDaTela({ piso, teto, passo, intervaloHoras: horas });
    if (!leitura.ok) { setErro(leitura.erro); return; }
    if (ativo && !aceito) { setErro("Leia os pontos e marque que aceita para ligar."); return; }
    setSalvando(true);
    setErro(null);
    try {
      const resposta = await fetch(`/api/ticketeria/lojas/${lojaId}/preco-dinamico?evento=${eventoId}`, {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ativo, aceito: ativo ? true : undefined, piso_pct: -leitura.pisoBps / 100 || 0, teto_pct: leitura.tetoBps / 100, passo_pct: leitura.passoBps / 100, intervalo_minutos: leitura.intervaloMinutos }),
      });
      if (!resposta.ok) throw new Error(String(resposta.status));
      onSaved();
      onClose();
    } catch {
      setErro("Não foi possível salvar. Tente de novo.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <NaPagina titulo={ligado ? "Configurar o preço dinâmico" : "Aderir ao preço dinâmico"} aoFechar={onClose} ocupado={salvando} pe={
      <>
        {ligado
          ? <ConfirmarAqui rotulo="Desligar" pergunta="O preço de todas as sessões volta ao preço-base." sim="Desligar" nao="Manter ligado" ocupado={salvando} onSim={() => void gravar(false)} className={DESISTIR} />
          : <button type="button" onClick={onClose} disabled={salvando} className={DESISTIR}>Cancelar</button>}
        <button type="button" onClick={() => void gravar(true)} disabled={salvando || !aceito || !lida.ok} className={FAZER}>{salvando ? "Salvando…" : ligado ? "Salvar" : "Ligar"}</button>
      </>
    }>
      <div className="space-y-4">
        {erro && <Aviso texto={erro} />}
        <div role="radiogroup" aria-label="Faixas prontas" className="grid gap-3 sm:grid-cols-3">
          {FAIXAS_PRONTAS.map(f => {
            const usada = f.piso === piso && f.teto === teto && f.passo === passo && f.horas === horas;
            return (
              <button key={f.nome} type="button" role="radio" aria-checked={usada} disabled={salvando} onClick={() => { setPiso(f.piso); setTeto(f.teto); setPasso(f.passo); setHoras(f.horas); setErro(null); }}
                className={`rounded-xl px-4 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50 ${usada ? "bg-[#F5F2FB] ring-[1.5px] ring-[#7259B5]" : "bg-white ring-1 ring-black/[.1] hover:ring-[#7259B5]/50"}`}>
                <span className="block text-[0.875rem] text-[#282525]">{f.nome}</span>
                <span className="mt-0.5 block text-[0.75rem] text-black/50">−{f.piso}% a +{f.teto}%</span>
                <span className="mt-2 block text-[0.75rem] text-black/60">Um ingresso de {formatarMoeda(EXEMPLO_CENTAVOS)} fica entre <span className="text-[#282525]">{noExemplo(f.piso, -1)}</span> e <span className="text-[#282525]">{noExemplo(f.teto, 1)}</span></span>
              </button>
            );
          })}
        </div>
        <FraseComLacunas travada={salvando} aoMudar={(chave, v) => { const limpo = v.replace(/\s*(?:%|h(?:oras?)?)\s*$/i, ""); setErro(null); ({ piso: setPiso, teto: setTeto, passo: setPasso, horas: setHoras })[chave as keyof typeof LACUNAS](limpo); }} partes={[
          "O preço pode baixar até ", { chave: "piso", rotulo: "Pode baixar até, em %", valor: piso, vazio: "quanto", opcoes: [], campo: { tipo: "decimal", ...LACUNAS.piso } },
          " e subir até ", { chave: "teto", rotulo: "Pode subir até, em %", valor: teto, vazio: "quanto", opcoes: [], campo: { tipo: "decimal", ...LACUNAS.teto } },
          ", mudando ", { chave: "passo", rotulo: "Mudança por vez, em %", valor: passo, vazio: "quanto", opcoes: [], campo: { tipo: "decimal", ...LACUNAS.passo } },
          " por vez, no máximo a cada ", { chave: "horas", rotulo: "No máximo a cada, em horas", valor: horas, vazio: "quantas horas", opcoes: [], campo: { tipo: "decimal", ...LACUNAS.horas } }, ".",
        ]} />
        {!lida.ok && <p role="alert" className="text-[0.8125rem] text-[#B23B3B]">{lida.erro}</p>}
        <p className="text-[0.75rem] text-black/55">As porcentagens são sobre o preço-base (o do lote, ou o que você pôs para a sessão).</p>
        <InfoDaFaixa faixa={lida.ok ? lida : null} titulo="O que se sabe sobre a faixa" classeDoTitulo={ROTULO} />
        <div className="rounded-xl border border-black/[.08] px-4 py-3">
          <p className="mb-2 text-[0.75rem] font-normal text-[#282525]">Antes de ligar</p>
          <ul className="list-disc space-y-1.5 pl-4 text-[0.75rem] text-black/60">{PONTOS_DO_ACEITE.map(ponto => <li key={ponto}>{ponto}</li>)}</ul>
        </div>
        <label className="flex items-start gap-2 text-[0.8125rem] text-[#282525]"><input type="checkbox" className="mt-0.5 accent-[#1C0E33]" checked={aceito} onChange={e => setAceito(e.target.checked)} disabled={salvando} /> Li os pontos acima e aceito.</label>
      </div>
    </NaPagina>
  );
}

/** O cartão de um evento: lê da rota (só quem edita a Ticketeria) e some se a plataforma não liberou o recurso. `onMudou` avisa quando liga, desliga ou muda a regra. */
export function PrecoDinamicoDoEvento({ lojaId, eventoId, sessoes, abrir = null, onMudou }: { lojaId: string; eventoId: string; sessoes: { id: string; inicio: string; fuso: string }[]; /** O chat pediu para abrir (um objeto novo a cada pedido). */ abrir?: object | null; onMudou?: () => void }) {
  const [dados, setDados] = useState<Resposta | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [versao, setVersao] = useState(0);
  const [folha, setFolha] = useState(abrir !== null);
  const [visto, setVisto] = useState(abrir);
  if (abrir !== visto) { setVisto(abrir); if (abrir) setFolha(true); }

  useEffect(() => {
    let ativo = true;
    void (async () => {
      try {
        const resposta = await fetch(`/api/ticketeria/lojas/${lojaId}/preco-dinamico?evento=${eventoId}`, { cache: "no-store" });
        if (!resposta.ok) { if (ativo) setFalhou(true); return; }
        const corpo = (await resposta.json()) as Resposta;
        if (ativo) { setDados(corpo); setFalhou(false); }
      } catch { if (ativo) setFalhou(true); /* sem o cartão: o resto da página segue */ }
    })();
    return () => { ativo = false; };
  }, [lojaId, eventoId, versao]);

  if (!dados && falhou) return <p role="status" className="text-[0.8125rem] text-black/55">Não deu para carregar a precificação agora. Abra a página de novo em instantes.</p>;
  // Enquanto chega, um espaço reservado: a aba nunca abre em branco.
  if (!dados) return <div aria-busy="true" aria-label="Carregando a precificação" className={`h-40 motion-safe:animate-pulse ${SUPERFICIE}`} />;
  // Pedido no chat e sem o cartão para abrir: diz por quê, em vez de não acontecer nada.
  if (!dados.liberado || sessoes.length === 0) return abrir ? <p role="status" className="mt-6 text-[0.8125rem] text-black/55">{dados.liberado ? "O preço dinâmico vale para sessões que ainda vão acontecer. Marque uma sessão e ele aparece aqui." : "O preço dinâmico ainda não está liberado para a sua casa."}</p> : null;
  return (
    <>
      <PrecoDinamicoView regra={dados.regra} fatores={dados.fatores} sessoes={sessoes} acao={!folha && <SecondaryListAction onClick={() => setFolha(true)}>{dados.regra?.ativo ? "Configurar" : "Aderir"}</SecondaryListAction>} />
      {folha && <div className="mt-2"><AdesaoAoPrecoDinamico lojaId={lojaId} eventoId={eventoId} regra={dados.regra} onClose={() => setFolha(false)} onSaved={() => { setVersao(v => v + 1); onMudou?.(); }} /></div>}
    </>
  );
}

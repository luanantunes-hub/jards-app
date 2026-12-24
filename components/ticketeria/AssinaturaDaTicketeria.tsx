"use client";

// A assinatura da Ticketeria em Meu plano (mensalidade de 14/12/2026): o preço, a situação e as ações de quem administra
// (assinar com 30 dias de teste, gerenciar no portal do Stripe). Some enquanto a Ticketeria está em construção para a
// organização que ainda não tem o módulo.

import { SubirDePlano, type SituacaoDoPlano } from "@/components/ticketeria/TetoDaIA";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ExternalLink } from "lucide-react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import type { DescricaoDaTicketeria } from "@/lib/ticketeria/assinatura";

type Situacao = { visivel: boolean; descricao: DescricaoDaTicketeria; admin: boolean; preco: number; diasDeTeste: number; cobrancaConfigurada: boolean };

const reais = (valor: number) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const COR_DO_TOM = { ok: "#2E8932", atencao: "#B07A14", neutro: "rgba(13,13,13,.55)" } as const;
const RECURSOS = ["Venda online e na porta, com Pix e cartão", "Sem taxa por ingresso: a venda cai na sua conta", "Equipe sem limite de pessoas"];

export function AssinaturaDaTicketeria({ destacar, retorno }: { destacar: boolean; retorno: "pago" | "cancelado" | null }) {
  const organizationId = useOrganizationId();
  const [situacao, setSituacao] = useState<Situacao | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState<"assinar" | "portal" | null>(null);
  const [erro, setErro] = useState("");
  const [esperando, setEsperando] = useState(retorno === "pago");
  const secao = useRef<HTMLElement>(null);
  const [plano, setPlano] = useState<SituacaoDoPlano | null>(null);
  const [vez, setVez] = useState(0);

  const recarregar = useCallback(async () => {
    if (!organizationId) return null;
    const resposta = await fetch(`/api/ticketeria/assinatura?organization_id=${organizationId}`).catch(() => null);
    const json = resposta?.ok ? await resposta.json().catch(() => null) as Situacao | null : null;
    setSituacao(json);
    setCarregando(false);
    return json;
  }, [organizationId]);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    fetch(`/api/ticketeria/assinatura?organization_id=${organizationId}`)
      .then(resposta => (resposta.ok ? resposta.json() as Promise<Situacao> : null))
      .catch(() => null)
      .then(json => { if (ativo) { setSituacao(json); setCarregando(false); } });
    return () => { ativo = false; };
  }, [organizationId]);
  // Os tokens de IA e a troca de plano; se não der para ler, o cartão segue sem essa parte.
  useEffect(() => {
    if (!organizationId || !situacao?.visivel) return;
    let ativo = true;
    fetch(`/api/ticketeria/assinatura/plano?organization_id=${organizationId}`).then(r => (r.ok ? r.json() as Promise<SituacaoDoPlano> : null)).catch(() => null).then(p => { if (ativo) setPlano(p); });
    return () => { ativo = false; };
  }, [organizationId, situacao?.visivel, vez]);
  useEffect(() => { if (destacar && situacao?.visivel) secao.current?.scrollIntoView({ block: "start" }); }, [destacar, situacao?.visivel]);

  // Volta do pagamento: o webhook grava o contrato em segundos.
  useEffect(() => {
    if (!esperando) return;
    let tentativas = 0;
    const timer = setInterval(async () => {
      tentativas += 1;
      const atual = await recarregar();
      if (atual?.descricao.paga || tentativas >= 10) { clearInterval(timer); setEsperando(false); }
    }, 3000);
    return () => clearInterval(timer);
  }, [esperando, recarregar]);

  async function assinar() {
    if (!organizationId) return;
    setErro("");
    setOcupado("assinar");
    const resposta = await fetch("/api/ticketeria/assinatura", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organization_id: organizationId }) }).catch(() => null);
    const json = await resposta?.json().catch(() => ({})) as { url?: string; error?: string } | undefined;
    if (!resposta?.ok || !json?.url) { setErro(json?.error ?? "Não foi possível abrir o pagamento. Tente de novo."); setOcupado(null); return; }
    window.location.assign(json.url);
  }

  async function portal() {
    setErro("");
    setOcupado("portal");
    const resposta = await fetch("/api/stripe/portal", { method: "POST" }).catch(() => null);
    const json = await resposta?.json().catch(() => ({})) as { url?: string } | undefined;
    if (!resposta?.ok || !json?.url) { setErro("Não foi possível abrir o gerenciamento da assinatura. Tente de novo."); setOcupado(null); return; }
    window.location.assign(json.url);
  }

  if (carregando) return <div className="h-48 animate-pulse rounded bg-black/[.04] motion-reduce:animate-none" />;
  if (!situacao?.visivel) return null;
  const { descricao } = situacao;
  const cor = COR_DO_TOM[descricao.tom];

  return (
    <section ref={secao} id="ticketeria" aria-labelledby="titulo-ticketeria"
      className="scroll-mt-6 rounded border bg-white p-6" style={{ borderColor: destacar ? "rgba(13,13,13,.28)" : "rgba(13,13,13,.08)" }}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="titulo-ticketeria" className="text-[0.6875rem] font-bold uppercase tracking-widest text-black/40">Ticketeria</h2>
          <p className="mt-3 text-[1.75rem] font-bold leading-none tracking-tight text-[#282525]">
            {reais(plano?.plano === "mais" ? plano.preco : situacao.preco)} <span className="text-[0.8125rem] font-normal tracking-normal text-black/45">por mês</span>
          </p>
          {descricao.comTeste && <p className="mt-1.5 text-[0.75rem] text-black/45">{situacao.diasDeTeste} dias de teste gratuito.</p>}
        </div>
        <span className="rounded border bg-white px-2 py-1 text-[0.625rem] font-medium" style={{ borderColor: `${cor}47`, color: cor }}>{descricao.titulo}</span>
      </div>

      <ul className="mt-5 grid gap-2.5 sm:grid-cols-3">
        {RECURSOS.map(recurso => (
          <li key={recurso} className="flex items-start gap-2 text-[0.8125rem] text-black/65">
            <Check size={13} strokeWidth={2.5} className="mt-0.5 shrink-0 text-black/45" aria-hidden />
            {recurso}
          </li>
        ))}
      </ul>

      <div className="mt-5 space-y-3 border-t pt-4" style={{ borderColor: "rgba(13,13,13,.07)" }}>
        {retorno === "pago" && (
          <p role="status" className="rounded border bg-white px-3 py-2 text-[0.75rem] text-[#2E8932]" style={{ borderColor: "rgba(46,137,50,.28)" }}>
            {descricao.paga ? "Assinatura confirmada. A Ticketeria está liberada." : "Recebemos o cartão. A Ticketeria é liberada assim que o Stripe confirmar, em alguns segundos."}
          </p>
        )}
        {retorno === "cancelado" && <p className="text-[0.75rem] text-black/50">Assinatura não concluída. Você pode assinar quando quiser.</p>}
        <p className="text-[0.8125rem] text-black/70">{descricao.detalhe}</p>
        {descricao.paga && (
          <Link href="/ingressos" className="inline-block rounded text-[0.75rem] text-black/55 underline decoration-black/20 underline-offset-2 transition hover:text-black/80 focus-visible:outline-2 focus-visible:outline-[#7259B5]">
            Abrir a Ticketeria
          </Link>
        )}
        {plano && (
          <div className="grid gap-2">
            <p className="text-[0.75rem] font-medium text-black/70">Tokens de IA</p>
            <div className="mb-1 grid gap-x-6 gap-y-3 sm:grid-cols-3">
              {plano.limites.map(l => (
                <div key={l.qual} className="grid content-start gap-1.5">
                  <p id={`tokens-${l.qual}`} className="flex justify-between gap-x-3 text-[0.75rem] text-black/55"><span>{l.nome}</span><span className="tabular-nums">{l.usado}%</span></p>
                  <div role="progressbar" aria-labelledby={`tokens-${l.qual}`} aria-valuenow={l.usado} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-black/[.07]">
                    <div className="h-full rounded-full" style={{ width: `${l.usado}%`, background: l.usado >= 80 ? "#B07A14" : "#7259B5" }} />
                  </div>
                  <p className="text-[0.6875rem] text-black/45">{l.volta ? `Zera ${l.volta}` : "Começa na próxima pergunta"}</p>
                </div>
              ))}
            </div>
            {plano.plano === "mais" ? <p className="text-[0.75rem] text-black/45">Para voltar ao plano de {reais(situacao.preco)}, fale com a gente.</p>
              : plano.acabou === "mes" && plano.subir === "trocar" && organizationId && <SubirDePlano situacao={plano} organizacao={organizationId} aoSubir={() => { setVez(v => v + 1); void recarregar(); }} />}
          </div>
        )}
        {!situacao.admin ? (
          <p className="text-[0.75rem] text-black/45">O administrador assina e gerencia a Ticketeria.</p>
        ) : descricao.podeAssinar ? (
          <button type="button" onClick={assinar} disabled={!!ocupado || !situacao.cobrancaConfigurada}
            className="rounded bg-[#1C0E33] px-4 py-2.5 text-[0.8125rem] font-medium text-white transition hover:bg-[#2D1A53] active:scale-[.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50 motion-reduce:transition-none">
            {ocupado === "assinar" ? "Abrindo o pagamento…" : !situacao.cobrancaConfigurada ? "Pagamento ainda não configurado" : descricao.comTeste ? `Começar ${situacao.diasDeTeste} dias de teste` : "Assinar a Ticketeria"}
          </button>
        ) : descricao.paga ? (
          <button type="button" onClick={portal} disabled={!!ocupado}
            className="flex items-center gap-1.5 rounded px-1 py-2.5 text-[0.75rem] text-black/50 transition hover:text-black/80 focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-50">
            <ExternalLink size={12} aria-hidden />
            {ocupado === "portal" ? "Abrindo…" : "Gerenciar assinatura"}
          </button>
        ) : null}
        {descricao.podeAssinar && descricao.comTeste && situacao.admin && (
          <p className="text-[0.6875rem] text-black/40">O cartão é pedido agora. Nada é cobrado antes do fim do teste, e dá para cancelar antes.</p>
        )}
        {erro && <p role="alert" className="text-[0.75rem] text-[#B23B3B]">{erro}</p>}
      </div>
    </section>
  );
}

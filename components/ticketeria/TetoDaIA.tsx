"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { datasDoTeto } from "@/lib/ticketeria/teto-da-ia";

// Os tokens de IA do mês acabaram (Luan, 23/12/2026): em cima do chat, um cartão diz quando voltam e oferece o plano de R$ 160 ali mesmo, sem janela. Qualquer
// chat da Ticketeria avisa por aqui; a tela aberta mostra o cartão.

let aviso: { frase: string } | null = null;
const ouvintes = new Set<() => void>();
const mudar = (novo: typeof aviso) => { if (novo !== aviso) { aviso = novo; ouvintes.forEach(o => o()); } };
export const fecharTeto = () => mudar(null);
/** Se a resposta do servidor diz que o teto do mês chegou, abre o cartão e devolve true: a tela não faz mais nada com a frase. */
export function avisouTeto(resposta: { teto?: boolean }, frase: string): boolean {
  if (!resposta.teto) return false;
  mudar({ frase });
  return true;
}
const assinar = (o: () => void) => { ouvintes.add(o); return () => { ouvintes.delete(o); }; };
/** O aviso aberto. Chamar na tela, que fica montada: ao sair dela o aviso se fecha, e a próxima não o herda. */
export function useTeto() {
  useEffect(() => fecharTeto, []);
  return useSyncExternalStore(assinar, () => aviso, () => null);
}

export type SituacaoDoPlano = { plano: "base" | "mais"; usado: number; mes: string; volta: string; preco: number; precoMais: number; aVenda: boolean; subir: "trocar" | "assinar" | null; valorAgora?: number; emTeste?: boolean };
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: Number.isInteger(v) ? 0 : 2 });
const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const CHEIO = `min-h-9 rounded bg-[#1C0E33] px-3.5 py-1.5 text-[0.8125rem] text-white transition hover:bg-[#2D1A53] active:scale-[.98] disabled:opacity-50 motion-reduce:active:scale-100 ${FOCO}`;
const TEXTO = `min-h-9 rounded px-2 text-[0.8125rem] text-black/50 transition hover:text-black/80 disabled:opacity-50 ${FOCO}`;

/** A troca de plano em dois passos: o botão, depois o valor de hoje para confirmar. Serve ao cartão do chat e a Meu plano. */
export function SubirDePlano({ situacao, organizacao, aoSubir }: { situacao: SituacaoDoPlano; organizacao: string; aoSubir: () => void }) {
  const [passo, setPasso] = useState<"oferta" | "conferir" | "cobrando">("oferta");
  const [erro, setErro] = useState("");
  if (!situacao.subir) return null;
  async function ir() {
    setErro("");
    setPasso("cobrando");
    const trocar = situacao.subir === "trocar";
    const r = await fetch(trocar ? "/api/ticketeria/assinatura/plano" : "/api/ticketeria/assinatura", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ organization_id: organizacao, plano: "mais" }) }).catch(() => null);
    const j = (await r?.json().catch(() => ({}))) as { url?: string; error?: string } | undefined;
    if (!r?.ok || (!trocar && !j?.url)) { setErro(j?.error ?? "Sem conexão. Tente de novo."); setPasso("oferta"); return; }
    if (trocar) aoSubir(); else window.location.assign(j!.url!);
  }
  const preco = reais(situacao.precoMais);
  return (
    <div className="grid gap-2">
      {passo === "oferta" ? (
        <button type="button" onClick={() => { if (situacao.subir === "trocar") { setErro(""); setPasso("conferir"); } else void ir(); }} className={`justify-self-start ${CHEIO}`}>Passar para o plano de {preco}</button>
      ) : (
        <>
          <p className="m-0 text-[0.8125rem] leading-relaxed text-[#282525]">
            {situacao.subir === "trocar" ? <>Hoje serão cobrados <strong className="font-medium">{reais(situacao.valorAgora ?? situacao.precoMais)}</strong> no cartão da assinatura e, a partir do mês que vem, {preco} por mês.{situacao.emTeste ? " Os dias de teste terminam agora." : ""}</> : "Abrindo o pagamento…"}
          </p>
          {situacao.subir === "trocar" && (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void ir()} disabled={passo === "cobrando"} className={CHEIO}>{passo === "cobrando" ? "Cobrando…" : `Pagar ${reais(situacao.valorAgora ?? situacao.precoMais)} e trocar`}</button>
              <button type="button" onClick={() => setPasso("oferta")} disabled={passo === "cobrando"} className={TEXTO}>Voltar</button>
            </div>
          )}
        </>
      )}
      {erro && <p role="alert" className="m-0 text-[0.8125rem] text-[#B42318]">{erro}</p>}
    </div>
  );
}

/** O cartão do teto, sempre montado em cima do chat. `aoRepetir` refaz a pergunta que ficou sem resposta, depois da troca. */
export function TetoDaIA({ aoRepetir, className = "mb-2 rounded border border-black/10" }: { aoRepetir: (frase: string) => void; className?: string }) {
  const teto = useTeto();
  return teto && <CartaoDoTeto key={teto.frase} frase={teto.frase} aoRepetir={aoRepetir} className={className} />;
}

/** Só o cartão, para a tela que decide onde ele entra (o Início) e já chama useTeto. */
export function CartaoDoTeto({ frase, aoRepetir, className }: { frase: string; aoRepetir: (frase: string) => void; className: string }) {
  const organizacao = useOrganizationId();
  const [situacao, setSituacao] = useState<SituacaoDoPlano | "falha" | null>(null);
  const [subiu, setSubiu] = useState(false);
  useEffect(() => {
    if (!organizacao) return;
    let vivo = true;
    fetch(`/api/ticketeria/assinatura/plano?organization_id=${organizacao}`).then(async (r): Promise<SituacaoDoPlano | "falha"> => (r.ok ? await r.json() : "falha")).catch(() => "falha" as const).then(s => { if (vivo) setSituacao(s); });
    return () => { vivo = false; };
  }, [organizacao]);
  const { mes, volta } = datasDoTeto();
  const s = situacao === "falha" ? null : situacao;
  return (
    <section aria-label="Tokens de IA do mês" className={`painel-entra bg-white px-4 py-4 text-left sm:px-5 ${className}`}>
      {subiu ? (
        <div role="status" className="grid gap-3">
          <p className="m-0 text-[0.9375rem] font-medium text-[#282525]">Plano trocado, a IA já voltou</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => { fecharTeto(); aoRepetir(frase); }} className={CHEIO}>Responder à minha pergunta</button>
            <button type="button" onClick={fecharTeto} className={TEXTO}>Fechar</button>
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          <div role="alert" className="grid gap-1">
            <p className="m-0 text-[0.9375rem] font-medium text-[#282525]">Você usou todos os tokens de IA de {mes}</p>
            <p className="m-0 max-w-[44rem] text-[0.8125rem] leading-relaxed text-black/60">
              Eles voltam em {volta}. Vendas, painéis e tudo que não usa IA continuam funcionando.
              {s?.plano === "base" && (s.subir ? ` Para continuar agora, passe para o plano de ${reais(s.precoMais)}, com mais tokens no mês.`
                : s.aVenda ? ` Para continuar agora, peça a quem paga a assinatura para passar para o plano de ${reais(s.precoMais)}.` : "")}
            </p>
          </div>
          {organizacao && situacao === null && <div aria-busy="true" className="h-9 w-56 animate-pulse rounded bg-black/[.05] motion-reduce:animate-none" />}
          <div className="grid justify-items-start gap-1">
            {s && organizacao && s.plano === "base" && <SubirDePlano situacao={s} organizacao={organizacao} aoSubir={() => setSubiu(true)} />}
            <button type="button" onClick={fecharTeto} className={TEXTO}>Fechar</button>
          </div>
        </div>
      )}
    </section>
  );
}

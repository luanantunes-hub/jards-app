"use client";

import { useEffect, useRef, useState } from "react";
import { loadStripe, type Stripe, type StripeEmbeddedCheckout } from "@stripe/stripe-js";

// O Stripe.js só é baixado quando alguém abre o pagamento, e uma vez por visita.
let stripeJs: Promise<Stripe | null> | null = null;
function carregarStripe(): Promise<Stripe | null> {
  const chave = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
  if (!chave) return Promise.resolve(null);
  stripeJs ??= loadStripe(chave).catch(() => {
    stripeJs = null;
    return null;
  });
  return stripeJs;
}

/** Se o formulário não aparecer nesse tempo, oferece a página da Stripe. */
const ESPERA_PELO_FORMULARIO = 15_000;
/** Altura a partir da qual o quadro da Stripe já mostra o formulário (ou o carregamento dela). */
const ALTURA_DO_FORMULARIO = 320;

/** O pedido da sessão falhou por uma regra (já assina, não é admin…): a página da Stripe falharia igual. */
export class ErroDoPedido extends Error {}

/** O lugar do formulário enquanto ele carrega: resumo à esquerda, pagamento à direita, como o da Stripe. */
export function EsqueletoDoCheckout() {
  return (
    <div aria-hidden className="grid gap-10 p-6 sm:p-10 md:grid-cols-2">
      <div className="space-y-4 animate-pulse motion-reduce:animate-none">
        <div className="h-4 w-32 rounded bg-black/[.06]" />
        <div className="h-9 w-48 rounded bg-black/[.06]" />
        <div className="h-4 w-56 rounded bg-black/[.06]" />
      </div>
      <div className="space-y-3 animate-pulse motion-reduce:animate-none">
        <div className="h-10 rounded bg-black/[.06]" />
        <div className="h-10 rounded bg-black/[.06]" />
        <div className="h-24 rounded bg-black/[.06]" />
        <div className="h-11 rounded bg-black/[.08]" />
      </div>
    </div>
  );
}

/**
 * O checkout da Stripe dentro do Jards (embedded page). Ao pagar, a própria Stripe leva a
 * página para a volta da sessão, a mesma do checkout por redirecionamento.
 */
export function CheckoutEmbutido({ pedirSessao, abrirNaStripe }: {
  /** Cria a sessão e devolve o client_secret; rejeita com ErroDoPedido quando a regra barra a assinatura. */
  pedirSessao: () => Promise<string>;
  /** Alternativa quando o formulário não carrega: leva ao checkout na página da Stripe; rejeita se não conseguir. */
  abrirNaStripe: () => Promise<void>;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  // Uma sessão por visita: no modo estrito o React roda o efeito duas vezes, e a ref sobrevive.
  const sessao = useRef<Promise<string> | null>(null);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState<{ mensagem: string; alternativa: boolean } | null>(null);
  const [demorou, setDemorou] = useState(false);
  const [paginaDaStripe, setPaginaDaStripe] = useState<"abrindo" | "falhou" | null>(null);

  useEffect(() => {
    let cancelado = false;
    let checkout: StripeEmbeddedCheckout | null = null;
    sessao.current ??= pedirSessao();
    const clientSecretDaSessao = sessao.current;
    (async () => {
      try {
        const stripe = await carregarStripe();
        if (!stripe) throw new Error("Stripe.js indisponível");
        const clientSecret = await clientSecretDaSessao;
        if (cancelado) return;
        checkout = await stripe.createEmbeddedCheckoutPage({
          clientSecret,
          onAnalyticsEvent: (evento) => {
            if (evento.eventType === "checkoutRendered") setPronto(true);
          },
        });
        if (cancelado || !caixa.current) {
          checkout.destroy();
          checkout = null;
          return;
        }
        checkout.mount(caixa.current);
      } catch (e) {
        if (cancelado) return;
        setErro(e instanceof ErroDoPedido
          ? { mensagem: e.message, alternativa: false }
          : { mensagem: "Não foi possível abrir o pagamento aqui.", alternativa: true });
      }
    })();
    return () => {
      cancelado = true;
      checkout?.destroy();
    };
    // A sessão nasce uma vez por visita; pedirSessao muda a cada render de quem usa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Segundo sinal de que o formulário apareceu, caso o evento da Stripe não chegue:
  // o quadro dela cresce até a altura do conteúdo.
  useEffect(() => {
    const alvo = caixa.current;
    if (!alvo || pronto || erro || typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(([entrada]) => {
      if (entrada && entrada.contentRect.height >= ALTURA_DO_FORMULARIO) setPronto(true);
    });
    observador.observe(alvo);
    return () => observador.disconnect();
  }, [pronto, erro]);

  useEffect(() => {
    if (pronto || erro) return;
    const espera = window.setTimeout(() => setDemorou(true), ESPERA_PELO_FORMULARIO);
    return () => window.clearTimeout(espera);
  }, [pronto, erro]);

  async function irParaStripe() {
    setPaginaDaStripe("abrindo");
    try {
      await abrirNaStripe();
    } catch {
      setPaginaDaStripe("falhou");
    }
  }

  const linkDaStripe = (
    <>
      <button
        type="button"
        onClick={irParaStripe}
        disabled={paginaDaStripe === "abrindo"}
        className="font-medium text-[#7259B5] underline decoration-[#7259B5]/30 underline-offset-2 transition hover:decoration-[#7259B5] focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-60"
      >
        {paginaDaStripe === "abrindo" ? "Abrindo a página da Stripe…" : "Abrir na página da Stripe"}
      </button>
      {paginaDaStripe === "falhou" && <span className="block pt-1 text-[#B23A3A]">A página da Stripe também não abriu. Tente de novo em instantes.</span>}
    </>
  );

  if (erro) {
    return (
      <div role="alert" className="px-6 py-14 text-center">
        <p className="text-[0.875rem] text-[#B23A3A]">{erro.mensagem}</p>
        {erro.alternativa && <p className="mt-3 text-[0.8125rem]">{linkDaStripe}</p>}
      </div>
    );
  }

  return (
    <>
      {demorou && !pronto && (
        <p role="status" className="border-b border-black/[.08] px-5 py-3 text-[0.8125rem] text-black/55">
          O pagamento está demorando para abrir. {linkDaStripe}
        </p>
      )}
      <div className={`relative ${pronto ? "" : "min-h-[34rem]"}`} aria-busy={!pronto}>
        {/* Atrás do quadro da Stripe: se algum sinal falhar, o formulário cobre o esqueleto. */}
        {!pronto && <div className="absolute inset-0"><EsqueletoDoCheckout /></div>}
        <div ref={caixa} className="relative" />
      </div>
    </>
  );
}

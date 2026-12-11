"use client";

import { useEffect, useRef, useState } from "react";
import { loadStripe, type Stripe, type StripeEmbeddedCheckout } from "@stripe/stripe-js";
import { X } from "lucide-react";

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

/**
 * O checkout da Stripe dentro do Jards (embedded page). Ao pagar, a própria Stripe leva a
 * página para a volta da sessão, a mesma do checkout por redirecionamento.
 */
export function CheckoutEmbutidoModal({ titulo, pedirSessao, onFechar, onAbrirNaStripe }: {
  titulo: string;
  /** Cria a sessão e devolve o client_secret; rejeita com ErroDoPedido quando a regra barra a assinatura. */
  pedirSessao: () => Promise<string>;
  onFechar: () => void;
  /** Alternativa quando o formulário não carrega: o checkout na página da Stripe. */
  onAbrirNaStripe: () => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const botaoFechar = useRef<HTMLButtonElement>(null);
  // Uma sessão por abertura: no modo estrito o React roda o efeito duas vezes, e a ref sobrevive.
  const sessao = useRef<Promise<string> | null>(null);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState<{ mensagem: string; alternativa: boolean } | null>(null);
  const [demorou, setDemorou] = useState(false);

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
    // A sessão nasce uma vez por abertura do painel; pedirSessao muda a cada render de quem abre.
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

  // O foco entra no painel e volta para quem o abriu.
  useEffect(() => {
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    botaoFechar.current?.focus();
    return () => anterior?.focus();
  }, []);

  useEffect(() => {
    const tecla = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") onFechar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onFechar]);

  const linkDaStripe = (
    <button
      type="button"
      onClick={onAbrirNaStripe}
      className="font-medium text-[#7259B5] underline decoration-[#7259B5]/30 underline-offset-2 transition hover:decoration-[#7259B5] focus-visible:outline-2 focus-visible:outline-[#7259B5]"
    >
      Abrir na página da Stripe
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-black/45 px-3 py-4 sm:px-6 sm:py-8">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-embutido-titulo"
        className="mx-auto w-full max-w-[64rem] overflow-hidden rounded border border-black/[.07] bg-white shadow-[0_16px_45px_rgba(13,13,13,.15)]"
      >
        <header className="flex items-center justify-between gap-4 border-b border-black/[.08] px-5 py-3">
          <h2 id="checkout-embutido-titulo" className="text-[0.9375rem] font-semibold text-[#282525]">{titulo}</h2>
          <button
            ref={botaoFechar}
            type="button"
            onClick={onFechar}
            aria-label="Fechar o pagamento"
            className="flex h-9 w-9 items-center justify-center rounded text-black/45 transition hover:bg-black/[.05] hover:text-black/70 focus-visible:outline-2 focus-visible:outline-[#7259B5]"
          >
            <X size={16} aria-hidden />
          </button>
        </header>

        {erro ? (
          <div role="alert" className="px-6 py-14 text-center">
            <p className="text-[0.875rem] text-[#B23A3A]">{erro.mensagem}</p>
            {erro.alternativa && <p className="mt-3 text-[0.8125rem]">{linkDaStripe}</p>}
          </div>
        ) : (
          <>
            {demorou && !pronto && (
              <p role="status" className="border-b border-black/[.08] px-5 py-3 text-[0.8125rem] text-black/55">
                O pagamento está demorando para abrir. {linkDaStripe}
              </p>
            )}
            <div className={`relative ${pronto ? "" : "min-h-[34rem]"}`} aria-busy={!pronto}>
              {/* Atrás do quadro da Stripe: se algum sinal falhar, o formulário cobre o esqueleto. */}
              {!pronto && (
                <div aria-hidden className="absolute inset-0 grid gap-10 p-6 sm:p-10 md:grid-cols-2">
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
              )}
              <div ref={caixa} className="relative" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

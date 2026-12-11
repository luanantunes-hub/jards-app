"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { CheckoutEmbutido, ErroDoPedido, EsqueletoDoCheckout } from "@/components/assinatura/CheckoutEmbutido";

// O checkout da assinatura dentro do Jards. Os botões de upgrade trazem direto para cá
// (o Pro); quem quer comparar volta para os planos pelo botão do topo.

type PlanoPago = "profissional" | "basico";

const NOME_DO_PLANO: Record<PlanoPago, string> = { profissional: "Pro", basico: "Starter" };

function mensagemDoErro(status: number, erroDaApi?: string) {
  return (status === 409 || status === 403) && erroDaApi ? erroDaApi : status === 401 ? "Sua sessão expirou. Entre de novo para assinar." : "Não foi possível abrir o pagamento. Tente de novo.";
}

function pedirCheckout(plano: PlanoPago, organizationId: string, embutido: boolean) {
  return fetch("/api/stripe/checkout", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(embutido
      ? { plano, organization_id: organizationId, embutido: true }
      : { plano, organization_id: organizationId }),
  });
}

async function sessaoEmbutida(plano: PlanoPago, organizationId: string): Promise<string> {
  const res = await pedirCheckout(plano, organizationId, true);
  const json = await res.json().catch(() => ({})) as { client_secret?: string; error?: string };
  if (res.ok && json.client_secret) return json.client_secret;
  if (res.status === 401 || res.status === 403 || res.status === 409) throw new ErroDoPedido(mensagemDoErro(res.status, json.error));
  throw new Error(json.error ?? "Checkout embutido indisponível");
}

/** O checkout de antes, na página da Stripe: a alternativa quando o formulário não carrega aqui. */
async function irParaPaginaDaStripe(plano: PlanoPago, organizationId: string): Promise<void> {
  const res = await pedirCheckout(plano, organizationId, false);
  const json = await res.json().catch(() => ({})) as { url?: string };
  if (!res.ok || !json.url) throw new Error("Checkout da Stripe indisponível");
  window.location.assign(json.url);
}

function AssinarInner() {
  const params = useSearchParams();
  const plano: PlanoPago = params.get("plano") === "basico" ? "basico" : "profissional";
  // A sessão só nasce com a organização aberta: a rota confere se a pessoa a administra.
  const organizationId = useOrganizationId();

  return (
    <div className="mx-auto w-full max-w-[72rem] px-5 py-6 sm:px-8 sm:py-8">
      <Link
        href="/meu-plano#planos"
        className="inline-flex items-center gap-2 rounded border border-black/[.1] bg-white px-3.5 py-2 text-[0.8125rem] font-semibold text-[#282525] transition hover:bg-black/[.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] motion-reduce:transition-none"
      >
        <ArrowLeft size={15} aria-hidden />
        Voltar para os planos
      </Link>
      <h1 className="sr-only">Assinar o {NOME_DO_PLANO[plano]}</h1>

      <div className="mt-5 overflow-hidden rounded">
        {organizationId ? (
          <CheckoutEmbutido
            key={`${plano}:${organizationId}`}
            pedirSessao={() => sessaoEmbutida(plano, organizationId)}
            abrirNaStripe={() => irParaPaginaDaStripe(plano, organizationId)}
          />
        ) : (
          <div className="min-h-[34rem]">
            <EsqueletoDoCheckout />
          </div>
        )}
      </div>
    </div>
  );
}

export default function AssinarPage() {
  return (
    <Suspense fallback={null}>
      <AssinarInner />
    </Suspense>
  );
}

"use client";

import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { CheckoutEmbutido, ErroDoPedido, EsqueletoDoCheckout } from "@/components/assinatura/CheckoutEmbutido";
import { PRECO_MENSAL } from "@/lib/origem-cadastro";

// O checkout da assinatura dentro do Jards. Os botões de upgrade trazem direto para cá
// (o Pro); quem quer comparar volta para os planos pelo botão do topo.
// A coluna da esquerda é nossa (plano, o que ele libera, cancelamento); a Stripe só
// mostra o pagamento, ao lado.

type PlanoPago = "profissional" | "basico";

// Os mesmos planos de /meu-plano: as funções são iguais, o que muda são os créditos.
const PLANOS: Record<PlanoPago, { nome: string; creditos: number; para: string }> = {
  basico: { nome: "Starter", creditos: 100, para: "Para captar sem os limites do Gratuito." },
  profissional: { nome: "Pro", creditos: 200, para: "Para equipes que abrem muitas empresas." },
};

// Na ordem de Meu plano: do mais barato ao mais caro.
const ORDEM_DOS_PLANOS: PlanoPago[] = ["basico", "profissional"];

const reais = (valor: number) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const ROTULO = "text-[0.6875rem] font-medium uppercase tracking-[.08em] text-white/50";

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

function Beneficio({ children, detalhe }: { children: ReactNode; detalhe?: string }) {
  return (
    <li className="flex gap-3">
      <Check size={15} strokeWidth={2.5} aria-hidden className="mt-[0.1875rem] shrink-0 text-[#B9A6E8]" />
      <span>
        <span className="block text-[0.875rem] leading-[1.375rem] text-white/90">{children}</span>
        {detalhe && <span className="mt-0.5 block text-[0.8125rem] leading-5 text-white/55">{detalhe}</span>}
      </span>
    </li>
  );
}

function AssinarInner() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const plano: PlanoPago = params.get("plano") === "basico" ? "basico" : "profissional";
  const escolhido = PLANOS[plano];
  // A sessão só nasce com a organização aberta: a rota confere se a pessoa a administra.
  const organizationId = useOrganizationId();

  // Trocar de plano aqui mesmo: o endereço muda e o pagamento abre de novo, já no outro plano.
  function escolher(proximo: PlanoPago) {
    if (proximo === plano) return;
    router.replace(proximo === "basico" ? `${pathname}?plano=basico` : pathname, { scroll: false });
  }

  return (
    <div className="mx-auto w-full max-w-[72rem] px-5 py-6 sm:px-8 sm:py-8">
      <Link
        href="/meu-plano#planos"
        className="inline-flex items-center gap-2 rounded border border-black/[.1] bg-white px-3.5 py-2 text-[0.8125rem] font-semibold text-[#282525] transition hover:bg-black/[.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] motion-reduce:transition-none"
      >
        <ArrowLeft size={15} aria-hidden />
        Voltar para os planos
      </Link>

      {/* Duas colunas quando a área da página comporta (a barra lateral come parte da tela).
          Numa coluna: o plano, o pagamento e, por último, o que ele libera. */}
      <div className="@container mt-5">
        <div className="grid gap-6 @4xl:grid-cols-[minmax(0,1fr)_30rem] @4xl:grid-rows-[auto_1fr] @4xl:gap-x-10 @4xl:gap-y-0">
          <section aria-labelledby="plano-escolhido" className="rounded bg-[#1C0E33] p-6 text-white sm:p-8 @4xl:col-start-1 @4xl:row-start-1 @4xl:rounded-b-none @4xl:pb-7">
            <p className={ROTULO}>Assinatura mensal</p>
            <h1 id="plano-escolhido" className="mt-2 text-[1.875rem] font-bold leading-[1.15] tracking-[-0.02em] text-balance">
              Jards {escolhido.nome}
            </h1>
            <p className="mt-2 text-[0.875rem] leading-[1.375rem] text-white/60">{escolhido.para}</p>

            <fieldset className="mt-6">
              <legend className="sr-only">Plano</legend>
              <div className="grid gap-2">
                {ORDEM_DOS_PLANOS.map((chave) => {
                  const selecionado = chave === plano;
                  return (
                    <label
                      key={chave}
                      className={`flex cursor-pointer items-center gap-3.5 rounded border px-4 py-3.5 transition-colors motion-reduce:transition-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#B9A6E8] ${selecionado ? "border-white/80 bg-white/[.08]" : "border-white/15 hover:border-white/35 hover:bg-white/[.03]"}`}
                    >
                      <input
                        type="radio"
                        name="plano"
                        value={chave}
                        checked={selecionado}
                        onChange={() => escolher(chave)}
                        className="sr-only"
                      />
                      <span aria-hidden className={`grid size-[1.125rem] shrink-0 place-items-center rounded-full border ${selecionado ? "border-white" : "border-white/40"}`}>
                        {selecionado && <span className="size-2 rounded-full bg-white" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[0.9375rem] font-semibold">{PLANOS[chave].nome}</span>
                        <span className="block text-[0.8125rem] text-white/55">{PLANOS[chave].creditos} créditos por mês</span>
                      </span>
                      <span className="text-right">
                        <span className="block text-[0.9375rem] font-semibold tabular-nums">{reais(PRECO_MENSAL[chave])}</span>
                        <span className="block text-[0.75rem] text-white/45">por mês</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </section>

          <section
            aria-label="Pagamento"
            className="overflow-hidden rounded border border-black/[.08] bg-white shadow-[0_1px_2px_rgba(13,13,13,.04),0_16px_40px_-24px_rgba(13,13,13,.28)] @4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1 @4xl:self-start"
          >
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
          </section>

          <section aria-label="O que o plano libera" className="rounded bg-[#1C0E33] p-6 text-white sm:p-8 @4xl:col-start-1 @4xl:row-start-2 @4xl:self-start @4xl:rounded-t-none @4xl:pt-0">
            <div aria-hidden className="mb-7 hidden h-px bg-white/[.12] @4xl:block" />
            <p className={ROTULO}>O que você libera</p>
            <ul className="mt-4 space-y-3.5">
              <Beneficio>Projetos, atividades e inscrições sem limite</Beneficio>
              <Beneficio detalhe="1 crédito libera uma empresa para toda a equipe, e o saldo soma a cada mês pago.">
                {escolhido.creditos} créditos por mês para liberar os contatos de quem decide nas empresas
              </Beneficio>
              <Beneficio>Comparativo de empresas sem limite</Beneficio>
              <Beneficio>Claude e ChatGPT conectados ao seu Jards</Beneficio>
            </ul>

            <div className="mt-7 rounded bg-white/[.06] px-4 py-3.5">
              <p className="text-[0.875rem] font-semibold">Cancele quando quiser, em Meu plano</p>
              <p className="mt-1 text-[0.8125rem] leading-5 text-white/60">
                A assinatura vale até o fim do mês já pago. O que você criou e os contatos já liberados continuam no Jards.
              </p>
            </div>
            <p className="mt-4 text-[0.75rem] text-white/45">1 usuário incluído; extras por R$ 19,90 por mês.</p>
          </section>
        </div>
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

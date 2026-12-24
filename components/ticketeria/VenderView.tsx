"use client";

import { AppWindow, AtSign, Braces, Code, Globe, Handshake, LayoutGrid, Link2, MousePointerClick, Plug, QrCode, Repeat, Store, Ticket, Users, Webhook, type LucideIcon } from "lucide-react";
import { gruposDaLoja, type Caixa, type EstadoDaCaixa, type IconeDaCaixa } from "@/lib/ticketeria/vender";
import type { EscolhasDaLoja } from "@/lib/ticketeria/menu";

const ICONES: Record<IconeDaCaixa, LucideIcon> = {
  store: Store, qr: QrCode, globe: Globe, arroba: AtSign, vitrine: LayoutGrid, codigo: Code, botao: MousePointerClick, janela: AppWindow, link: Link2,
  parceria: Handshake, pessoas: Users, api: Braces, webhook: Webhook, plug: Plug, passe: Ticket, assinatura: Repeat,
};

/** Caixas que levam uma ilustração no lugar do ícone (a imagem tem o fundo transparente). */
const ILUSTRACAO_DA_CAIXA: Partial<Record<string, string>> = { bilheteria: "/ilustracoes/ticketeria/caixa-bilheteria.webp", "site-cms": "/ilustracoes/ticketeria/caixa-site.webp", collab: "/ilustracoes/ticketeria/caixa-collab.webp", "qr-cartaz": "/ilustracoes/ticketeria/caixa-qr.webp" };

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";

function Etiqueta({ estado }: { estado: EstadoDaCaixa }) {
  if (estado === "em_uso") return <span className="rounded-full bg-[#6450D2]/10 px-2 py-0.5 text-[0.6875rem] font-normal text-[#6450D2]">Em uso</span>;
  if (estado === "em_breve") return <span className="rounded-full bg-black/[.05] px-2 py-0.5 text-[0.6875rem] font-normal text-black/45">Em breve</span>;
  return null;
}

/** Uma caixa: o ícone (ou a ilustração, com o texto ao lado), o nome, uma frase e, quando cabe, "Em uso" ou "Em breve". Sem destino ainda, não é um botão. */
function CaixaDeVenda({ caixa, onAbrir, destacada }: { caixa: Caixa & { estado: EstadoDaCaixa }; onAbrir: (caixa: Caixa) => void; destacada: boolean }) {
  const Icone = ICONES[caixa.icone];
  const ilustracao = ILUSTRACAO_DA_CAIXA[caixa.id];
  const titulo = <span className={`block text-[1rem] font-normal ${caixa.estado === "em_breve" ? "text-black/45" : "text-[#282525]"}`}>{caixa.titulo}</span>;
  const descricao = <span className={`mt-1 block text-[0.8125rem] ${caixa.estado === "em_breve" ? "text-black/35" : "text-black/55"}`}>{caixa.descricao}</span>;
  // Com ilustração: ela à esquerda e, à direita, a etiqueta, o nome e a frase.
  const conteudo = ilustracao ? (
    <span className="flex items-center gap-5">
      {/* eslint-disable-next-line @next/next/no-img-element -- ilustração estática, já reduzida */}
      <img src={ilustracao} alt="" loading="lazy" className="h-28 max-w-[8rem] w-auto shrink-0 object-contain" />
      <span className="min-w-0 flex-1">
        <span className="mb-2 flex"><Etiqueta estado={caixa.estado} /></span>
        {titulo}
        {descricao}
      </span>
    </span>
  ) : (
    <>
      <span className="flex items-start justify-between gap-3">
        <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${caixa.estado === "em_breve" ? "bg-black/[.04] text-black/35" : "bg-[#6450D2]/10 text-[#6450D2]"}`}><Icone size={17} aria-hidden="true" /></span>
        <Etiqueta estado={caixa.estado} />
      </span>
      <span className="mt-4 block">{titulo}</span>
      {descricao}
    </>
  );
  // A caixa que o chat apontou ganha um contorno roxo (a galeria mostra a referência da resposta).
  const realce = destacada ? " ring-2 ring-[#7259B5]/45 ring-offset-2" : "";
  if (caixa.estado === "em_breve") return (
    <li data-caixa={caixa.id} className={`flex min-w-0 items-start gap-2.5 rounded-xl py-1 transition-shadow${realce}`} aria-label={`${caixa.titulo}, em breve`}>
      <Icone size={16} aria-hidden="true" className="mt-0.5 shrink-0 text-black/35" />
      <span className="min-w-0"><span className="block text-[0.8125rem] text-black/65">{caixa.titulo}</span><span className="mt-0.5 block text-[0.75rem] leading-snug text-black/50">{caixa.descricao}</span></span>
    </li>
  );
  return (
    <button type="button" data-caixa={caixa.id} onClick={() => onAbrir(caixa)} className={`rounded-xl border bg-white p-5 text-left transition hover:border-[#6450D2]/50 hover:bg-[#6450D2]/[.03] ${FOCO} ${caixa.estado === "em_uso" ? "border-[#6450D2]/45" : "border-black/[.12]"}${realce}`}>
      {conteudo}
    </button>
  );
}

type ListaDeCaixas = { caixas: (Caixa & { estado: EstadoDaCaixa })[]; onAbrir: (caixa: Caixa) => void; destaque: readonly string[] };
const Caixas = ({ caixas, onAbrir, destaque }: ListaDeCaixas) => caixas.length > 0 && (
  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{caixas.map(caixa => <CaixaDeVenda key={caixa.id} caixa={caixa} onAbrir={onAbrir} destacada={destaque.includes(caixa.id)} />)}</div>
);
/** O que ainda não existe: à vista, mas sem disputar com o que já vende. */
const EmBreve = ({ caixas, onAbrir, destaque }: ListaDeCaixas) => caixas.length > 0 && (
  <div className="mt-4 first-of-type:mt-0">
    <p className="mb-2 text-[0.75rem] text-black/50">Em breve</p>
    <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2 xl:grid-cols-3">{caixas.map(caixa => <CaixaDeVenda key={caixa.id} caixa={caixa} onAbrir={onAbrir} destacada={destaque.includes(caixa.id)} />)}</ul>
  </div>
);

/**
 * A página de Vendas: as formas de vender, em caixas, de cinco em cinco grupos. `onAbrir` leva à página da caixa (e adiciona o canal, se a loja ainda não o usava).
 * `destaque`: as caixas que o chat de Vendas apontou na última resposta.
 */
export function VenderView({ loja, onAbrir, destaque = [] }: { loja: EscolhasDaLoja; onAbrir: (caixa: Caixa) => void; destaque?: readonly string[] }) {
  return (
    <div className="space-y-8">
      {gruposDaLoja(loja).map(({ grupo, caixas }) => (
        <section key={grupo.id} aria-labelledby={`vender-${grupo.id}`}>
          <h2 id={`vender-${grupo.id}`} className={`mb-3 text-[0.9375rem] font-medium tracking-[-.01em] text-[#282525]`}>{grupo.titulo}</h2>
          <Caixas caixas={caixas.filter(c => c.estado !== "em_breve")} onAbrir={onAbrir} destaque={destaque} />
          <EmBreve caixas={caixas.filter(c => c.estado === "em_breve")} onAbrir={onAbrir} destaque={destaque} />
        </section>
      ))}
    </div>
  );
}

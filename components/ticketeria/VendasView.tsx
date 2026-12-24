"use client";

import { Ticket } from "lucide-react";
import type { CampoDoCartao } from "@/lib/ticketeria/cartao";
import type { SituacaoDoRecorte } from "@/lib/ticketeria/chat-dos-pedidos";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";
import { CAMPO } from "@/components/ticketeria/FolhasDosEventos";
import { CABECALHO, CELULA, Escolhas, Etiqueta, Indicador, LINHAS, LISTA, Numeros } from "@/components/ticketeria/EstiloDaTela";

// A tela do produtor (passo C3 da T5): as vendas da loja. Só desenho: os dados e as ações chegam por props (a página busca no banco e no servidor).
// Segue o DESIGN.md: rótulos pequenos em caixa alta, valores em tinta e tabulares, etiquetas de borda leve, sem cor fora de estado e de gráfico.


// A superfície das tabelas e o estado vazio, iguais aos de ListPagePrimitives (que puxa a fonte do título e não roda fora do Next, nem nos testes das telas).
function ListTableSurface({ children }: { children: React.ReactNode }) { return <div className={LISTA}>{children}</div>; }
function ListEmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center px-4 py-20 text-center">
      <Ticket size={28} className="mb-3 text-black/15" aria-hidden="true" />
      <p className="text-[0.875rem] font-medium text-[#282525]">{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-[0.75rem] leading-relaxed text-black/55">{description}</p>}
    </div>
  );
}
const LINK = "rounded-xl text-[0.8125rem] text-black/55 underline-offset-2 transition hover:text-black/75 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";

export type ResumoDasVendas = {
  vendido_centavos: number; ingressos: number; compras: number;
  /** O que sobra ao produtor das vendas pagas: o preço menos a taxa do Jards e o custo do Pix. */
  repasse_centavos: number;
  /** O que já pode sacar agora (vendas liberadas, menos o que já sacou). */
  liberado_centavos: number;
  /** O que ainda está retido até depois do evento. */
  retido_centavos: number;
};

export type SituacaoDaSessao = "a_venda" | "esgotada" | "encerrada" | "cancelada";
export type SessaoDeVendas = { id: string; evento_id?: string; evento: string; quando: string; vendidos: number; lugares: number; receita_centavos: number; situacao: SituacaoDaSessao };

export type SituacaoDaCompra = "pago" | "aguardando_pagamento" | "cancelado";
export type CompraDaLista = { id: string; codigo: string; comprador: string; email: string; evento: string; quando: string; quantidade: number; valor_centavos: number; situacao: SituacaoDaCompra; pago_em: string | null };

const ETIQUETA_DA_SESSAO: Record<SituacaoDaSessao, { texto: string; cor: string }> = {
  a_venda: { texto: "À venda", cor: "#2E8932" }, esgotada: { texto: "Esgotada", cor: "#B07A14" }, encerrada: { texto: "Encerrada", cor: "#6b6767" }, cancelada: { texto: "Cancelada", cor: "#D94A4A" },
};
const ETIQUETA_DA_COMPRA: Record<SituacaoDaCompra, { texto: string; cor: string }> = {
  pago: { texto: "Pago", cor: "#2E8932" }, aguardando_pagamento: { texto: "Aguardando", cor: "#B07A14" }, cancelado: { texto: "Cancelado", cor: "#6b6767" },
};

const plural = (n: number, um: string, varios: string) => `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;

export function ResumoDeVendas({ resumo }: { resumo: ResumoDasVendas }) {
  return (
    <Numeros rotulo="Resumo das vendas">
      <Indicador rotulo="Vendido" valor={formatarMoeda(resumo.vendido_centavos)} zerado={resumo.vendido_centavos === 0} apoio={`${plural(resumo.ingressos, "ingresso", "ingressos")} em ${plural(resumo.compras, "compra", "compras")}`} />
      <Indicador rotulo="Seu repasse" valor={formatarMoeda(resumo.repasse_centavos)} zerado={resumo.repasse_centavos === 0} apoio="Já descontadas a taxa do Jards e o custo do Pix" />
      <Indicador rotulo="Liberado para saque" valor={formatarMoeda(resumo.liberado_centavos)} zerado={resumo.liberado_centavos === 0} apoio="Você pode sacar agora" />
      <Indicador rotulo="Retido" valor={formatarMoeda(resumo.retido_centavos)} zerado={resumo.retido_centavos === 0} apoio="Liberado às 18h do dia seguinte ao evento" />
    </Numeros>
  );
}

export function SessoesDeVendas({ sessoes }: { sessoes: SessaoDeVendas[] }) {
  return (
    <section aria-label="Vendas por sessão">
      <h2 className={`mb-2 text-[0.9375rem] font-medium tracking-[-.01em] text-[#282525]`}>Por sessão</h2>
      <ListTableSurface>
        <table className="lista-em-bloco w-full min-w-[40rem] border-collapse">
          <thead><tr><th className={CABECALHO}>Sessão</th><th className={CABECALHO}>Vendidos</th><th className={`${CABECALHO} text-right`}>Receita</th><th className={CABECALHO}><span className="sr-only">Situação</span></th></tr></thead>
          <tbody className={LINHAS}>
            {sessoes.map(s => {
              const pct = s.lugares > 0 ? Math.min(100, Math.round((s.vendidos / s.lugares) * 100)) : 0;
              const etiqueta = ETIQUETA_DA_SESSAO[s.situacao];
              return (
                <tr key={s.id}>
                  <td className={CELULA}><p className="font-normal">{s.evento}</p><p className="text-[0.6875rem] text-black/45">{s.quando}</p></td>
                  <td data-rotulo="Vendidos" className={CELULA}>
                    <p className="tabular-nums max-[899px]:inline">{s.vendidos.toLocaleString("pt-BR")} <span className="text-black/45">de {s.lugares.toLocaleString("pt-BR")}</span></p>
                    <div className="mt-1.5 h-1 w-32 overflow-hidden rounded-full bg-black/[.08]" role="img" aria-label={`${pct}% dos lugares vendidos`}><div className="h-full rounded-full bg-[#3DA86A]" style={{ width: `${pct}%` }} /></div>
                  </td>
                  <td data-rotulo="Receita" className={`${CELULA} text-right tabular-nums ${s.receita_centavos === 0 ? "text-black/30" : ""}`}>{formatarMoeda(s.receita_centavos)}</td>
                  <td data-situacao="" className={`${CELULA} text-right`}><Etiqueta {...etiqueta} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </ListTableSurface>
    </section>
  );
}

export type FiltroDasCompras = SituacaoDoRecorte;
/** O total de um recorte do chat ("compras de ontem"). `cortada`: a loja tem mais compras do que a busca lê. */
export type SomaDasCompras = { compras: number; valor_centavos: number; cortada: boolean };
const FILTROS: [FiltroDasCompras, string][] = [["todas", "Todas"], ["pagas", "Pagas"], ["aguardando", "Aguardando"]];

export function ComprasDeVendas({ compras, filtro, onFiltrar, onAbrir, busca, onBuscar, haMais = false, onVerMais, carregando = false, marcada, recorte, soma, sem = [] }: { /** Colunas que a pessoa tirou (sessao, ingressos, valor). */ sem?: readonly string[]; /** A compra aberta no cartão. */ marcada?: string | null; /** O que o chat recortou, em palavras, e o total disso. */ recorte?: string | null; soma?: SomaDasCompras | null; compras: CompraDaLista[]; filtro: FiltroDasCompras; onFiltrar?: (f: FiltroDasCompras) => void; onAbrir?: (id: string) => void; /** Há mais compras além das mostradas (a lista vem de página em página). */ haMais?: boolean; onVerMais?: () => void; /** Buscando: a lista fica esmaecida (troca de filtro) ou o botão trabalha (ver mais). */ carregando?: boolean; /** O nome, o e-mail ou o código procurado. */ busca?: string | null; onBuscar?: (texto: string) => void }) {
  return (
    <section aria-label="Compras">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        {recorte ? (
          <h2 className="min-w-0 text-[0.8125rem] text-[#282525] [overflow-wrap:anywhere]">{recorte}{soma && !carregando && <span className="text-black/55 tabular-nums"> · {soma.cortada ? "mais de " : ""}{plural(soma.compras, "compra", "compras")}, {formatarMoeda(soma.valor_centavos)}</span>}</h2>
        ) : <h2 className="text-[0.9375rem] font-medium tracking-[-.01em] text-[#282525]">Compras</h2>}
        <div className="flex w-full flex-wrap items-center gap-x-5 gap-y-2 sm:w-auto">
          {/* A busca vale ao teclar Enter; vazia, volta para todas. */}
          {onBuscar && <form key={busca ?? ""} role="search" className="w-full sm:w-64" onSubmit={e => { e.preventDefault(); onBuscar(String(new FormData(e.currentTarget).get("busca") ?? "").trim()); }}>
            <input type="search" name="busca" enterKeyHint="search" maxLength={80} defaultValue={busca ?? ""} aria-label="Buscar compra por nome, e-mail ou código" placeholder="Nome, e-mail ou código" className={CAMPO} />
          </form>}
          <Escolhas rotulo="Filtrar compras" itens={FILTROS.map(([id, rotulo]) => ({ id, rotulo }))} ativo={filtro} aoEscolher={onFiltrar} />
        </div>
      </div>
      <ListTableSurface>
        {compras.length === 0 ? (
          <ListEmptyState title={carregando ? "Buscando…" : "Nenhuma compra aqui"} />
        ) : (
          <table className={`lista-em-bloco w-full ${sem.length >= 2 ? "min-w-[30rem]" : "min-w-[46rem]"} border-collapse transition-opacity ${carregando ? "opacity-60" : ""}`} aria-busy={carregando}>
            <thead><tr><th className={CABECALHO}>Compra</th><th className={CABECALHO}>Comprador</th>{!sem.includes("sessao") && <th className={CABECALHO}>Sessão</th>}{!sem.includes("ingressos") && <th className={`${CABECALHO} text-right`}>Ingressos</th>}{!sem.includes("valor") && <th className={`${CABECALHO} text-right`}>Valor</th>}<th className={CABECALHO}><span className="sr-only">Situação</span></th></tr></thead>
            <tbody className={LINHAS}>
              {compras.map(c => (
                <tr key={c.id} aria-current={c.id === marcada || undefined} className={`transition ${c.id === marcada ? "bg-[#7259B5]/[.06]" : "hover:bg-black/[.02]"}`}>
                  <td className={CELULA}><button type="button" onClick={() => onAbrir?.(c.id)} className="rounded-xl font-normal tabular-nums tracking-[.04em] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">{c.codigo}</button><p className="text-[0.6875rem] text-black/45">{c.pago_em ?? "Ainda não pago"}</p></td>
                  <td data-larga="" className={CELULA}><p>{c.comprador}</p><p className="text-[0.6875rem] text-black/45">{c.email}</p></td>
                  {!sem.includes("sessao") && <td data-larga="" className={CELULA}><p>{c.evento}</p><p className="text-[0.6875rem] text-black/45">{c.quando}</p></td>}
                  {!sem.includes("ingressos") && <td data-rotulo="Ingressos" className={`${CELULA} text-right tabular-nums`}>{c.quantidade}</td>}
                  {!sem.includes("valor") && <td data-rotulo="Valor" className={`${CELULA} text-right tabular-nums`}>{formatarMoeda(c.valor_centavos)}</td>}
                  <td data-situacao="" className={`${CELULA} text-right`}><Etiqueta {...ETIQUETA_DA_COMPRA[c.situacao]} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </ListTableSurface>
      {haMais && (
        <div className="flex justify-center pt-3">
          <button type="button" onClick={onVerMais} disabled={carregando} className="h-9 rounded-xl px-4 text-[0.75rem] font-normal text-black/55 transition hover:bg-black/[.04] hover:text-black/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50">
            {carregando ? "Buscando…" : "Ver mais compras"}
          </button>
        </div>
      )}
    </section>
  );
}

export type DetalheDaCompra = {
  codigo: string; comprador: string; email: string; evento: string; quando: string; situacao: SituacaoDaCompra; pago_em: string | null;
  /** `titular`: o ingresso foi passado a essa pessoa, que é quem entra com ele. */
  ingressos: { codigo: string; nome: string; assento?: string | null; usado: boolean; cancelado: boolean; titular?: string | null }[];
  total_centavos: number; taxa_centavos: number; custo_do_pix_centavos: number | null; repasse_centavos: number;
  endereco_do_pedido: string;
  /** As respostas às perguntas na compra, com o texto da pergunta da hora da compra. */
  respostas?: { pergunta: string; resposta: string }[];
};

/** Os ingressos e as respostas de uma compra, dentro do cartão dela (components/ticketeria/PedidosPeloChat.tsx). */
export function IngressosDaCompra({ compra }: { compra: DetalheDaCompra }) {
  return (
    <div className="mt-2 space-y-2 text-[0.8125rem] text-[#282525]">
      {compra.ingressos.length > 0 && (
        <ul aria-label="Ingressos" className="divide-y divide-black/[.06] border-t border-black/[.08]">
          {compra.ingressos.map(i => (
            <li key={i.codigo} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-1.5">
              <span className="min-w-0 [overflow-wrap:anywhere]">{i.nome}{i.assento && <span className="text-black/50"> · {i.assento}</span>}{i.titular && <span className="text-black/50"> · passado para {i.titular}</span>}</span>
              <span className="flex items-center gap-2"><span className="tabular-nums tracking-[.08em]">{i.codigo}</span>{i.cancelado ? <Etiqueta texto="Cancelado" cor="#6b6767" /> : i.usado ? <Etiqueta texto="Usado" cor="#6b6767" /> : null}</span>
            </li>
          ))}
        </ul>
      )}
      {compra.respostas && compra.respostas.length > 0 && (
        <dl aria-label="Respostas" className="grid gap-x-4 gap-y-1.5 border-t border-black/[.08] pt-2 sm:grid-cols-2">
          {compra.respostas.map(r => <div key={r.pergunta} className="min-w-0"><dt className="text-[0.6875rem] text-black/50">{r.pergunta}</dt><dd className="[overflow-wrap:anywhere]">{r.resposta}</dd></div>)}
        </dl>
      )}
      <a href={compra.endereco_do_pedido} target="_blank" rel="noopener noreferrer" className={LINK}>Ver a página do pedido</a>
    </div>
  );
}

export function EtiquetaDaCompra({ situacao }: { situacao: SituacaoDaCompra }) { return <Etiqueta {...ETIQUETA_DA_COMPRA[situacao]} />; }

/** Os campos de uma compra no cartão: só se leem. */
export function camposDaCompra(c: DetalheDaCompra): CampoDoCartao[] {
  const campo = (chave: string, rotulo: string, texto: string): CampoDoCartao => ({ chave, rotulo, texto: texto.replace(/\u00a0/g, " "), vazio: "" });
  return [
    campo("email", "E-mail", c.email), campo("evento", "Evento", `${c.evento}, ${c.quando.charAt(0).toLowerCase()}${c.quando.slice(1)}`),
    campo("total", c.situacao === "pago" ? `Pago em ${c.pago_em ?? "—"}` : "Valor", formatarMoeda(c.total_centavos)),
    ...(c.situacao === "pago" ? [campo("taxa", "Taxa do Jards", formatarMoeda(c.taxa_centavos)), campo("custo", "Custo do pagamento", c.custo_do_pix_centavos == null ? "—" : formatarMoeda(c.custo_do_pix_centavos)), campo("repasse", "Seu repasse", formatarMoeda(c.repasse_centavos))] : []),
  ];
}

export type SituacaoDoReembolso = "estornado" | "estornando" | "falhou" | "fora_do_prazo" | "remetente_diferente" | "nao_elegivel" | "ja_reembolsado";
export type ReembolsoDaLista = { id: string; codigo: string; remetente: string; recebido: string; situacao: SituacaoDoReembolso; motivo: string | null; valor_centavos: number | null; /** De onde veio o pedido: o e-mail, ou o botão da página do pedido (o comprador confirmou pelo link). */ origem?: "email" | "pagina" };

const ETIQUETA_DO_REEMBOLSO: Record<SituacaoDoReembolso, { texto: string; cor: string }> = {
  estornado: { texto: "Reembolsado", cor: "#2E8932" }, estornando: { texto: "Estornando", cor: "#B07A14" }, falhou: { texto: "Falhou", cor: "#D94A4A" },
  fora_do_prazo: { texto: "Fora do prazo", cor: "#6b6767" }, remetente_diferente: { texto: "E-MAIL DIFERENTE", cor: "#6b6767" }, nao_elegivel: { texto: "Em análise", cor: "#B07A14" }, ja_reembolsado: { texto: "Já reembolsado", cor: "#6b6767" },
};
const FRASE_DO_REEMBOLSO: Record<SituacaoDoReembolso, string> = {
  estornado: "O Pix foi devolvido ao comprador.", estornando: "O estorno começou e ainda não terminou. Se passar de alguns minutos, fale com o suporte do Jards.", falhou: "O Asaas não conseguiu estornar. Você pode tentar de novo.",
  fora_do_prazo: "Passaram mais de 7 dias da compra. O comprador recebeu a resposta de que não há devolução por desistência.", remetente_diferente: "O e-mail não veio do endereço da compra. O comprador recebeu o pedido de escrever do e-mail certo.",
  nao_elegivel: "Precisa de uma análise do Jards (por exemplo, um ingresso já usado na entrada).", ja_reembolsado: "O pedido já tinha sido reembolsado.",
};

/** Os pedidos de reembolso por e-mail dos pedidos desta loja: o que foi devolvido e o que não foi, com o motivo. O que falhou pode ser tentado de novo (dentro do prazo de 7 dias da compra). */
export function ReembolsosDeVendas({ reembolsos, onTentarDeNovo, tentando }: { reembolsos: ReembolsoDaLista[]; onTentarDeNovo?: (id: string) => void; tentando?: string | null }) {
  return (
    <section aria-label="Reembolsos">
      <h2 className={`mb-2 text-[0.9375rem] font-medium tracking-[-.01em] text-[#282525]`}>Reembolsos</h2>
      <ListTableSurface>
        <table className="lista-em-bloco w-full min-w-[40rem] border-collapse">
          <thead><tr><th className={CABECALHO}>Pedido</th><th className={CABECALHO}>Pedido de reembolso</th><th className={`${CABECALHO} text-right`}>Valor</th><th className={CABECALHO}><span className="sr-only">Situação</span></th></tr></thead>
          <tbody className={LINHAS}>
            {reembolsos.map(r => (
              <tr key={r.id}>
                <td className={CELULA}><p className="font-normal tabular-nums tracking-[.04em]">{r.codigo}</p><p className="text-[0.6875rem] text-black/45">{r.recebido}</p></td>
                <td data-larga="" className={CELULA}>
                  <p className="text-[0.8125rem]">{r.remetente}{r.origem === "pagina" && <span className="ml-1.5 text-[0.6875rem] text-black/45">· pedido pela página</span>}</p>
                  <p className="mt-0.5 max-w-md text-[0.6875rem] leading-snug text-black/50">{FRASE_DO_REEMBOLSO[r.situacao]}</p>
                  {r.situacao === "falhou" && onTentarDeNovo && <button type="button" onClick={() => onTentarDeNovo(r.id)} disabled={tentando === r.id} className={`mt-1.5 ${LINK}`}>{tentando === r.id ? "Tentando…" : "Tentar de novo"}</button>}
                </td>
                <td data-rotulo="Valor" className={`${CELULA} text-right tabular-nums ${r.valor_centavos == null ? "text-black/30" : ""}`}>{r.valor_centavos == null ? "—" : formatarMoeda(r.valor_centavos)}</td>
                <td data-situacao="" className={`${CELULA} text-right`}><Etiqueta {...ETIQUETA_DO_REEMBOLSO[r.situacao]} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </ListTableSurface>
    </section>
  );
}

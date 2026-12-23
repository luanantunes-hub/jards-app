"use client";

import { useEffect, useRef, useState } from "react";
import { UserX, UsersRound } from "lucide-react";
import { FILTROS_DO_PUBLICO, whatsappEmTexto, type ContatoDoPublico, type FiltroDoPublico, type NovidadesDoContato, type ResumoDoPublico } from "@/lib/ticketeria/publico";
import { CAMPO, ROTULO } from "@/components/ticketeria/FolhasDosEventos";

// O Público (a tela do produtor): quem comprou ou entrou na lista de espera, com o aceite de novidades. Só desenho: os dados e as ações chegam por props.
// Segue o DESIGN.md da Ticketeria: rótulos pequenos em caixa alta, valores em tinta e tabulares, etiquetas de borda leve, cantos de 12px, sem texto explicativo.

const BORDA = "rgba(13,13,13,.08)";
// `relative`: o texto `sr-only` do cabeçalho (posicionado de forma absoluta) fica dentro da célula; solto, contava como parte da página e criava um segundo scroll, com espaço em branco, em listas compridas.
const CABECALHO = "relative px-4 py-2.5 text-left text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/35";
const CELULA = "px-4 py-3 text-[0.8125rem] text-[#282525]";
const ROTULO_PEQUENO = "text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45";

const ETIQUETA: Record<NovidadesDoContato, { texto: string; cor: string }> = {
  aceitou: { texto: "ACEITOU", cor: "#2E8932" }, sem_aceite: { texto: "SEM ACEITE", cor: "#B07A14" }, so_espera: { texto: "SÓ AVISO DA ESPERA", cor: "#B07A14" }, saiu: { texto: "SAIU DA LISTA", cor: "#6b6767" }, declarado: { texto: "DECLARADO POR VOCÊ", cor: "#2E8932" },
};

function Etiqueta({ texto, cor }: { texto: string; cor: string }) {
  return <span className="inline-flex shrink-0 rounded-xl border bg-white px-2 py-1 text-[0.625rem] font-normal" style={{ borderColor: cor + "47", color: cor }}>{texto}</span>;
}

function Indicador({ rotulo, valor, apoio }: { rotulo: string; valor: string; apoio?: string }) {
  return (
    <div className="min-w-0 rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
      <p className={ROTULO_PEQUENO}>{rotulo}</p>
      <p className="mt-1.5 text-[1.5rem] font-medium tabular-nums tracking-[-.02em] text-[#282525]">{valor}</p>
      {apoio && <p className="mt-1 text-[0.6875rem] text-black/40">{apoio}</p>}
    </div>
  );
}

/** "12/11", no fuso de Brasília. */
const diaEMes = (iso: string) => { try { return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(new Date(iso)); } catch { return iso; } };

/** A confirmação de apagar os dados de uma pessoa, a pedido dela (LGPD). Fica acima da lista, como a de desfazer uma entrada na porta. */
export function ApagarDadosDaPessoa({ nome, email, trabalhando, erro, onConfirmar, onCancelar }: { nome: string; email: string; trabalhando?: boolean; erro?: string | null; onConfirmar?: () => void; onCancelar?: () => void }) {
  const cartao = useRef<HTMLDivElement>(null);
  useEffect(() => { cartao.current?.focus({ preventScroll: true }); cartao.current?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); }, [email]);
  return (
    <div ref={cartao} tabIndex={-1} role="alertdialog" aria-label={`Apagar os dados de ${nome}`} className="mb-4 rounded-xl border bg-white px-4 py-4 outline-none" style={{ borderColor: "#B23B3B47" }}>
      <p className="text-[1rem] font-normal text-[#282525]">Apagar os dados de {nome}?</p>
      <p className="mt-1 text-[0.8125rem] leading-relaxed text-black/65">Use quando {email} pedir. O nome, o e-mail, o WhatsApp e as respostas saem das compras, da lista de espera e dos envios, e as vendas continuam nos números sem dizer de quem são. Os ingressos seguem valendo e não dá para desfazer.</p>
      {erro && <p role="alert" className="mt-2 text-[0.8125rem] text-[#B23B3B]">{erro}</p>}
      <div className="mt-3 flex items-center justify-end gap-4">
        <button type="button" onClick={onCancelar} disabled={trabalhando} className="text-[0.875rem] font-normal text-black/35 transition hover:text-black/60 disabled:opacity-50">Cancelar</button>
        <button type="button" onClick={onConfirmar} disabled={trabalhando} className="h-10 rounded-xl px-4 text-[0.875rem] font-normal text-white transition disabled:opacity-50 bg-[#B23B3B] hover:bg-[#9A3030]">{trabalhando ? "Apagando…" : "Apagar os dados"}</button>
      </div>
    </div>
  );
}

/** Quantos contatos, quantos aceitaram novidades, com WhatsApp e quem saiu da lista. */
export function NumerosDoPublico({ resumo }: { resumo: ResumoDoPublico }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
      <Indicador rotulo="Contatos" valor={resumo.contatos.toLocaleString("pt-BR")} />
      <Indicador rotulo="Aceitaram novidades" valor={resumo.aceitaram.toLocaleString("pt-BR")} apoio={resumo.contatos > 0 ? `${resumo.aceitaram_porcento}% dos contatos` : undefined} />
      <Indicador rotulo="Com WhatsApp" valor={resumo.com_whatsapp.toLocaleString("pt-BR")} />
      <Indicador rotulo="Saíram da lista" valor={resumo.sairam.toLocaleString("pt-BR")} />
    </div>
  );
}

const POR_VEZ = 10;
/** A lista de contatos, dez de cada vez para o resto da tela continuar à mão, com o filtro e a busca. `sem`: as colunas que a pessoa tirou. */
export function ContatosDoPublico({ contatos, vazio, filtro, busca, sem = [], onFiltrar, onBuscar, onApagar }: {
  contatos: ContatoDoPublico[]; /** A casa ainda não tem contato nenhum. */ vazio: boolean; filtro: FiltroDoPublico; busca: string; sem?: readonly string[]; onFiltrar?: (f: FiltroDoPublico) => void; onBuscar?: (texto: string) => void;
  /** Apagar os dados da pessoa (a pedido dela): sem isso, a linha não mostra o botão. */ onApagar?: (c: ContatoDoPublico) => void;
}) {
  // Outro filtro ou outra busca recomeça do alto.
  const recorte = `${filtro}|${busca}`;
  const [mais, setMais] = useState({ recorte, quantos: POR_VEZ });
  const quantos = mais.recorte === recorte ? mais.quantos : POR_VEZ;
  const tem = (coluna: string) => !sem.includes(coluna);
  const faltam = contatos.length - quantos;
  return (
    <section aria-label="Contatos">
      <h2 className={`mb-2 ${ROTULO}`}>Contatos{(filtro !== "todos" || busca) && !vazio ? ` · ${contatos.length.toLocaleString("pt-BR")}` : ""}</h2>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar contatos">
          {FILTROS_DO_PUBLICO.map(([id, rotulo]) => (
            <button key={id} type="button" aria-pressed={filtro === id} onClick={() => onFiltrar?.(id)} className={`h-8 rounded-xl border px-3 text-[0.75rem] font-normal transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] ${filtro === id ? "border-[#7259B5]/40 text-[#7259B5]" : "border-black/[.12] text-black/55 hover:bg-black/[.04]"}`}>{rotulo}</button>
          ))}
        </div>
        <div className="ml-auto w-full sm:w-64"><input aria-label="Buscar por nome ou e-mail" className={CAMPO} value={busca} onChange={e => onBuscar?.(e.target.value)} placeholder="Buscar por nome ou e-mail" /></div>
      </div>
      <div className="overflow-x-auto rounded-xl border bg-white" style={{ borderColor: BORDA }}>
        {contatos.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-12 text-center">
            <UsersRound size={28} className="mb-3 text-black/15" aria-hidden="true" />
            <p className="text-[0.875rem] font-medium text-black/55">{vazio ? "Nenhum contato ainda" : "Nenhum contato aqui"}</p>
          </div>
        ) : (
          <table className={`w-full border-collapse ${sem.length > 1 ? "min-w-[30rem]" : "min-w-[46rem]"}`}>
            <thead><tr className="border-b" style={{ borderColor: BORDA }}><th className={CABECALHO}>Contato</th>{tem("veio_de") && <th className={CABECALHO}>Veio de</th>}{tem("ingressos") && <th className={`${CABECALHO} text-right`}>Ingressos</th>}{tem("ultima") && <th className={CABECALHO}>Última compra</th>}<th className={CABECALHO}><span className="sr-only">Novidades</span></th>{onApagar && <th className={CABECALHO}><span className="sr-only">Apagar dados</span></th>}</tr></thead>
            <tbody className="divide-y divide-black/[.08]">
              {contatos.slice(0, quantos).map(c => (
                <tr key={c.email} className="group">
                  <td className={CELULA}><p>{c.nome}</p><p className="text-[0.6875rem] text-black/45">{c.email}{c.whatsapp ? ` · ${whatsappEmTexto(c.whatsapp)}` : ""}</p></td>
                  {tem("veio_de") && <td className={CELULA}>{c.veio_de === "compra" ? "Compra" : c.veio_de === "espera" ? "Lista de espera" : "Importado"}{c.evento ? ` · ${c.evento}` : ""}</td>}
                  {tem("ingressos") && <td className={`${CELULA} text-right tabular-nums ${c.ingressos === 0 ? "text-black/30" : ""}`}>{c.ingressos}</td>}
                  {tem("ultima") && <td className={`${CELULA} tabular-nums text-black/70`}>{c.ultima_compra ? diaEMes(c.ultima_compra) : "—"}</td>}
                  <td className={`${CELULA} text-right`}><Etiqueta {...ETIQUETA[c.novidades]} /></td>
                  {onApagar && (
                    <td className="w-10 pr-3 text-right">
                      <button type="button" onClick={() => onApagar(c)} aria-label={`Apagar os dados de ${c.nome}`} title="Apagar os dados da pessoa" className="inline-flex size-7 items-center justify-center rounded text-black/15 transition hover:bg-black/[.04] hover:text-black/70 focus-visible:text-black/70 focus-visible:outline-2 focus-visible:outline-[#7259B5]"><UserX size={14} aria-hidden="true" /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {faltam > 0 && <button type="button" onClick={() => setMais({ recorte, quantos: quantos + 50 })} className="mt-2 min-h-9 rounded-xl px-3 text-[0.8125rem] text-[#7259B5] transition hover:bg-[#7259B5]/[.06] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">Ver mais {Math.min(50, faltam).toLocaleString("pt-BR")} de {faltam.toLocaleString("pt-BR")}</button>}
    </section>
  );
}

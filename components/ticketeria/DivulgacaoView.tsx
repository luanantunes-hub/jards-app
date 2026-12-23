"use client";

import { Fragment, useState, type ReactNode } from "react";
import { Check, Megaphone } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { FraseComLacunas, type Lacuna } from "@/components/ticketeria/FraseComLacunas";
import { AJUDAR, DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { CANAIS_DE_DIVULGACAO, CANAL_DA_IMPRENSA, ROTULO_SEM_ORIGEM, SEM_ORIGEM, enderecoDeDivulgacao, nomeDaAcaoNoLink, resumirDivulgacao, serieDoGrafico, type AcaoComResultado, type CamposDaAcao, type LinhaDaDivulgacao, type SessaoParaDivulgar } from "@/lib/ticketeria/divulgacao";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";

// O painel Divulgação (a tela do produtor): de onde vieram as vendas, por canal, o link de divulgação e as ações com gasto. Só desenho: os dados e as ações chegam por props.
// Segue o DESIGN.md da Ticketeria: rótulos pequenos em caixa alta, valores em tinta e tabulares, cantos de 12px, sem cor fora de estado e de gráfico.

const BORDA = "rgba(13,13,13,.08)";
/** O canal como ele entra na frase. */
const ONDE: Record<string, string> = { instagram: "no Instagram", whatsapp: "no WhatsApp", email: "por e-mail", "anuncio-pago": "em anúncio pago", parceiro: "com parceiro ou influenciador", imprensa: "na imprensa", outro: "em outro lugar" };
const opcoesDeOnde = (canal: string) => [...CANAIS_DE_DIVULGACAO.map(c => ({ value: c.valor as string, label: ONDE[c.valor] })), ...(CANAIS_DE_DIVULGACAO.some(c => c.valor === canal) || !canal ? [] : [{ value: canal, label: `em ${canal}` }])];
// `relative`: o texto `sr-only` do cabeçalho (posicionado de forma absoluta) fica dentro da célula; solto, contava como parte da página e criava um segundo scroll, com espaço em branco, em listas compridas.
const CABECALHO = "relative px-4 py-2.5 text-left text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/35";
const CELULA = "px-4 py-3 text-[0.8125rem] text-[#282525]";
const ROTULO_PEQUENO = "text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45";

function Indicador({ rotulo, valor, apoio }: { rotulo: string; valor: string; apoio?: string }) {
  return (
    <div className="min-w-0 rounded-xl border bg-white px-5 py-4" style={{ borderColor: BORDA }}>
      <p className={ROTULO_PEQUENO}>{rotulo}</p>
      <p className="mt-1.5 text-[1.5rem] font-medium tabular-nums tracking-[-.02em] text-[#282525]">{valor}</p>
      {apoio && <p className="mt-1 text-[0.6875rem] text-black/40">{apoio}</p>}
    </div>
  );
}

/** O painel: o filtro de sessão, os três números e a tabela por canal. `sessaoId` nulo é "todas as sessões". */
export function DivulgacaoDaLoja({ linhas, sessoes, sessaoId, onSessao, onCriarLink }: {
  linhas: LinhaDaDivulgacao[]; sessoes: SessaoParaDivulgar[]; sessaoId: string | null; onSessao?: (id: string | null) => void; onCriarLink?: () => void;
}) {
  const resumo = resumirDivulgacao(linhas, sessaoId);
  const maior = Math.max(1, ...resumo.canais.map(c => c.porcento));
  const total = resumo.canais.length;
  return (
    <div className="space-y-4">
      <div className="w-full max-w-sm">
        <Dropdown ariaLabel="Sessão" value={sessaoId ?? ""} onChange={v => onSessao?.(v === "" ? null : v)} options={[{ value: "", label: "Todas as sessões" }, ...sessoes.map(s => ({ value: s.id, label: `${s.evento} · ${s.quando}` }))]} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Indicador rotulo="Ingressos vendidos" valor={String(resumo.ingressos)} />
        <Indicador rotulo="Vendido" valor={formatarMoeda(resumo.vendido_centavos)} apoio="já com os descontos de cupom" />
        <Indicador rotulo={ROTULO_SEM_ORIGEM} valor={`${resumo.sem_origem_porcento}%`} apoio="quem entrou por um link sem identificação" />
      </div>
      {total === 0 ? (
        <div className="rounded-xl border bg-white" style={{ borderColor: BORDA }}>
          <div className="flex flex-col items-center px-4 py-16 text-center">
            <Megaphone size={28} className="mb-3 text-black/15" aria-hidden="true" />
            <p className="text-[0.875rem] font-medium text-black/55">Nenhuma venda ainda</p>
            <p className="mt-1.5 max-w-sm text-[0.75rem] leading-relaxed text-black/35">Crie um link de divulgação e cole onde for divulgar. Quando alguém comprar por ele, o canal aparece aqui.</p>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white" style={{ borderColor: BORDA }}>
          <table className="w-full min-w-[40rem] border-collapse">
            <thead><tr className="border-b" style={{ borderColor: BORDA }}><th className={CABECALHO}>Canal</th><th className={`${CABECALHO} text-right`}>Ingressos</th><th className={`${CABECALHO} text-right`}>Vendido</th><th className={CABECALHO}><span className="sr-only">Parte do total</span></th><th className={`${CABECALHO} text-right`}>Do total</th></tr></thead>
            <tbody className="divide-y divide-black/[.08]">
              {resumo.canais.map(c => (
                <tr key={c.chave}>
                  <td className={`${CELULA} ${c.chave === SEM_ORIGEM ? "text-black/50" : ""}`}>{c.rotulo}</td>
                  <td className={`${CELULA} text-right tabular-nums`}>{c.ingressos}</td>
                  <td className={`${CELULA} text-right tabular-nums`}>{formatarMoeda(c.vendido_centavos)}</td>
                  <td className={CELULA}><div className="h-2 w-44 rounded bg-[#EFECF6]" aria-hidden="true"><div className="h-2 rounded" style={{ width: `${(c.porcento / maior) * 100}%`, background: c.chave === SEM_ORIGEM ? "#CFCAD9" : "#7259B5" }} /></div></td>
                  <td className={`${CELULA} text-right tabular-nums`}>{c.porcento}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3.5" style={{ borderColor: "rgba(176,122,20,.25)", background: "#FFFBF2" }}>
        <p className="max-w-2xl text-[0.8125rem] text-black/60">Sempre que divulgar, use um link criado aqui. Assim cada venda chega com o nome do canal e você vê o que realmente trouxe gente.</p>
        <button type="button" onClick={onCriarLink} className="rounded-xl border bg-white px-3.5 py-2 text-[0.75rem] font-normal text-[#282525] transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]" style={{ borderColor: BORDA }}>Criar link</button>
      </div>
    </div>
  );
}

/** Criar um link: a frase diz para que ele serve e o endereço se escreve embaixo, na hora. Depois de copiar, o próximo passo (anotar o gasto) já vem com o mesmo nome. */
/** O que o chat pediu para o link: só o que a frase disse; o resto fica como está. */
export type PedidoDoLink = { sessao?: string | null; canal?: string; acao?: string };

export function LinkDeDivulgacao({ sessoes, origem, pedido, copiadoDeInicio = false, onRegistrar, onClose }: {
  sessoes: SessaoParaDivulgar[]; origem: string; pedido?: PedidoDoLink; copiadoDeInicio?: boolean; /** Leva o canal e o nome para a ação com gasto. */ onRegistrar?: (canal: string, nome: string) => void; onClose: () => void;
}) {
  const abertas = sessoes.filter(s => s.a_venda);
  const [sessao, setSessao] = useState(abertas.find(s => s.id === pedido?.sessao)?.id ?? abertas[0]?.id ?? "");
  const [canal, setCanal] = useState(pedido?.canal ?? "instagram");
  const [acao, setAcao] = useState(pedido?.acao ?? "");
  const [copiado, setCopiado] = useState(copiadoDeInicio);
  const [erro, setErro] = useState(false);
  const [visto, setVisto] = useState(pedido);
  if (pedido !== visto) {
    setVisto(pedido); setCopiado(false);
    if (pedido?.sessao && abertas.some(s => s.id === pedido.sessao)) setSessao(pedido.sessao);
    if (pedido?.canal) setCanal(pedido.canal);
    if (pedido?.acao) setAcao(pedido.acao);
  }
  const endereco = sessao ? enderecoDeDivulgacao(origem, sessao, canal, acao, true) : "";

  async function copiar() {
    try { await navigator.clipboard.writeText(endereco); setErro(false); setCopiado(true); } catch { setErro(true); }
  }
  const mudar = (chave: string, v: string) => { setCopiado(false); if (chave === "sessao") setSessao(v); else if (chave === "canal") setCanal(v); else setAcao(v); };

  return (
    <NaPagina titulo="Link de divulgação" aoFechar={onClose} pe={sessao && (
      <button type="button" onClick={() => void copiar()} className={`inline-flex items-center justify-center gap-1.5 ${FAZER}`} aria-live="polite">{copiado && !erro && <Check size={14} aria-hidden="true" />}{erro ? "Não foi possível copiar" : copiado ? "Link copiado" : "Copiar link"}</button>
    )}>
      {abertas.length === 0 ? <p className="text-[0.875rem] text-black/60">Nenhuma sessão à venda. Crie uma sessão no evento para gerar o link.</p> : (
        <div className="space-y-4">
          <FraseComLacunas aoMudar={mudar} partes={[
            "Quero divulgar ", { chave: "sessao", rotulo: "Sessão do link", valor: sessao, vazio: "escolher a sessão", opcoes: abertas.map(s => ({ value: s.id, label: `${s.evento} · ${s.quando}` })) },
            " ", { chave: "canal", rotulo: "Onde você vai divulgar", valor: canal, vazio: "onde", opcoes: opcoesDeOnde(canal) },
            ", com o nome ", { chave: "acao", rotulo: "Nome da ação", valor: acao, vazio: "sem nome", opcional: true, opcoes: [], campo: { tipo: "texto", exemplo: "Stories do lote 2", max: 60 } }, ".",
          ]} />
          <div className="break-all rounded-xl bg-white px-4 py-3 text-[0.75rem] leading-relaxed text-black/60 ring-1 ring-black/[.08]" aria-label="Link de divulgação">{endereco}</div>
          <p className="text-[0.8125rem] text-black/55">Quem comprar por este link fica registrado neste canal.{copiado && !erro && onRegistrar && <> Se você vai gastar com isso, <button type="button" onClick={() => onRegistrar(canal, acao)} className="rounded text-[#5B4596] underline underline-offset-2 hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">anote o gasto</button> para ver quanto custou cada ingresso.</>}</p>
        </div>
      )}
    </NaPagina>
  );
}

// ─── Ações e gasto (passo B) ────────────────────────────────────────────────

const dataCurta = (dia: string) => { const [, m, d] = dia.split("-"); return `${d}/${m}`; };
const periodoEmTexto = (inicio: string, fim: string) => (inicio === fim ? dataCurta(inicio) : `${dataCurta(inicio)} a ${dataCurta(fim)}`);

/** O gráfico de ingressos por dia, com uma faixa por ação em cima. Os dias sem venda ficam vazios; os rótulos de data saem de 7 em 7 dias. */
function GraficoDeVendas({ por_dia, acoes, hoje }: { por_dia: Record<string, number>; acoes: AcaoComResultado[]; hoje: string }) {
  const { dias, faixas } = serieDoGrafico(por_dia, acoes, hoje);
  if (dias.length === 0) return null;
  const W = 1000, ALTURA = 190, ESQ = 30, BASE = 22, LINHA = 12;
  const linhas = faixas.reduce((m, f) => Math.max(m, f.linha + 1), 0);
  const TOPO = 6 + linhas * LINHA;
  const maximo = Math.max(4, ...dias.map(d => d.ingressos));
  const h = ALTURA - TOPO - BASE;
  const largura = (W - ESQ) / dias.length;
  const marcas = [0, Math.ceil(maximo / 2), maximo];
  return (
    <svg viewBox={`0 0 ${W} ${ALTURA}`} width="100%" role="img" aria-label="Ingressos vendidos por dia, com as ações de divulgação marcadas" className="mt-3">
      {marcas.map(v => { const y = TOPO + h - (v / maximo) * h; return <g key={v}><line x1={ESQ} x2={W} y1={y} y2={y} stroke="rgba(13,13,13,.07)" /><text x={0} y={y + 4} fontSize="10" fill="rgba(13,13,13,.35)">{v}</text></g>; })}
      {faixas.map(f => <rect key={f.id} x={ESQ + f.de * largura} y={4 + f.linha * LINHA} width={(f.ate - f.de + 1) * largura} height={8} rx={4} fill="#D9A441" opacity={0.75}><title>{f.nome}</title></rect>)}
      {dias.map((d, i) => d.ingressos > 0 && <rect key={d.dia} x={ESQ + i * largura + largura * 0.18} y={TOPO + h - (d.ingressos / maximo) * h} width={largura * 0.64} height={(d.ingressos / maximo) * h} rx={Math.min(3, largura * 0.2)} fill="#7259B5"><title>{`${dataCurta(d.dia)}: ${d.ingressos}`}</title></rect>)}
      {dias.map((d, i) => i % 7 === 0 && <text key={`r${d.dia}`} x={ESQ + i * largura + 2} y={ALTURA - 6} fontSize="10" fill="rgba(13,13,13,.4)">{dataCurta(d.dia)}</text>)}
    </svg>
  );
}

/** As ações de divulgação: o gráfico de vendas por dia com as ações marcadas e a tabela com gasto, ingressos e custo por ingresso. */
export function AcoesDaLoja({ acoes, por_dia, hoje, aberta = null, editor, onAbrir, onRegistrar }: { acoes: AcaoComResultado[]; por_dia: Record<string, number>; hoje: string; /** A ação aberta para mexer, ali na linha dela. */ aberta?: string | null; editor?: ReactNode; onAbrir?: (id: string) => void; onRegistrar?: () => void }) {
  const temVenda = Object.keys(por_dia).length > 0;
  if (acoes.length === 0 && !temVenda) {
    return (
      <div className="rounded-xl border bg-white" style={{ borderColor: BORDA }}>
        <div className="flex flex-col items-center px-4 py-20 text-center">
          <Megaphone size={28} className="mb-3 text-black/15" aria-hidden="true" />
          <p className="text-[0.875rem] font-medium text-black/55">Nenhuma ação registrada</p>
          <p className="mt-1.5 max-w-sm text-[0.75rem] leading-relaxed text-black/35">Anote o que você fez para vender (um anúncio, os stories, um e-mail) e quanto gastou. Aqui você vê se as vendas subiram e quanto custou cada ingresso.</p>
          <button type="button" onClick={onRegistrar} className="mt-4 rounded-xl border bg-white px-3.5 py-2 text-[0.75rem] font-normal text-[#282525] transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]" style={{ borderColor: BORDA }}>Registrar ação</button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-white px-5 pb-3 pt-4" style={{ borderColor: BORDA }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={ROTULO_PEQUENO}>Ingressos vendidos por dia</p>
          <p className="flex gap-4 text-[0.6875rem] text-black/50"><span><i className="mr-1.5 inline-block size-2 rounded-sm bg-[#7259B5]" aria-hidden="true" />Vendas</span><span><i className="mr-1.5 inline-block size-2 rounded-sm bg-[#D9A441]" aria-hidden="true" />Ações de divulgação</span></p>
        </div>
        {temVenda || acoes.length > 0 ? <GraficoDeVendas por_dia={por_dia} acoes={acoes} hoje={hoje} /> : null}
      </div>
      <div className="@container overflow-x-auto rounded-xl border bg-white" style={{ borderColor: BORDA }}>
        <table className="w-full min-w-[44rem] border-collapse">
          <thead><tr className="border-b" style={{ borderColor: BORDA }}><th className={CABECALHO}>Ação</th><th className={CABECALHO}>Canal</th><th className={CABECALHO}>Período</th><th className={`${CABECALHO} text-right`}>Gasto</th><th className={`${CABECALHO} text-right`}>Ingressos</th><th className={`${CABECALHO} text-right`}>Custo por ingresso</th></tr></thead>
          <tbody className="divide-y divide-black/[.08]">
            {acoes.map(a => (
              <Fragment key={a.id}>
              {aberta === a.id && editor
              ? <tr><td colSpan={6} className="p-0"><div className="sticky left-0 w-[100cqw] p-2">{editor}</div></td></tr>
              : <tr>
                <td className={CELULA}><button type="button" onClick={() => onAbrir?.(a.id)} className="rounded-xl text-left font-normal underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">{a.nome}</button></td>
                <td className={`${CELULA} text-black/70`}>{a.rotulo_do_canal}</td>
                <td className={`${CELULA} tabular-nums text-black/70`}>{periodoEmTexto(a.inicio, a.fim)}</td>
                <td className={`${CELULA} text-right tabular-nums`}>{formatarMoeda(a.gasto_centavos)}</td>
                <td className={`${CELULA} text-right tabular-nums`}>{a.ingressos > 0 ? a.ingressos : <span className="text-black/35">—</span>}</td>
                <td className={`${CELULA} text-right tabular-nums`}>{a.custo_por_ingresso_centavos !== null ? formatarMoeda(a.custo_por_ingresso_centavos) : <span className="text-black/35">—</span>}</td>
              </tr>}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="max-w-3xl text-[0.75rem] leading-relaxed text-black/45">Isto mostra o que aconteceu junto, não prova que a ação causou a venda: quem viu um anúncio pode comprar dias depois, por outro caminho. Os ingressos de cada ação são os de quem comprou pelo link de divulgação com o mesmo nome; sem o link, aparece um traço.</p>
    </div>
  );
}

/**
 * Registrar ou mudar uma ação, em uma frase: a pessoa lê o que vai ficar anotado e toca no que quer trocar. Ação nova só entra com “Registrar ação”; na que já existe,
 * cada troca é gravada na hora por quem usa (com “Desfazer” no chat), então o botão é só “Pronto”.
 */
export function AcaoNaFrase({ editando, valores, erro, salvando, veiculos = [], eventos = [], onMudar, onClose, onSalvar, onApagar }: {
  editando: boolean; valores: CamposDaAcao; erro?: string | null; salvando?: boolean;
  /** Na imprensa: os veículos já marcados na casa (para reconhecer o mesmo) e os eventos (de qual a matéria fala). */ veiculos?: { nome: string; vezes: number }[]; eventos?: { id: string; titulo: string }[];
  onMudar?: <K extends keyof CamposDaAcao>(campo: K, valor: CamposDaAcao[K]) => void; onClose: () => void; onSalvar?: () => void; onApagar?: () => void;
}) {
  const imprensa = valores.canal === CANAL_DA_IMPRENSA;
  const nomeNoLink = imprensa ? null : nomeDaAcaoNoLink(valores.nome);
  const onde: Lacuna = { chave: "canal", rotulo: "Onde você divulgou", valor: valores.canal, vazio: "onde", opcoes: opcoesDeOnde(valores.canal) };
  const partes: (string | Lacuna)[] = imprensa ? [
    "Saiu em ", { chave: "veiculo", rotulo: "Veículo", valor: valores.veiculo ?? "", vazio: "qual veículo", opcoes: veiculos.slice(0, 8).map(v => ({ value: v.nome, label: v.nome })), campo: { tipo: "texto", exemplo: "TV Tem, Folha de S.Paulo, portal da cidade…", max: 60 } },
    ", no dia ", { chave: "inicio", rotulo: "Saiu em", valor: valores.inicio, vazio: "qual dia", opcoes: [], campo: { tipo: "data" } },
    ", sobre ", { chave: "nome", rotulo: "Assunto", valor: valores.nome, vazio: "assunto, se quiser", opcional: true, opcoes: [], campo: { tipo: "texto", exemplo: "agenda cultural, crítica, entrevista…", max: 60 } },
    ...(eventos.length ? [", falando de ", { chave: "eventoId", rotulo: "De qual evento", valor: valores.eventoId ?? DA_CASA, vazio: "qual evento", opcoes: [...eventos.map(e => ({ value: e.id, label: e.titulo })), { value: DA_CASA, label: "a casa toda" }] } satisfies Lacuna] : []),
    ". Foi ", onde, ".",
  ] : [
    "Divulguei ", { chave: "nome", rotulo: "Nome da ação", valor: valores.nome, vazio: "o quê", opcoes: [], campo: { tipo: "texto", exemplo: "Stories do lote 2", max: 80 } },
    " ", onde,
    ", de ", { chave: "inicio", rotulo: "Começou em", valor: valores.inicio, vazio: "qual dia", opcoes: [], campo: { tipo: "data" } },
    " a ", { chave: "fim", rotulo: "Terminou em", valor: valores.fim, vazio: "qual dia", opcoes: [], campo: { tipo: "data", min: valores.inicio } },
    ", e gastei ", { chave: "gasto", rotulo: "Quanto gastou, em reais", valor: valores.gasto, vazio: "nada", opcional: true, opcoes: [], campo: { tipo: "dinheiro", exemplo: "150,00", max: 14 } }, ".",
  ];
  return (
    <NaPagina titulo={editando ? "Ação de divulgação" : "Registrar ação"} aoFechar={onClose} ocupado={salvando && !editando} pe={editando ? (
      <>
        <ConfirmarAqui rotulo="Apagar a ação" pergunta="Apagar? As vendas dela continuam registradas." sim="Apagar" ocupado={salvando} onSim={onApagar} className={DESISTIR} />
        <button type="button" onClick={onClose} className={AJUDAR}>Pronto</button>
      </>
    ) : (
      <>
        <button type="button" onClick={onClose} disabled={salvando} className={DESISTIR}>Cancelar</button>
        <button type="button" onClick={onSalvar} disabled={salvando} className={FAZER}>{salvando ? "Registrando…" : "Registrar ação"}</button>
      </>
    )}>
      <div className="space-y-3">
        <FraseComLacunas travada={salvando && !editando} partes={partes} aoMudar={(chave, v) => { if (chave === "eventoId") onMudar?.("eventoId", v === DA_CASA ? null : v); else onMudar?.(chave as keyof CamposDaAcao, v); }} />
        {erro && <Aviso texto={erro} />}
        {nomeNoLink && <p className="text-[0.75rem] text-black/50">Para contar os ingressos, crie o link de divulgação com o nome <span className="text-black/70">{nomeNoLink}</span>.</p>}
        {imprensa && <p className="max-w-3xl text-[0.75rem] leading-relaxed text-black/50">Imprensa não tem gasto. O Jards reconhece o mesmo veículo quando ele aparece de novo e mede quanto ele pesa pelas vendas do evento nos dias seguintes. O modelo trata como uma data que pode mexer na venda, como um feriado.</p>}
      </div>
    </NaPagina>
  );
}
const DA_CASA = "casa";

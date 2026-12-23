"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link2 } from "lucide-react";
import { useOrganizationId } from "@/contexts/OrganizationContext";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { ListContent, ListPageHeader, PrimaryListAction, SecondaryListAction } from "@/components/list/ListPagePrimitives";
import { DetailPageSkeleton } from "@/components/ui/DetailPagePrimitives";
import type { Marca } from "@/components/ticketeria/ChatDaTela";
import { AcaoNaFrase, AcoesDaLoja, DivulgacaoDaLoja, LinkDeDivulgacao, type PedidoDoLink } from "@/components/ticketeria/DivulgacaoView";
import { AchadosDaImprensaView, ImprensaDaLojaView, PicoSemExplicacaoAviso, VeiculosAcompanhadosView, useDaImprensa, useImprensa, type AchadoDaImprensa, type VeiculoAcompanhado } from "@/components/ticketeria/ImprensaView";
import { HistoricoDaLoja, ImportarPlanilha } from "@/components/ticketeria/HistoricoView";
import { DatasDePico } from "@/components/ticketeria/DatasDePico";
import { SimularOrcamento } from "@/components/ticketeria/SimularOrcamento";
import { MarketingPeloChat, type RespostaDoMarketing } from "@/components/ticketeria/MarketingPeloChat";
import { idNaTela } from "@/components/ticketeria/TelaMontavel";
import { perguntarATela } from "@/components/ticketeria/useReescrita";
import { irPara } from "@/components/ticketeria/useTelaPeloChat";
import { nomeDoProvedor, oQueMudou, type AbertoNoMarketing, type EntendidoNoMarketing } from "@/lib/ticketeria/chat-do-marketing";
import { TELA_DE_DIVULGACAO } from "@/lib/ticketeria/montagem";
import { acoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { AvisosDeEsgotamento } from "@/components/ticketeria/EsgotamentoView";
import type { EventoEsgotado, EventoQuaseEsgotado } from "@/lib/ticketeria/esgotamento";
import { CampanhasDaLoja, type CampanhaDaTela, type EventoDaTela } from "@/components/ticketeria/CampanhasView";
import { CalendarioDeDivulgacao, PlanejarDivulgacao, PreviaDoCalendario, type PlanoDoCalendario } from "@/components/ticketeria/CalendarioDeDivulgacaoView";
import { faltaAtraso } from "@/lib/ticketeria/modelo-calendario";
import { canaisComCurva } from "@/lib/ticketeria/modelo-recomendacao";
import { PlanoBDoModelo } from "@/components/ticketeria/PlanoBView";
import { CabecalhoDoPainel, PreviaComExemplo, PrimeirosDados } from "@/components/ticketeria/PainelView";
import { RitmoComparado, SemParecido, guardarExpectativa, useEscolhasDoRitmo } from "@/components/ticketeria/RitmoComparadoView";
import { candidatosDoEvento, preverPorComparacao } from "@/lib/ticketeria/ritmo-comparado";
import { MIN_COMPRADORES_PARA_COMPARAR } from "@/lib/ticketeria/publico-em-comum";
import { confiancaMostrada } from "@/lib/ticketeria/modelo-confianca";
import { blocoDeInvestir, blocoDoTamanhoDosCanais } from "@/lib/ticketeria/modelo-painel";
import { lerDataDePico, type CamposDaDataDePico, type DataDePico } from "@/lib/ticketeria/modelo-controles";
import { ControlesDoModelo, CurvaDaCasa, ModeloDaLoja, ResultadoDoModelo, bocaQuePesa } from "@/components/ticketeria/ModeloView";
import { rampaPadrao } from "@/lib/ticketeria/modelo-controles";
import type { ResultadoParaATela } from "@/lib/ticketeria/modelo-servidor";
import type { ProntidaoDoModelo } from "@/lib/ticketeria/modelo";
import type { CorpoDaImportacao, ImportacaoDaLista, TipoDeHistorico } from "@/lib/ticketeria/historico";
import { CARTOES, ConexoesDaLoja, EscolherConta, type ContaParaEscolher, type EstadoDeMidia, type ProvedorDoCartao } from "@/components/ticketeria/ConexoesView";
import { CANAL_DA_IMPRENSA, assuntoDoNome, gastoParaCampo, lerAcao, resumirDivulgacao, type AcaoDaLoja, type CamposDaAcao, type DivulgacaoDaLoja as DadosDaDivulgacao } from "@/lib/ticketeria/divulgacao";

type Aba = "origem" | "acoes" | "conexoes" | "historico" | "modelo";
const ABAS: { valor: Aba; rotulo: string }[] = [{ valor: "origem", rotulo: "De onde vieram" }, { valor: "acoes", rotulo: "Ações e gasto" }, { valor: "conexoes", rotulo: "Conexões" }, { valor: "historico", rotulo: "Histórico" }, { valor: "modelo", rotulo: "Modelo" }];
/** O que a volta do login da Meta conta (?meta=…): a frase quando não deu certo. */
const AVISO_DO_RETORNO = (fonte: string): Record<string, string> => ({
  negado: `O ${fonte} não liberou o acesso. Conecte de novo e aceite a leitura dos anúncios.`, invalido: `Não foi possível confirmar o login do ${fonte}. Conecte de novo.`,
  falhou: `Não foi possível concluir a conexão com o ${fonte}. Tente de novo.`, indisponivel: `A conexão com o ${fonte} ainda não está disponível.`,
});
/** O pedaço do endereço das rotas de cada provedor (lib/ticketeria/midia/provedores.ts). */
const PEDACO: Record<ProvedorDoCartao, string> = { meta: "meta", google_ads: "google", ga4: "ga4" };
const SEM_CONEXAO: Record<ProvedorDoCartao, EstadoDeMidia> = { meta: { disponivel: false, conexao: null }, google_ads: { disponivel: false, conexao: null }, ga4: { disponivel: false, conexao: null } };

/** O que está guardado de uma ação, como a frase o mostra; na imprensa, o veículo, o assunto (o nome sem o veículo) e o evento. */
const valoresDa = (a: AcaoDaLoja): CamposDaAcao => (a.canal === CANAL_DA_IMPRENSA
  ? { nome: assuntoDoNome(a.nome, a.veiculo), canal: a.canal, inicio: a.inicio, fim: a.fim, gasto: "", veiculo: a.veiculo ?? a.nome, eventoId: a.evento_id }
  : { nome: a.nome, canal: a.canal, inicio: a.inicio, fim: a.fim, gasto: gastoParaCampo(a.gasto_centavos) });
/** Junta o que mudou; o fim acompanha o começo quando ficaria antes dele (e, na ação nova, o começo acompanha o fim). */
function juntarCampos(antes: CamposDaAcao, campos: Partial<CamposDaAcao>, nova: boolean): CamposDaAcao {
  const v = { ...antes, ...campos };
  if (v.inicio && v.fim && v.fim < v.inicio) { if (campos.fim === undefined) v.fim = v.inicio; else if (nova && campos.inicio === undefined) v.inicio = v.fim; }
  return v;
}
/** O gasto por semana de cada canal (o mais comum nas semanas com gasto) e o que o modelo já deixa fazer: o simulador só abre com confiança boa, e o calendário só com o atraso de cada canal. */
function oQueOModeloAbre(p: ProntidaoDoModelo | null, r: ResultadoParaATela | null) {
  const gastoSemanal: Record<string, number> = Object.fromEntries((p?.canais ?? []).filter(c => c.medianaCentavos > 0).map(c => [c.canal, c.medianaCentavos]));
  const investir = r ? blocoDeInvestir(confiancaMostrada(r.execucao.confianca, p?.resumo?.sessoes ?? null), r.execucao.semanas, r.canais.some(c => c.gasto_constante)) : blocoDeInvestir("baixa", p?.semanas ?? 0, false);
  const simular = !!r && investir.aberto, comCurva = r ? canaisComCurva(r.canais) : [];
  return { gastoSemanal, simular, planejar: simular && comCurva.length > 0 && !faltaAtraso(comCurva), motivo: investir.motivo ?? "O modelo ainda precisa de mais dados." };
}
const LUGAR_DO_CONTEUDO = idNaTela(TELA_DE_DIVULGACAO, "conteudo");

/** Divulgação: de onde vieram as vendas, o link de divulgação de cada sessão e as ações (com gasto) cruzadas com as vendas por dia. Lê da rota do servidor, que confere quem edita a Ticketeria. */
export default function DivulgacaoPage() {
  const organizationId = useOrganizationId();
  const [estado, setEstado] = useState<{ lojaId: string | null; pessoa?: string; dados: DadosDaDivulgacao | null } | undefined>(undefined);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("origem");
  const [sessaoId, setSessaoId] = useState<string | null>(null);
  // O link de divulgação aberto no alto da aba; o objeto é o último pedido (do chat ou do botão).
  const [criando, setCriando] = useState<PedidoDoLink | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const [versao, setVersao] = useState(0);
  const lojaDaTela = estado?.lojaId ?? "";
  const acoesDaTela = useMemo(() => acoesDaMontagem(lojaDaTela, organizationId ?? ""), [lojaDaTela, organizationId]);
  // A ação aberta na página: `null` nenhuma; `{ id: null }` registrando; `{ id }` mexendo numa que existe (`salva`: o que está guardado dela). `lugar`: aberta de dentro da aba Modelo.
  const [acao, setAcao] = useState<{ id: string | null; valores: CamposDaAcao; salva?: CamposDaAcao; lugar?: "imprensa" | "plano" } | null>(null);
  const filaDeGravar = useRef<Promise<unknown>>(Promise.resolve());
  const [acaoErro, setAcaoErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  // As conexões de mídia (aba Conexões): o estado do Meta, a folha de escolher a conta e o que a volta do login contou.
  const [conexoes, setConexoes] = useState<Record<ProvedorDoCartao, EstadoDeMidia>>(SEM_CONEXAO);
  const [escolhendo, setEscolhendo] = useState<{ provedor: ProvedorDoCartao; contas: ContaParaEscolher[] | null; escolhida: string | null; erro: string | null } | null>(null);
  const [ocupadoMidia, setOcupadoMidia] = useState<ProvedorDoCartao | null>(null);
  const [avisoMidia, setAvisoMidia] = useState<string | null>(null);
  // O histórico importado de planilha (aba Histórico): as importações, a folha de importar e o que está sendo desfeito.
  const [historico, setHistorico] = useState<{ importacoes: ImportacaoDaLista[]; semanas: Record<TipoDeHistorico, number> }>({ importacoes: [], semanas: { vendas: 0, gasto: 0 } });
  const [importando, setImportando] = useState(false);
  const [folhaDeImportar, setFolhaDeImportar] = useState<TipoDeHistorico | null>(null);
  const [erroDeImportar, setErroDeImportar] = useState<string | null>(null);
  const [desfazendo, setDesfazendo] = useState<string | null>(null);
  // A prontidão do modelo (aba Modelo): lida só quando a aba é aberta (junta várias fontes).
  const [prontidao, setProntidao] = useState<ProntidaoDoModelo | null>(null);
  const [prontidaoErro, setProntidaoErro] = useState(false);
  const [resultadoDoModelo, setResultadoDoModelo] = useState<ResultadoParaATela | null>(null);
  const [resultadoLido, setResultadoLido] = useState(false);
  // As datas de pico da loja ("Adicionar uma data sua", na aba Modelo).
  const [datasDePico, setDatasDePico] = useState<DataDePico[]>([]);
  const [simulando, setSimulando] = useState<{ valor?: string } | null>(null);
  // O calendário de divulgação de um evento: a frase aberta e o plano aceito (no topo da aba Modelo).
  const [planejando, setPlanejando] = useState<{ eventoId?: string; total?: string; inicio?: string; porSemana?: number } | null>(null);
  const [plano, setPlano] = useState<PlanoDoCalendario | null>(null);
  // A curva de venda da casa (o "Ver a curva" do ritmo de venda).
  const [verCurva, setVerCurva] = useState(false);
  // As campanhas do Meta e do Google com a marcação marca/evento (aba Conexões).
  const [campanhas, setCampanhas] = useState<{ campanhas: CampanhaDaTela[]; eventos: EventoDaTela[] } | null>(null);
  const [salvandoCampanhas, setSalvandoCampanhas] = useState(false);
  const [erroDasCampanhas, setErroDasCampanhas] = useState<string | null>(null);
  const [avisoDasCampanhas, setAvisoDasCampanhas] = useState<string | null>(null);
  // O ritmo comparado com eventos parecidos: a escolha dos parecidos e a expectativa ficam neste navegador.
  const ritmo = prontidao?.ritmo ?? null;
  const comparacao = ritmo?.comparacao ?? null;
  const { escolhas, salvarEscolhas, expectativa, salvarExpectativa } = useEscolhasDoRitmo(estado?.lojaId ?? null, comparacao?.sessaoId ?? null);
  const [folhaDeDatas, setFolhaDeDatas] = useState<{ valores: CamposDaDataDePico; erro: string | null } | null>(null);

  useEffect(() => {
    if (!organizationId) return;
    let ativo = true;
    void (async () => {
      const supabase = createClient();
      const [{ data: loja, error }, { data: sessao }] = await Promise.all([clienteDaTicketeria(supabase).from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle(), supabase.auth.getSession()]);
      if (!ativo) return;
      if (error) { setErro("Não foi possível carregar a divulgação. Recarregue a página."); setEstado({ lojaId: null, dados: null }); return; }
      if (!loja) { setEstado({ lojaId: null, dados: { linhas: [], sessoes: [], acoes: [], por_dia: {}, hoje: new Date().toISOString().slice(0, 10) } }); return; }
      try {
        const resposta = await fetch(`/api/ticketeria/lojas/${loja.id}/divulgacao`, { cache: "no-store" });
        if (!resposta.ok) throw new Error(String(resposta.status));
        const dados = (await resposta.json()) as DadosDaDivulgacao;
        const c = await fetch(`/api/ticketeria/lojas/${loja.id}/conexoes`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null) as Partial<Record<ProvedorDoCartao, EstadoDeMidia>> | null;
        const h = await fetch(`/api/ticketeria/lojas/${loja.id}/historico`, { cache: "no-store" }).then(r => (r.ok ? r.json() : null)).catch(() => null) as { importacoes: ImportacaoDaLista[]; semanas: Record<TipoDeHistorico, number> } | null;
        if (ativo) { setErro(null); setEstado({ lojaId: loja.id, pessoa: sessao.session?.user.id ?? "", dados }); if (h) setHistorico(h); if (c) setConexoes({ meta: c.meta ?? SEM_CONEXAO.meta, google_ads: c.google_ads ?? SEM_CONEXAO.google_ads, ga4: c.ga4 ?? SEM_CONEXAO.ga4 }); }
      } catch {
        if (ativo) { setErro("Não foi possível carregar a divulgação. Só quem edita a Ticketeria vê esta página."); setEstado({ lojaId: loja.id, dados: null }); }
      }
    })();
    return () => { ativo = false; };
  }, [organizationId, versao]);

  // A volta do login (?aba=conexoes&conexao=…&resultado=…): abre a aba, a escolha da conta ou o aviso, e limpa o endereço.
  useEffect(() => {
    if (!estado?.lojaId) return;
    queueMicrotask(() => {
      const p = new URLSearchParams(window.location.search);
      if (p.get("aba") === "conexoes") setAba("conexoes");
      const provedor = (["meta", "google_ads", "ga4"] as const).find(x => x === p.get("conexao")) ?? null;
      const resultado = p.get("resultado");
      if (provedor && resultado === "escolher") void abrirEscolha(provedor);
      else if (provedor && resultado && AVISO_DO_RETORNO(CARTOES[provedor].fonte)[resultado]) setAvisoMidia(AVISO_DO_RETORNO(CARTOES[provedor].fonte)[resultado]);
      if (p.has("aba") || p.has("conexao")) window.history.replaceState(null, "", window.location.pathname);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado?.lojaId]);

  // A prontidão do modelo junta vendas, gasto e visitas: só se lê quando a aba é aberta (e de novo depois de importar ou ler uma conexão: `versao`).
  useEffect(() => {
    if (aba !== "modelo" || !estado?.lojaId) return;
    let ativo = true;
    void fetch(`/api/ticketeria/lojas/${estado.lojaId}/modelo`, { cache: "no-store" })
      .then(r => (r.ok ? (r.json() as Promise<ProntidaoDoModelo>) : Promise.reject(new Error(String(r.status)))))
      .then(p => { if (ativo) { setProntidao(p); setProntidaoErro(false); } })
      .catch(() => { if (ativo) setProntidaoErro(true); });
    void fetch(`/api/ticketeria/lojas/${estado.lojaId}/modelo/resultado`, { cache: "no-store" })
      .then(r => (r.ok ? (r.json() as Promise<{ resultado: ResultadoParaATela | null }>) : null))
      .then(d => { if (ativo && d) { setResultadoDoModelo(d.resultado); setResultadoLido(true); } })
      .catch(() => { /* sem resultado: segue a checklist */ });
    void clienteDaTicketeria(createClient()).from("ticketeria_datas_de_pico").select("id, dia, nome").eq("loja_id", estado.lojaId).order("dia", { ascending: true })
      .then(({ data }) => { if (ativo && data) setDatasDePico(data); });
    return () => { ativo = false; };
  }, [aba, estado?.lojaId, versao]);

  /** Abre uma ação nova já com o que se sabe dela; o que falta fica como lacuna. */
  const abrirNova = useCallback((campos: Partial<CamposDaAcao> & { inicio: string }, lugar?: "imprensa" | "plano") => {
    setAcaoErro(null); setMarca(null);
    setAcao({ id: null, lugar, valores: { nome: "", canal: "", fim: campos.inicio, gasto: "", ...campos } });
  }, []);
  // A imprensa da loja (só na aba Ações e gasto): cada marcação medida pelas vendas, o peso de cada veículo e o pico de venda sem explicação.
  const imprensa = useImprensa(aba === "acoes" ? estado?.lojaId ?? null : null, versao);
  // O monitoramento: o que a leitura da imprensa achou e os veículos acompanhados.
  const achados = useDaImprensa<{ aConfirmar: AchadoDaImprensa[]; registrados: AchadoDaImprensa[] }>(aba === "acoes" ? estado?.lojaId ?? null : null, "achados", versao);
  const veiculos = useDaImprensa<{ veiculos: VeiculoAcompanhado[]; sugestoes: { nome: string; vezes: number }[] }>(aba === "acoes" ? estado?.lojaId ?? null : null, "veiculos", versao);
  const [achadoOcupado, setAchadoOcupado] = useState<string | null>(null);
  async function decidirAchado(id: string, acaoDoAchado: "confirmar" | "descartar" | "desfazer") {
    if (!estado?.lojaId) return;
    setAchadoOcupado(id);
    await fetch(`/api/ticketeria/lojas/${estado.lojaId}/imprensa/achados/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ acao: acaoDoAchado }) }).catch(() => null);
    setAchadoOcupado(null);
    setVersao(v => v + 1);
  }
  async function acompanharSite(site: string): Promise<string | null> {
    if (!estado?.lojaId) return "Não foi possível acompanhar agora.";
    const r = await fetch(`/api/ticketeria/lojas/${estado.lojaId}/imprensa/veiculos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ site }) }).catch(() => null);
    if (!r) return "Não foi possível acompanhar agora. Tente de novo.";
    if (!r.ok) { const c = (await r.json().catch(() => null)) as { mensagem?: string } | null; return c?.mensagem ?? "Não foi possível acompanhar agora. Tente de novo."; }
    setVersao(v => v + 1);
    return null;
  }
  async function pararDeAcompanhar(id: string) {
    if (!estado?.lojaId) return;
    await fetch(`/api/ticketeria/lojas/${estado.lojaId}/imprensa/veiculos/${id}`, { method: "DELETE" }).catch(() => null);
    setVersao(v => v + 1);
  }
  // "Registrar uma crítica ou matéria" no Modelo: a frase abre ali mesmo, já no canal da imprensa.
  const abrirImprensa = useCallback(() => { const hoje = estado?.dados?.hoje; if (hoje) abrirNova({ inicio: hoje, canal: CANAL_DA_IMPRENSA }, "imprensa"); }, [estado, abrirNova]);

  const recarregar = () => setVersao(v => v + 1);
  function abrirAcao(id: string) {
    const a = estado?.dados?.acoes.find(x => x.id === id);
    if (!a) return;
    setAcaoErro(null); setMarca(null);
    setAcao({ id, valores: valoresDa(a), salva: valoresDa(a) });
  }

  /** Grava a ação que já existe, uma troca por vez, com “Desfazer” no chat. Devolve o erro, se houver. */
  async function gravarAcao(id: string, valores: CamposDaAcao, antes: CamposDaAcao): Promise<string | null> {
    const lida = lerAcao(valores), eraAssim = lerAcao(antes);
    if (!lida.ok) return lida.erro;
    if (eraAssim.ok && JSON.stringify(lida.valor) === JSON.stringify(eraAssim.valor)) return null;
    const gravar = (valor: typeof lida.valor) => {
      const vez = filaDeGravar.current.then(() => clienteDaTicketeria(createClient()).from("ticketeria_acoes_divulgacao").update(valor).eq("id", id));
      filaDeGravar.current = vez.then(() => null, () => null);
      return vez;
    };
    const { error } = await gravar(lida.valor);
    if (error) return "Não foi possível salvar a ação. Tente de novo.";
    setAcao(a => (a?.id === id ? { ...a, salva: valores } : a));
    setMarca({ texto: `Mudei ${oQueMudou(antes, valores) || "a ação"} de “${lida.valor.nome}”`, volta: eraAssim.ok ? { rotulo: "Desfazer", fazer: async () => {
      const { error: falhou } = await gravar(eraAssim.valor);
      if (falhou) return "Não deu para desfazer. Tente de novo.";
      setAcaoErro(null); setAcao(a => (a?.id === id ? { ...a, valores: antes, salva: antes } : a)); recarregar();
      return null;
    } } : undefined });
    recarregar();
    return null;
  }

  /** Muda a ação aberta: a nova espera o “Registrar”; a que já existe grava na hora. */
  async function mudarAcao(campos: Partial<CamposDaAcao>) {
    if (!acao) return;
    const valores = juntarCampos(acao.valores, campos, acao.id === null);
    setAcao(a => (a ? { ...a, valores } : a));
    setAcaoErro(null);
    if (acao.id) setAcaoErro(await gravarAcao(acao.id, valores, acao.salva ?? acao.valores));
  }

  async function salvar() {
    if (!acao || acao.id || !estado?.lojaId || !organizationId || salvando) return;
    const lida = lerAcao(acao.valores);
    if (!lida.ok) { setAcaoErro(lida.erro); return; }
    setSalvando(true);
    setAcaoErro(null);
    const t = clienteDaTicketeria(createClient());
    const { data, error } = await t.from("ticketeria_acoes_divulgacao").insert({ ...lida.valor, organization_id: organizationId, loja_id: estado.lojaId }).select("id").single();
    setSalvando(false);
    if (error || !data) { setAcaoErro("Não foi possível salvar a ação. Tente de novo."); return; }
    setAcao(null);
    setMarca({ texto: `“${lida.valor.nome}” registrada`, volta: { rotulo: "Desfazer", fazer: async () => { const r = await t.from("ticketeria_acoes_divulgacao").delete().eq("id", data.id); if (r.error) return "Não deu para desfazer. Tente de novo."; setAcao(a => (a?.id === data.id ? null : a)); recarregar(); return null; } } });
    recarregar();
  }

  async function adicionarData() {
    if (!folhaDeDatas || !estado?.lojaId || !organizationId || salvando) return;
    const lida = lerDataDePico(folhaDeDatas.valores);
    if (!lida.ok) { setFolhaDeDatas(f => (f ? { ...f, erro: lida.erro } : f)); return; }
    setSalvando(true);
    const { data, error } = await clienteDaTicketeria(createClient()).from("ticketeria_datas_de_pico").insert({ ...lida.valor, organization_id: organizationId, loja_id: estado.lojaId }).select("id").single();
    setSalvando(false);
    if (error || !data) { setFolhaDeDatas(f => (f ? { ...f, erro: error?.code === "23505" ? "Já há uma data sua neste dia." : "Não foi possível adicionar a data. Tente de novo." } : f)); return; }
    setFolhaDeDatas({ valores: { dia: "", nome: "" }, erro: null });
    setMarca({ texto: `“${lida.valor.nome}” entrou nas suas datas`, volta: { rotulo: "Desfazer", fazer: async () => { const r = await clienteDaTicketeria(createClient()).from("ticketeria_datas_de_pico").delete().eq("id", data.id); if (r.error) return "Não deu para desfazer. Tente de novo."; recarregar(); return null; } } });
    recarregar();
  }

  async function apagarData(id: string) {
    const d = datasDePico.find(x => x.id === id), loja = estado?.lojaId;
    if (!d || !loja || !organizationId) return;
    setSalvando(true);
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_datas_de_pico").delete().eq("id", id);
    setSalvando(false);
    if (error) { setFolhaDeDatas(f => (f ? { ...f, erro: "Não foi possível remover a data. Tente de novo." } : f)); return; }
    setMarca({ texto: `Tirei “${d.nome}” das suas datas`, volta: { rotulo: "Desfazer", fazer: async () => { const r = await clienteDaTicketeria(createClient()).from("ticketeria_datas_de_pico").insert({ dia: d.dia, nome: d.nome, organization_id: organizationId, loja_id: loja }); if (r.error) return "Não deu para desfazer. Tente de novo."; recarregar(); return null; } } });
    recarregar();
  }

  /** Apaga uma ação; quem chama já teve o sim da pessoa. */
  async function apagarAcao(id: string): Promise<string | null> {
    const nome = estado?.dados?.acoes.find(x => x.id === id)?.nome;
    setSalvando(true);
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_acoes_divulgacao").delete().eq("id", id);
    setSalvando(false);
    if (error) return "Não foi possível apagar a ação. Tente de novo.";
    setAcao(a => (a?.id === id ? null : a));
    setMarca({ texto: nome ? `“${nome}” apagada` : "Ação apagada" });
    recarregar();
    return null;
  }

  async function abrirEscolha(provedor: ProvedorDoCartao) {
    if (!estado?.lojaId) return;
    setEscolhendo({ provedor, contas: null, escolhida: null, erro: null });
    try {
      const r = await fetch(`/api/ticketeria/lojas/${estado.lojaId}/conexoes/${PEDACO[provedor]}/contas`, { cache: "no-store" });
      const d = (await r.json().catch(() => ({}))) as { contas?: ContaParaEscolher[]; mensagem?: string };
      if (!r.ok || !d.contas) { setEscolhendo({ provedor, contas: [], escolhida: null, erro: d.mensagem ?? "Não foi possível buscar as contas agora. Tente de novo." }); return; }
      setEscolhendo({ provedor, contas: d.contas, escolhida: d.contas.find(c => c.suportada && c.ativa)?.id ?? null, erro: null });
    } catch { setEscolhendo({ provedor, contas: [], escolhida: null, erro: "Sem conexão. Tente de novo." }); }
  }

  async function confirmarConta() {
    if (!estado?.lojaId || !escolhendo?.escolhida) return;
    const provedor = escolhendo.provedor;
    setSalvando(true);
    setEscolhendo(e => (e ? { ...e, erro: null } : e));
    try {
      const r = await fetch(`/api/ticketeria/lojas/${estado.lojaId}/conexoes/${PEDACO[provedor]}/contas`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conta_id: escolhendo.escolhida }) });
      const d = (await r.json().catch(() => ({}))) as { mensagem?: string; leitura?: { ok: boolean; erro?: string } };
      if (!r.ok) { setEscolhendo(e => (e ? { ...e, erro: d.mensagem ?? "Não foi possível conectar esta conta. Tente de novo." } : e)); return; }
      setEscolhendo(null);
      if (d.leitura && !d.leitura.ok) setAvisoMidia(d.leitura.erro ?? "A conta foi conectada, mas a primeira leitura não deu certo. Use Ler agora.");
      setVersao(v => v + 1);
    } catch { setEscolhendo(e => (e ? { ...e, erro: "Sem conexão. Tente de novo." } : e)); } finally { setSalvando(false); }
  }

  /** Vai para a rota que abre o login da plataforma: é uma rota de servidor que redireciona para fora do app, então tem de ser navegação do navegador (não do roteador). */
  function conectar(provedor: ProvedorDoCartao) {
    if (!estado?.lojaId) return;
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/api/ticketeria/lojas/${estado.lojaId}/conexoes/${PEDACO[provedor]}/iniciar`;
  }

  async function ler(provedor: ProvedorDoCartao) {
    if (!estado?.lojaId) return;
    setOcupadoMidia(provedor);
    setAvisoMidia(null);
    try {
      const r = await fetch(`/api/ticketeria/lojas/${estado.lojaId}/conexoes/${PEDACO[provedor]}/ler`, { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as { ok?: boolean; erro?: string };
      if (!r.ok || d.ok === false) setAvisoMidia(d.erro ?? `Não foi possível ler o ${CARTOES[provedor].fonte} agora. Tente mais tarde.`);
    } catch { setAvisoMidia("Sem conexão. Tente de novo."); } finally { setOcupadoMidia(null); setVersao(v => v + 1); }
  }

  async function desconectar(provedor: ProvedorDoCartao) {
    if (!estado?.lojaId) return;
    setOcupadoMidia(provedor);
    try { await fetch(`/api/ticketeria/lojas/${estado.lojaId}/conexoes/${PEDACO[provedor]}`, { method: "DELETE" }); } finally { setOcupadoMidia(null); setVersao(v => v + 1); }
  }

  async function importar(corpo: CorpoDaImportacao) {
    if (!estado?.lojaId) return;
    setImportando(true);
    setErroDeImportar(null);
    try {
      const r = await fetch(`/api/ticketeria/lojas/${estado.lojaId}/historico`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
      if (!r.ok) { setErroDeImportar(r.status === 413 ? "O arquivo ficou grande demais. Divida em partes menores." : r.status === 429 ? "Muitas importações seguidas. Espere um instante." : "Não foi possível importar agora. Tente de novo."); return; }
      setFolhaDeImportar(null);
      setMarca({ texto: "Planilha importada" });
      setVersao(v => v + 1);
    } catch { setErroDeImportar("Sem conexão. Tente de novo."); } finally { setImportando(false); }
  }

  async function desfazerImportacao(id: string) {
    if (!estado?.lojaId) return;
    setDesfazendo(id);
    try { await fetch(`/api/ticketeria/lojas/${estado.lojaId}/historico/${id}`, { method: "DELETE" }); } finally { setDesfazendo(null); setVersao(v => v + 1); }
  }

  // Os avisos de esgotamento (aba Ações e gasto): anúncio gastando com o evento esgotado e evento quase esgotado.
  const [esgotamento, setEsgotamento] = useState<{ esgotados: EventoEsgotado[]; quase: EventoQuaseEsgotado[] } | null>(null);
  const lojaDoEsgotamento = estado?.lojaId ?? null;
  useEffect(() => {
    if (aba !== "acoes" || !lojaDoEsgotamento) return;
    let ativo = true;
    void (async () => {
      try {
        const r = await fetch(`/api/ticketeria/lojas/${lojaDoEsgotamento}/esgotamento`, { cache: "no-store" });
        if (r.ok && ativo) setEsgotamento((await r.json()) as { esgotados: EventoEsgotado[]; quase: EventoQuaseEsgotado[] });
      } catch { /* sem aviso, a aba segue normal */ }
    })();
    return () => { ativo = false; };
  }, [aba, lojaDoEsgotamento]);
  const lojaDasCampanhas = estado?.lojaId ?? null;
  useEffect(() => {
    if (aba !== "conexoes" || !lojaDasCampanhas) return;
    let ativo = true;
    void (async () => {
      try {
        const r = await fetch(`/api/ticketeria/lojas/${lojaDasCampanhas}/campanhas`, { cache: "no-store" });
        if (r.ok && ativo) setCampanhas((await r.json()) as { campanhas: CampanhaDaTela[]; eventos: EventoDaTela[] });
      } catch { /* a lista fica como estava */ }
    })();
    return () => { ativo = false; };
  }, [aba, lojaDasCampanhas]);

  async function salvarCampanhas(itens: { id: string; marcacao: "marca" | "evento" | null; evento_id: string | null }[]): Promise<boolean> {
    if (!lojaDasCampanhas) return false;
    setSalvandoCampanhas(true); setErroDasCampanhas(null); setAvisoDasCampanhas(null);
    try {
      const r = await fetch(`/api/ticketeria/lojas/${lojaDasCampanhas}/campanhas`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ itens }) });
      const d = (await r.json().catch(() => ({}))) as { campanhas?: CampanhaDaTela[] };
      if (!r.ok || !d.campanhas) { setErroDasCampanhas("Não foi possível salvar agora. Tente de novo em instantes."); return false; }
      setCampanhas(c => (c ? { ...c, campanhas: d.campanhas as CampanhaDaTela[] } : c));
      setAvisoDasCampanhas("Salvo. O modelo usa a marcação na próxima rodada.");
      return true;
    } catch {
      setErroDasCampanhas("Sem conexão. Tente de novo.");
      return false;
    } finally {
      setSalvandoCampanhas(false);
    }
  }
  if (estado === undefined || !organizationId) return <DetailPageSkeleton />;
  const dados = estado.dados;
  const candidatos = comparacao ? candidatosDoEvento({ id: comparacao.sessaoId, localId: comparacao.localId, precoMedioCentavos: comparacao.precoMedioCentavos, compradores: comparacao.compradores }, comparacao.curvas, escolhas) : [];
  const previsaoPorComparacao = ritmo && comparacao ? preverPorComparacao({ vendidos: ritmo.vendidos, lugares: ritmo.lugares, diasAteASessao: ritmo.diasAteASessao, parecidos: candidatos.filter(c => c.usado).map(c => c.curva) }) : null;
  const abre = oQueOModeloAbre(prontidao, resultadoDoModelo), { gastoSemanal, simular: podeSimular, planejar: podePlanejar } = abre;
  // O dia da próxima sessão à venda: o plano B não sugere experimento perto de uma sessão.
  const proximaSessao = (dados?.sessoes ?? []).filter(x => x.a_venda && x.dia && x.dia >= (dados?.hoje ?? "")).map(x => x.dia as string).sort()[0] ?? null;
  const escolherParecido = (id: string, usado: boolean) => salvarEscolhas({ ...escolhas, [id]: usado });
  const voltarASugestao = Object.keys(escolhas).length > 0 ? () => salvarEscolhas({}) : undefined;
  const abrirImportar = (tipo: TipoDeHistorico = "vendas") => { setAba("historico"); setErroDeImportar(null); setFolhaDeImportar(tipo); };
  const abrirDatas = (campos: Partial<CamposDaDataDePico> = {}) => setFolhaDeDatas(f => ({ valores: { dia: "", nome: "", ...f?.valores, ...campos }, erro: null }));
  const eventosDaCasa = [...new Map((dados?.sessoes ?? []).filter(x => x.evento_id).map(x => [x.evento_id as string, { id: x.evento_id as string, titulo: x.evento }])).values()];
  const fecharAcao = () => { setAcao(null); setAcaoErro(null); };

  // O que está aberto AGORA à vista: é para ele que vão as frases curtas do chat (“no WhatsApp”, “200”, “pode registrar”).
  const abertos: { quando: boolean; tipo: Exclude<AbertoNoMarketing, null>; rotulo: string; fechar: () => void }[] = [
    { quando: !!acao && (acao.lugar ? aba === "modelo" : aba === "acoes"), tipo: acao?.id ? "acao" : "acao_nova", rotulo: acao?.id ? "Ação de divulgação" : "Ação nova", fechar: fecharAcao },
    { quando: !!folhaDeDatas && aba === "modelo", tipo: "data", rotulo: "Datas de pico", fechar: () => setFolhaDeDatas(null) },
    { quando: !!escolhendo && aba === "conexoes", tipo: "conta", rotulo: "Escolher a conta", fechar: () => setEscolhendo(null) },
    { quando: !!planejando && aba === "modelo" && podePlanejar, tipo: "planejar", rotulo: "Planejar evento", fechar: () => setPlanejando(null) },
    { quando: !!simulando && aba === "modelo" && podeSimular, tipo: "simular", rotulo: "Simular orçamento", fechar: () => setSimulando(null) },
    { quando: !!folhaDeImportar && aba === "historico", tipo: "importar", rotulo: "Importar planilha", fechar: () => setFolhaDeImportar(null) },
    { quando: verCurva && aba === "modelo", tipo: "curva", rotulo: "Curva da casa", fechar: () => setVerCurva(false) },
    { quando: !!criando, tipo: "link", rotulo: "Link de divulgação", fechar: () => setCriando(null) },
  ];
  const aberto = abertos.find(x => x.quando) ?? null;

  /** Os dados do modelo, lidos agora se a aba dele ainda não foi aberta. */
  async function garantirModelo(): Promise<{ p: ProntidaoDoModelo; r: ResultadoParaATela | null } | null> {
    if (prontidao && resultadoLido) return { p: prontidao, r: resultadoDoModelo };
    const ler = async <T,>(caminho: string) => { const r = await fetch(`/api/ticketeria/lojas/${lojaDaTela}/${caminho}`, { cache: "no-store" }); if (!r.ok) throw new Error(String(r.status)); return (await r.json()) as T; };
    try {
      const [p, r] = await Promise.all([ler<ProntidaoDoModelo>("modelo"), ler<{ resultado: ResultadoParaATela | null }>("modelo/resultado")]);
      setProntidao(p); setProntidaoErro(false); setResultadoDoModelo(r.resultado); setResultadoLido(true);
      return { p, r: r.resultado };
    } catch { return null; }
  }

  /** O que o chat entendeu, feito na página. Devolve a pergunta que faltou, ou null quando foi feito. */
  async function fazerDoChat(e: EntendidoNoMarketing): Promise<RespostaDoMarketing> {
    if (!dados) return null;
    const semModelo = { pergunta: "Não deu para ler os dados do modelo agora.", opcoes: [{ rotulo: "Abrir o Modelo", frase: "abra o modelo" }] };
    // Uma coisa aberta por vez no Modelo: a que se pediu agora toma o lugar da anterior.
    const soEsta = (t: "data" | "simular" | "planejar" | "curva") => { if (t !== "data") setFolhaDeDatas(null); if (t !== "simular") setSimulando(null); if (t !== "planejar") setPlanejando(null); if (t !== "curva") setVerCurva(false); if (acao?.lugar) fecharAcao(); };
    switch (e.tipo) {
      case "duvida": return { pergunta: e.pergunta, opcoes: e.opcoes };
      case "fechar": aberto?.fechar(); return null;
      case "sim": {
        if (aberto?.tipo === "acao_nova") { await salvar(); return null; }
        if (aberto?.tipo === "data") { await adicionarData(); return null; }
        if (aberto?.tipo === "conta") { if (escolhendo?.escolhida) await confirmarConta(); return escolhendo?.escolhida ? null : { pergunta: "Toque na conta que o Jards vai ler.", opcoes: [] }; }
        const botao = { link: "Copiar link", planejar: "Usar este plano", importar: "Importar", ...(podePlanejar ? { simular: "Planejar com este valor" } : {}) }[aberto?.tipo as "link"];
        return botao ? { pergunta: `Está pronto na tela. É só tocar em “${botao}”.`, opcoes: [] } : null;
      }
      case "aba": { const alvo = ABAS.find(x => x.valor === e.aba); if (alvo) setAba(alvo.valor); irPara(LUGAR_DO_CONTEUDO); return null; }
      case "registrar": setAba("acoes"); abrirNova({ inicio: dados.hoje, ...e.campos }); return null;
      case "completar": await mudarAcao(e.campos); return null;
      case "abrir_acao": setAba("acoes"); abrirAcao(e.id); return null;
      case "mudar_acao": {
        const a = dados.acoes.find(x => x.id === e.id);
        if (!a) return null;
        setAba("acoes");
        if (acao?.id === e.id) { await mudarAcao(e.campos); return null; }
        const erroDaMudanca = await gravarAcao(a.id, juntarCampos(valoresDa(a), e.campos, false), valoresDa(a));
        return erroDaMudanca ? { pergunta: erroDaMudanca, opcoes: [{ rotulo: "Abrir a ação", frase: `abra a ação ${a.nome}` }] } : null;
      }
      case "apagar_acao": {
        const a = dados.acoes.find(x => x.id === e.id);
        if (!a) return null;
        if (!e.certo) return { confirmar: true, pergunta: `Apagar “${a.nome}”? As vendas dela continuam registradas.`, opcoes: [{ rotulo: "Apagar", frase: `sim, apague a ação ${a.nome}` }, { rotulo: "Manter", frase: "não" }] };
        const falhou = await apagarAcao(a.id);
        return falhou ? { pergunta: falhou, opcoes: [] } : null;
      }
      case "link": setCriando({ sessao: e.sessao ?? (criando ? undefined : sessaoId), canal: e.canal, acao: e.acao }); return null;
      case "importar": abrirImportar(e.de); return null;
      case "conexao": {
        const { conexao, disponivel } = conexoes[e.provedor], nome = nomeDoProvedor(e.provedor), ligada = !!conexao && conexao.situacao !== "desconectada";
        setAba("conexoes"); irPara(LUGAR_DO_CONTEUDO);
        if (!disponivel) return { pergunta: `A conexão com o ${nome} ainda não está disponível. Dá para trazer o gasto por planilha:`, opcoes: [{ rotulo: "Importar gastos", frase: "importe uma planilha de gastos" }] };
        if (e.fazer === "conectar") { if (conexao?.situacao === "ativa") setMarca({ texto: `O ${nome} já está conectado` }); else if (conexao?.situacao === "escolher_conta") await abrirEscolha(e.provedor); else conectar(e.provedor); return null; }
        if (!ligada) return { pergunta: `O ${nome} não está conectado.`, opcoes: [{ rotulo: `Conectar o ${nome}`, frase: `conecte o ${nome}` }] };
        if (e.fazer === "conta") { await abrirEscolha(e.provedor); return null; }
        if (e.fazer === "ler") { await ler(e.provedor); return null; }
        if (!e.certo) return { confirmar: true, pergunta: `Parar de ler o ${nome}? O que já foi lido fica guardado.`, opcoes: [{ rotulo: "Desconectar", frase: `sim, desconecte o ${nome}` }, { rotulo: "Manter", frase: "não" }] };
        await desconectar(e.provedor); setMarca({ texto: `${nome} desconectado` });
        return null;
      }
      case "data": {
        const m = await garantirModelo();
        if (!m) return semModelo;
        soEsta("data"); setAba("modelo"); abrirDatas({ ...(e.dia ? { dia: e.dia } : {}), ...(e.nome ? { nome: e.nome } : {}) });
        return null;
      }
      case "simular": case "planejar": {
        const m = await garantirModelo();
        if (!m) return semModelo;
        const pode = oQueOModeloAbre(m.p, m.r);
        setAba("modelo");
        if (e.tipo === "simular" ? !pode.simular || Object.keys(pode.gastoSemanal).length === 0 : !pode.planejar) return { pergunta: `Ainda não dá para ${e.tipo}. ${pode.motivo}`, opcoes: [{ rotulo: "Importar vendas anteriores", frase: "importe uma planilha de vendas" }, { rotulo: "Conectar anúncios", frase: "abra as conexões" }] };
        soEsta(e.tipo);
        if (e.tipo === "simular") setSimulando({ valor: e.valor }); else setPlanejando({ eventoId: e.eventoId, total: e.total, inicio: e.inicio });
        return null;
      }
      case "curva": {
        const m = await garantirModelo();
        if (!m) return semModelo;
        setAba("modelo");
        if (!m.p.resumo?.curva) return { pergunta: "A curva da casa aparece depois de alguns eventos com venda.", opcoes: [{ rotulo: "Importar vendas anteriores", frase: "importe uma planilha de vendas" }] };
        soEsta("curva"); setVerCurva(true);
        return null;
      }
      case "expectativa": {
        const m = await garantirModelo(), r = m?.p.ritmo;
        if (!m) return semModelo;
        if (!r?.comparacao) return { pergunta: "Nenhuma sessão está vendendo agora. A expectativa vale para a próxima sessão à venda.", opcoes: [] };
        if (r.lugares > 0 && e.n > r.lugares) return { pergunta: `A sessão tem ${r.lugares.toLocaleString("pt-BR")} lugares.`, opcoes: [{ rotulo: "Casa cheia", frase: `espero vender ${r.lugares} ingressos` }] };
        guardarExpectativa(lojaDaTela, r.comparacao.sessaoId, e.n);
        if (comparacao) salvarExpectativa(e.n);
        setAba("modelo"); irPara(LUGAR_DO_CONTEUDO);
        setMarca({ texto: previsaoPorComparacao ? "Anotei. Como há eventos parecidos, a previsão segue vindo deles" : `Anotei: você espera vender ${e.n.toLocaleString("pt-BR")} ingressos` });
        return null;
      }
    }
  }

  const editorDaAcao = acao && (
    <AcaoNaFrase key={acao.id ?? "nova"} editando={acao.id !== null} valores={acao.valores} erro={acaoErro} salvando={salvando} veiculos={imprensa?.conhecidos ?? []} eventos={eventosDaCasa} onMudar={(campo, valor) => void mudarAcao({ [campo]: valor })}
      onClose={fecharAcao} onSalvar={() => void salvar()} onApagar={() => { if (acao.id) void apagarAcao(acao.id).then(setAcaoErro); }} />
  );
  const naImprensa = !!acao?.id && !!imprensa?.marcacoes.some(m => m.id === acao.id);
  const editorDasDatas = folhaDeDatas && <DatasDePico datas={datasDePico} valores={folhaDeDatas.valores} erro={folhaDeDatas.erro} salvando={salvando} onMudar={(campo, valor) => abrirDatas({ [campo]: valor })} onClose={() => setFolhaDeDatas(null)} onAdicionar={() => void adicionarData()} onApagar={id => void apagarData(id)} />;
  const curvaAberta = verCurva && prontidao?.resumo?.curva && <CurvaDaCasa curva={prontidao.resumo.curva.curva} eventos={prontidao.resumo.curva.eventos} rampa={rampaPadrao()} onClose={() => setVerCurva(false)} />;
  // Cada coisa abre na linha que fala dela; se a linha ainda não existe (poucos dados), abre no alto da aba.
  const temLinha = (a: "datas" | "curva") => !!prontidao?.controles.some(c => c.acao === a);
  const nasLinhas = { datas: editorDasDatas, curva: curvaAberta, imprensa: acao?.lugar === "imprensa" ? editorDaAcao : null };
  const acoes = (
    <>
      {dados && aba === "acoes" && <SecondaryListAction onClick={() => abrirNova({ inicio: dados.hoje })}>Registrar ação</SecondaryListAction>}
      {dados && aba === "modelo" && podeSimular && Object.keys(gastoSemanal).length > 0 && <SecondaryListAction onClick={() => setSimulando({})}>Simular orçamento</SecondaryListAction>}
      {dados && aba === "modelo" && podePlanejar && <SecondaryListAction onClick={() => setPlanejando({})}>Planejar evento</SecondaryListAction>}
      {dados && aba === "historico" && <SecondaryListAction onClick={() => abrirImportar()}>Importar planilha</SecondaryListAction>}
      {dados && <PrimaryListAction onClick={() => setCriando({ sessao: sessaoId })}><Link2 size={13} aria-hidden="true" /> Criar link de divulgação</PrimaryListAction>}
    </>
  );
  const conteudo = dados && (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2" role="group" aria-label="O que ver">
          {ABAS.map(a => (
            <button key={a.valor} type="button" onClick={() => { setMarca(null); setAba(a.valor); }} aria-pressed={aba === a.valor}
              className={`rounded-xl border px-3.5 py-1.5 text-[0.8125rem] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] ${aba === a.valor ? "border-[#7259B5] bg-[#F5F2FB] font-normal text-[#1C0E33]" : "bg-white text-black/60 hover:bg-black/[.03]"}`}
              style={aba === a.valor ? undefined : { borderColor: "rgba(13,13,13,.08)" }}>{a.rotulo}</button>
          ))}
        </div>
        {criando && <LinkDeDivulgacao sessoes={dados.sessoes} origem={window.location.origin} pedido={criando} onClose={() => setCriando(null)} onRegistrar={(canal, nome) => { setCriando(null); setAba("acoes"); abrirNova({ inicio: dados.hoje, canal, nome }); }} />}
        {aba === "origem"
          ? <DivulgacaoDaLoja linhas={dados.linhas} sessoes={dados.sessoes} sessaoId={sessaoId} onSessao={setSessaoId} onCriarLink={() => setCriando({ sessao: sessaoId })} />
          : aba === "modelo"
          ? (prontidaoErro ? <p role="alert" className="rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>Não foi possível conferir os dados do modelo agora. Recarregue a página.</p>
            : prontidao ? (
              <div className="space-y-4">
                <CabecalhoDoPainel
                  resumo={[prontidao.resumo ? `${prontidao.resumo.eventos} ${prontidao.resumo.eventos === 1 ? "evento" : "eventos"}` : null, resultadoDoModelo ? `${resultadoDoModelo.execucao.semanas} semanas` : prontidao.semanas > 0 ? `${prontidao.semanas} semanas` : null].filter(Boolean).join(" · ") || "primeiros dados"}
                  frase={resultadoDoModelo && blocoDoTamanhoDosCanais(resultadoDoModelo.execucao.semanas, confiancaMostrada(resultadoDoModelo.execucao.confianca, prontidao.resumo?.sessoes ?? null)).aberto ? "O modelo já estima o tamanho de cada canal, com margem larga." : "Já dá para ver o que é medido, e cada integração que você faz deixa o resto mais preciso."} />
                <PrimeirosDados semConta={!!previsaoPorComparacao} ritmo={prontidao.ritmo ?? null} origem={resumirDivulgacao(dados.linhas, null).canais.map(c => ({ rotulo: c.rotulo, ingressos: c.ingressos }))} />
                {editorDasDatas && !temLinha("datas") && editorDasDatas}
                {curvaAberta && !temLinha("curva") && curvaAberta}
                {ritmo && (previsaoPorComparacao
                  ? <RitmoComparado ritmo={ritmo} previsao={previsaoPorComparacao} candidatos={candidatos} porPublico={(comparacao?.compradores ?? 0) >= MIN_COMPRADORES_PARA_COMPARAR} onEscolher={escolherParecido} onVoltarASugestao={voltarASugestao} />
                  : <SemParecido ritmo={ritmo} temHistorico={(comparacao?.curvas.length ?? 0) > 0} expectativa={expectativa} candidatos={candidatos} porPublico={(comparacao?.compradores ?? 0) >= MIN_COMPRADORES_PARA_COMPARAR} onEscolher={escolherParecido} onVoltarASugestao={voltarASugestao} onExpectativa={salvarExpectativa} onImportar={() => abrirImportar()} />)}
                {planejando && resultadoDoModelo && podePlanejar && <PlanejarDivulgacao sessoes={dados.sessoes} canais={resultadoDoModelo.canais} gastoSemanal={gastoSemanal} hoje={dados.hoje} inicial={plano} pedido={planejando} bocaABoca={bocaQuePesa(resultadoDoModelo.execucao.base.partes)} onMontar={p => { setPlano(p); setPlanejando(null); }} onClose={() => setPlanejando(null)} />}
                {plano && !planejando && resultadoDoModelo && podePlanejar && <CalendarioDeDivulgacao plano={plano} canais={resultadoDoModelo.canais} semanasDoModelo={resultadoDoModelo.execucao.semanas} bocaABoca={bocaQuePesa(resultadoDoModelo.execucao.base.partes)} onAjustar={() => setPlanejando({})} onFechar={() => setPlano(null)} />}
                {simulando && resultadoDoModelo && podeSimular && <SimularOrcamento canais={resultadoDoModelo.canais} gastoSemanal={gastoSemanal} pedido={simulando} confianca={resultadoDoModelo.execucao.confianca} semanas={resultadoDoModelo.execucao.semanas} onClose={() => setSimulando(null)} onUsar={podePlanejar ? porSemana => { setSimulando(null); setPlanejando({ porSemana }); } : undefined} />}
                {resultadoDoModelo && <ResultadoDoModelo onPlanejar={podePlanejar ? () => setPlanejando({}) : undefined} resultado={resultadoDoModelo} gastoSemanal={gastoSemanal} sessoes={prontidao.resumo?.sessoes ?? null} eventos={prontidao.resumo?.eventos ?? null} onImportar={() => abrirImportar()} />}
                {!resultadoDoModelo && (
                  <div className="space-y-3">
                    <h3 className="text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/45">O que abre com mais dados (prévia com exemplo)</h3>
                    <PreviaComExemplo tipo="canais" motivo={blocoDoTamanhoDosCanais(prontidao.semanas, "baixa").motivo ?? ""} acao="Conectar o Meta e o Google Ads" onAcao={() => setAba("conexoes")} />
                    <PreviaComExemplo tipo="investir" motivo={blocoDeInvestir("baixa", prontidao.semanas, false).motivo ?? ""} acao="Importar vendas anteriores encurta isso." onAcao={() => abrirImportar()} />
                    <PreviaDoCalendario motivo={blocoDeInvestir("baixa", prontidao.semanas, false).motivo ?? ""} acao="Importar vendas anteriores encurta isso." onAcao={() => abrirImportar()} />
                  </div>
                )}
                {resultadoDoModelo && prontidao.pronto && <ControlesDoModelo controles={prontidao.controles} partes={resultadoDoModelo.execucao.base.partes} permanente={!!prontidao.resumo?.permanente} semanas={prontidao.semanas} marcacoesDeImprensa={prontidao.resumo?.imprensa ?? 0} onImprensa={abrirImprensa} {...nasLinhas} onDatas={() => abrirDatas()} onConexoes={() => setAba("conexoes")} onCurva={() => setVerCurva(true)} />}
                {(!resultadoDoModelo || !prontidao.pronto) && <ModeloDaLoja onCurva={() => setVerCurva(true)} onImprensa={abrirImprensa} prontidao={prontidao} onImportar={() => abrirImportar()} onConexoes={() => setAba("conexoes")} {...nasLinhas} onDatas={() => abrirDatas()} />}
                {(!resultadoDoModelo || !prontidao.pronto || resultadoDoModelo.execucao.confianca !== "boa") && <PlanoBDoModelo acoes={dados.acoes} canais={prontidao.canais} hoje={dados.hoje} proximaSessao={proximaSessao} onRegistrar={valores => abrirNova(valores, "plano")} />}
                {acao?.lugar === "plano" && editorDaAcao}
              </div>)
            : <p className="text-[0.8125rem] text-black/40" aria-live="polite">Conferindo os dados…</p>)
          : aba === "historico"
          ? <div className="space-y-4">{folhaDeImportar && <ImportarPlanilha key={folhaDeImportar} tipoInicial={folhaDeImportar} existentes={historico.importacoes} erro={erroDeImportar} importando={importando} onClose={() => setFolhaDeImportar(null)} onImportar={c => void importar(c)} />}{!(folhaDeImportar && historico.importacoes.length === 0) && <HistoricoDaLoja importacoes={historico.importacoes} semanas={historico.semanas} desfazendo={desfazendo} onDesfazer={id => void desfazerImportacao(id)} onImportar={() => abrirImportar()} />}</div>
          : aba === "conexoes"
          ? <div className="space-y-6"><ConexoesDaLoja estados={conexoes} aviso={avisoMidia} ocupado={ocupadoMidia} escolha={escolhendo && { provedor: escolhendo.provedor, conteudo: <EscolherConta fonte={CARTOES[escolhendo.provedor].fonte} tipo={escolhendo.provedor === "ga4" ? "visitas" : "gasto"} contas={escolhendo.contas} escolhida={escolhendo.escolhida} erro={escolhendo.erro} salvando={salvando} onEscolher={id => setEscolhendo(e => (e ? { ...e, escolhida: id } : e))} onClose={() => setEscolhendo(null)} onSalvar={() => void confirmarConta()} /> }} onConectar={conectar} onEscolherConta={p => void abrirEscolha(p)} onLer={p => void ler(p)} onDesconectar={p => void desconectar(p)} />{campanhas && <CampanhasDaLoja campanhas={campanhas.campanhas} eventos={campanhas.eventos} salvando={salvandoCampanhas} erro={erroDasCampanhas} aviso={avisoDasCampanhas} onSalvar={salvarCampanhas} />}</div>
          : <div className="space-y-4">
              {imprensa?.pico && <PicoSemExplicacaoAviso pico={imprensa.pico}
                onRegistrar={() => { const p = imprensa.pico; if (p) abrirNova({ inicio: p.dia, canal: CANAL_DA_IMPRENSA, veiculo: "", eventoId: p.eventoId }); }}
                onDescartar={() => { const p = imprensa.pico; if (p && estado?.lojaId) void fetch(`/api/ticketeria/lojas/${estado.lojaId}/imprensa/pico`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ evento_id: p.eventoId, dia: p.dia }) }).then(() => setVersao(v => v + 1)); }} />}
              {acao && !acao.id && !acao.lugar && editorDaAcao}
              {achados && <AchadosDaImprensaView aConfirmar={achados.aConfirmar} registrados={achados.registrados} hoje={dados.hoje} ocupado={achadoOcupado} onDecidir={(id, x) => void decidirAchado(id, x)} />}
              {esgotamento && <AvisosDeEsgotamento esgotados={esgotamento.esgotados} quase={esgotamento.quase} />}<AcoesDaLoja acoes={imprensa ? dados.acoes.filter(x => x.canal !== CANAL_DA_IMPRENSA) : dados.acoes} por_dia={dados.por_dia} hoje={dados.hoje} aberta={naImprensa ? null : acao?.id} editor={editorDaAcao} onRegistrar={() => abrirNova({ inicio: dados.hoje })}
              onAbrir={id => abrirAcao(id)} />
              {imprensa && <ImprensaDaLojaView imprensa={imprensa} aberta={naImprensa ? acao?.id : null} editor={editorDaAcao} onAbrir={id => abrirAcao(id)} />}
              {veiculos && <VeiculosAcompanhadosView veiculos={veiculos.veiculos} sugestoes={veiculos.sugestoes} onAcompanhar={acompanharSite} onParar={id => void pararDeAcompanhar(id)} />}</div>}
      </div>
  );
  return (
    <div className="flex min-h-full flex-col">
      <ListPageHeader title="Marketing" actions={dados ? acoes : undefined} />
      {erro && <div className="px-4 pt-5 md:px-8"><p role="alert" className="rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p></div>}
      {estado.lojaId && dados
        ? <MarketingPeloChat lojaId={estado.lojaId} pessoa={estado.pessoa ?? ""} acoes={acoesDaTela} conteudo={conteudo} fazer={fazerDoChat} aberto={aberto} marca={marca} aoMudarMarca={setMarca} perguntarAIA={perguntarATela(estado.lojaId, "divulgacao")}
            contexto={{ acoes: dados.acoes, sessoes: dados.sessoes, hoje: dados.hoje, aberto: aberto?.tipo ?? null }} />
        : <ListContent>{conteudo}</ListContent>}
    </div>
  );
}

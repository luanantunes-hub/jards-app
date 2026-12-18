"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { AlertTriangle, Archive, ArrowDownRight, ArrowUp, ArrowUpRight, Check, ChevronDown, Clock, CornerDownLeft, GripVertical, Mic, Pause, Play, Square, X } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";
import { formatar, formatarCurto, formatarGrande } from "@/lib/ticketeria/paineis-formato";
import { normalizar, painelPronto, PERIODOS, reordenarBlocos, type Periodo, type Receita } from "@/lib/ticketeria/paineis";
import type { BlocoCalculado, PainelCalculado } from "@/lib/ticketeria/paineis-calculo";
import { GraficoDoPainel, graficoLargo } from "@/components/ticketeria/GraficoDoPainel";
import { AcompanhamentoDoPainel, type Acompanhamento } from "@/components/ticketeria/AcompanhamentoDoPainel";
import { AVISOS_DA_CONTA, tetoDoEixo } from "@/components/ticketeria/InicioView";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import { CustomDropdown } from "@/components/ui/CustomDropdown";
import { useDitado } from "@/lib/ticketeria/ditado";
import { useOrganizationName } from "@/contexts/OrganizationContext";
import { useRascunhoDoEvento } from "@/components/ticketeria/useRascunhoDoEvento";
import { createClient } from "@/lib/supabase/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fraseDoDia } from "@/lib/ticketeria/frase-do-dia";
import { arquivarVisualizacao, atualizarVisualizacao, estaArquivada, guardarVisualizacao, idDoPainel, irAoPainel, lembrado as lembradoDe, lembrar, useVisualizacoes, visualizacoesAtivas } from "@/lib/ticketeria/visualizacoes";

// O Início da Ticketeria: um campo arredondado no alto ("o que você quer ver?") e, embaixo, todas as visualizações da lista, uma embaixo da outra.
// A pergunta nunca vira texto: abre uma visualização pronta ou uma nova, que entra na lista do menu lateral
// (components/ticketeria/VisualizacoesDoMenu.tsx, que abre o Início em /ingressos?v=…). Ao rolar a página,
// o mesmo campo aparece flutuando embaixo. Sem textos explicativos: só rótulos, números e exemplos no próprio campo.
// Os números vêm de /api/ticketeria/lojas/{id}/paineis; as visualizações criadas e as perguntas já feitas ficam neste navegador (lib/ticketeria/visualizacoes.ts).
// Segue o DESIGN.md e docs/design-visual.md: texto grafite, cor só no gráfico, dado antes do rótulo, separação por fundo e espaço.

type Catalogo = { id: string; titulo: string }[];
type Situacao = "aprovada" | "pendente" | "bloqueada" | "sem_conta";
type Inicio = { catalogo: Catalogo; eventos: { id: string; titulo: string }[]; conta_situacao: Situacao; tem_vendas: boolean; pagas_hoje: number; capa?: { imagem: string; titulo: string } | null; nome?: string | null };
type Aberto = { painel: PainelCalculado; receita: Receita; id?: string; novo?: boolean; ajuste?: boolean };
/** O aviso do pé da tela; com `desfazer`, ganha o botão que volta a última mudança no painel. */
type Estado = { texto: string; erro?: boolean; desfazer?: () => void };
type Pedido = { id?: string; receita?: Receita; pergunta?: string; aberto?: Receita; periodo?: Periodo; evento?: string | null };

const TINTA = "text-[#282525]";
const ROTULO = "text-[0.625rem] font-medium uppercase tracking-[.08em] text-black/45";
const SUPERFICIE = "rounded-3xl bg-[#F7F7F5]";
const ROXO = "#7259B5";
const CURVA = "ease-[cubic-bezier(.22,1,.36,1)]";
// Provisório (Luan, 18/12/2026): o polvo no Martinelli atrás do campo.
// O alto do Início numa camada só (Luan, 18/12/2026): a foto inteira, com uma sombra suave no topo para a saudação branca.
// A foto é a capa do próximo evento da casa (vem de /paineis); sem capa, o polvo no Martinelli.
const SOMBRA_DO_ALTO = "linear-gradient(180deg,rgba(20,10,45,.62) 0%,rgba(20,10,45,.18) 38%,rgba(20,10,45,.22) 62%,rgba(20,10,45,.5) 100%)";
const FOTO_PADRAO = "/assets/ticketeria-polvo-inicio.webp";
// Enquanto a foto não chega, o alto fica cinza e vazio: a saudação e o chat só aparecem junto com a foto (Luan, 18/12/2026).
const CINZA_DO_ALTO = "#E6E6E4";
/** Baixa a foto antes de mostrar o alto. Se a capa do evento falhar, tenta o polvo; se nada vier, mostra sem foto. */
function useFotoDoAlto(capa: { imagem: string } | null | undefined): { pronta: boolean; foto: string } {
  const url = capa === undefined ? null : capa?.imagem || FOTO_PADRAO;
  const [baixada, setBaixada] = useState<{ de: string; foto: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    let vivo = true;
    const tentar = (src: string, senao?: string) => {
      const img = new Image();
      img.onload = () => { if (vivo) setBaixada({ de: url, foto: src }); };
      img.onerror = () => { if (!vivo) return; if (senao) tentar(senao); else setBaixada({ de: url, foto: "" }); };
      img.src = src;
    };
    tentar(url, url !== FOTO_PADRAO ? FOTO_PADRAO : undefined);
    return () => { vivo = false; };
  }, [url]);
  return baixada && baixada.de === url ? { pronta: true, foto: baixada.foto } : { pronta: false, foto: "" };
}
// O volume discreto do roxo noite (o mesmo de .acao-principal, que dentro da Ticketeria vira branco).
const ROXO_NOITE = "bg-[linear-gradient(180deg,#28164B_0%,#1C0E33_55%,#160A2A_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,.14),inset_0_-1px_0_rgba(0,0,0,.3),0_1px_2px_rgba(13,13,13,.28),0_4px_12px_-4px_rgba(13,13,13,.45)]";

const variacao = (d: number) => (Math.abs(d) > 999 ? `${d > 0 ? "+" : "−"}999%` : `${d > 0 ? "+" : ""}${d}%`);
// O subtítulo da saudação (Luan, 18/12/2026): uma carta das Estratégias Oblíquas por dia, a mesma o dia todo, da tabela da tela de
// entrada (estrategias_obliquas, leitura pública), sem as cartas negativas (lib/ticketeria/frase-do-dia.ts).
function useFraseDoDia(): string {
  const [frase, setFrase] = useState("");
  useEffect(() => {
    let vivo = true;
    // A tabela não está no tipo do banco escrito à mão (lib/supabase/types.ts): lida sem tipo, como na tela de entrada.
    void (createClient() as unknown as SupabaseClient).from("estrategias_obliquas").select("id, texto").order("id").then(({ data }) => {
      if (!vivo) return;
      setFrase(fraseDoDia(((data ?? []) as { texto: unknown }[]).map(c => String(c.texto ?? ""))));
    });
    return () => { vivo = false; };
  }, []);
  return frase;
}
const saudacao = () => { const h = new Date().getHours(); return h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; };
/** Para useSyncExternalStore com valores que só existem no navegador e não avisam quando mudam. */
const semAviso = () => () => {};
const MENSAGENS: Record<string, string> = {
  nao_guardou: "A mudança aparece aqui, mas não foi guardada. Tente de novo.",
  desligada: "A IA está desligada.", ocupada: "Espere um pouco e peça de novo.", nao_entendi: "Não entendi. Tente de outro jeito.",
  falha: "Não deu certo. Tente de novo.", fora: "Não achei um painel para isso.",
};

/** Um painel na lista do Início: calculado (com o que a tela mostra), ou que não carregou. `chave` diz de qual receita ele é. */
type Calculado = (Aberto & { chave: string; falhou?: false }) | { chave: string; falhou: true };
const chaveDe = (i: { id: string; receita?: Receita }) => (i.receita ? `${i.id}|${JSON.stringify(i.receita)}` : i.id);
const carregado = (c: Calculado | undefined): c is Aberto & { chave: string } => Boolean(c && !c.falhou);

export function PaineisView({ lojaId, orgId }: { lojaId: string; orgId: string }) {
  const [inicio, setInicio] = useState<Inicio | null>(null);
  // Todas as visualizações da lista, uma embaixo da outra (pedido do dono, 18/12/2026): o Início não abre um painel só.
  const [calculados, setCalculados] = useState<Record<string, Calculado>>({});
  const [ocupados, setOcupados] = useState<Record<string, boolean>>({});
  const [estado, setEstado] = useState<Estado>({ texto: "" });
  const [perguntando, setPerguntando] = useState(false);
  // O acompanhamento em cima/embaixo do campo quando o pedido esbarra num dado que falta (conectar, pedir à equipe, sugestões).
  const [acompanhamento, setAcompanhamento] = useState<{ pergunta: string; a: Acompanhamento } | null>(null);
  const visualizacoes = useVisualizacoes(orgId);
  const ativas = useMemo(() => visualizacoesAtivas(visualizacoes), [visualizacoes]);
  // O mesmo chat que lê (painéis) também cria: a frase que pede um evento abre o rascunho dele, para conferir e criar.
  const nomeDaOrganizacao = useOrganizationName();
  const eventoNovo = useRascunhoDoEvento({ organizationId: orgId, nomeDaOrganizacao, lojaId });
  const router = useRouter();
  const v = useSearchParams().get("v");
  // A visualização da vez (a do endereço, ?v=…): a que o menu acende e a que o chat ajusta. A tela mesma escreve o endereço
  // (ao rolar ou ao criar), e aí não rola de novo.
  const aberta = useRef<string | null>(null);
  // Os pedidos em lote que ainda não voltaram (por chave), e os painéis que a pergunta já calculou (pela receita), para não pedir duas vezes.
  const pedindo = useRef(new Set<string>());
  const jaCalculados = useRef(new Map<string, Aberto>());
  const rolarPara = useRef<string | null>(null);
  const url = `/api/ticketeria/lojas/${lojaId}/paineis`;

  // O aviso some sozinho depois de alguns segundos ("Montando…" fica até a resposta chegar).
  useEffect(() => {
    if (!estado.texto || estado.texto === "Montando…") return;
    const t = setTimeout(() => setEstado({ texto: "" }), 5000);
    return () => clearTimeout(t);
  }, [estado]);

  const pedir = useCallback(async (corpo: Pedido): Promise<Aberto | { erro: string } | { falta: Acompanhamento }> => {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
      const j = (await r.json()) as Partial<Aberto> & { erro?: string; fora?: boolean; error?: string; falta?: Acompanhamento; ajuste?: boolean };
      if (j.falta) return { falta: j.falta };
      if (j.painel && j.receita) return { painel: j.painel, receita: j.receita, id: j.id, novo: corpo.pergunta !== undefined && j.novo && !j.ajuste, ajuste: j.ajuste === true };
      return { erro: j.fora ? "fora" : j.erro ?? "falha" };
    } catch { return { erro: "falha" }; }
  }, [url]);

  /** Marca no endereço a visualização da vez (o menu lateral acende a dela) sem rolar até ela. */
  const marcar = useCallback((id: string | null) => {
    aberta.current = id;
    router.replace(id ? `/ingressos?v=${encodeURIComponent(id)}` : "/ingressos", { scroll: false });
  }, [router]);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const r = await fetch(url, { cache: "no-store" }).catch(() => null);
      const j = r?.ok ? ((await r.json()) as Inicio) : null;
      if (!ativo) return;
      if (!j) { setEstado({ texto: "Não foi possível carregar. Recarregue a página.", erro: true }); return; }
      setInicio(j);
    })();
    return () => { ativo = false; };
  }, [url]);

  // Calcula, num pedido só, as visualizações da lista que ainda não têm painel (ou cuja receita mudou). Cada uma recebe um resultado,
  // mesmo quando falha: assim a mesma visualização nunca é pedida de novo sozinha, em volta (era o que estourava de requisições).
  useEffect(() => {
    if (!inicio || !visualizacoes.carregado) return;
    const faltam = ativas.filter(i => calculados[i.id]?.chave !== chaveDe(i) && !pedindo.current.has(chaveDe(i)));
    if (!faltam.length) return;
    const prontos: Record<string, Calculado> = {};
    const buscar = faltam.filter(i => {
      const ja = i.receita ? jaCalculados.current.get(JSON.stringify(i.receita)) : undefined;
      if (ja) prontos[i.id] = { ...ja, chave: chaveDe(i) };
      return !ja;
    });
    if (Object.keys(prontos).length) queueMicrotask(() => setCalculados(c => ({ ...c, ...prontos })));
    if (!buscar.length) return;
    buscar.forEach(i => pedindo.current.add(chaveDe(i)));
    void (async () => {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lista: buscar.map(i => (i.receita ? { receita: i.receita } : { id: i.id })) }) }).catch(() => null);
      const j = r?.ok ? ((await r.json().catch(() => null)) as { paineis?: (Aberto | null)[] } | null) : null;
      buscar.forEach(i => pedindo.current.delete(chaveDe(i)));
      setCalculados(atual => {
        const novo = { ...atual };
        buscar.forEach((i, k) => {
          const p = j?.paineis?.[k];
          novo[i.id] = p ? { painel: p.painel, receita: p.receita, id: p.id, novo: (atual[i.id] as { novo?: boolean } | undefined)?.novo, chave: chaveDe(i) } : { chave: chaveDe(i), falhou: true };
        });
        return novo;
      });
    })();
  }, [inicio, visualizacoes.carregado, ativas, calculados, url]);

  // Clique no menu (ou endereço com ?v=…): rola até o painel quando os de cima já estão calculados (senão eles crescem e empurram).
  useEffect(() => {
    if (v && v !== aberta.current) { aberta.current = v; rolarPara.current = v; }
  }, [v]);
  useEffect(() => {
    const alvo = rolarPara.current;
    if (!alvo) return;
    const ate = ativas.findIndex(i => i.id === alvo);
    if (ate < 0) { if (visualizacoes.carregado) rolarPara.current = null; return; }
    if (ativas.slice(0, ate + 1).some(i => !calculados[i.id])) return;
    rolarPara.current = null;
    requestAnimationFrame(() => irAoPainel(alvo));
  }, [ativas, calculados, visualizacoes.carregado, v]);

  // Ao rolar, a visualização que passa pelo alto da tela vira a da vez: o menu acende a dela e o chat ajusta ela.
  // Escreve o endereço sem navegar (history.replaceState, que o Next acompanha).
  // Só depois que as seções estão na página (o Início e a lista carregados); muda quando a lista muda.
  const ids = inicio && visualizacoes.carregado ? ativas.map(i => i.id).join("|") : "";
  useEffect(() => {
    if (!ids || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(entradas => {
      const vista = entradas.find(e => e.isIntersecting)?.target.getAttribute("data-visualizacao");
      if (!vista || vista === aberta.current || rolarPara.current) return;
      aberta.current = vista;
      window.history.replaceState(null, "", `/ingressos?v=${encodeURIComponent(vista)}`);
    }, { rootMargin: "-25% 0px -65% 0px" });
    document.querySelectorAll("[data-visualizacao]").forEach(el => obs.observe(el));
    return () => obs.disconnect();
  }, [ids]);

  /** Mostra uma visualização na lista: guarda o painel que a pergunta já calculou e rola até ela. */
  const mostrar = useCallback((id: string, a: Aberto) => {
    setCalculados(c => ({ ...c, [id]: { ...a, chave: chaveDe({ id, receita: id.startsWith("seu:") ? a.receita : undefined }) } }));
    marcar(id);
    rolarPara.current = id;
  }, [marcar]);

  const perguntar = useCallback(async (texto: string) => {
    const q = texto.trim();
    if (!q || perguntando) return false;
    setAcompanhamento(null);
    if (eventoNovo.tratar(q)) { setEstado({ texto: "" }); return true; }
    setEstado({ texto: "Montando…" });
    setPerguntando(true);
    const chave = normalizar(q);
    const lembrado = lembradoDe(orgId, chave);
    const daVez = aberta.current ? calculados[aberta.current] : undefined;
    const resultado = await (lembrado ? pedir({ id: lembrado.id, receita: lembrado.receita, periodo: lembrado.periodo, evento: lembrado.evento ?? null }) : pedir({ pergunta: q, aberto: carregado(daVez) ? daVez.receita : undefined })).finally(() => setPerguntando(false));
    if ("falta" in resultado) { setEstado({ texto: "" }); setAcompanhamento({ pergunta: q, a: resultado.falta }); return true; }
    if ("erro" in resultado) { setEstado({ texto: MENSAGENS[resultado.erro] ?? MENSAGENS.falha, erro: true }); return false; }
    setEstado({ texto: "" });
    // Ajuste do painel da vez ("tira o gráfico de cupom"): muda a visualização da vez, se for das criadas, e não se lembra
    // da pergunta (ela só faz sentido com aquele painel). Ajuste de um pronto vira uma criada, como qualquer pergunta.
    const daVezId = aberta.current;
    if (resultado.ajuste && daVezId?.startsWith("seu:")) {
      mostrar(daVezId, { ...resultado, novo: false });
      if (!(await atualizarVisualizacao(daVezId, resultado.receita))) setEstado({ texto: MENSAGENS.nao_guardou, erro: true });
      return true;
    }
    // Toda pergunta vira uma visualização nova, que o banco guarda e que entra no alto da lista, com o nome da pergunta
    // quando ela caiu num painel pronto ("Vendas da semana" é o pronto de vendas em 7 dias). A mesma receita não se repete;
    // se estava arquivada, volta. Exceção: a pergunta que dá exatamente um pronto, sem mudar período nem evento, só leva ao pronto.
    if (!lembrado && !resultado.ajuste) lembrar(orgId, chave, resultado.id ? { id: resultado.id, periodo: resultado.painel.periodo, evento: resultado.painel.evento?.id ?? null } : { receita: resultado.receita });
    const pronto = resultado.id ? painelPronto(resultado.id) : null;
    if (pronto && resultado.painel.periodo === pronto.receita.periodo && !resultado.painel.evento) {
      if (estaArquivada(visualizacoes, pronto.id)) void arquivarVisualizacao(pronto.id, false);
      mostrar(pronto.id, resultado);
      return true;
    }
    const titulo = pronto ? (q.charAt(0).toUpperCase() + q.slice(1)).replace(/[?.!]+$/, "").slice(0, 60) : resultado.receita.titulo;
    const receita: Receita = pronto ? { ...pronto.receita, titulo, periodo: resultado.painel.periodo, evento: resultado.painel.evento?.id ?? null } : resultado.receita;
    const calculado: Aberto = { ...resultado, id: undefined, receita, novo: true, painel: { ...resultado.painel, titulo: receita.titulo } };
    jaCalculados.current.set(JSON.stringify(receita), calculado);
    const id = await guardarVisualizacao(receita);
    if (!id) { setEstado({ texto: MENSAGENS.nao_guardou, erro: true }); return true; }
    mostrar(id, calculado);
    return true;
  }, [calculados, eventoNovo, mostrar, perguntando, orgId, pedir, visualizacoes]);

  /** Arrastar ou tirar um bloco: a tela muda na hora (sem recalcular) e a visualização guarda a nova ordem. Tirar pode ser desfeito. */
  const editar = useCallback(async (vid: string, ordem: number[], aviso?: string) => {
    const atual = calculados[vid];
    if (!carregado(atual)) return;
    const mudada = reordenarBlocos(atual.receita, ordem);
    if (!mudada) return;
    // A receita leva o período e o evento que estão na tela (o pronto aberto com outro período guarda o que a pessoa vê).
    const naTela = { periodo: atual.painel.periodo, evento: atual.painel.evento?.id ?? null };
    const receita: Receita = { ...mudada, ...naTela };
    const antes: Aberto = { ...atual, id: undefined, novo: false, receita: { ...atual.receita, ...naTela } };
    const vistos = new Set<number>();
    const blocos = ordem.filter(i => i >= 0 && i < atual.painel.blocos.length && !vistos.has(i) && vistos.add(i)).map(i => atual.painel.blocos[i]);
    const depois: Aberto = { ...antes, receita, painel: { ...atual.painel, blocos } };
    if (vid.startsWith("seu:")) {
      setCalculados(c => ({ ...c, [vid]: { ...depois, chave: chaveDe({ id: vid, receita }) } }));
      if (aviso) setEstado({ texto: aviso, desfazer: () => { setCalculados(c => ({ ...c, [vid]: { ...antes, chave: chaveDe({ id: vid, receita: antes.receita }) } })); setEstado({ texto: "" }); void atualizarVisualizacao(vid, antes.receita); } });
      if (!(await atualizarVisualizacao(vid, receita))) setEstado({ texto: MENSAGENS.nao_guardou, erro: true });
      return;
    }
    // Mexer num pronto: ele vira uma visualização da pessoa, no lugar dele (o pronto se arquiva, e desfazer traz o pronto de volta).
    jaCalculados.current.set(JSON.stringify(receita), depois);
    const id = await guardarVisualizacao(receita);
    if (!id) { setEstado({ texto: MENSAGENS.nao_guardou, erro: true }); return; }
    void arquivarVisualizacao(vid, true);
    mostrar(id, depois);
    setEstado({ texto: aviso ?? "Painel guardado nas suas visualizações", desfazer: () => { void arquivarVisualizacao(id, true); void arquivarVisualizacao(vid, false); marcar(vid); rolarPara.current = vid; setEstado({ texto: "" }); } });
  }, [calculados, marcar, mostrar]);

  const filtrar = useCallback(async (vid: string, periodo: Periodo, evento: string | null) => {
    const atual = calculados[vid];
    if (!carregado(atual)) return;
    setOcupados(o => ({ ...o, [vid]: true }));
    const r = await pedir(vid.startsWith("seu:") ? { receita: atual.receita, periodo, evento } : { id: vid, periodo, evento });
    setOcupados(o => ({ ...o, [vid]: false }));
    if ("painel" in r) setCalculados(c => ({ ...c, [vid]: { ...r, receita: atual.receita, id: atual.id, novo: atual.novo, chave: atual.chave } }));
    else setEstado({ texto: MENSAGENS.falha, erro: true });
  }, [calculados, pedir]);

  const arquivar = useCallback((vid: string) => {
    void arquivarVisualizacao(vid, true);
    setEstado({ texto: "Painel arquivado", desfazer: () => { void arquivarVisualizacao(vid, false); setEstado({ texto: "" }); } });
  }, []);

  const exemplos = [
    ...(inicio?.eventos[0] ? [`Como está ${inicio.eventos[0].titulo}?`] : []),
    "Vendas por canal no mês", "Pix e cartão mês a mês", "A que horas compram em cada dia da semana", "Compradores novos e os que voltaram", "Gasto com divulgação por semana", "Novo evento: Hamlet no sábado às 20h, R$ 50 com meia", "Comparecimento por sessão", "Aberturas dos e-mails de divulgação", "Pix parados", "Quem mais compra", "Meia e inteira",
  ];

  return (
    <div className="pb-28">
      <Topo capa={inicio ? inicio.capa ?? null : undefined} nome={inicio?.nome ?? null} exemplos={exemplos} ocupado={perguntando} estado={estado} perguntar={perguntar} avisar={texto => setEstado({ texto, erro: true })}
        acompanhamento={eventoNovo.bloco || acompanhamento && <AcompanhamentoDoPainel key={acompanhamento.pergunta} pergunta={acompanhamento.pergunta} a={acompanhamento.a} perguntar={q => void perguntar(q)} fechar={() => setAcompanhamento(null)} />} />
      {inicio && inicio.conta_situacao !== "aprovada" && (
        <div className="mx-auto mt-6 max-w-[72.5rem] px-[clamp(1rem,4vw,2.5rem)]"><AvisoDaConta lojaId={lojaId} situacao={inicio.conta_situacao} /></div>
      )}
      {inicio && visualizacoes.carregado
        ? ativas.map(i => (
          <SecaoDoPainel key={i.id} vid={i.id} titulo={i.titulo} calculado={calculados[i.id]} eventos={inicio.eventos} ocupado={Boolean(ocupados[i.id])}
            filtrar={(p, e) => void filtrar(i.id, p, e)} editar={(ordem, aviso) => void editar(i.id, ordem, aviso)} arquivar={() => arquivar(i.id)} />
        ))
        : !estado.erro && <PainelCarregando />}
    </div>
  );
}

function AvisoDaConta({ lojaId, situacao }: { lojaId: string; situacao: Exclude<Situacao, "aprovada"> }) {
  const a = AVISOS_DA_CONTA[situacao];
  const chave = `ticketeria-aviso-fechado:${lojaId}:${situacao}`;
  const id = useId();
  // Fechado nesta visita? Lido do navegador (no servidor fica escondido até a página chegar).
  const jaFechado = useSyncExternalStore(semAviso, () => { try { return sessionStorage.getItem(chave) === "1"; } catch { return false; } }, () => true);
  const [visivel, setVisivel] = useState(true);
  const [aberto, setAberto] = useState(false);
  const [saindo, setSaindo] = useState(false);
  if (jaFechado || !visivel) return null;
  const fechar = () => {
    setSaindo(true);
    // Grava só depois da animação: gravar antes esconderia o aviso de uma vez.
    setTimeout(() => {
      setVisivel(false);
      try { sessionStorage.setItem(chave, "1"); } catch { /* sem armazenamento: volta na próxima carga */ }
    }, 240);
  };
  return (
    <div className={`grid transition-[grid-template-rows,opacity,transform] duration-200 ${CURVA} motion-reduce:transition-none ${saindo ? "-translate-y-1 grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100"}`}>
      <div className="overflow-hidden">
        <section role="status" aria-label="Conta de recebimento" className="rounded-2xl bg-[#F7F7F5]">
          <div className="flex items-center gap-1 py-1.5 pl-4 pr-1.5">
            <AlertTriangle size={16} aria-hidden="true" className="flex-none" style={{ color: a.cor }} />
            <button type="button" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto(v => !v)} className="flex min-h-10 min-w-0 flex-1 items-center gap-1.5 rounded-xl px-2 text-left text-[0.875rem] text-[#282525]">
              <span className="truncate">{a.titulo}</span>
              <ChevronDown size={15} aria-hidden="true" className={`flex-none text-black/40 transition-transform duration-200 ${CURVA} ${aberto ? "rotate-180" : ""}`} />
            </button>
            <Link href="/ingressos/recebimentos" prefetch={false} className="flex-none rounded-full bg-white px-3.5 py-2 text-[0.8125rem] text-[#282525] shadow-[0_1px_2px_rgba(13,13,13,.08)] ring-1 ring-black/10 transition hover:bg-[#FAFAF9]">{a.link}</Link>
            <button type="button" aria-label="Fechar aviso" onClick={fechar} className="grid size-9 flex-none place-items-center rounded-full text-black/40 transition hover:bg-black/5 hover:text-[#282525]"><X size={15} aria-hidden="true" /></button>
          </div>
          <div id={id} className={`grid transition-[grid-template-rows,opacity] duration-200 ${CURVA} motion-reduce:transition-none ${aberto ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
            <div className="overflow-hidden">
              <p className="m-0 max-w-[42rem] pb-3.5 pl-[2.75rem] pr-4 text-[0.8125rem] leading-relaxed text-black/60">{a.texto}</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

type ModoDoBotao = "enviar" | "vazio" | "ocupado";

/**
 * O botão de enviar troca de ícone (não só de cor): seta para cima, apagada, com o campo vazio; com texto, a seta de "enter" (↵) no
 * roxo noite; o círculo girando enquanto monta. Os ícones se cruzam com escala e opacidade (transform/opacity, 200ms).
 * O microfone é outro botão, ao lado (BotaoMicrofone).
 */
function BotaoEnviar({ modo, grande, desativado }: { modo: ModoDoBotao; grande?: boolean; desativado?: boolean }) {
  const escuro = modo !== "vazio";
  const tam = grande ? 22 : 20;
  return (
    <button type="submit" disabled={desativado || modo === "ocupado"} aria-label={modo === "ocupado" ? "Montando…" : "Ver painel"} title="Ver painel"
      className={`relative grid flex-none place-items-center rounded-full transition-transform duration-200 ${CURVA} active:scale-95 motion-reduce:transition-none ${grande ? "size-14" : "size-12"} ${escuro ? "scale-100" : "scale-[.86]"}`}>
      <span aria-hidden="true" className={`absolute inset-0 rounded-full bg-[#F0F0EE] transition-opacity duration-200 ${escuro ? "opacity-0" : "opacity-100"}`} />
      <span aria-hidden="true" className={`absolute inset-0 rounded-full ${ROXO_NOITE} transition-[opacity,transform] duration-200 ${CURVA} motion-reduce:transition-none ${escuro ? "scale-100 opacity-100" : "scale-50 opacity-0"}`} />
      <span aria-hidden="true" className="relative grid place-items-center">
        <ArrowUp size={tam} className={`${trocaDeIcone(modo === "vazio")} text-black/35`} />
        <CornerDownLeft size={tam} className={`${trocaDeIcone(modo === "enviar")} text-white`} />
        <span className={`${trocaDeIcone(modo === "ocupado")} grid place-items-center`}><PolvoCarregando tamanho={Math.round(tam * 1.5)} claro enfeite /></span>
      </span>
    </button>
  );
}

const trocaDeIcone = (visivel: boolean) => `[grid-area:1/1] transition-[opacity,transform] duration-200 ${CURVA} motion-reduce:transition-none ${visivel ? "scale-100 opacity-100" : "scale-50 opacity-0"}`;

/** O microfone, ao lado do enviar: fala a pergunta no campo; enquanto ouve vira um quadrado de parar com uma onda em volta. */
function BotaoMicrofone({ ouvindo, comecar, parar }: { ouvindo: boolean; comecar: () => void; parar: () => void }) {
  const rotulo = ouvindo ? "Parar de ouvir" : "Falar a pergunta";
  return (
    <button type="button" onClick={ouvindo ? parar : comecar} aria-label={rotulo} title={rotulo} aria-pressed={ouvindo}
      className={`relative grid size-10 flex-none place-items-center rounded-full transition-colors ${ouvindo ? "bg-[#7259B5]/10 text-[#7259B5]" : "text-black/45 hover:bg-black/5 hover:text-[#282525]"}`}>
      {ouvindo && <span aria-hidden="true" className="absolute inset-0 animate-ping rounded-full bg-[#7259B5]/20 motion-reduce:hidden" />}
      <span aria-hidden="true" className="relative grid place-items-center">
        <Mic size={17} className={trocaDeIcone(!ouvindo)} />
        <Square size={12} fill="currentColor" className={`${trocaDeIcone(ouvindo)} rounded-[2px]`} />
      </span>
    </button>
  );
}

/** O alto da página: a saudação e o campo arredondado, com exemplos que se revezam. Ao rolar, o campo flutuante aparece embaixo. */
function Topo({ capa, nome, exemplos, ocupado, estado, perguntar, avisar, acompanhamento }: { capa?: { imagem: string } | null; nome: string | null; exemplos: string[]; ocupado: boolean; estado: Estado; perguntar: (q: string) => Promise<boolean>; avisar: (texto: string) => void; acompanhamento?: React.ReactNode }) {
  const [texto, setTexto] = useState("");
  const [texto2, setTexto2] = useState("");
  // Um microfone para cada campo: o do alto e o flutuante.
  const ditado = useDitado(setTexto, avisar);
  const ditado2 = useDitado(setTexto2, avisar);
  const [i, setI] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [doca, setDoca] = useState(false);
  // A barra de baixo só aparece quando o bloco inteiro da foto com o chat sai da tela (Luan, 18/12/2026).
  const camadaDoChat = useRef<HTMLElement>(null);
  // A saudação depende da hora de quem vê: no servidor sai "Olá".
  const ola = useSyncExternalStore(semAviso, saudacao, () => "Olá");
  const subtitulo = useFraseDoDia();
  const alto = useFotoDoAlto(capa);
  useEffect(() => {
    if (pausado || texto) return;
    const t = setInterval(() => setI(n => (n + 1) % exemplos.length), 3800);
    return () => clearInterval(t);
  }, [pausado, texto, exemplos.length]);
  useEffect(() => {
    const alvo = camadaDoChat.current;
    if (!alvo || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver(([e]) => setDoca(!e.isIntersecting), { threshold: 0 });
    o.observe(alvo);
    return () => o.disconnect();
  }, []);

  const exemplo = exemplos[i % exemplos.length] ?? "";
  const modo = (valor: string, meu: boolean): ModoDoBotao => (ocupado && meu ? "ocupado" : valor.trim() ? "enviar" : "vazio");
  const enviar = async (e: FormEvent, valor: string, limpar: () => void) => {
    e.preventDefault();
    if (await perguntar(valor.trim() || exemplo)) limpar();
  };

  return (
    <>
      {/* A primeira dobra (Luan, 18/12/2026): o box ocupa a tela visível inteira (menos a margem; no celular, menos a barra do menu) e a saudação
          e o chat ficam no centro vertical dela. O resto do Início só aparece ao rolar. */}
      <section ref={camadaDoChat} className="mx-[clamp(.375rem,1.2vw,.875rem)] my-[clamp(.375rem,1.2vw,.875rem)] flex min-h-[calc(100dvh_-_3.5rem_-_2_*_clamp(.375rem,1.2vw,.875rem))] flex-col justify-center rounded-[clamp(1.5rem,3vw,2.5rem)] py-[clamp(2rem,5vh,3.5rem)] md:min-h-[calc(100dvh_-_2_*_clamp(.375rem,1.2vw,.875rem))] relative isolate overflow-hidden px-[clamp(1rem,4vw,2.5rem)] text-center" style={{ backgroundColor: CINZA_DO_ALTO }}>
        <div aria-hidden="true" className={`absolute inset-0 -z-10 bg-cover bg-[center_32%] transition-opacity duration-500 motion-reduce:transition-none ${alto.pronta ? "opacity-100" : "opacity-0"}`}
          style={alto.pronta ? { backgroundColor: alto.foto ? undefined : "#4A4A48", backgroundImage: alto.foto ? `${SOMBRA_DO_ALTO},url(${JSON.stringify(alto.foto)})` : SOMBRA_DO_ALTO } : undefined} />
        <div inert={!alto.pronta} className={`transition-opacity duration-500 motion-reduce:transition-none ${alto.pronta ? "opacity-100" : "opacity-0"}`}>
        <h1 className="m-0 text-balance text-[clamp(2.5rem,6.4vw,4.75rem)] font-medium leading-none tracking-[-.04em] text-white [text-shadow:0_2px_28px_rgba(20,10,45,.35)]">{nome ? `${ola}, ${nome}` : ola}</h1>
        <p className={`mx-auto mb-0 mt-[clamp(.75rem,1.6vw,1.125rem)] min-h-[1.5em] max-w-[40rem] text-balance text-[clamp(1rem,1.7vw,1.25rem)] text-white/85 [text-shadow:0_1px_16px_rgba(20,10,45,.45)] transition-opacity duration-300 ${subtitulo ? "opacity-100" : "opacity-0"}`}>{subtitulo}</p>
        <div className="pt-[clamp(2.5rem,7vh,4.5rem)]">
        <form onSubmit={e => void enviar(e, texto, () => setTexto(""))}
          className="mx-auto w-full max-w-[52rem] rounded-[2.25rem] bg-white py-6 pl-8 pr-4 text-left shadow-[0_2px_6px_rgba(20,10,45,.12),0_24px_60px_-12px_rgba(20,10,45,.45)] ring-1 ring-black/5 transition-shadow duration-200 focus-within:ring-2 focus-within:ring-white/70 max-sm:pl-5">
          <div className="relative">
            <label htmlFor="pergunta" className="sr-only">O que você quer ver?</label>
            <input id="pergunta" value={texto} onChange={e => setTexto(e.target.value)} autoComplete="off" maxLength={300} className={`min-h-12 w-full border-0 bg-transparent p-0 text-[1.3125rem] outline-none max-sm:text-[1.125rem] ${TINTA}`} />
            {!texto && (
              <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-nowrap text-[1.3125rem] text-black/40 max-sm:text-[1.125rem]">
                <span key={ditado.ouvindo ? "ouvindo" : exemplo} className="painel-entra truncate">{ditado.ouvindo ? "Ouvindo…" : `Experimente “${exemplo}”`}</span>
              </span>
            )}
          </div>
          <div className="mt-4 flex items-center justify-end gap-1.5">
            <button type="button" onClick={() => setPausado(p => !p)} aria-label={pausado ? "Voltar a trocar os exemplos" : "Parar de trocar os exemplos"} className="grid size-10 place-items-center rounded-full text-black/40 transition hover:bg-black/5 hover:text-[#282525]">
              {pausado ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
            </button>
            {ditado.suportado && <BotaoMicrofone ouvindo={ditado.ouvindo} comecar={ditado.comecar} parar={ditado.parar} />}
            <BotaoEnviar grande modo={modo(texto, !doca)} />
          </div>
        </form>
        {acompanhamento && !doca
          ? <div className="mt-3">{acompanhamento}</div>
          : <p role="status" aria-live="polite" className={`mx-auto mb-0 mt-4 min-h-[1.375rem] max-w-[52rem] text-[0.9375rem] ${estado.erro ? "text-[#FFD2D2]" : "text-white/85"}`}>{doca ? "" : estado.texto}{!doca && estado.desfazer && <button type="button" onClick={estado.desfazer} className="ml-2 font-medium text-white underline-offset-4 hover:underline">Desfazer</button>}</p>}
        </div>
        </div>
      </section>

      <div inert={!doca} className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 max-sm:bottom-[max(4.75rem,env(safe-area-inset-bottom))] z-30 w-[min(42.5rem,calc(100%-1.5rem))] -translate-x-1/2 transition duration-200 ${CURVA} motion-reduce:transition-none ${doca ? "opacity-100" : "pointer-events-none translate-y-6 opacity-0"}`}>
        {doca && acompanhamento && <div className="mb-2">{acompanhamento}</div>}
        {doca && estado.texto && <p role="status" aria-live="polite" className="painel-entra mx-auto mb-2 w-fit max-w-full rounded-full border border-black/10 bg-white px-4 py-2 text-[0.875rem] text-[#282525] shadow-[0_8px_24px_-8px_rgba(13,13,13,.25)]">{estado.texto}{estado.desfazer && <button type="button" onClick={estado.desfazer} className="ml-3 font-medium text-[#7259B5] underline-offset-4 hover:underline">Desfazer</button>}</p>}
        <form onSubmit={e => void enviar(e, texto2, () => setTexto2(""))} className="flex items-center gap-2 rounded-full bg-white py-2 pl-6 pr-2 shadow-[0_2px_6px_rgba(13,13,13,.08),0_16px_44px_-10px_rgba(20,10,45,.35)] ring-1 ring-black/10 focus-within:ring-[#282525]/40">
          <label htmlFor="pergunta-flutuante" className="sr-only">O que você quer ver?</label>
          <input id="pergunta-flutuante" value={texto2} onChange={e => setTexto2(e.target.value)} placeholder={ditado2.ouvindo ? "Ouvindo…" : "O que você quer ver?"} autoComplete="off" maxLength={300} className={`min-h-11 flex-1 border-0 bg-transparent p-0 text-[1.125rem] outline-none placeholder:text-black/40 max-sm:text-[1rem] ${TINTA}`} />
          {ditado2.suportado && <BotaoMicrofone ouvindo={ditado2.ouvindo} comecar={ditado2.comecar} parar={ditado2.parar} />}
          <BotaoEnviar modo={modo(texto2, doca)} desativado={!texto2.trim()} />
        </form>
      </div>
    </>
  );
}

function PainelCarregando() {
  return <div className="mx-auto grid max-w-[72.5rem] place-items-center px-[clamp(1rem,4vw,2.5rem)] py-[clamp(3rem,8vw,5rem)]"><PolvoCarregando tamanho={84} rotulo="Carregando o painel" /></div>;
}

/** Uma visualização na lista do Início: o título (com o arquivar ao lado), os filtros e os blocos. Antes do cálculo, o título e o polvo. */
function SecaoDoPainel({ vid, titulo, calculado, eventos, ocupado, filtrar, editar, arquivar }: { vid: string; titulo: string; calculado: Calculado | undefined; eventos: { id: string; titulo: string }[]; ocupado: boolean; filtrar: (p: Periodo, e: string | null) => void; editar: (ordem: number[], aviso?: string) => void; arquivar: () => void }) {
  const aberto = carregado(calculado) ? calculado : null;
  const painel = aberto?.painel;
  const nome = painel?.titulo ?? titulo;
  return (
    <section id={idDoPainel(vid)} data-visualizacao={vid} aria-label={nome} aria-busy={ocupado || !calculado} className="mx-auto max-w-[72.5rem] scroll-mt-6 px-[clamp(1rem,4vw,2.5rem)] pt-[clamp(2.5rem,6vw,4.5rem)]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className={`m-0 min-w-0 break-words text-balance text-[clamp(1.875rem,4vw,2.875rem)] font-medium leading-[1.02] tracking-[-.035em] ${TINTA}`}>{nome}</h2>
          {/* Arquivar ao lado do título: cinza bem claro, escuro ao passar o mouse (pedido do dono, 18/12/2026). */}
          <button type="button" onClick={arquivar} aria-label={`Arquivar ${nome}`} title="Arquivar"
            className="grid size-9 flex-none place-items-center rounded-lg text-black/20 transition-colors duration-200 hover:bg-black/[.04] hover:text-[#282525] focus-visible:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#282525]/40">
            <Archive size={18} aria-hidden="true" />
          </button>
          {aberto?.novo && <span className="rounded-full border border-black/10 px-2.5 py-0.5 text-[0.75rem] text-black/55">Novo</span>}
        </div>
        {painel && (
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Período" className="flex flex-wrap gap-0.5 rounded-full bg-[#F3F3F1] p-1">
              {(Object.keys(PERIODOS) as Periodo[]).map(p => (
                <button key={p} type="button" aria-pressed={painel.periodo === p} onClick={() => filtrar(p, painel.evento?.id ?? null)}
                  className={`min-h-9 rounded-full px-3.5 text-[0.8125rem] transition duration-200 ${painel.periodo === p ? `bg-white shadow-[0_1px_3px_rgba(13,13,13,.12)] ${TINTA}` : "text-black/50 hover:text-[#282525]"}`}>{PERIODOS[p]}</button>
              ))}
            </div>
            {eventos.length > 1 && (
              <CustomDropdown value={painel.evento?.id ?? "todos"} onChange={v => filtrar(painel.periodo, v === "todos" ? null : v)} emphasized={false}
                options={[{ value: "todos", label: "Todos os eventos" }, ...eventos.map(e => ({ value: e.id, label: e.titulo }))]}
                className="w-[15rem] max-w-full [&>button]:min-h-11 [&>button]:w-full [&>button]:rounded-full [&>button]:border-transparent [&>button]:bg-[#F3F3F1] [&>button]:px-4 [&>button]:text-[0.8125rem] [&>button]:hover:border-black/10" />
            )}
          </div>
        )}
      </div>
      {aberto ? <Painel aberto={aberto} editar={editar} ocupado={ocupado} />
        : calculado?.falhou ? <p className={`m-0 px-6 py-8 text-[0.9375rem] text-black/50 ${SUPERFICIE}`}>Não foi possível carregar este painel</p>
          : <div className={`grid min-h-[16rem] place-items-center ${SUPERFICIE}`}><PolvoCarregando tamanho={64} rotulo="Carregando o painel" /></div>}
    </section>
  );
}

function Painel({ aberto, editar, ocupado }: { aberto: Aberto; editar: (ordem: number[], aviso?: string) => void; ocupado: boolean }) {
  const { painel } = aberto;
  // O número montado (bloco do Lego com visual "número") entra na mesma faixa dos números.
  const ehNumero = (b: BlocoCalculado) => b.tipo === "numero" || (b.tipo === "grafico" && b.visual === "numero" && !b.conectar?.length);
  const comoNumero = (b: BlocoCalculado): Extract<BlocoCalculado, { tipo: "numero" }> =>
    b.tipo === "grafico" ? { tipo: "numero", rotulo: [b.rotulo, ...b.filtros].join(" · "), formato: b.formato, valor: b.total, anterior: b.anterior, sobre: b.sobre } : b as Extract<BlocoCalculado, { tipo: "numero" }>;
  // Cada bloco leva o índice dele na receita: arrastar e tirar mexem na receita por esse índice.
  const itens = painel.blocos.map((b, i) => ({ b, i, id: `bloco-${i}` }));
  const numeros = itens.filter(x => ehNumero(x.b));
  const outros = itens.filter(x => !ehNumero(x.b));
  const podeTirar = itens.length > 1;
  // O id fixo das duas áreas de arrastar: sem ele, o servidor e o navegador numeram diferente e a página acusa diferença ao abrir.
  const idDosNumeros = useId();
  const idDaGrade = useId();
  const sensores = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  // Os números trocam de lugar entre si, na faixa; os outros blocos, entre si, na grade. A receita guarda os números primeiro.
  const soltar = (dosNumeros: boolean) => ({ active, over }: DragEndEvent) => {
    const grupo = dosNumeros ? numeros : outros;
    const de = grupo.findIndex(x => x.id === active.id);
    const para = grupo.findIndex(x => x.id === over?.id);
    if (de < 0 || para < 0 || de === para) return;
    const movido = arrayMove(grupo, de, para);
    editar([...(dosNumeros ? movido : numeros), ...(dosNumeros ? outros : movido)].map(x => x.i));
  };
  const tirar = (i: number, rotulo: string) => editar(itens.filter(x => x.i !== i).map(x => x.i), `${rotulo || "Bloco"} saiu do painel`);
  const rotuloDe = (b: BlocoCalculado) => (b.tipo === "sessoes" ? "Próximas sessões" : b.rotulo);
  const chave = `${painel.titulo}|${painel.periodo}|${painel.evento?.id ?? ""}`;
  return (
    <>
      <div key={chave} className={`painel-entra grid grid-cols-1 gap-4 transition-opacity duration-200 md:grid-cols-2 ${ocupado ? "opacity-55" : ""}`}>
        {numeros.length > 0 && (
          <DndContext id={idDosNumeros} sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar(true)}>
            <SortableContext items={numeros.map(x => x.id)} strategy={rectSortingStrategy}>
              <div className={`col-span-full grid grid-cols-[repeat(auto-fit,minmax(12.5rem,1fr))] gap-x-6 gap-y-5 px-6 py-6 ${SUPERFICIE}`}>
                {numeros.map(x => (
                  <Arrastavel key={x.id} id={x.id} rotulo={rotuloDe(x.b)} tirar={podeTirar ? () => tirar(x.i, rotuloDe(x.b)) : undefined} className="min-w-0 rounded-xl" canto="-right-3 -top-3">
                    <Numero b={comoNumero(x.b)} />
                  </Arrastavel>
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
        <DndContext id={idDaGrade} sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar(false)}>
          <SortableContext items={outros.map(x => x.id)} strategy={rectSortingStrategy}>
            {outros.map(x => (
              <Arrastavel key={x.id} id={x.id} rotulo={rotuloDe(x.b)} tirar={podeTirar ? () => tirar(x.i, rotuloDe(x.b)) : undefined} className={`min-w-0 rounded-3xl ${blocoLargo(x.b) ? "col-span-full" : ""}`} canto="right-4 top-4">
                <Bloco b={x.b} />
              </Arrastavel>
            ))}
          </SortableContext>
        </DndContext>
      </div>
    </>
  );
}

function Numero({ b }: { b: Extract<BlocoCalculado, { tipo: "numero" }> }) {
  const delta = b.anterior !== null && b.anterior > 0 ? Math.round(((b.valor - b.anterior) / b.anterior) * 100) : null;
  const Seta = delta !== null && delta < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <div className="@container min-w-0">
      <div title={formatar(b.valor, b.formato)} className={`overflow-hidden text-ellipsis whitespace-nowrap text-[clamp(1.5rem,13cqi,2.625rem)] font-semibold leading-none tracking-[-.035em] tabular-nums ${b.valor ? TINTA : "text-black/30"}`}>{formatarGrande(b.valor, b.formato)}</div>
      <div className={`mt-2.5 ${ROTULO}`}>{b.rotulo}</div>
      {delta !== null && b.sobre && (
        <div className="mt-1.5 flex items-center gap-1 text-[0.75rem] text-black/50">
          <Seta size={12} aria-hidden="true" className="text-black/40" />
          <span className="min-w-0"><span className="tabular-nums">{variacao(delta)}</span> sobre {b.sobre}</span>
        </div>
      )}
    </div>
  );
}

/**
 * Um bloco que se arrasta (pela alça) e se tira (pelo ×). As duas aparecem ao passar o mouse ou ao chegar pelo teclado; no toque, ficam à mostra.
 * O teclado também arrasta: espaço pega, as setas levam, espaço solta.
 */
function Arrastavel({ id, rotulo, tirar, className, canto, children }: { id: string; rotulo: string; tirar?: () => void; className: string; canto: string; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const botao = "grid size-8 place-items-center rounded-full text-black/40 transition hover:bg-black/5 hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5]";
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`group relative ${className} ${isDragging ? "z-20 shadow-[0_18px_40px_-16px_rgba(20,10,45,.35)]" : ""}`}>
      {children}
      <div className={`absolute ${canto} z-10 flex items-center rounded-full bg-white/90 opacity-0 shadow-[0_1px_3px_rgba(13,13,13,.1)] backdrop-blur transition-opacity duration-150 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 [@media(hover:none)]:opacity-100 ${isDragging ? "opacity-100" : ""}`}>
        <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Arrastar ${rotulo}`} className={`${botao} cursor-grab touch-none active:cursor-grabbing`}><GripVertical size={15} aria-hidden="true" /></button>
        {tirar && <button type="button" onClick={tirar} aria-label={`Tirar ${rotulo} do painel`} className={botao}><X size={15} aria-hidden="true" /></button>}
      </div>
    </div>
  );
}

const blocoLargo = (b: BlocoCalculado) => b.tipo === "pedidos" || b.tipo === "linha" || b.tipo === "sessoes" || (b.tipo === "grafico" && graficoLargo(b));

function Bloco({ b }: { b: BlocoCalculado }) {
  const rotulo = b.tipo === "sessoes" ? "Próximas sessões" : b.tipo === "numero" ? "" : b.rotulo;
  return (
    <section aria-label={rotulo} className={`h-full min-w-0 p-6 ${SUPERFICIE}`}>
      <div className="mb-5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 pr-20">
        <h3 className={`m-0 text-[0.9375rem] font-medium tracking-[-.01em] ${TINTA}`}>{rotulo}</h3>
        {b.tipo === "grafico" && b.filtros.map(f => <span key={f} className="rounded-full bg-white px-2.5 py-0.5 text-[0.75rem] text-black/55">{f}</span>)}
      </div>
      {b.tipo === "grafico" && <GraficoDoPainel g={b} />}
      {b.tipo === "barras" && <Barras b={b} />}
      {b.tipo === "linha" && <Linha b={b} />}
      {b.tipo === "sessoes" && <Sessoes b={b} />}
      {b.tipo === "pedidos" && <Compras b={b} />}
    </section>
  );
}

const Vazio = ({ texto = "Nada neste período." }: { texto?: string }) => <p className="m-0 py-6 text-center text-[0.8125rem] text-black/45">{texto}</p>;

function Barras({ b }: { b: Extract<BlocoCalculado, { tipo: "barras" }> }) {
  if (b.itens.length === 0) return <Vazio />;
  const maior = Math.max(...b.itens.map(i => i.valor), 1);
  const total = b.itens.reduce((s, i) => s + i.valor, 0);
  return (
    <ul className="m-0 grid list-none gap-3 p-0">
      {b.itens.map((i, n) => (
        <li key={i.rotulo} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-3 text-[0.8125rem] max-sm:grid-cols-[minmax(0,7rem)_minmax(0,1fr)_auto]">
          <span title={i.rotulo} className={`truncate ${TINTA}`}>{i.rotulo}</span>
          <span className="h-2.5 overflow-hidden rounded-full bg-black/[.06]">
            <span className="barra-cresce block h-full rounded-full" style={{ width: `${Math.max(1.5, (i.valor / maior) * 100)}%`, background: ROXO, animationDelay: `${n * 40}ms` }} />
          </span>
          <span className={`min-w-[4.5rem] whitespace-nowrap text-right tabular-nums ${TINTA}`} title={`${formatar(i.valor, b.formato)}${total ? ` · ${Math.round((i.valor / total) * 100)}% do total` : ""}`}>{formatarCurto(i.valor, b.formato)}</span>
        </li>
      ))}
    </ul>
  );
}

function Linha({ b }: { b: Extract<BlocoCalculado, { tipo: "linha" }> }) {
  if (b.rotulos.length === 0 || (Math.max(0, ...b.valores) === 0 && Math.max(0, ...(b.anteriores ?? [])) === 0)) return <Vazio />;
  const n = b.rotulos.length;
  const teto = tetoDoEixo(Math.max(0, ...b.valores, ...(b.anteriores ?? [])));
  const x = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const y = (v: number) => 100 - (v / teto) * 100;
  const caminho = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join(" ");
  const linha = caminho(b.valores);
  const ultimo = b.valores.length - 1;
  const area = `${linha} L${x(ultimo).toFixed(2)},100 L0,100 Z`;
  return (
    <figure className="m-0">
      <div className="relative h-52">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${b.rotulo}: ${formatar(b.valores[ultimo] ?? 0, b.formato)} no último ponto`} className="absolute inset-y-0 left-0 h-full w-[calc(100%-4.5rem)] overflow-visible">
          {[0, 50, 100].map(g => <line key={g} x1="0" x2="100" y1={g} y2={g} stroke="rgba(13,13,13,.08)" vectorEffect="non-scaling-stroke" />)}
          <path d={area} fill={ROXO} fillOpacity="0.1" />
          {b.anteriores && <path d={caminho(b.anteriores)} fill="none" stroke="rgba(13,13,13,.35)" strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
          <path d={linha} fill="none" stroke={ROXO} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span aria-hidden="true" className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(13,13,13,.1)]" style={{ left: `calc((100% - 4.5rem) * ${x(ultimo) / 100})`, top: `${y(b.valores[ultimo] ?? 0)}%`, background: ROXO }} />
        {[1, 0.5, 0].map(m => <span key={m} aria-hidden="true" className="absolute right-0 w-16 -translate-y-1/2 text-right text-[0.6875rem] tabular-nums text-black/40" style={{ top: `${100 - m * 100}%` }}>{formatarCurto(Math.round(teto * m), b.formato)}</span>)}
      </div>
      <figcaption className="mr-[4.5rem] mt-3 flex items-center justify-between gap-3 text-[0.6875rem] text-black/45">
        <span>{b.rotulos[0]}</span>
        {b.anteriores && (
          <span className="flex gap-4">
            <span className="flex items-center gap-1.5"><i className="inline-block w-4 border-t-2" style={{ borderColor: ROXO }} />Hoje</span>
            <span className="flex items-center gap-1.5"><i className="inline-block w-4 border-t-[1.5px] border-dashed border-black/35" />Ontem</span>
          </span>
        )}
        <span>{b.rotulos[n - 1]}</span>
      </figcaption>
    </figure>
  );
}

const FUSO = "America/Sao_Paulo";
const diaDaSessao = (iso: string) => {
  const d = new Date(iso);
  const dia = (t: Date) => t.toLocaleDateString("pt-BR", { timeZone: FUSO });
  const hoje = new Date();
  const amanha = new Date(hoje.getTime() + 86_400_000);
  const nome = dia(d) === dia(hoje) ? "Hoje" : dia(d) === dia(amanha) ? "Amanhã" : d.toLocaleDateString("pt-BR", { weekday: "short", timeZone: FUSO }).replace(".", "");
  return { nome, data: d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: FUSO }).replace(".", ""), hora: d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: FUSO }) };
};

function Sessoes({ b }: { b: Extract<BlocoCalculado, { tipo: "sessoes" }> }) {
  if (b.itens.length === 0) return <Vazio texto="Nenhuma sessão marcada." />;
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {b.itens.map(s => {
        const ocupacao = s.lugares ? Math.min(1, s.vendidos / s.lugares) : 0;
        const d = diaDaSessao(s.inicio);
        return (
          <li key={s.id} className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-4 rounded-2xl bg-white px-4 py-3 max-sm:grid-cols-[4.5rem_minmax(0,1fr)]">
            <span className="leading-tight">
              <span className={`block text-[0.8125rem] font-medium capitalize ${TINTA}`}>{d.nome}</span>
              <span className="block text-[0.75rem] text-black/45">{d.data} · {d.hora}</span>
            </span>
            <span className="min-w-0">
              <span className={`block truncate text-[0.875rem] ${TINTA}`}>{s.evento}</span>
              {s.lugares > 0 && <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-black/[.06]"><span className="barra-cresce block h-full rounded-full" style={{ width: `${Math.max(ocupacao ? 1.5 : 0, ocupacao * 100)}%`, background: ROXO }} /></span>}
            </span>
            <span className="text-right leading-tight max-sm:col-start-2 max-sm:text-left">
              <span className={`block text-[0.9375rem] font-semibold tabular-nums ${s.vendidos ? TINTA : "text-black/30"}`}>{s.lugares ? `${Math.round(ocupacao * 100)}%` : s.vendidos.toLocaleString("pt-BR")}</span>
              <span className="block text-[0.6875rem] text-black/45">{s.lugares ? `${s.vendidos.toLocaleString("pt-BR")} de ${s.lugares.toLocaleString("pt-BR")}` : "ingressos"}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const SITUACAO: Record<string, { texto: string; Icone: typeof Check }> = {
  pago: { texto: "Paga", Icone: Check }, aguardando_pagamento: { texto: "Aguardando", Icone: Clock }, cancelado: { texto: "Cancelada", Icone: X },
};

function Compras({ b }: { b: Extract<BlocoCalculado, { tipo: "pedidos" }> }) {
  if (b.itens.length === 0) return <Vazio />;
  const th = `pb-2.5 pr-3 font-medium ${ROTULO}`;
  const td = "border-t border-black/[.06] py-3 pr-3 max-sm:block max-sm:border-0 max-sm:py-0.5";
  return (
    <table className="w-full border-collapse text-[0.8125rem]">
      <thead className="max-sm:hidden"><tr className="text-left"><th className={th}>Código</th><th className={th}>Comprador</th><th className={th}>Evento</th><th className={th}>Situação</th><th className={`${th} text-right`}>Valor</th></tr></thead>
      <tbody>
        {b.itens.map(p => {
          const s = SITUACAO[p.situacao] ?? { texto: p.situacao, Icone: Clock };
          return (
            <tr key={p.codigo} className={`${TINTA} max-sm:block max-sm:border-t max-sm:border-black/[.06] max-sm:py-2.5`}>
              <td className={`${td} font-mono text-[0.75rem] text-black/55`}>{p.codigo}</td>
              <td className={`${td} max-w-[14rem] truncate`}>{p.nome}</td>
              <td className={`${td} max-w-[14rem] truncate text-black/60`}>{p.evento}</td>
              <td className={td}><span className="inline-flex items-center gap-1.5 text-black/60"><s.Icone size={12} aria-hidden="true" className="text-black/40" />{s.texto}</span></td>
              <td className={`${td} text-right tabular-nums max-sm:text-left`}>{formatarMoeda(p.valor)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { AlertTriangle, ArrowDownRight, ArrowUp, ArrowUpRight, Check, ChevronDown, Clock, CornerDownLeft, GripVertical, Mic, Pause, Play, Square, X } from "lucide-react";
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
import { arquivarVisualizacao, atualizarVisualizacao, estaArquivada, guardarVisualizacao, idDoSeu, irAoPainel, lembrado as lembradoDe, lembrar, useVisualizacoes } from "@/lib/ticketeria/visualizacoes";

// O Início da Ticketeria: um campo arredondado no alto ("o que você quer ver?") e, embaixo, o painel aberto e o catálogo.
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

export function PaineisView({ lojaId, orgId }: { lojaId: string; orgId: string }) {
  const [inicio, setInicio] = useState<Inicio | null>(null);
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [estado, setEstado] = useState<Estado>({ texto: "" });
  const [ocupado, setOcupado] = useState(false);
  const [perguntando, setPerguntando] = useState(false);
  // O acompanhamento em cima/embaixo do campo quando o pedido esbarra num dado que falta (conectar, pedir à equipe, sugestões).
  const [acompanhamento, setAcompanhamento] = useState<{ pergunta: string; a: Acompanhamento } | null>(null);
  const visualizacoes = useVisualizacoes(orgId);
  // O mesmo chat que lê (painéis) também cria: a frase que pede um evento abre o rascunho dele, para conferir e criar.
  const nomeDaOrganizacao = useOrganizationName();
  const eventoNovo = useRascunhoDoEvento({ organizationId: orgId, nomeDaOrganizacao, lojaId });
  const titulo = useRef<HTMLHeadingElement>(null);
  const router = useRouter();
  const v = useSearchParams().get("v");
  // A visualização aberta, para o endereço (?v=…) que esta tela mesma escreve não abrir o painel de novo.
  const aberta = useRef<string | null>(null);
  const url = `/api/ticketeria/lojas/${lojaId}/paineis`;

  // O aviso some sozinho depois de alguns segundos ("Montando…" fica até a resposta chegar).
  useEffect(() => {
    if (!estado.texto || estado.texto === "Montando…") return;
    const t = setTimeout(() => setEstado({ texto: "" }), 5000);
    return () => clearTimeout(t);
  }, [estado]);

  const pedir = useCallback(async (corpo: Pedido, focar = true): Promise<Aberto | { erro: string } | { falta: Acompanhamento } | null> => {
    setOcupado(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
      const j = (await r.json()) as Partial<Aberto> & { erro?: string; fora?: boolean; error?: string; falta?: Acompanhamento; ajuste?: boolean };
      if (j.falta) return { falta: j.falta };
      if (j.painel && j.receita) {
        // "Novo" só quando a pergunta acabou de criar a visualização; reaberta pelo menu, não.
        const novo: Aberto = { painel: j.painel, receita: j.receita, id: j.id, novo: corpo.pergunta !== undefined && j.novo && !j.ajuste, ajuste: j.ajuste === true };
        setAberto(novo);
        if (focar) requestAnimationFrame(() => { titulo.current?.focus({ preventScroll: true }); irAoPainel(); });
        return novo;
      }
      return { erro: j.fora ? "fora" : j.erro ?? "falha" };
    } catch { return { erro: "falha" }; } finally { setOcupado(false); }
  }, [url]);

  /** Marca no endereço a visualização aberta (o menu lateral acende a dela) sem abrir de novo. */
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

  // Abre a visualização do endereço (clique no menu lateral); sem nenhuma, a de hoje quando o dia já vende, senão a de vendas.
  // Só reage quando o endereço muda (ou quando a lista guardada chega e a visualização pedida ainda não tinha sido achada).
  const tratado = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!inicio || v === tratado.current) return;
    tratado.current = v;
    if (v && v === aberta.current) return;
    // O pedido sai fora do efeito (queueMicrotask): ele mexe no estado da tela, e o efeito só decide o que abrir.
    if (!v) { const id = inicio.pagas_hoje >= 5 ? "hoje" : "vendas"; marcar(id); queueMicrotask(() => void pedir({ id }, false)); return; }
    if (!v.startsWith("seu:")) { aberta.current = v; queueMicrotask(() => void pedir({ id: v })); return; }
    const seu = visualizacoes.criadas.find(c => idDoSeu(c.id) === v);
    if (!seu) { if (!visualizacoes.carregado) tratado.current = undefined; return; }
    aberta.current = v;
    queueMicrotask(() => void pedir({ receita: seu.receita }));
  }, [inicio, v, visualizacoes.criadas, visualizacoes.carregado, marcar, pedir]);

  const perguntar = useCallback(async (texto: string) => {
    const q = texto.trim();
    if (!q || ocupado) return false;
    setAcompanhamento(null);
    if (eventoNovo.tratar(q)) { setEstado({ texto: "" }); return true; }
    setEstado({ texto: "Montando…" });
    setPerguntando(true);
    const chave = normalizar(q);
    const lembrado = lembradoDe(orgId, chave);
    const resultado = await (lembrado ? pedir({ id: lembrado.id, receita: lembrado.receita, periodo: lembrado.periodo, evento: lembrado.evento ?? null }) : pedir({ pergunta: q, aberto: aberto?.receita })).finally(() => setPerguntando(false));
    if (resultado && "falta" in resultado) { setEstado({ texto: "" }); setAcompanhamento({ pergunta: q, a: resultado.falta }); return true; }
    if (!resultado || "erro" in resultado) { setEstado({ texto: MENSAGENS[resultado?.erro ?? "falha"] ?? MENSAGENS.falha, erro: true }); return false; }
    setEstado({ texto: "" });
    // Ajuste do painel aberto ("tira o gráfico de cupom"): muda a visualização que já está aberta, se for das criadas, e não se lembra
    // da pergunta (ela só faz sentido com aquele painel). Ajuste de um pronto vira uma criada, como qualquer pergunta.
    if (resultado.ajuste && aberta.current?.startsWith("seu:")) {
      if (!(await atualizarVisualizacao(aberta.current, resultado.receita))) setEstado({ texto: MENSAGENS.nao_guardou, erro: true });
      return true;
    }
    // Toda pergunta vira uma visualização nova, que o banco guarda e que entra no alto da lista do menu, com o nome da pergunta
    // quando ela caiu num painel pronto ("Vendas da semana" é o pronto de vendas em 7 dias). A mesma receita não se repete;
    // se estava arquivada, volta. Exceção: a pergunta que dá exatamente um pronto, sem mudar período nem evento, só abre o pronto.
    if (!lembrado && !resultado.ajuste) lembrar(orgId, chave, resultado.id ? { id: resultado.id, periodo: resultado.painel.periodo, evento: resultado.painel.evento?.id ?? null } : { receita: resultado.receita });
    const pronto = resultado.id ? painelPronto(resultado.id) : null;
    const igualAoPronto = pronto && resultado.painel.periodo === pronto.receita.periodo && !resultado.painel.evento;
    let id: string | null;
    if (pronto && igualAoPronto) {
      id = pronto.id;
      if (estaArquivada(visualizacoes, id)) void arquivarVisualizacao(id, false);
    } else {
      const titulo = pronto ? (q.charAt(0).toUpperCase() + q.slice(1)).replace(/[?.!]+$/, "").slice(0, 60) : resultado.receita.titulo;
      const receita: Receita = pronto ? { ...pronto.receita, titulo, periodo: resultado.painel.periodo, evento: resultado.painel.evento?.id ?? null } : resultado.receita;
      id = await guardarVisualizacao(receita);
      // A tela passa a mostrar a visualização criada (o nome da pergunta e os filtros dela), marcada como nova.
      if (id) setAberto(atual => (atual ? { ...atual, id: undefined, receita, novo: true, painel: { ...atual.painel, titulo: receita.titulo } } : atual));
    }
    if (id) marcar(id);
    return true;
  }, [aberto, eventoNovo, marcar, ocupado, orgId, pedir, visualizacoes]);

  /** Guarda a receita mudada: na visualização criada que está aberta, ou numa nova (quando o que estava aberto era um pronto). */
  const guardarEdicao = useCallback(async (receita: Receita) => {
    const atual = aberta.current;
    const ok = atual?.startsWith("seu:") ? await atualizarVisualizacao(atual, receita) : await guardarVisualizacao(receita).then(id => { if (id) marcar(id); return !!id; });
    if (!ok) setEstado({ texto: MENSAGENS.nao_guardou, erro: true });
  }, [marcar]);

  /** Arrastar ou tirar um bloco: a tela muda na hora (sem recalcular) e a visualização guarda a nova ordem. Tirar pode ser desfeito. */
  const editar = useCallback((ordem: number[], aviso?: string) => {
    if (!aberto) return;
    const mudada = reordenarBlocos(aberto.receita, ordem);
    if (!mudada) return;
    // A receita leva o período e o evento que estão na tela (o pronto aberto com outro período guarda o que a pessoa vê).
    const receita: Receita = { ...mudada, periodo: aberto.painel.periodo, evento: aberto.painel.evento?.id ?? null };
    const antes: Aberto = { ...aberto, id: undefined, novo: false, receita: { ...aberto.receita, periodo: aberto.painel.periodo, evento: aberto.painel.evento?.id ?? null } };
    const vistos = new Set<number>();
    const blocos = ordem.filter(i => i >= 0 && i < aberto.painel.blocos.length && !vistos.has(i) && vistos.add(i)).map(i => aberto.painel.blocos[i]);
    setAberto({ ...antes, receita, painel: { ...aberto.painel, blocos } });
    void guardarEdicao(receita);
    if (aviso) setEstado({ texto: aviso, desfazer: () => { setAberto(antes); setEstado({ texto: "" }); void guardarEdicao(antes.receita); } });
  }, [aberto, guardarEdicao]);

  const filtrar = (periodo: Periodo, evento: string | null) => {
    if (!aberto) return;
    void pedir(aberto.id ? { id: aberto.id, periodo, evento } : { receita: aberto.receita, periodo, evento }, false);
  };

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
      {aberto ? <Painel aberto={aberto} eventos={inicio?.eventos ?? []} filtrar={filtrar} editar={editar} ocupado={ocupado} titulo={titulo} /> : !estado.erro && <PainelCarregando />}
    </div>
  );
}

/** O aviso da conta de recebimento: uma linha com o título e a ação; abre para mostrar o porquê e fecha até a próxima visita. */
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

function Painel({ aberto, eventos, filtrar, editar, ocupado, titulo }: { aberto: Aberto; eventos: { id: string; titulo: string }[]; filtrar: (p: Periodo, e: string | null) => void; editar: (ordem: number[], aviso?: string) => void; ocupado: boolean; titulo: React.RefObject<HTMLHeadingElement | null> }) {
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
    <section id="painel-aberto" aria-label="Painel" aria-busy={ocupado} className="mx-auto max-w-[72.5rem] scroll-mt-6 px-[clamp(1rem,4vw,2.5rem)] pt-[clamp(2rem,5vw,3.5rem)]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <h2 ref={titulo} tabIndex={-1} className={`m-0 min-w-0 break-words text-balance text-[clamp(1.875rem,4vw,2.875rem)] font-medium leading-[1.02] tracking-[-.035em] outline-none ${TINTA}`}>{painel.titulo}</h2>
          {aberto.novo && <span className="rounded-full border border-black/10 px-2.5 py-0.5 text-[0.75rem] text-black/55">Novo</span>}
        </div>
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
      </div>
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
    </section>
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

"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowUp, Pause, Play, X } from "lucide-react";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";
import { normalizar, PERIODOS, type Periodo, type Receita } from "@/lib/ticketeria/paineis";
import type { BlocoCalculado, Formato, PainelCalculado } from "@/lib/ticketeria/paineis-calculo";
import { AvisoDaConta } from "@/components/ticketeria/InicioView";

// O Início da Ticketeria: um campo arredondado no alto ("o que você quer ver?") e, embaixo, o painel aberto e o catálogo.
// A pergunta nunca vira texto: abre um painel pronto ou um painel novo, que fica em "Seus painéis". Ao rolar a página,
// o mesmo campo aparece flutuando embaixo. Sem textos explicativos: só rótulos, números e exemplos no próprio campo.
// Os números vêm de /api/ticketeria/lojas/{id}/paineis; os painéis salvos e as perguntas já feitas ficam neste navegador.

type Catalogo = { id: string; titulo: string; destaque: { valor: number; formato: Formato } | null }[];
type Inicio = { catalogo: Catalogo; eventos: { id: string; titulo: string }[]; conta_situacao: "aprovada" | "pendente" | "bloqueada" | "sem_conta"; tem_vendas: boolean; pagas_hoje: number };
type Aberto = { painel: PainelCalculado; receita: Receita; id?: string; novo?: boolean };
type Lembrado = { id?: string; receita?: Receita; periodo?: Periodo; evento?: string | null };
type Guardado = { seus: { chave: string; receita: Receita }[]; lembra: Record<string, Lembrado> };
type Pedido = { id?: string; receita?: Receita; pergunta?: string; aberto?: Receita; periodo?: Periodo; evento?: string | null };

const BTN = "#1C0E33";
const AC = "#6450D2";
const BARRA = "#8C7CE0";
const LINHA = "border-black/10";
const MUDO = "text-black/55";
// Provisório (Luan, 18/12/2026): o polvo no Martinelli atrás do campo, escurecido para o texto branco e o campo se destacarem.
const FUNDO = "linear-gradient(180deg,rgba(20,10,45,.30) 0%,rgba(20,10,45,.50) 100%),url(/assets/ticketeria-polvo-inicio.webp)";

const formatar = (v: number, f: Formato) => (f === "moeda" ? formatarMoeda(v).replace(/,00$/, "") : v.toLocaleString("pt-BR"));
const saudacao = () => { const h = new Date().getHours(); return h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite"; };
const MENSAGENS: Record<string, string> = {
  desligada: "A IA está desligada.", ocupada: "Espere um pouco e peça de novo.", nao_entendi: "Não entendi. Tente de outro jeito.",
  falha: "Não deu certo. Tente de novo.", fora: "Não achei um painel para isso.",
};

function useGuardado(lojaId: string) {
  const chave = `ticketeria-paineis:${lojaId}`;
  const [g, setG] = useState<Guardado>({ seus: [], lembra: {} });
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(chave) ?? "null") as Guardado | null; if (v?.seus && v.lembra) setG(v); } catch { /* sem armazenamento: começa vazio */ }
  }, [chave]);
  const mudar = useCallback((f: (g: Guardado) => Guardado) => setG(atual => {
    const novo = f(atual);
    try { localStorage.setItem(chave, JSON.stringify(novo)); } catch { /* sem armazenamento: fica só nesta visita */ }
    return novo;
  }), [chave]);
  return [g, mudar] as const;
}

export function PaineisView({ lojaId }: { lojaId: string }) {
  const [inicio, setInicio] = useState<Inicio | null>(null);
  const [aberto, setAberto] = useState<Aberto | null>(null);
  const [estado, setEstado] = useState<{ texto: string; erro?: boolean }>({ texto: "" });
  const [ocupado, setOcupado] = useState(false);
  const [guardado, mudarGuardado] = useGuardado(lojaId);
  const titulo = useRef<HTMLHeadingElement>(null);
  const url = `/api/ticketeria/lojas/${lojaId}/paineis`;
  // O aviso some sozinho depois de alguns segundos ("Montando…" fica até a resposta chegar).
  useEffect(() => {
    if (!estado.texto || estado.texto === "Montando…") return;
    const t = setTimeout(() => setEstado({ texto: "" }), 5000);
    return () => clearTimeout(t);
  }, [estado]);

  const pedir = useCallback(async (corpo: Pedido, focar = true): Promise<Aberto | { erro: string } | null> => {
    setOcupado(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) });
      const j = (await r.json()) as Partial<Aberto> & { erro?: string; fora?: boolean; error?: string };
      if (j.painel && j.receita) {
        const novo: Aberto = { painel: j.painel, receita: j.receita, id: j.id, novo: j.novo };
        setAberto(novo);
        if (focar) requestAnimationFrame(() => { titulo.current?.focus({ preventScroll: true }); titulo.current?.scrollIntoView({ behavior: "smooth", block: "start" }); });
        return novo;
      }
      return { erro: j.fora ? "fora" : j.erro ?? "falha" };
    } catch { return { erro: "falha" }; } finally { setOcupado(false); }
  }, [url]);

  useEffect(() => {
    let ativo = true;
    void (async () => {
      const r = await fetch(url, { cache: "no-store" }).catch(() => null);
      const j = r?.ok ? ((await r.json()) as Inicio) : null;
      if (!ativo) return;
      if (!j) { setEstado({ texto: "Não foi possível carregar. Recarregue a página.", erro: true }); return; }
      setInicio(j);
      await pedir({ id: j.pagas_hoje >= 5 ? "hoje" : "vendas" }, false);
    })();
    return () => { ativo = false; };
  }, [url, pedir]);

  const perguntar = useCallback(async (texto: string) => {
    const q = texto.trim();
    if (!q || ocupado) return false;
    setEstado({ texto: "Montando…" });
    const chave = normalizar(q);
    const lembrado = guardado.lembra[chave];
    const resultado = lembrado ? await pedir({ id: lembrado.id, receita: lembrado.receita, periodo: lembrado.periodo, evento: lembrado.evento ?? null }) : await pedir({ pergunta: q, aberto: aberto?.receita });
    if (!resultado || "erro" in resultado) { setEstado({ texto: MENSAGENS[resultado?.erro ?? "falha"] ?? MENSAGENS.falha, erro: true }); return false; }
    setEstado({ texto: "" });
    if (!lembrado) {
      const memoria: Lembrado = resultado.novo ? { receita: resultado.receita } : { id: resultado.id, periodo: resultado.painel.periodo, evento: resultado.painel.evento?.id ?? null };
      mudarGuardado(g => ({
        lembra: { ...g.lembra, [chave]: memoria },
        seus: resultado.novo && !g.seus.some(s => JSON.stringify(s.receita) === JSON.stringify(resultado.receita))
          ? [{ chave: `${Date.now()}`, receita: resultado.receita }, ...g.seus].slice(0, 24) : g.seus,
      }));
    }
    return true;
  }, [aberto, guardado.lembra, mudarGuardado, ocupado, pedir]);

  const filtrar = (periodo: Periodo, evento: string | null) => {
    if (!aberto) return;
    void pedir(aberto.id ? { id: aberto.id, periodo, evento } : { receita: aberto.receita, periodo, evento }, false);
  };

  const exemplos = [
    ...(inicio?.eventos[0] ? [`Como está ${inicio.eventos[0].titulo}?`] : []),
    "Vendas por canal no mês", "Pix parados", "Lotação das próximas sessões", "Qual dia da semana vende mais?", "Quem mais compra", "Meia e inteira",
  ];

  return (
    <div className="pb-28">
      <Topo exemplos={exemplos} ocupado={ocupado} estado={estado} perguntar={perguntar} />
      {inicio && inicio.conta_situacao !== "aprovada" && <div className="mx-auto mt-6 max-w-[1160px] px-[clamp(16px,4vw,40px)]"><AvisoDaConta situacao={inicio.conta_situacao} /></div>}
      {aberto && <Painel aberto={aberto} eventos={inicio?.eventos ?? []} filtrar={filtrar} ocupado={ocupado} titulo={titulo} />}
      {inicio && (
        <section aria-labelledby="titulo-catalogo" className="mx-[clamp(6px,1.2vw,14px)] mt-[clamp(40px,6vw,72px)] rounded-[clamp(24px,3vw,40px)] bg-[#F3F3F1] py-[clamp(32px,5vw,56px)]">
          <div className="mx-auto max-w-[1160px] px-[clamp(16px,4vw,40px)]">
            <h2 id="titulo-catalogo" className="m-0 mb-5 text-[clamp(28px,3.6vw,40px)] font-medium leading-[1.05] tracking-[-.035em]">Painéis</h2>
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3.5 p-0">
              {guardado.seus.map(s => (
                <li key={s.chave} className="relative">
                  <Cartao titulo={s.receita.titulo} seu atual={!aberto?.id && aberto?.receita.titulo === s.receita.titulo} abrir={() => void pedir({ receita: s.receita })} />
                  <button type="button" aria-label={`Tirar ${s.receita.titulo}`} onClick={() => mudarGuardado(g => ({ ...g, seus: g.seus.filter(x => x.chave !== s.chave) }))} className="absolute right-2.5 top-2.5 grid size-8 place-items-center rounded-full text-black/45 transition hover:bg-[#F3F3F1] hover:text-[#B23B3B]"><X size={16} aria-hidden="true" /></button>
                </li>
              ))}
              {inicio.catalogo.map(c => (
                <li key={c.id}><Cartao titulo={c.titulo} destaque={c.destaque} atual={aberto?.id === c.id} abrir={() => void pedir({ id: c.id })} /></li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}

function Cartao({ titulo, destaque, seu, atual, abrir }: { titulo: string; destaque?: { valor: number; formato: Formato } | null; seu?: boolean; atual: boolean; abrir: () => void }) {
  return (
    <button type="button" onClick={abrir} aria-current={atual || undefined} className={`flex min-h-[120px] w-full flex-col gap-1.5 rounded-3xl border bg-white px-5 pb-4 pt-5 text-left transition hover:shadow-[0_10px_30px_rgba(20,10,45,.1)] ${atual ? "border-[#0B0A1F]" : "border-transparent"}`}>
      {seu && <span className="self-start rounded-full bg-[#EFEBFC] px-2.5 py-0.5 text-[12px]" style={{ color: AC }}>Seu</span>}
      <b className="pr-6 text-[17px] font-medium leading-snug tracking-[-.01em]">{titulo}</b>
      {destaque && <span className="mt-auto pt-2 text-[26px] font-medium tabular-nums tracking-[-.03em]">{formatar(destaque.valor, destaque.formato)}</span>}
    </button>
  );
}

/** O alto da página: a saudação e o campo arredondado, com exemplos que se revezam. Ao rolar, o campo flutuante aparece embaixo. */
function Topo({ exemplos, ocupado, estado, perguntar }: { exemplos: string[]; ocupado: boolean; estado: { texto: string; erro?: boolean }; perguntar: (q: string) => Promise<boolean> }) {
  const [texto, setTexto] = useState("");
  const [texto2, setTexto2] = useState("");
  const [i, setI] = useState(0);
  const [pausado, setPausado] = useState(false);
  const [doca, setDoca] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [ola, setOla] = useState("Olá");

  useEffect(() => { setOla(saudacao()); }, []);
  useEffect(() => {
    if (pausado || texto) return;
    const t = setInterval(() => setI(n => (n + 1) % exemplos.length), 3800);
    return () => clearInterval(t);
  }, [pausado, texto, exemplos.length]);
  useEffect(() => {
    const alvo = form.current;
    if (!alvo || typeof IntersectionObserver === "undefined") return;
    const o = new IntersectionObserver(([e]) => setDoca(!e.isIntersecting), { threshold: 0 });
    o.observe(alvo);
    return () => o.disconnect();
  }, []);

  const exemplo = exemplos[i % exemplos.length] ?? "";
  const enviar = async (e: FormEvent, valor: string, limpar: () => void) => {
    e.preventDefault();
    if (await perguntar(valor.trim() || exemplo)) limpar();
  };

  return (
    <>
      <section className="mx-[clamp(6px,1.2vw,14px)] mt-[clamp(6px,1.2vw,14px)] rounded-[clamp(24px,3vw,40px)] bg-[#3B2E5A] bg-cover bg-[center_28%] px-[clamp(16px,4vw,40px)] pb-[clamp(36px,5vw,64px)] pt-[clamp(40px,7vw,88px)] text-center" style={{ backgroundImage: FUNDO }}>
        <h1 className="m-0 mb-[clamp(26px,4vw,40px)] text-[clamp(40px,6.4vw,72px)] font-medium leading-none tracking-[-.04em] text-white [text-shadow:0_2px_24px_rgba(20,10,45,.45)]">{ola}</h1>
        <form ref={form} onSubmit={e => void enviar(e, texto, () => setTexto(""))} className="mx-auto max-w-[780px] rounded-[32px] border border-black/10 bg-white py-5 pl-7 pr-4 text-left shadow-[0_10px_36px_rgba(20,10,45,.08)] focus-within:border-[#6450D2] max-sm:pl-5">
          <div className="relative">
            <label htmlFor="pergunta" className="sr-only">O que você quer ver?</label>
            <input id="pergunta" value={texto} onChange={e => setTexto(e.target.value)} autoComplete="off" maxLength={300} className="min-h-10 w-full border-0 bg-transparent p-0 text-[19px] text-[#0B0A1F] outline-none" />
            {!texto && <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-nowrap text-[19px] text-black/50"><span className="truncate">Experimente “{exemplo}”</span></span>}
          </div>
          <div className="mt-2.5 flex items-center justify-end gap-1.5">
            <button type="button" onClick={() => setPausado(p => !p)} aria-label={pausado ? "Voltar a trocar os exemplos" : "Parar de trocar os exemplos"} className="grid size-10 place-items-center rounded-full text-black/50 transition hover:bg-[#F3F3F1] hover:text-black">
              {pausado ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
            </button>
            <button type="submit" disabled={ocupado} aria-label="Ver painel" className="grid size-14 place-items-center rounded-full text-white transition hover:opacity-90 disabled:opacity-50" style={{ background: BTN }}><ArrowUp size={22} aria-hidden="true" /></button>
          </div>
        </form>
        <p role="status" aria-live="polite" className={`mx-auto mb-0 mt-3.5 min-h-[22px] max-w-[780px] text-[15px] ${estado.erro ? "text-[#FFD2D2]" : "text-white/85"}`}>{doca ? "" : estado.texto}</p>
      </section>

      <div inert={!doca} className={`fixed bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 z-30 w-[min(680px,calc(100%-24px))] transition duration-200 motion-reduce:transition-none ${doca ? "-translate-x-1/2 opacity-100" : "pointer-events-none -translate-x-1/2 translate-y-6 opacity-0"}`}>
        {doca && estado.texto && <p role="status" aria-live="polite" className="mx-auto mb-2 w-fit max-w-full rounded-full bg-[#0B0A1F] px-4 py-2 text-[14px] text-white">{estado.texto}</p>}
        <form onSubmit={e => void enviar(e, texto2, () => setTexto2(""))} className="flex items-center gap-2 rounded-full border border-black/20 bg-white py-2 pl-6 pr-2 shadow-[0_12px_40px_rgba(20,10,45,.14)] focus-within:border-[#6450D2]">
          <label htmlFor="pergunta-flutuante" className="sr-only">O que você quer ver?</label>
          <input id="pergunta-flutuante" value={texto2} onChange={e => setTexto2(e.target.value)} placeholder="O que você quer ver?" autoComplete="off" maxLength={300} className="min-h-11 flex-1 border-0 bg-transparent p-0 text-[18px] text-[#0B0A1F] outline-none placeholder:text-black/50 max-sm:text-[16px]" />
          <button type="submit" disabled={!texto2.trim() || ocupado} aria-label="Ver painel" className="grid size-12 place-items-center rounded-full text-white transition disabled:bg-[#F3F3F1] disabled:text-black/40" style={{ background: texto2.trim() && !ocupado ? BTN : undefined }}><ArrowUp size={20} aria-hidden="true" /></button>
        </form>
      </div>
    </>
  );
}

function Painel({ aberto, eventos, filtrar, ocupado, titulo }: { aberto: Aberto; eventos: { id: string; titulo: string }[]; filtrar: (p: Periodo, e: string | null) => void; ocupado: boolean; titulo: React.RefObject<HTMLHeadingElement | null> }) {
  const { painel } = aberto;
  const numeros = painel.blocos.filter(b => b.tipo === "numero");
  const outros = painel.blocos.filter(b => b.tipo !== "numero");
  return (
    <section aria-label="Painel" aria-busy={ocupado} className="mx-auto max-w-[1160px] scroll-mt-6 px-[clamp(16px,4vw,40px)] pt-[clamp(32px,5vw,56px)]">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 ref={titulo} tabIndex={-1} className="m-0 text-[clamp(30px,4vw,46px)] font-medium leading-[1.02] tracking-[-.035em] text-[#0B0A1F] outline-none">{painel.titulo}</h2>
          {aberto.novo && <p className="m-0 mt-2 text-[13px] font-medium" style={{ color: AC }}>Novo</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div role="group" aria-label="Período" className="flex flex-wrap gap-0.5 rounded-full bg-[#F3F3F1] p-1">
            {(Object.keys(PERIODOS) as Periodo[]).map(p => (
              <button key={p} type="button" aria-pressed={painel.periodo === p} onClick={() => filtrar(p, painel.evento?.id ?? null)} className={`min-h-9 rounded-full px-3.5 text-[14px] transition ${painel.periodo === p ? "bg-white font-medium text-[#0B0A1F] shadow-[0_1px_4px_rgba(10,5,30,.12)]" : MUDO}`}>{PERIODOS[p]}</button>
            ))}
          </div>
          {eventos.length > 1 && (
            <select aria-label="Evento" value={painel.evento?.id ?? ""} onChange={e => filtrar(painel.periodo, e.target.value || null)} className="min-h-11 max-w-[270px] rounded-full border-0 bg-[#F3F3F1] px-4 text-[14px]">
              <option value="">Todos os eventos</option>
              {eventos.map(e => <option key={e.id} value={e.id}>{e.titulo}</option>)}
            </select>
          )}
        </div>
      </div>
      <div className={`grid grid-cols-1 gap-x-9 gap-y-7 md:grid-cols-2 ${ocupado ? "opacity-60 transition-opacity" : ""}`}>
        {numeros.length > 0 && (
          <div className={`col-span-full grid grid-cols-[repeat(auto-fit,minmax(210px,1fr))] border-t ${LINHA}`}>
            {numeros.map((b, n) => b.tipo === "numero" && <Numero key={n} b={b} />)}
          </div>
        )}
        {outros.map((b, n) => <Bloco key={n} b={b} />)}
      </div>
    </section>
  );
}

function Numero({ b }: { b: Extract<BlocoCalculado, { tipo: "numero" }> }) {
  const delta = b.anterior !== null && b.anterior > 0 ? Math.round(((b.valor - b.anterior) / b.anterior) * 100) : null;
  return (
    <div className="min-w-0 pb-5 pr-6 pt-4.5">
      <div className={`text-[14px] ${MUDO}`}>{b.rotulo}</div>
      <div className="my-1 text-[clamp(30px,3vw,44px)] font-medium leading-[1.05] whitespace-nowrap tracking-[-.035em] text-[#0B0A1F] tabular-nums">{formatar(b.valor, b.formato)}</div>
      {delta !== null && b.sobre && <div className={`text-[13px] ${delta > 0 ? "text-[#1F7A33]" : delta < 0 ? "text-[#B23B3B]" : MUDO}`}>{delta > 0 ? "+" : ""}{delta}% sobre {b.sobre}</div>}
    </div>
  );
}

function Bloco({ b }: { b: BlocoCalculado }) {
  const larga = b.tipo === "pedidos" || b.tipo === "linha" || b.tipo === "sessoes" ? "col-span-full" : "";
  const rotulo = b.tipo === "sessoes" ? "Próximas sessões" : b.tipo === "numero" ? "" : b.rotulo;
  return (
    <section aria-label={rotulo} className={`border-t pt-4 ${LINHA} ${larga}`}>
      <h3 className="m-0 mb-3.5 text-[17px] font-medium tracking-[-.01em] text-[#0B0A1F]">{rotulo}</h3>
      {b.tipo === "barras" && <Barras b={b} />}
      {b.tipo === "linha" && <Linha b={b} />}
      {b.tipo === "sessoes" && <Sessoes b={b} />}
      {b.tipo === "pedidos" && <Compras b={b} />}
    </section>
  );
}

const Vazio = () => <p className={`m-0 text-[14px] ${MUDO}`}>Nada neste período.</p>;

function Barras({ b }: { b: Extract<BlocoCalculado, { tipo: "barras" }> }) {
  if (b.itens.length === 0) return <Vazio />;
  const maior = Math.max(...b.itens.map(i => i.valor), 1);
  return (
    <ul className="m-0 grid list-none gap-2 p-0">
      {b.itens.map(i => (
        <li key={i.rotulo} className="grid grid-cols-[minmax(0,14em)_minmax(0,1fr)] items-center gap-3 text-[14px] max-sm:grid-cols-[minmax(0,8em)_minmax(0,1fr)]">
          <span className="truncate">{i.rotulo}</span>
          <span className="flex items-center gap-2 tabular-nums"><i aria-hidden="true" className="block h-[18px] flex-none rounded-r-[9px]" style={{ width: `${Math.max(2, (i.valor / maior) * 75)}%`, background: BARRA }} />{formatar(i.valor, b.formato)}</span>
        </li>
      ))}
    </ul>
  );
}

function Linha({ b }: { b: Extract<BlocoCalculado, { tipo: "linha" }> }) {
  if (b.rotulos.length === 0) return <Vazio />;
  const n = b.rotulos.length;
  const teto = Math.max(1, ...b.valores, ...(b.anteriores ?? []));
  const caminho = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${n > 1 ? ((i / (n - 1)) * 100).toFixed(2) : 50},${(100 - (v / teto) * 100).toFixed(2)}`).join(" ");
  const ultimo = b.valores.length ? b.valores[b.valores.length - 1] : 0;
  return (
    <figure className="m-0">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${b.rotulo}: ${formatar(ultimo, b.formato)} no último ponto`} className="block h-[200px] w-full overflow-visible">
        {[0, 50, 100].map(y => <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="rgba(11,10,31,.08)" vectorEffect="non-scaling-stroke" />)}
        {b.anteriores && <path d={caminho(b.anteriores)} fill="none" stroke="rgba(11,10,31,.45)" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />}
        <path d={caminho(b.valores)} fill="none" stroke={AC} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className={`mt-1.5 flex justify-between gap-3 text-[12px] ${MUDO}`}>
        <span>{b.rotulos[0]}</span>
        {b.anteriores && <span className="flex gap-4"><span><i className="mr-1.5 inline-block w-4 border-t-[2.5px] align-middle" style={{ borderColor: AC }} />Hoje</span><span><i className="mr-1.5 inline-block w-4 border-t-2 border-dashed border-black/45 align-middle" />Ontem</span></span>}
        <span>{b.rotulos[n - 1]}</span>
      </figcaption>
    </figure>
  );
}

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

function Sessoes({ b }: { b: Extract<BlocoCalculado, { tipo: "sessoes" }> }) {
  if (b.itens.length === 0) return <p className={`m-0 text-[14px] ${MUDO}`}>Nenhuma sessão marcada.</p>;
  return (
    <ul className="m-0 list-none p-0">
      {b.itens.map(s => {
        const ocupacao = s.lugares ? Math.min(1, s.vendidos / s.lugares) : 0;
        return (
          <li key={s.id} className={`grid grid-cols-[110px_minmax(0,1fr)] gap-4 border-t py-3 first:border-t-0 first:pt-0 max-sm:grid-cols-1 max-sm:gap-0.5 ${LINHA}`}>
            <span className="text-[14px] capitalize">{quando(s.inicio)}</span>
            <div>
              <b className="font-medium">{s.evento}</b>
              {s.lugares > 0 && <div className="relative my-2 h-2.5 rounded-full bg-[#F3F3F1]"><i className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${ocupacao * 100}%`, background: ocupacao >= 0.95 ? "#1F7A33" : AC }} /></div>}
              <div className={`text-[13px] ${MUDO}`}>{s.vendidos.toLocaleString("pt-BR")}{s.lugares ? ` de ${s.lugares.toLocaleString("pt-BR")} · ${Math.round(ocupacao * 100)}%` : " ingressos"}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const SITUACAO: Record<string, string> = { pago: "Paga", aguardando_pagamento: "Aguardando", cancelado: "Cancelada" };

function Compras({ b }: { b: Extract<BlocoCalculado, { tipo: "pedidos" }> }) {
  if (b.itens.length === 0) return <Vazio />;
  const cel = `border-b py-2 pr-2 ${LINHA} max-sm:block max-sm:border-0 max-sm:py-0.5 max-sm:before:mr-2 max-sm:before:inline-block max-sm:before:w-[6.5em] max-sm:before:text-black/55 max-sm:before:content-[attr(data-l)]`;
  return (
    <table className="w-full border-collapse text-[14px]">
      <thead className="max-sm:hidden"><tr className={`text-left text-[13px] ${MUDO}`}><th className={`border-b py-1.5 pr-2 font-medium ${LINHA}`}>Código</th><th className={`border-b py-1.5 pr-2 font-medium ${LINHA}`}>Comprador</th><th className={`border-b py-1.5 pr-2 font-medium ${LINHA}`}>Evento</th><th className={`border-b py-1.5 pr-2 font-medium ${LINHA}`}>Situação</th><th className={`border-b py-1.5 pr-2 text-right font-medium ${LINHA}`}>Valor</th></tr></thead>
      <tbody>
        {b.itens.map(p => (
          <tr key={p.codigo} className={`max-sm:block max-sm:border-b max-sm:py-2 ${LINHA}`}>
            <td data-l="Código" className={`${cel} font-mono text-[13px]`}>{p.codigo}</td>
            <td data-l="Comprador" className={cel}>{p.nome}</td>
            <td data-l="Evento" className={cel}>{p.evento}</td>
            <td data-l="Situação" className={cel}>{SITUACAO[p.situacao] ?? p.situacao}</td>
            <td data-l="Valor" className={`${cel} text-right tabular-nums max-sm:text-left`}>{formatarMoeda(p.valor)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

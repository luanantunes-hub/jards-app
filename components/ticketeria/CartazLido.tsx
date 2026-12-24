"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { FileImage, X } from "lucide-react";
import { ErroDaImagem } from "@/lib/ticketeria/imagens-navegador";
import { lerValorEmReais } from "@/lib/producao/dinheiro";
import { hojeEmBrasilia } from "@/lib/ticketeria/comecar";
import { ROTULO_DA_CLASSIFICACAO, UFS } from "@/lib/ticketeria/eventos";
import { salaDaSessao, salasDoEspaco } from "@/lib/ticketeria/salas";
import { normalizar } from "@/lib/ticketeria/assistente";
import { acharEspaco, arrumarSessoes, chaveDaSessao, mudarEvento, planoDoEvento, rotuloDeCriar, setoresDoEvento, textoDasFaltas, type Casa, type EventoLido, type PrecoLido } from "@/lib/ticketeria/cartaz";
import { guardarNaBiblioteca } from "@/components/ticketeria/BibliotecaDeImagens";
import { criarDoCartaz } from "@/components/ticketeria/criar-do-cartaz";
import { FraseComLacunas, type Lacuna } from "@/components/ticketeria/FraseComLacunas";
import { FAZER_TOQUE, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import { textoDaDuracao } from "@/components/ticketeria/RascunhoDoEvento";
import type { LeituraDoCartaz } from "@/components/ticketeria/useCartaz";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";
const FRASE = "text-[1rem] sm:text-[1.0625rem]";
const CAIXA = "painel-entra scroll-mt-4 rounded-2xl border border-[#7259B5]/20 bg-[#FAF9FC] p-4 md:p-5";
const A_VISTA = 14;
const horaCurta = (h: string) => h.replace(/^0/, "").replace(":", "h").replace(/h00$/, "h");
const diaCurto = (dia: string) => new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "").replace(",", "");
const reais = (centavos: number) => (centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: centavos % 100 ? 2 : 0, maximumFractionDigits: 2 });

/** "20", "20h", "20:30", "20h30" → "20:30". */
function lerHoraEscrita(t: string): string | null {
  const m = t.trim().match(/^(\d{1,2})\s*(?:[h:]\s*(\d{2})?)?$/i);
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  return h <= 23 && min <= 59 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : null;
}

function asPartesDoEvento(e: EventoLido, casa: Casa): (string | Lacuna)[] {
  const salas = e.lugar.id ? salasDoEspaco(casa.salas, e.lugar.id) : [];
  return [
    { chave: "titulo", rotulo: "Nome do evento", valor: e.titulo, opcoes: [], vazio: "nome do evento", campo: { tipo: "texto", max: 200 } },
    ", com ", { chave: "artista", rotulo: "Artista ou companhia", valor: e.artista, opcoes: [], vazio: "quem faz", opcional: true, campo: { tipo: "texto", max: 120, exemplo: "Artista ou companhia" } },
    ". ", { chave: "classificacao", rotulo: "Classificação", valor: e.classificacao ?? "", vazio: "classificação", opcional: true, opcoes: Object.entries(ROTULO_DA_CLASSIFICACAO).map(([value, label]) => ({ value, label })) },
    ", ", { chave: "duracao", rotulo: "Duração", valor: e.duracao ? String(e.duracao) : "", mostrar: e.duracao ? textoDaDuracao(e.duracao) : undefined, vazio: "duração", opcional: true, campo: { tipo: "numero", max: 3, exemplo: "Em minutos" }, opcoes: [60, 90, 120].map(n => ({ value: String(n), label: textoDaDuracao(n) })) },
    ". Onde: ", { chave: "lugar", rotulo: "Lugar", valor: e.lugar.id ?? e.lugar.nome, mostrar: e.lugar.nome || undefined, vazio: "que lugar", campo: { tipo: "texto", max: 200, exemplo: "Nome do lugar" }, opcoes: casa.espacos.filter(x => !x.arquivado).slice(0, 12).map(x => ({ value: x.id, label: x.nome })) },
    ...(salas.length > 1 ? [", sala ", { chave: "sala", rotulo: "Sala", valor: salaDaSessao(casa.salas, e.lugar.id!, e.lugar.sala), vazio: "que sala", opcoes: salas.map(s => ({ value: s.id, label: s.nome })) } satisfies Lacuna] : []),
    ...(!e.lugar.id && e.lugar.nome ? [" (espaço novo em ", { chave: "cidade", rotulo: "Cidade e estado", valor: [e.lugar.cidade, e.lugar.uf].filter(Boolean).join("/"), vazio: "cidade/UF", opcional: true, opcoes: [], campo: { tipo: "texto", max: 124, exemplo: "Curitiba/PR" } } satisfies Lacuna, ")"] : []),
    ".",
  ];
}

function mudarParte(e: EventoLido, chave: string, v: string, casa: Casa): EventoLido {
  if (chave === "titulo") return v ? { ...e, titulo: v } : e;
  if (chave === "artista") return { ...e, artista: v };
  if (chave === "classificacao") return { ...e, classificacao: v === e.classificacao ? null : (v as EventoLido["classificacao"]) };
  if (chave === "duracao") { const n = Number(v); return { ...e, duracao: Number.isInteger(n) && n >= 5 && n <= 720 ? n : null }; }
  if (chave === "sala") return { ...e, lugar: { ...e.lugar, sala: v } };
  if (chave === "cidade") {
    const m = v.match(/^(.*?)(?:\s*[/,-]\s*([a-z]{2}))?$/i), uf = m?.[2]?.toUpperCase() ?? "";
    return { ...e, lugar: { ...e.lugar, cidade: (UFS as readonly string[]).includes(uf) || !uf ? m?.[1].trim() ?? "" : v, uf: (UFS as readonly string[]).includes(uf) ? uf : "" } };
  }
  if (chave === "lugar" && v) {
    const x = casa.espacos.find(o => o.id === v) ?? casa.espacos.find(o => o.id === acharEspaco(v, "", casa.espacos) && normalizar(o.nome) === normalizar(v));
    return { ...e, lugar: x ? { id: x.id, sala: null, nome: x.nome, endereco: "", cidade: x.cidade ?? "", uf: "" } : { ...e.lugar, id: null, sala: null, nome: v } };
  }
  return e;
}

/** As sessões, uma a uma: tocar deixa de fora (e tocar de novo traz de volta). As horas se trocam de uma vez. */
function Sessoes({ e, aoMudar, travada }: { e: EventoLido; aoMudar: (e: EventoLido) => void; travada: boolean }) {
  const [todas, setTodas] = useState(false);
  const quais = e.sessoes.filter(s => !s.fora), horas = [...new Set(quais.map(s => s.hora ?? ""))].sort((a, b) => (a && b ? a.localeCompare(b) : a ? 1 : -1));
  const vista = todas ? e.sessoes : e.sessoes.slice(0, A_VISTA), hoje = hojeEmBrasilia();
  return (
    <div>
      <FraseComLacunas className={FRASE} travada={travada} aoMudar={(chave, v) => {
        if (chave === "nova") {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < hoje) return;
          const usual = horas.filter(Boolean).at(-1) ?? null;
          aoMudar({ ...e, sessoes: arrumarSessoes([...e.sessoes.filter(s => !(s.dia === v && s.hora === usual)), { dia: v, hora: usual }]) });
          return;
        }
        const nova = lerHoraEscrita(v), antes = chave.slice(5);
        if (nova) aoMudar({ ...e, sessoes: arrumarSessoes(e.sessoes.map(s => ((s.hora ?? "") === antes && !s.fora ? { ...s, hora: nova } : s))) });
      }} partes={[
        `${quais.length ? `${quais.length} ${quais.length === 1 ? "sessão" : "sessões"}, às ` : "Sem data ainda. "}`,
        ...horas.flatMap((h, i): (string | Lacuna)[] => [i ? (i === horas.length - 1 ? " e " : ", ") : "", { chave: `hora:${h}`, rotulo: "Hora", valor: h, mostrar: h ? horaCurta(h) : undefined, vazio: "que horas", campo: { tipo: "texto", max: 5, exemplo: "20h30" }, opcoes: h ? [] : ["19:00", "20:00", "21:00"].map(o => ({ value: o, label: horaCurta(o) })) }]),
        quais.length ? ". " : "", { chave: "nova", rotulo: "Dia de mais uma sessão", valor: "", vazio: quais.length ? "mais um dia" : "que dia", opcional: quais.length ? true : undefined, opcoes: [], campo: { tipo: "data", min: hoje } },
      ]} />
      {e.sessoes.length > 0 && (
        <ul aria-label="Sessões" className="mt-2 flex flex-wrap gap-1.5">
          {vista.map(s => (
            <li key={chaveDaSessao(s)}>
              <button type="button" disabled={travada} aria-pressed={!s.fora} title={s.fora ? "Trazer de volta" : "Deixar de fora"} onClick={() => aoMudar({ ...e, sessoes: e.sessoes.map(x => (x === s ? (s.fora ? { dia: s.dia, hora: s.hora } : { ...s, fora: true }) : x)) })}
                className={`min-h-9 rounded-full px-3 text-[0.8125rem] tabular-nums ring-1 ring-inset transition ${s.fora ? "bg-transparent text-black/45 line-through ring-black/10 hover:text-black/70" : "bg-white text-[#282525] ring-black/[.12] hover:ring-[#7259B5]/50"} ${FOCO}`}>
                {diaCurto(s.dia)}{s.hora && <span className={s.fora ? "" : "text-black/55"}> · {horaCurta(s.hora)}</span>}
              </button>
            </li>
          ))}
          {e.sessoes.length > A_VISTA && <li><button type="button" onClick={() => setTodas(v => !v)} aria-expanded={todas} className={SOLTO}>{todas ? "Mostrar menos" : `Ver as ${e.sessoes.length}`}</button></li>}
        </ul>
      )}
    </div>
  );
}

function Preco({ p, e, casa, aoMudar, aoTirar, travada }: { p: PrecoLido; e: EventoLido; casa: Casa; aoMudar: (p: PrecoLido) => void; aoTirar: () => void; travada: boolean }) {
  const setores = setoresDoEvento(e, casa), escolhido = setores.find(s => s.id === p.alvo);
  const setor: Lacuna = setores.length
    ? { chave: "setor", rotulo: "Setor", valor: p.alvo === "novo" ? "" : p.alvo ?? "", mostrar: p.alvo === "novo" ? `${p.nome} (setor novo)` : undefined, vazio: p.nome ? `${p.nome}: qual setor` : "qual setor", opcoes: [...setores.map(s => ({ value: s.id, label: s.nome })), ...(setores.length > 1 && e.precos.length === 1 ? [{ value: "todos", label: "A casa toda" }] : []), ...(p.nome && !setores.some(s => normalizar(s.nome) === normalizar(p.nome)) ? [{ value: "novo", label: `Criar o setor ${p.nome}` }] : [])] }
    : { chave: "nome", rotulo: "Setor", valor: p.nome, vazio: "Geral", opcoes: ["Geral", "Plateia", "Pista"].map(n => ({ value: n, label: n })), campo: { tipo: "texto", max: 120, exemplo: "Nome do setor" } };
  return (
    <li className="flex items-start gap-1">
      <div className="min-w-0 flex-1">
        <FraseComLacunas className={FRASE} travada={travada} aoMudar={(chave, v) => {
          if (chave === "setor") aoMudar({ ...p, alvo: v });
          if (chave === "nome" && v) aoMudar({ ...p, nome: v });
          if (chave === "preco") { const n = /^gr[aá]tis$|^gratuito$/i.test(v) ? 0 : lerValorEmReais(v); if (n !== null && n <= 100_000) aoMudar({ ...p, centavos: Math.round(n * 100), meia: n > 0 && p.meia }); }
          if (chave === "meia") aoMudar({ ...p, meia: v === "sim" });
          if (chave === "lugares") { const n = Number(v.replace(/\./g, "")); if (Number.isInteger(n) && n >= 1 && n <= 200_000) aoMudar({ ...p, lugares: n }); }
        }} partes={[
          setor, ": ", { chave: "preco", rotulo: "Preço", valor: p.centavos ? reais(p.centavos) : "0", mostrar: p.centavos ? undefined : "gratuito", vazio: "quanto", campo: { tipo: "dinheiro", max: 12, exemplo: "50" }, opcoes: p.centavos ? [{ value: "0", label: "Gratuito" }] : [] },
          ...(p.centavos ? [", ", { chave: "meia", rotulo: "Meia-entrada", valor: p.meia ? "sim" : "nao", vazio: "meia", opcoes: [{ value: "sim", label: `com meia a R$ ${reais(Math.round(p.centavos / 2))}` }, { value: "nao", label: "sem meia" }] } satisfies Lacuna] : []),
          ...(p.alvo === "novo" ? [", ", { chave: "lugares", rotulo: "Lugares", valor: p.lugares ? p.lugares.toLocaleString("pt-BR") : "", vazio: "quantos lugares", campo: { tipo: "numero", max: 7, depois: " lugares", exemplo: "300" }, opcoes: [] } satisfies Lacuna] : escolhido ? [`, ${escolhido.lugares.toLocaleString("pt-BR")} lugares`] : []),
        ]} />
      </div>
      <button type="button" disabled={travada} onClick={aoTirar} aria-label={`Tirar o preço de ${escolhido?.nome ?? (p.nome || "Geral")}`} title="Tirar este preço" className={`mt-0.5 grid size-9 flex-none place-items-center rounded-full text-black/40 transition hover:bg-black/[.05] hover:text-[#282525] ${FOCO}`}><X size={14} aria-hidden="true" /></button>
    </li>
  );
}

/** O arquivo mandado: grande ao tocar, para conferir o que está escrito. */
function Foto({ foto, nome, lendo }: { foto: string | null; nome: string; lendo?: boolean }) {
  const [grande, setGrande] = useState(false);
  if (!foto) return <div className="grid h-28 w-20 flex-none place-items-center rounded-xl bg-black/[.04] text-black/35 md:h-56 md:w-40"><FileImage size={22} aria-hidden="true" /></div>;
  return (
    <button type="button" disabled={lendo} onClick={() => setGrande(g => !g)} aria-expanded={grande} aria-label={grande ? "Diminuir o cartaz" : "Aumentar o cartaz"} title={nome}
      className={`relative block flex-none self-start overflow-hidden rounded-xl bg-black/[.04] ring-1 ring-black/[.08] ${grande ? "w-full max-w-xl cursor-zoom-out" : "w-20 enabled:cursor-zoom-in md:w-40"} ${FOCO}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- o arquivo que a pessoa acabou de escolher, ainda só no navegador dela */}
      <img src={foto} alt="O cartaz que você mandou" className={`w-full ${grande ? "max-h-[80vh] object-contain" : "max-h-28 object-cover object-top md:max-h-64"}`} />
      {lendo && <span aria-hidden="true" className="cartaz-varre absolute inset-x-0 top-0 h-1/3" />}
    </button>
  );
}

/**
 * O que a IA leu no cartaz, para conferir (o jeito "Mostrar", Luan, 24/12/2026): ao lado do cartaz, frases que se corrigem tocando. O que o cartaz não diz fica em amarelo, como
 * pergunta. Nada é gravado até "Criar", e o evento nasce em rascunho.
 */
export function CartazLido({ leitura, organizationId, nomeDaOrganizacao, aoFechar, aoTentar, aoTrocar, aoCriar }: {
  leitura: LeituraDoCartaz; organizationId: string; nomeDaOrganizacao: string; aoFechar: () => void; aoTentar: () => void; aoTrocar: () => void; aoCriar: (ids: string[]) => void;
}) {
  const caixa = useRef<HTMLElement>(null);
  // O cartão nasce no alto da página: quem mandou o arquivo lá de baixo precisa vê-lo.
  useEffect(() => { caixa.current?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }, []);
  if (leitura.passo === "lido") return <section ref={caixa} aria-label="O que li no cartaz" className={CAIXA}><Conferencia key={leitura.foto} leitura={leitura} organizationId={organizationId} nomeDaOrganizacao={nomeDaOrganizacao} aoFechar={aoFechar} aoTrocar={aoTrocar} aoCriar={aoCriar} /></section>;
  const lendo = leitura.passo === "lendo";
  return (
    <section ref={caixa} aria-label="Leitura do cartaz" className={CAIXA}>
      <div className="flex items-start gap-4">
        <Foto foto={leitura.foto} nome={leitura.nome} lendo={lendo} />
        <div className="min-w-0 flex-1">
          {lendo ? <div className="flex items-center gap-3"><PolvoCarregando tamanho={40} rotulo="Lendo o cartaz" /><p className="text-[1rem] text-[#282525]">Lendo o cartaz</p></div>
            : <p role="alert" className="text-[1rem] text-[#282525] [overflow-wrap:anywhere]">{leitura.erro}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            {!lendo && <button type="button" onClick={aoTrocar} className={FAZER_TOQUE}>Mandar outro</button>}
            {!lendo && <button type="button" onClick={aoTentar} className={SOLTO}>Tentar de novo</button>}
            <button type="button" onClick={aoFechar} className={SOLTO}>{lendo ? "Cancelar" : "Fechar"}</button>
          </div>
        </div>
      </div>
    </section>
  );
}

function Conferencia({ leitura, organizationId, nomeDaOrganizacao, aoFechar, aoTrocar, aoCriar }: { leitura: Extract<LeituraDoCartaz, { passo: "lido" }>; organizationId: string; nomeDaOrganizacao: string; aoFechar: () => void; aoTrocar: () => void; aoCriar: (ids: string[]) => void }) {
  const { casa, jaTem } = leitura;
  const [eventos, setEventos] = useState(leitura.eventos), [aberto, setAberto] = useState(0), [usarFoto, setUsarFoto] = useState(leitura.arte);
  const [criando, setCriando] = useState(false), [erro, setErro] = useState<string | null>(null);
  // A imagem que já subiu não sobe de novo se a pessoa precisar tentar outra vez.
  const enviada = useRef<string | null>(null);
  const i = Math.min(aberto, eventos.length - 1), e = eventos[i];
  const mudar = (novo: EventoLido) => { setErro(null); setEventos(lista => mudarEvento(lista, i, novo, casa)); };
  const partes = asPartesDoEvento(e, casa), repetido = jaTem.find(x => normalizar(x.titulo).trim() === normalizar(e.titulo).trim());
  const faltas = textoDasFaltas(planoDoEvento(e, casa).faltas), semNada = eventos.length > 1 && !faltas && eventos.some((x, k) => k !== i && planoDoEvento(x, casa).faltas.length);

  const criar = async () => {
    if (criando) return;
    setCriando(true);
    setErro(null);
    try {
      if (usarFoto) enviada.current ??= await guardarNaBiblioteca(organizationId, leitura.pagina, leitura.nome);
    } catch (x) {
      setErro(`${x instanceof ErroDaImagem ? x.message : "A imagem não subiu."} Nada foi criado. Dá para criar sem a imagem.`);
      setCriando(false);
      return;
    }
    const r = await criarDoCartaz(eventos, casa, usarFoto ? enviada.current ?? "" : "", { organizationId, nomeDaOrganizacao });
    if ("erro" in r) { setErro(r.erro); setCriando(false); return; }
    aoCriar(r.eventos);
  };

  return (
    <div className="flex flex-col gap-4 md:flex-row md:flex-wrap md:gap-6">
      <div className="flex flex-wrap items-center gap-3 md:max-w-full md:flex-col md:flex-nowrap md:items-start md:gap-2">
        <Foto foto={leitura.foto} nome={leitura.nome} />
        <div className="flex min-w-0 flex-col items-start">
          <button type="button" aria-pressed={usarFoto} disabled={criando} onClick={() => setUsarFoto(v => !v)} className={`${SOLTO} inline-flex items-center gap-1.5`}>
            <span aria-hidden="true" className={`grid size-4 flex-none place-items-center rounded border text-[0.625rem] leading-none ${usarFoto ? "border-[#7259B5] bg-[#7259B5] text-white" : "border-black/30"}`}>{usarFoto && "✓"}</span>
            {eventos.length > 1 ? "Imagem de todos" : "Imagem do evento"}
          </button>
          <button type="button" disabled={criando} onClick={aoTrocar} className={SOLTO}>Mandar outro</button>
        </div>
      </div>
      <div className="min-w-0 flex-1 basis-80 space-y-4">
        {eventos.length > 1 && (
          <ul aria-label="Eventos do cartaz" className="flex flex-wrap gap-1.5">
            {eventos.map((x, k) => (
              <li key={k} className={`flex max-w-full items-center rounded-full pl-1 ring-1 ring-inset ${k === i ? "bg-[#7259B5]/[.12] ring-[#7259B5]/50" : "bg-white ring-black/[.12]"}`}>
                <button type="button" aria-pressed={k === i} onClick={() => setAberto(k)} className={`flex min-h-9 min-w-0 items-center gap-1.5 rounded-full px-2 text-left text-[0.8125rem] text-[#282525] ${FOCO}`}>
                  <span className="truncate">{x.titulo}</span>
                  {planoDoEvento(x, casa).faltas.length > 0 && <span aria-label="falta algo" title="Falta algo" className="size-1.5 flex-none rounded-full bg-[#C98A1B]" />}
                </button>
                <button type="button" disabled={criando} aria-label={`Deixar ${x.titulo} de fora`} title="Deixar de fora" onClick={() => { setEventos(l => l.filter((_, n) => n !== k)); setAberto(a => (k < a ? a - 1 : a)); }} className={`grid size-9 flex-none place-items-center rounded-full text-black/40 transition hover:text-[#282525] ${FOCO}`}><X size={13} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
        {(e.avisos.length > 0 || repetido) && (
          <ul className="space-y-1 text-[0.8125rem] text-[#7A5200]">
            {e.avisos.map(a => <li key={a}>{a}</li>)}
            {repetido && <li>Você já tem um evento com esse nome. <Link href={`/ingressos/eventos/${repetido.id}`} className={`rounded underline underline-offset-2 ${FOCO}`}>Abrir</Link></li>}
          </ul>
        )}
        {/* A chave faz a lacuna aberta fechar ao trocar de evento. */}
        <FraseComLacunas key={`e${i}`} className={FRASE} partes={partes} travada={criando} aoMudar={(chave, v) => mudar(mudarParte(e, chave, v, casa))} />
        <Sessoes key={`s${i}`} e={e} aoMudar={mudar} travada={criando} />
        <div>
          {e.precos.length > 0 ? (
            <ul aria-label="Preços" className="space-y-1.5">
              {e.precos.map((p, k) => <Preco key={`${i}-${k}-${e.precos.length}`} p={p} e={e} casa={casa} travada={criando} aoTirar={() => mudar({ ...e, precos: e.precos.filter((_, n) => n !== k) })} aoMudar={novo => mudar({ ...e, precos: e.precos.map((x, n) => (n === k ? novo : x)) })} />)}
            </ul>
          ) : (
            <FraseComLacunas key={`p${i}`} className={FRASE} travada={criando} partes={["Ingresso a ", { chave: "preco", rotulo: "Preço", valor: "", vazio: "quanto", campo: { tipo: "dinheiro", max: 12, exemplo: "50" }, opcoes: [{ value: "0", label: "Gratuito" }] }, "."]} aoMudar={(_, v) => {
              const n = lerValorEmReais(v), setores = setoresDoEvento(e, casa);
              if (n !== null && n <= 100_000) mudar({ ...e, precos: [{ nome: "Geral", centavos: Math.round(n * 100), meia: n > 0, alvo: !setores.length ? "novo" : setores.length === 1 ? setores[0].id : "todos", lugares: null }] });
            }} />
          )}
          {e.outros && <p className="mt-2 text-[0.8125rem] text-black/60 [overflow-wrap:anywhere]">O cartaz também traz “{e.outros}”. Isso você acrescenta depois, em Ingressos.</p>}
        </div>
        {e.descricao && (
          <div className="text-[0.875rem] text-black/65">
            <p className="line-clamp-3 whitespace-pre-line [overflow-wrap:anywhere]">{e.descricao}</p>
            <button type="button" disabled={criando} onClick={() => mudar({ ...e, descricao: "" })} className={`${SOLTO} -ml-2.5`}>Tirar a descrição</button>
          </div>
        )}
        <div className="space-y-2 border-t border-black/[.07] pt-4">
          {erro ? <p role="alert" className="text-[0.8125rem] text-[#B23B3B]">{erro}</p>
            : faltas ? <p className="text-[0.8125rem] text-[#7A5200]">{faltas}. Dá para criar assim e completar depois.</p>
            : semNada ? <p className="text-[0.8125rem] text-[#7A5200]">Falta algo nos eventos com o ponto amarelo. Dá para criar assim e completar depois.</p> : null}
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={() => void criar()} disabled={criando} aria-busy={criando || undefined} className={`${FAZER_TOQUE} inline-flex items-center gap-2`}>{criando && <PolvoCarregando tamanho={20} claro enfeite />}{criando ? "Criando" : rotuloDeCriar(eventos, casa)}</button>
            <button type="button" onClick={aoFechar} disabled={criando} className={SOLTO}>Agora não</button>
            <span className="text-[0.75rem] text-black/55">Nasce em rascunho</span>
          </div>
        </div>
      </div>
    </div>
  );
}

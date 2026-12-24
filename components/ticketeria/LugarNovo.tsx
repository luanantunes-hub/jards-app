"use client";

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { CornerDownLeft, Mic, Plus, Square } from "lucide-react";
import { carregarMunicipios } from "@/components/prestacao/objeto/MunicipioCombobox";
import { DuvidaDoChat } from "@/components/ticketeria/DuvidaDoChat";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { FAZER_TOQUE, FOLHA, Grupo, OPCAO, OPCAO_ESCOLHIDA, PassoComNumero, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { PlantaViva } from "@/components/ticketeria/PlantaViva";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";
import { MiniDaSala } from "@/components/ticketeria/SalaDoEspaco";
import { criarLugar, type LugarCriado } from "@/components/ticketeria/criar-lugar";
import { perguntarATela, useReescrita, type PerguntarATela } from "@/components/ticketeria/useReescrita";
import { createClient } from "@/lib/supabase/client";
import { acharNaLista } from "@/lib/ticketeria/cidades";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { COMECOS_DE_SALA } from "@/lib/ticketeria/descrever-sala";
import { useDitado } from "@/lib/ticketeria/ditado";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { cidadeDita, comMaisUma, comMedida, comNomeNovo, contarDoLugar, desenharLugar, EXEMPLOS_DE_LUGAR, JEITOS_DAS_FILEIRAS, LUGAR_VAZIO, medidasDaParte, partesDaFrase, PECAS_DO_LUGAR, quantosCabem, quantosDaParte, type AcharCidade, type LugarNovo as Lugar, type ParteDoLugar } from "@/lib/ticketeria/lugar-novo";

const COMECOS = COMECOS_DE_SALA.map(c => { const partes = partesDaFrase(c.frase); const { desenho } = desenharLugar(partes); return { nome: c.nome, partes, /** Sem as cores dos setores: aqui nada foi escolhido ainda. */ desenho: { ...desenho, cores: Object.fromEntries(Object.keys(desenho.cores).map(k => [k, "#8C847B"])) } }; });
const n = (v: number) => v.toLocaleString("pt-BR");
const REDONDO = "grid size-9 flex-none place-items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]";

/**
 * Um lugar novo, feito ali mesmo (Luan, 24/12/2026: "interação amável, simples e semi-lúdica com os locais, multifocal, não restringindo a uma única entrada").
 * Dá para escrever só o nome, colar o endereço, falar, contar como ele é ou montar tocando nas peças, em qualquer ordem, e o desenho toma forma junto. Só o nome é
 * obrigatório: o resto se completa depois, em Espaços.
 */
export function LugarNovo({ organizationId, rotuloDeCriar, avisos, aoCriar, aoFechar }: {
  organizationId: string; rotuloDeCriar: string; /** O que saber antes de confirmar, com ou sem a lotação dita. */ avisos?: (temLotacao: boolean) => readonly string[]; /** Usa o lugar recém-criado; devolve o que deu errado. */ aoCriar: (l: LugarCriado) => Promise<string | null>; aoFechar: () => void;
}) {
  const id = useId(), campo = useRef<HTMLInputElement>(null);
  const [lugar, setLugar] = useState<Lugar>(LUGAR_VAZIO), [antes, setAntes] = useState<Lugar[]>([]), [feito, setFeito] = useState<string | null>(null);
  const [texto, setTexto] = useState(""), [duvida, setDuvida] = useState<Duvida | null>(null), [erro, setErro] = useState<string | null>(null);
  const [parteTocada, setParteTocada] = useState<string | null>(null), [pensando, setPensando] = useState(false), [criando, setCriando] = useState(false);
  // A lista de cidades chega logo depois da tela: quem cola o endereço antes disso espera por ela um instante, senão a cidade viraria parte do nome.
  const cidades = useRef<AcharCidade>(() => []), lista = useRef<Promise<void> | null>(null);
  useEffect(() => { lista.current = carregarMunicipios().then(t => { cidades.current = acharNaLista(t); }).catch(() => undefined); }, []);
  const comCidades = () => Promise.race([lista.current, new Promise<void>(r => setTimeout(r, 2500))]);
  const ditado = useDitado(t => { setTexto(t); setErro(null); }, setErro);
  const loja = useRef<string | null>(null);
  const [perguntar] = useState(() => { const pela: PerguntarATela = async (frase, nomes, montagem) => {
    loja.current ??= (await clienteDaTicketeria(createClient()).from("ticketeria_lojas").select("id").eq("organization_id", organizationId).maybeSingle()).data?.id ?? null;
    return loja.current ? perguntarATela(loja.current, "sala")(frase, nomes, montagem) : { desligada: true };
  }; return pela; });
  const reescrever = useReescrita({ perguntar, avisarDuvida: setDuvida, saidas: EXEMPLOS_DE_LUGAR.map(x => ({ rotulo: x, frase: x })) });

  const desenhado = useMemo(() => desenharLugar(lugar.partes), [lugar.partes]);
  const cabem = quantosCabem(lugar.partes), parte = lugar.partes.find(p => p.nome === parteTocada) ?? null, ocupado = criando || pensando;
  const mudar = (novo: Lugar, marca: string | null = null) => { if (novo === lugar) return; setAntes(a => [...a.slice(-29), lugar]); setLugar(novo); setFeito(marca); setErro(null); };
  const mudarPartes = (partes: ParteDoLugar[], marca: string | null = null) => mudar({ ...lugar, partes }, marca);
  const mudarParte = (nova: ParteDoLugar) => mudarPartes(lugar.partes.map(p => (p.nome === nova.nome ? nova : p)));
  const desfazer = () => { const volta = antes.at(-1); if (!volta) return; setAntes(a => a.slice(0, -1)); setLugar(volta); setFeito(null); setDuvida(null); setErro(null); };

  /** Lê a frase e devolve o lugar já com ela; null: ficou uma pergunta aberta. */
  const contar = async (frase: string, pelaIA = false): Promise<Lugar | null> => {
    await comCidades();
    const r = contarDoLugar(lugar, frase, cidades.current);
    setDuvida(null);
    setErro(null);
    if (r.tipo === "mudou") {
      mudar(r.lugar, r.feito ? r.feito.charAt(0).toUpperCase() + r.feito.slice(1) : null);
      setTexto("");
      if (r.falta) setDuvida({ frase, ...r.falta });
      const nova = r.lugar.partes.find(p => !lugar.partes.some(x => x.nome === p.nome));
      if (nova) setParteTocada(null);
      return r.falta ? null : r.lugar;
    }
    if (r.sala && !pelaIA) {
      setPensando(true);
      let achou: Lugar | null = null;
      const s = await reescrever(frase, { nomes: lugar.partes.map(p => p.nome), tentar: async comando => { achou = await contar(comando, true); return achou !== null; } });
      setPensando(false);
      if (s.conversar) setDuvida({ frase, pergunta: r.pergunta, opcoes: r.opcoes });
      if (achou) setTexto("");
      return achou;
    }
    setDuvida({ frase, pergunta: r.pergunta, opcoes: r.opcoes });
    return null;
  };
  const enviar = (e: FormEvent) => { e.preventDefault(); if (ditado.ouvindo) ditado.parar(); // O que não foi entendido fica marcado no campo: escrever ou colar de novo troca, sem precisar apagar.
    if (texto.trim() && !ocupado) void contar(texto).then(l => { if (!l) campo.current?.select(); }); };
  const criar = async () => {
    // O que ficou escrito no campo também conta, mesmo sem ter apertado Enter.
    const pronto = texto.trim() ? await contar(texto) : lugar;
    if (!pronto) return;
    if (!pronto.nome.trim()) { setErro("Falta só o nome do lugar."); campo.current?.focus(); return; }
    setCriando(true);
    setErro(null);
    const criado = await criarLugar(organizationId, pronto);
    if ("erro" in criado) { setErro(criado.erro); setCriando(false); return; }
    const falha = await aoCriar(criado);
    // Não deu para usar o lugar: ele não fica sobrando.
    if (falha) { await criado.desfazer(); setErro(`${falha} O lugar não foi criado.`); setCriando(false); }
  };
  const acharCidade = async (escrito: string) => {
    await comCidades();
    const c = cidadeDita(escrito, cidades.current);
    mudar({ ...lugar, cidade: c.cidade, uf: c.uf });
    setDuvida(c.falta ? { frase: escrito, ...c.falta } : null);
  };

  return (
    <section aria-label="Novo lugar" aria-busy={ocupado || undefined} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); if (parte) setParteTocada(null); else aoFechar(); } }} className={`painel-entra @container px-3 py-4 sm:px-5 ${FOLHA}`}>
      <div className="grid gap-x-8 gap-y-4 @min-[46rem]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] @min-[46rem]:grid-rows-[auto_1fr]">
        <div className="min-w-0 space-y-3">
          <FraseComLacunas travada={criando} className="text-[1.0625rem]" aoMudar={(chave, v) => { if (chave === "cidade") void acharCidade(v); else mudar({ ...lugar, [chave]: v }); }} partes={[
            { chave: "nome", rotulo: "Nome do lugar", valor: lugar.nome, opcoes: [], vazio: "Nome do lugar", campo: { tipo: "texto", exemplo: "Teatro da Praça", max: 200 } }, " fica em ",
            { chave: "cidade", rotulo: "Cidade", valor: lugar.uf ? `${lugar.cidade}/${lugar.uf}` : lugar.cidade, opcoes: [], vazio: "qual cidade", opcional: true, mostrar: lugar.cidade ? (lugar.uf ? `${lugar.cidade}, ${lugar.uf}` : lugar.cidade) : lugar.uf || undefined, campo: { tipo: "texto", exemplo: "Curitiba", max: 120 } }, ", e o endereço é ",
            { chave: "endereco", rotulo: "Endereço", valor: lugar.endereco, opcoes: [], vazio: "qual rua", opcional: true, campo: { tipo: "texto", exemplo: "Rua XV de Novembro, 971", max: 300 } }, ...(cabem ? [`. Recebe ${n(cabem)} ${cabem === 1 ? "pessoa" : "pessoas"}`] : []),
          ]} />
          <form onSubmit={enviar} className="flex min-h-12 items-center gap-1 rounded-2xl bg-white pl-4 pr-1.5 ring-1 ring-inset ring-black/[.16] transition focus-within:ring-2 focus-within:ring-[#282525]/50">
            <label htmlFor={id} className="sr-only">Escreva o nome, cole o endereço ou conte como o lugar é</label>
            <input ref={campo} id={id} autoFocus value={texto} disabled={criando} maxLength={500} autoComplete="off" placeholder={ditado.ouvindo ? "Ouvindo…" : lugar.nome ? "Quantos cabem?" : "Conte sobre o lugar"} onChange={e => { setTexto(e.target.value); setErro(null); }}
              // O endereço colado do mapa vem em linhas, e o campo as juntaria sem espaço.
              onPaste={e => { const colado = e.clipboardData.getData("text/plain"); if (!/[\r\n]/.test(colado.trim())) return; e.preventDefault(); const { selectionStart: a, selectionEnd: b } = e.currentTarget; setTexto(t => `${t.slice(0, a ?? t.length)}${colado.trim().replace(/\s*[\r\n]+\s*/g, ", ")}${t.slice(b ?? t.length)}`.slice(0, 500)); }}
              className="h-12 min-w-0 flex-1 border-0 bg-transparent p-0 text-[0.9375rem] text-[#282525] outline-none placeholder:text-black/50" />
            {ditado.suportado && <button type="button" onClick={ditado.ouvindo ? ditado.parar : ditado.comecar} aria-label={ditado.ouvindo ? "Parar de ouvir" : "Falar"} aria-pressed={ditado.ouvindo} className={`${REDONDO} ${ditado.ouvindo ? "bg-black/[.08] text-[#282525]" : "text-black/55 hover:bg-black/5 hover:text-[#282525]"}`}>{ditado.ouvindo ? <Square size={12} fill="currentColor" aria-hidden="true" /> : <Mic size={17} aria-hidden="true" />}</button>}
            <button type="submit" disabled={ocupado} aria-label={pensando ? "Pensando" : "Pôr no lugar"} className={`${REDONDO} ${texto.trim() || pensando ? "bg-[#1C0E33] text-white" : "text-black/40"}`}>{pensando ? <PolvoCarregando tamanho={20} claro enfeite /> : <CornerDownLeft size={15} aria-hidden="true" />}</button>
          </form>
          {duvida && <DuvidaDoChat duvida={duvida} aoFechar={() => setDuvida(null)} aoResponder={f => { void contar(f); campo.current?.focus(); }} />}
          <p role="status" className="flex min-h-7 flex-wrap items-center gap-x-1 text-[0.75rem] text-black/60">
            {feito && <span className="painel-entra">Anotei: {feito}</span>}
            {!feito && antes.length === 0 && "Escreva só o nome, cole o endereço ou conte, por exemplo, que tem 12 mesas de 6"}
            {antes.length > 0 && <button type="button" disabled={ocupado} onClick={desfazer} className={SOLTO}>Desfazer</button>}
          </p>
        </div>

        <div className="min-w-0 @min-[46rem]:col-start-2 @min-[46rem]:row-span-2 @min-[46rem]:row-start-1">
          {lugar.partes.length === 0 ? (
            <div role="group" aria-label="Como é o lugar">
              <p className="mb-2 text-[0.75rem] text-black/60">Toque no que mais se parece com ele, se quiser</p>
              <div className="grid grid-cols-2 gap-2">
                {COMECOS.map(c => (
                  <button key={c.nome} type="button" disabled={ocupado} onClick={() => { mudarPartes(c.partes); setParteTocada(c.partes[0].nome); }} className={`${OPCAO} flex min-w-0 flex-col items-center gap-1.5 px-2 py-2.5`}>
                    <MiniDaSala desenho={c.desenho} className="h-16 w-full" /><span>{c.nome}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#F7F7F5] p-2"><PlantaViva desenhado={desenhado} escolhida={parteTocada} aoEscolher={nome => setParteTocada(p => (p === nome ? null : nome))} className="mx-auto h-56 w-full @min-[46rem]:h-80" /></div>
              {desenhado.avisos.map(a => <p key={a} className="text-[0.75rem] text-[#8A5A0B]">{a}</p>)}
            </div>
          )}
        </div>

        {/* No celular vem depois do desenho; na tela larga, embaixo do campo, com o desenho ao lado. */}
        <div className="min-w-0 space-y-3">
          {lugar.partes.length > 0 && (<>
            <div role="group" aria-label="As partes do lugar" className="flex flex-wrap gap-1.5">
              {lugar.partes.map(p => <button key={p.nome} type="button" aria-pressed={parteTocada === p.nome} onClick={() => setParteTocada(t => (t === p.nome ? null : p.nome))} className={`${parteTocada === p.nome ? OPCAO_ESCOLHIDA : OPCAO} max-w-full truncate`}>{p.nome} <span className="tabular-nums text-black/60">{n(quantosDaParte(p))}</span></button>)}
            </div>
            {parte && (
              <div key={parte.nome} role="group" aria-label={parte.nome} className="painel-entra space-y-2.5">
                <FraseComLacunas travada={criando} className="text-[1.0625rem]" aoMudar={(_, v) => { const partes = comNomeNovo(lugar.partes, parte.nome, v); mudarPartes(partes); setParteTocada(partes[lugar.partes.indexOf(parte)].nome); }} partes={["Esta parte se chama ", { chave: "nome", rotulo: "Nome desta parte", valor: parte.nome, opcoes: ["Plateia", "Balcão", "Mezanino", "Pista", "Área VIP"].filter(x => !lugar.partes.some(p => p.nome === x)).map(x => ({ value: x, label: x })), vazio: "nome", campo: { tipo: "texto", exemplo: "Balcão", max: 110 } }]} />
                {medidasDaParte(parte).map(m => <PassoComNumero key={m.chave} rotulo={m.rotulo} valor={m.valor} passo={m.passo} min={m.min} max={m.max} mostrar={n} ler={t => { const v = Number(t.replace(/\D/g, "")); return v > 0 ? v : null; }} unidade="" aoMudar={v => mudarParte(comMedida(parte, m.chave, v))} />)}
                {parte.forma === "fileiras" && <Grupo rotulo="Jeito" opcoes={JEITOS_DAS_FILEIRAS} valor={parte.estilo} aoEscolher={estilo => mudarParte({ ...parte, estilo })} />}
                <button type="button" onClick={() => { mudarPartes(lugar.partes.filter(p => p !== parte), `${parte.nome} saiu`); setParteTocada(null); }} className={`${SOLTO} -ml-2.5`}>Tirar {parte.nome}</button>
              </div>
            )}
          </>)}
          <div role="group" aria-label="Pôr no lugar" className="flex flex-wrap gap-1.5">
            {PECAS_DO_LUGAR.map(p => <button key={p.nome} type="button" disabled={ocupado} onClick={() => { const partes = comMaisUma(lugar.partes, p.parte); mudarPartes(partes); setParteTocada(partes.at(-1)!.nome); }} className={`${OPCAO} inline-flex items-center gap-1.5`}><Plus size={13} aria-hidden="true" className="text-black/55" />{p.nome}</button>)}
          </div>
        </div>
      </div>
      <div className="mt-4 space-y-2">
        {avisos?.(lugar.partes.length > 0).map(a => <p key={a} className="text-[0.8125rem] text-[#282525]">{a}</p>)}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={ocupado} onClick={() => void criar()} className={`${FAZER_TOQUE} max-w-full py-2 text-left`}>{criando ? "Criando…" : rotuloDeCriar}</button>
          <button type="button" disabled={criando} onClick={aoFechar} className={SOLTO}>Agora não</button>
        </div>
        {erro && <p role="alert" className="text-[0.75rem] text-[#B23B3B]">{erro}</p>}
      </div>
    </section>
  );
}

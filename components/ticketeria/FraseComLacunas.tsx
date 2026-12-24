"use client";

import { useId, useRef, useState } from "react";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]";
export type Lacuna = {
  chave: string; /** O que a lacuna pede, para quem ouve a tela: "Para quem". */ rotulo: string; valor: string; opcoes: readonly { value: string; label: string }[]; /** O que aparece quando nada foi escolhido. */ vazio: string;
  /** Dá para escrever, além de escolher. As `opcoes` viram sugestões. */ campo?: { tipo: "texto" | "data" | "dinheiro" | "numero" | "decimal"; exemplo?: string; max?: number; /** Vai colado no valor: "%". */ depois?: string; /** Data mais cedo que vale. */ min?: string };
  /** Dá para marcar mais de uma: `aoMudar` recebe a que foi tocada. */ marcadas?: readonly string[];
  /** O valor é comprido para a frase (um endereço): como ele aparece nela. */ mostrar?: string;
  /** Pode ficar vazia: sem o tom de "falta isto". */ opcional?: true;
};

const dia = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : iso);
/** Como o valor aparece dentro da frase. */
export function textoDaLacuna(l: Lacuna): string | undefined {
  if (l.mostrar) return l.mostrar;
  if (l.marcadas) { const nomes = l.opcoes.filter(o => l.marcadas?.includes(o.value)).map(o => o.label); return nomes.length ? (nomes.length < 2 ? nomes[0] : `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`) : undefined; }
  const pronta = l.opcoes.find(o => o.value === l.valor)?.label;
  if (pronta || !l.campo) return pronta;
  const v = l.valor.trim();
  if (!v) return undefined;
  return l.campo.tipo === "data" ? dia(v) : l.campo.tipo === "dinheiro" ? (/^r\$/i.test(v) ? v : `R$ ${v}`) : `${v}${l.campo.depois ?? ""}`;
}

/**
 * Uma frase com lacunas no lugar de um formulário (padrão Madlibs do shapeof.ai): a pessoa lê o que vai acontecer e toca só no que quer trocar. As opções e o campo
 * de escrever abrem logo abaixo da frase, sem lista flutuante. Só desenho: quem usa diz as partes e o que muda.
 */
export function FraseComLacunas({ partes, aoMudar, travada, className = "text-[1.0625rem] sm:text-[1.1875rem]" }: { partes: readonly (string | Lacuna)[]; aoMudar: (chave: string, valor: string) => void; travada?: boolean; className?: string }) {
  const [aberta, setAberta] = useState<string | null>(null);
  const id = useId();
  const frase = useRef<HTMLParagraphElement>(null);
  const lacuna = travada ? undefined : partes.find((p): p is Lacuna => typeof p !== "string" && p.chave === aberta);
  const fechar = (chave: string) => { setAberta(null); requestAnimationFrame(() => frase.current?.querySelector<HTMLElement>(`[data-lacuna="${chave}"]`)?.focus({ preventScroll: true })); };
  return (
    <div onKeyDown={e => { if (e.key === "Escape" && aberta) { e.stopPropagation(); fechar(aberta); } }}>
      <p ref={frase} className={`leading-[1.9] text-[#282525] ${className}`}>
        {partes.map((p, i) => {
          if (typeof p === "string") return <span key={i}>{p}</span>;
          const texto = textoDaLacuna(p);
          return (
            <button key={p.chave} type="button" data-lacuna={p.chave} disabled={travada} aria-expanded={aberta === p.chave} aria-controls={aberta === p.chave ? id : undefined} aria-label={`${p.rotulo}: ${texto ?? (p.opcional ? p.vazio : "falta escolher")}. Trocar`} onClick={() => setAberta(a => (a === p.chave ? null : p.chave))}
              className={`inline rounded-md border-b-2 box-decoration-clone px-1.5 py-0.5 text-left transition [overflow-wrap:anywhere] disabled:cursor-default ${aberta === p.chave ? "border-[#7259B5] bg-[#7259B5]/[.16]" : texto ? "border-[#7259B5]/35 bg-[#7259B5]/[.07] enabled:hover:bg-[#7259B5]/[.14]" : p.opcional ? "border-black/20 bg-black/[.03] text-black/50 enabled:hover:bg-black/[.06]" : "border-[#B07A14]/50 bg-[#B07A14]/[.08] text-[#8A5A00]"} ${FOCO}`}>{texto ?? p.vazio}</button>
          );
        })}
      </p>
      {lacuna && (
        <div id={id} role="group" aria-label={lacuna.rotulo} className="painel-entra mt-2 flex max-h-64 flex-wrap items-center gap-1.5 overflow-y-auto rounded-xl bg-white p-2 ring-1 ring-black/[.08]">
          {lacuna.campo && <CampoDaLacuna key={lacuna.chave} lacuna={lacuna} aoGravar={v => { if (v !== lacuna.valor) aoMudar(lacuna.chave, v); }} aoFechar={() => fechar(lacuna.chave)} />}
          {lacuna.opcoes.map(o => {
            const marcada = lacuna.marcadas ? lacuna.marcadas.includes(o.value) : o.value === lacuna.valor;
            return (
              <button key={o.value} type="button" aria-pressed={marcada} onMouseDown={lacuna.campo ? e => e.preventDefault() : undefined} onClick={() => { aoMudar(lacuna.chave, o.value); if (!lacuna.marcadas) fechar(lacuna.chave); }}
                className={`min-h-9 rounded-full border px-3 py-1 text-left text-[0.8125rem] leading-tight text-[#282525] transition [overflow-wrap:anywhere] ${marcada ? "border-[#7259B5]/60 bg-[#7259B5]/[.1]" : "border-black/[.12] bg-white hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06]"} ${FOCO}`}>{o.label}</button>
            );
          })}
          {lacuna.opcoes.length === 0 && !lacuna.campo && <p className="px-2 py-1.5 text-[0.8125rem] text-black/55">Nada para escolher ainda</p>}
        </div>
      )}
    </div>
  );
}

/** O campo de escrever da lacuna: grava com Enter, com OK ou ao sair dele. */
function CampoDaLacuna({ lacuna, aoGravar, aoFechar }: { lacuna: Lacuna; aoGravar: (v: string) => void; aoFechar: () => void }) {
  const campo = lacuna.campo!;
  const [texto, setTexto] = useState(lacuna.valor);
  const desistiu = useRef(false);
  const gravar = () => { if (!desistiu.current) aoGravar(texto.trim()); };
  return (
    <span className="flex min-w-0 flex-1 basis-56 items-center gap-1.5">
      <input autoFocus aria-label={lacuna.rotulo} type={campo.tipo === "data" ? "date" : "text"} inputMode={campo.tipo === "dinheiro" || campo.tipo === "decimal" ? "decimal" : campo.tipo === "numero" ? "numeric" : undefined} min={campo.min} maxLength={campo.tipo === "data" ? undefined : campo.max} placeholder={campo.exemplo} value={texto}
        onChange={e => setTexto(e.target.value)} onBlur={gravar} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); gravar(); desistiu.current = true; aoFechar(); } else if (e.key === "Escape") desistiu.current = true; }}
        className="h-10 min-w-0 flex-1 rounded-xl border border-black/[.12] bg-white px-3 text-[0.875rem] text-[#282525] outline-none transition placeholder:text-black/30 focus:border-[#7259B5]/40 focus:ring-2 focus:ring-[#7259B5]/10" />
      <button type="button" onMouseDown={e => e.preventDefault()} onClick={() => { gravar(); desistiu.current = true; aoFechar(); }} className={`h-10 flex-none rounded-xl bg-[#1C0E33] px-3.5 text-[0.8125rem] text-white transition hover:bg-[#2a1748] ${FOCO}`}>OK</button>
    </span>
  );
}

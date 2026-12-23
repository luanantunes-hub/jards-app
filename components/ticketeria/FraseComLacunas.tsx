"use client";

import { useId, useState } from "react";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]";
export type Lacuna = { chave: string; /** O que a lacuna pede, para quem ouve a tela: "Para quem". */ rotulo: string; valor: string; opcoes: readonly { value: string; label: string }[]; /** O que aparece quando nada foi escolhido. */ vazio: string };

/**
 * Uma frase com lacunas no lugar de um formulário (padrão Madlibs do shapeof.ai): a pessoa lê o que vai acontecer e toca só no que quer trocar. As opções abrem logo
 * abaixo da frase, sem lista flutuante. Só desenho: quem usa diz as partes e o que muda.
 */
export function FraseComLacunas({ partes, aoMudar, travada, className = "text-[1.0625rem] sm:text-[1.1875rem]" }: { partes: readonly (string | Lacuna)[]; aoMudar: (chave: string, valor: string) => void; travada?: boolean; className?: string }) {
  const [aberta, setAberta] = useState<string | null>(null);
  const id = useId();
  const lacuna = travada ? undefined : partes.find((p): p is Lacuna => typeof p !== "string" && p.chave === aberta);
  return (
    <div onKeyDown={e => { if (e.key === "Escape" && aberta) { e.stopPropagation(); setAberta(null); } }}>
      <p className={`leading-[1.9] text-[#282525] ${className}`}>
        {partes.map((p, i) => {
          if (typeof p === "string") return <span key={i}>{p}</span>;
          const texto = p.opcoes.find(o => o.value === p.valor)?.label;
          return (
            <button key={p.chave} type="button" disabled={travada} aria-expanded={aberta === p.chave} aria-controls={aberta === p.chave ? id : undefined} aria-label={`${p.rotulo}: ${texto ?? "falta escolher"}. Trocar`} onClick={() => setAberta(a => (a === p.chave ? null : p.chave))}
              className={`inline rounded-md border-b-2 box-decoration-clone px-1.5 py-0.5 text-left transition [overflow-wrap:anywhere] disabled:cursor-default ${aberta === p.chave ? "border-[#7259B5] bg-[#7259B5]/[.16]" : texto ? "border-[#7259B5]/35 bg-[#7259B5]/[.07] enabled:hover:bg-[#7259B5]/[.14]" : "border-[#B07A14]/50 bg-[#B07A14]/[.08] text-[#8A5A00]"} ${FOCO}`}>{texto ?? p.vazio}</button>
          );
        })}
      </p>
      {lacuna && (
        <div id={id} role="group" aria-label={lacuna.rotulo} className="painel-entra mt-2 flex max-h-56 flex-wrap gap-1.5 overflow-y-auto rounded-xl bg-white p-2 ring-1 ring-black/[.08]">
          {lacuna.opcoes.map(o => (
            <button key={o.value} type="button" aria-pressed={o.value === lacuna.valor} onClick={() => { aoMudar(lacuna.chave, o.value); setAberta(null); }}
              className={`min-h-9 rounded-full border px-3 py-1 text-left text-[0.8125rem] leading-tight text-[#282525] transition [overflow-wrap:anywhere] ${o.value === lacuna.valor ? "border-[#7259B5]/60 bg-[#7259B5]/[.1]" : "border-black/[.12] bg-white hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06]"} ${FOCO}`}>{o.label}</button>
          ))}
          {lacuna.opcoes.length === 0 && <p className="px-2 py-1.5 text-[0.8125rem] text-black/55">Nada para escolher ainda</p>}
        </div>
      )}
    </div>
  );
}

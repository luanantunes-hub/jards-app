"use client";

import { useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { OPCAO, OPCAO_ESCOLHIDA, Passo, SOLTO } from "@/components/ticketeria/PecasDoToque";
import { emCentavos, lerValorEmReais } from "@/lib/producao/dinheiro";
import { podeTerMeia, semPreco } from "@/lib/ticketeria/catalogo";
import { textoDosPrecos, type IngressoPronto, type SugestaoDePreco } from "@/lib/ticketeria/costume-da-casa";
import { SEM_AJUSTE, ajustarPrecos, faixaDePreco, linhasDePreco, mesmoPreco, passoDoPreco, precoAceito, textoDoValor, type AjusteDePreco } from "@/lib/ticketeria/precos-por-setor";

// O preço é sempre a mesma peça na lista de eventos: cada setor com o valor dele à vista, no mais e menos ou escrevendo em cima. Já vem com o do último evento da casa.

type Setor = { id: string; nome: string; lugares: number };
const COMUNS = [3000, 5000, 8000, 12000, 0];
const lugares = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "lugar" : "lugares"}`;

/** O valor de um setor: mais, menos, ou escrever nele mesmo. */
export function LinhaDoPreco({ nome, detalhe, valor, aoMudar, desabilitado }: { nome: string; detalhe?: string; /** Null: sem preço ainda. */ valor: number | null; aoMudar: (centavos: number) => void; desabilitado?: boolean }) {
  const mostrar = valor === null ? "" : textoDoValor(valor);
  return (
    <Passo rotulo={nome} detalhe={detalhe} largo menos={`${nome}: baixar o preço`} mais={`${nome}: subir o preço`} semMenos={desabilitado || !valor} semMais={desabilitado} aoMenos={() => aoMudar(passoDoPreco(valor, -1))} aoMais={() => aoMudar(passoDoPreco(valor, 1))}>
      <input key={mostrar} aria-label={`Preço, ${nome}`} inputMode="decimal" maxLength={12} disabled={desabilitado} defaultValue={mostrar} placeholder="Que preço?" onFocus={e => e.currentTarget.select()} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
        onBlur={e => { const t = e.currentTarget.value.trim(), r = /^gr[aá]t/i.test(t) ? 0 : lerValorEmReais(t), c = r === null ? null : emCentavos(r); if (!t || c === null || !precoAceito(c) || c === valor) { e.currentTarget.value = mostrar; return; } aoMudar(c); }}
        className={`h-10 w-24 rounded-lg border-0 text-center text-[0.9375rem] tabular-nums text-[#282525] outline-none transition placeholder:text-[0.8125rem] placeholder:text-[#8A5A0B] focus:bg-white focus:ring-2 focus:ring-[#7259B5]/40 ${valor === null ? "bg-[#8A5A0B]/[.08]" : "bg-transparent hover:bg-black/[.03]"}`} />
    </Passo>
  );
}

/** Guarda a escolha: de que evento da casa veio, o que a pessoa trocou, e os ingressos prontos para gravar. */
export function usePrecosDosSetores(setores: readonly Setor[], sugestoes: readonly SugestaoDePreco[]) {
  const [qual, setQual] = useState<string | null>(null), [ajuste, setAjuste] = useState<AjusteDePreco>(SEM_AJUSTE);
  const sugestao = sugestoes.find(s => s.texto === qual) ?? sugestoes[0] ?? null, { prontos, faltam } = ajustarPrecos(setores, sugestao?.prontos ?? [], ajuste);
  return {
    prontos, faltam, texto: textoDosPrecos(prontos, setores), limpar: () => { setQual(null); setAjuste(SEM_AJUSTE); },
    peca: { setores, sugestoes, prontos, faltam, sugestao, ajuste, aoAjustar: setAjuste, aoUsar: (s: SugestaoDePreco) => { setQual(s.texto); setAjuste(SEM_AJUSTE); } },
  };
}

export function PrecosDosSetores({ setores, sugestoes, prontos, faltam, sugestao, ajuste, aoAjustar, aoUsar, desabilitado, children }: {
  setores: readonly Setor[]; sugestoes: readonly SugestaoDePreco[]; prontos: readonly IngressoPronto[]; faltam: readonly Setor[]; sugestao: SugestaoDePreco | null; ajuste: AjusteDePreco; aoAjustar: (a: AjusteDePreco) => void; aoUsar: (s: SugestaoDePreco) => void; desabilitado?: boolean; /** Vai na última linha, ao lado da meia. */ children?: ReactNode;
}) {
  const [separado, setSeparado] = useState(false), linhas = linhasDePreco(setores, prontos), juntas = mesmoPreco(linhas) && !separado, mexeu = ajuste !== SEM_AJUSTE;
  const mudar = (ids: readonly string[], centavos: number) => aoAjustar({ ...ajuste, precos: { ...ajuste.precos, ...Object.fromEntries(ids.map(id => [id, centavos])) } });
  const pagos = prontos.filter(p => podeTerMeia(p.categoria) && !semPreco(p.categoria)), comMeia = pagos.filter(p => p.meia), todosComMeia = comMeia.length === pagos.length;
  // Só parte dos setores tem meia: o botão diz quais, e o toque põe em todos.
  const ondeHaMeia = [...new Set(comMeia.map(p => setores.find(s => s.id === p.setor_id)?.nome))].join(", ");
  const deQuem = (s: SugestaoDePreco) => (s.de === "este evento" ? "o outro lugar" : s.de);
  return (
    <div className="min-w-0">
      {sugestoes.length > 1 ? (
        <div role="group" aria-label="Igual a" className="mb-2 flex flex-wrap items-center gap-1.5">
          <span className="mr-0.5 text-[0.75rem] text-black/60">Igual a</span>
          {sugestoes.map(s => { const la = s === sugestao && !mexeu; return (
            <button key={s.texto} type="button" disabled={desabilitado} aria-pressed={la} title={`${deQuem(s)}: ${s.texto}`} onClick={() => aoUsar(s)} className={`${la ? OPCAO_ESCOLHIDA : OPCAO} flex max-w-full items-center gap-1.5`}><span className="max-w-36 truncate">{deQuem(s)}</span><span className="flex-none tabular-nums text-black/60">{faixaDePreco(s.prontos)}</span></button>
          ); })}
        </div>
      ) : sugestao ? !mexeu && <p className="mb-1 truncate text-[0.75rem] text-black/60">Igual a {deQuem(sugestao)}</p> : (
        <div role="group" aria-label="Valores comuns" className="mb-2 flex flex-wrap gap-1.5">
          {COMUNS.map(c => <button key={c} type="button" disabled={desabilitado} aria-pressed={juntas && linhas[0].preco === c} onClick={() => mudar(setores.map(s => s.id), c)} className={(juntas || linhas.length === 1) && linhas[0].preco === c ? OPCAO_ESCOLHIDA : OPCAO}>{textoDoValor(c)}</button>)}
        </div>
      )}
      <div className="max-w-sm divide-y divide-black/[.06]">
        {(juntas ? [{ ...linhas[0], id: "todos", nome: "Todos os setores", lugares: linhas.reduce((n, l) => n + l.lugares, 0) }] : linhas).map(l => (
          <div key={l.id} className="py-1"><LinhaDoPreco nome={linhas.length === 1 ? "Ingresso" : l.nome} detalhe={l.depois.length ? `depois ${l.depois.map(textoDoValor).join(", ")}` : lugares(l.lugares)} valor={l.preco} desabilitado={desabilitado} aoMudar={c => mudar(l.id === "todos" ? linhas.map(x => x.id) : [l.id], c)} /></div>
        ))}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-1.5">
        {pagos.length > 0 && <button type="button" disabled={desabilitado} aria-pressed={todosComMeia ? true : comMeia.length ? "mixed" : false} onClick={() => aoAjustar({ ...ajuste, meia: !todosComMeia })} className={`${todosComMeia ? OPCAO_ESCOLHIDA : OPCAO} mr-1 inline-flex max-w-full items-center gap-1.5`}>{todosComMeia && <Check size={14} aria-hidden="true" className="flex-none text-[#7259B5]" />}<span className="truncate">{comMeia.length && !todosComMeia ? `Meia só em ${ondeHaMeia}` : "Com meia-entrada"}</span></button>}
        {juntas && <button type="button" disabled={desabilitado} onClick={() => setSeparado(true)} className={`${SOLTO} ${pagos.length ? "" : "-ml-2.5"}`}>Um preço para cada setor</button>}
        {children}
      </div>
      {prontos.length > 0 && faltam.length > 0 && <p role="status" className="mt-1.5 text-[0.75rem] text-[#8A5A0B]">Falta o preço em {faltam.map(s => s.nome).join(", ")}</p>}
    </div>
  );
}

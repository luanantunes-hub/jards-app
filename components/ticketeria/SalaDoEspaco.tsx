"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { plural } from "@/lib/ticketeria/chat-de-tela";
import { COMECOS_DE_SALA, desenharPartes, lerDescricaoDaSala } from "@/lib/ticketeria/descrever-sala";
import { comCoresCompletas, desenhoVazio, type DesenhoDaSala } from "@/lib/ticketeria/desenho-da-sala";
import { mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";
import { calcularLayout } from "@/lib/ticketeria/mapa-layout";
import { copiarSetoresDaSala } from "@/lib/ticketeria/modelos-de-sala-cliente";
import { lerNomeDaSala, type SalaDoEspaco } from "@/lib/ticketeria/salas";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { DESISTIR, NaPagina } from "@/components/ticketeria/NaPagina";

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]";

/** A sala aberta no próprio espaço: trocar o nome e arquivar. Grava na hora, com Desfazer. */
export function SalaAqui({ sala, unica, aoFechar, aoSalvar }: { sala: SalaDoEspaco; /** É a única sala em uso: o espaço precisa de ao menos uma. */ unica: boolean; aoFechar: () => void; aoSalvar: () => void }) {
  const [valor, setValor] = useState({ nome: sala.nome, arquivado: sala.arquivado });
  const [antes, setAntes] = useState<{ texto: string; valor: typeof valor } | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function gravar(novo: typeof valor, marca: string | null) {
    const leitura = lerNomeDaSala(novo.nome);
    if (!leitura.ok) { setErro(leitura.erro); return; }
    setSalvando(true);
    setErro(null);
    const { error } = await clienteDaTicketeria(createClient()).from("ticketeria_salas").update({ nome: leitura.nome, arquivado: novo.arquivado }).eq("id", sala.id);
    setSalvando(false);
    if (error) { setErro(mensagemDoErroDoEvento(error)); return; }
    setAntes(marca ? { texto: marca, valor } : null);
    setValor({ ...novo, nome: leitura.nome });
    aoSalvar();
  }
  return (
    <NaPagina titulo={valor.nome} etiqueta={valor.arquivado ? "Sala arquivada" : "Sala"} ocupado={salvando} aoFechar={aoFechar}>
      <FraseComLacunas travada={salvando} aoMudar={(_, nome) => void gravar({ ...valor, nome }, `Antes: ${valor.nome}`)} className="text-[1rem] sm:text-[1.0625rem]" partes={["Esta sala se chama ", { chave: "nome", rotulo: "Nome da sala", valor: valor.nome, opcoes: [], vazio: "nome", campo: { tipo: "texto", exemplo: "Mezanino", max: 120 } }]} />
      {erro && <div className="mt-3"><Aviso texto={erro} /></div>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {valor.arquivado || !unica
          ? <button type="button" className={DESISTIR} disabled={salvando} onClick={() => void gravar({ ...valor, arquivado: !valor.arquivado }, valor.arquivado ? "De volta ao uso" : "Arquivada")}>{valor.arquivado ? "Voltar a usar" : "Arquivar a sala"}</button>
          : <p className="text-[0.75rem] text-black/50">O espaço precisa de ao menos uma sala, por isso esta não se arquiva.</p>}
        {antes && (
          <span role="status" className="painel-entra flex min-w-0 items-center gap-1 text-[0.75rem]">
            <span className="min-w-0 text-[#5B4596] [overflow-wrap:anywhere]">{antes.texto}</span>
            <button type="button" disabled={salvando} onClick={() => void gravar(antes.valor, null)} className={`h-7 flex-none rounded-full px-2 text-black/50 transition-colors hover:bg-black/[.05] hover:text-[#282525] disabled:opacity-50 ${FOCO}`}>Desfazer</button>
          </span>
        )}
      </div>
    </NaPagina>
  );
}

/** O desenho da sala em miniatura: um ponto por lugar e um retângulo por pista. */
export function MiniDaSala({ desenho, className }: { desenho: DesenhoDaSala; className?: string }) {
  const { lugares, areas, caixa } = useMemo(() => {
    const calculado = calcularLayout({ versao: 1, blocos: desenho.blocos, palco: null });
    const xs = [...calculado.lugares.flatMap(l => [l.x - 0.5, l.x + 0.5]), ...desenho.areas.flatMap(a => [a.x, a.x + a.largura])], ys = [...calculado.lugares.flatMap(l => [l.y - 0.5, l.y + 0.5]), ...desenho.areas.flatMap(a => [a.y, a.y + a.altura])];
    const x0 = Math.min(...xs), y0 = Math.min(...ys);
    return { lugares: calculado.lugares, areas: desenho.areas, caixa: `${x0 - 1} ${y0 - 4} ${Math.max(...xs) - x0 + 2} ${Math.max(...ys) - y0 + 5}` };
  }, [desenho]);
  const palco = desenho.palco;
  return (
    <svg viewBox={caixa} aria-hidden="true" className={className} preserveAspectRatio="xMidYMid meet">
      {palco && <rect x={palco.x - palco.largura / 2} y={palco.y - palco.altura / 2} width={palco.largura} height={palco.altura} rx=".4" fill="rgba(28,14,51,.16)" />}
      {areas.map(a => <rect key={a.setor} x={a.x} y={a.y} width={a.largura} height={a.altura} rx="1" fill={desenho.cores[a.setor] ?? "#7259B5"} opacity=".35" />)}
      {lugares.map(l => <circle key={`${l.bloco}|${l.fileira}|${l.numero}`} cx={l.x} cy={l.y} r=".4" fill={(l.setor && desenho.cores[l.setor]) || "#7259B5"} />)}
    </svg>
  );
}

/** As salas prontas, já desenhadas. */
export const COMECOS = COMECOS_DE_SALA.map(c => {
  const pedido = lerDescricaoDaSala(c.frase);
  const r = pedido?.tipo === "desenhar" ? desenharPartes(desenhoVazio(), pedido, []) : null;
  return { ...c, desenho: r ? comCoresCompletas(r.desenho, r.novos) : desenhoVazio(), resumo: r?.feito ?? "" };
});

/**
 * A sala vazia oferece por onde começar (padrão de shapeof.ai: exemplos que já são o resultado): cada cartão é a sala desenhada em miniatura. Tocar abre o desenho com
 * ela em rascunho, para conferir e salvar; copiar outra sala do mesmo espaço grava na hora.
 */
export function ComecarASala({ organizationId, localId, sala, outras, aoDescrever, aoCopiar }: {
  organizationId: string; localId: string; sala: SalaDoEspaco; /** As salas do espaço que já têm setores. */ outras: readonly { sala: SalaDoEspaco; setores: number }[]; aoDescrever: (frase: string | null) => void; aoCopiar: (aviso: string | null) => void;
}) {
  const [copiando, setCopiando] = useState<string | null>(null);
  async function copiar(de: SalaDoEspaco) {
    setCopiando(de.id);
    const falha = await copiarSetoresDaSala(clienteDaTicketeria(createClient()), organizationId, localId, de.id, sala.id);
    setCopiando(null);
    aoCopiar(falha ? `Nem todos os setores de ${de.nome} foram copiados: ${falha}` : null);
  }
  return (
    <div className="@container">
      <p className="mb-2 text-[0.8125rem] text-black/60">Sem setores ainda. Comece por uma sala pronta e ajuste, ou monte a sua peça por peça</p>
      <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
        {COMECOS.map(c => (
          <button key={c.nome} type="button" onClick={() => aoDescrever(c.frase)} className={`flex min-w-0 flex-col rounded-xl border border-black/[.1] bg-white p-3 text-left transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.03] ${FOCO}`}>
            <MiniDaSala desenho={c.desenho} className="h-20 w-full" />
            <span className="mt-2 text-[0.8125rem] text-[#282525]">{c.nome}</span>
            <span className="mt-0.5 text-[0.6875rem] leading-snug text-black/50">{c.resumo}</span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={() => aoDescrever(null)} className={`min-h-9 rounded-full border border-black/[.12] bg-white px-3 py-1 text-[0.8125rem] text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] ${FOCO}`}>Montar do zero</button>
        {outras.map(o => <button key={o.sala.id} type="button" disabled={copiando !== null} onClick={() => void copiar(o.sala)} className={`min-h-9 rounded-full border border-black/[.12] bg-white px-3 py-1 text-[0.8125rem] text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] disabled:opacity-50 ${FOCO}`}>{copiando === o.sala.id ? "Copiando…" : `Igual a ${o.sala.nome} (${plural(o.setores, "setor", "setores")})`}</button>)}
      </div>
    </div>
  );
}

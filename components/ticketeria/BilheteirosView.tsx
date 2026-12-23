"use client";

import { useId, useState } from "react";
import { Check, Link2, UserRound } from "lucide-react";
import { Aviso, CAMPO, ROTULO } from "@/components/ticketeria/FolhasDosEventos";
import { AJUDAR, DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import type { PessoaNova } from "@/lib/ticketeria/chat-da-bilheteria";
import type { BilheteiroParaLista } from "@/lib/ticketeria/bilheteria";

// Quem vende na porta (a tela do produtor): a lista de contas da bilheteria, com o nome e o acesso mudados na própria linha, e os campos de cadastrar. Só desenho: os dados e as ações chegam por props.

const BORDA = "rgba(13,13,13,.08)";
// `relative`: o texto `sr-only` do cabeçalho (posicionado de forma absoluta) fica dentro da célula; solto, contava como parte da página e criava um segundo scroll, com espaço em branco, em listas compridas.
const CABECALHO = "relative px-4 py-2.5 text-left text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/35";
const CELULA = "px-4 py-3 text-[0.8125rem] text-[#282525]";

function Etiqueta({ texto, cor }: { texto: string; cor: string }) {
  return <span className="inline-flex shrink-0 rounded-xl border bg-white px-2 py-1 text-[0.625rem] font-normal" style={{ borderColor: cor + "47", color: cor }}>{texto}</span>;
}

/** O endereço por onde a equipe entra, com o botão de copiar. `endereco` vem do navegador; nas imagens e nos testes, passado à mão. */
export function EnderecoDaBilheteria({ endereco }: { endereco: string }) {
  const [copiado, setCopiado] = useState(false);
  const [erro, setErro] = useState(false);
  async function copiar() {
    try { await navigator.clipboard.writeText(endereco); setErro(false); setCopiado(true); setTimeout(() => setCopiado(false), 3000); } catch { setErro(true); }
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-white px-4 py-3" style={{ borderColor: BORDA }}>
      <p className="text-[0.8125rem] text-black/60">Quem vende entra em <span className="text-[#282525] [overflow-wrap:anywhere]">{endereco}</span></p>
      <button type="button" onClick={() => void copiar()} aria-live="polite" className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-[0.6875rem] font-normal text-black/55 transition hover:bg-black/[.05] focus-visible:outline-2 focus-visible:outline-[#7259B5]">
        {copiado ? <Check size={12} aria-hidden="true" className="text-[#2E8932]" /> : <Link2 size={12} aria-hidden="true" />}
        {erro ? "Não foi possível copiar" : copiado ? "Endereço copiado" : "Copiar endereço"}
      </button>
    </div>
  );
}

const ACAO = "min-h-8 rounded-xl px-2.5 text-[0.75rem] text-black/50 transition hover:bg-black/[.05] hover:text-[#282525] focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-40";

/** O nome de alguém, trocado na própria linha. */
function NomeNaLinha({ nome, onSalvar, onFechar }: { nome: string; onSalvar: (nome: string) => void; onFechar: () => void }) {
  const [valor, setValor] = useState(nome);
  const salvar = () => { const n = valor.trim().replace(/\s+/g, " "); if (n && n !== nome) onSalvar(n); onFechar(); };
  return (
    <form onSubmit={e => { e.preventDefault(); salvar(); }} className="flex items-center gap-1">
      <input autoFocus aria-label={`Nome de ${nome}`} value={valor} maxLength={120} onChange={e => setValor(e.target.value)} onKeyDown={e => { if (e.key === "Escape") onFechar(); }} className={`${CAMPO} h-9 min-w-[9rem]`} />
      <button type="submit" className={ACAO}>Salvar</button>
    </form>
  );
}

/** As contas da bilheteria da loja: nome, e-mail, desde quando e se o acesso está ligado. Tocar no nome o troca; o acesso se liga e desliga na linha. */
export function BilheteirosDaLoja({ bilheteiros, vazio = bilheteiros.length === 0, sem = [], onRenomear, onAcesso }: {
  bilheteiros: BilheteiroParaLista[]; /** Ninguém cadastrado (e não só fora do filtro). */ vazio?: boolean; sem?: readonly string[]; onRenomear?: (b: BilheteiroParaLista, nome: string) => void; onAcesso?: (b: BilheteiroParaLista, ligar: boolean) => void;
}) {
  const [editando, setEditando] = useState<string | null>(null);
  const tem = (coluna: string) => !sem.includes(coluna);
  if (bilheteiros.length === 0) {
    return (
      <div className="rounded-xl border bg-white" style={{ borderColor: BORDA }}>
        <div className="flex flex-col items-center px-4 py-16 text-center">
          <UserRound size={28} className="mb-3 text-black/15" aria-hidden="true" />
          <p className="text-[0.875rem] font-medium text-black/55">{vazio ? "Ninguém cadastrado ainda" : "Ninguém aqui"}</p>
          {vazio && <p className="mt-1.5 max-w-sm text-[0.75rem] leading-relaxed text-black/35">Cadastre quem vai vender ingressos na porta. A pessoa só vende e confere ingressos: não vê relatórios, repasses nem configurações.</p>}
        </div>
      </div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border bg-white" style={{ borderColor: BORDA }}>
      <table className={`w-full border-collapse ${sem.length > 1 ? "" : sem.length ? "min-w-[30rem]" : "min-w-[38rem]"}`}>
        <thead><tr className="border-b" style={{ borderColor: BORDA }}><th className={CABECALHO}>Nome</th>{tem("email") && <th className={CABECALHO}>E-mail</th>}{tem("desde") && <th className={CABECALHO}>Desde</th>}<th className={`${CABECALHO} text-right`}>Acesso</th></tr></thead>
        <tbody className="divide-y divide-black/[.08]">
          {bilheteiros.map(b => (
            <tr key={b.id}>
              <td className={CELULA}>{editando === b.id ? <NomeNaLinha nome={b.nome} onSalvar={n => onRenomear?.(b, n)} onFechar={() => setEditando(null)} /> : onRenomear ? <button type="button" title="Trocar o nome" aria-label={`Trocar o nome de ${b.nome}`} onClick={() => setEditando(b.id)} className="rounded-xl text-left font-normal underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">{b.nome}</button> : b.nome}</td>
              {tem("email") && <td className={`${CELULA} text-black/70`}>{b.email ?? "—"}</td>}
              {tem("desde") && <td className={`${CELULA} tabular-nums text-black/70`}>{b.criadoEm ? new Date(b.criadoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}</td>}
              <td className={`${CELULA} whitespace-nowrap text-right`}>{b.ativo ? <Etiqueta texto="LIGADO" cor="#2E8932" /> : <Etiqueta texto="DESLIGADO" cor="#6b6767" />}{onAcesso && <button type="button" onClick={() => onAcesso(b, !b.ativo)} aria-label={`${b.ativo ? "Desligar" : "Ligar"} o acesso de ${b.nome}`} className={`ml-1 ${ACAO}`}>{b.ativo ? "Desligar" : "Ligar"}</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Os campos de dar acesso, para uma ou mais pessoas. Quem ainda não tem conta no Jards recebe um e-mail para criar a senha, por isso só o botão cadastra. */
export function CadastroDeBilheteiros({ pessoas, erro, salvando, onMudar, onClose, onCadastrar }: { pessoas: readonly PessoaNova[]; erro?: string | null; salvando?: boolean; onMudar?: (p: PessoaNova[]) => void; onClose: () => void; onCadastrar?: () => void }) {
  const id = useId();
  const muda = (i: number, m: Partial<PessoaNova>) => onMudar?.(pessoas.map((p, x) => (x === i ? { ...p, ...m } : p)));
  return (
    <NaPagina titulo={pessoas.length > 1 ? "Novas bilheteiras" : "Nova bilheteira"} aoFechar={onClose} ocupado={salvando}
      pe={<><button type="button" onClick={onClose} disabled={salvando} className={DESISTIR}>Cancelar</button>{pessoas.length < 10 && <button type="button" onClick={() => onMudar?.([...pessoas, { nome: "", email: "" }])} disabled={salvando} className={AJUDAR}>Mais uma pessoa</button>}<button type="button" onClick={onCadastrar} disabled={salvando} className={FAZER}>{salvando ? "Cadastrando…" : pessoas.length > 1 ? `Cadastrar as ${pessoas.length}` : "Cadastrar"}</button></>}>
      <div className="space-y-3">
        {pessoas.map((p, i) => (
          <div key={i} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <div><label className={ROTULO} htmlFor={`${id}-nome-${i}`}>Nome</label><input id={`${id}-nome-${i}`} className={CAMPO} value={p.nome} maxLength={120} onChange={e => muda(i, { nome: e.target.value })} disabled={salvando} autoComplete="off" /></div>
            <div><label className={ROTULO} htmlFor={`${id}-email-${i}`}>E-mail</label><input id={`${id}-email-${i}`} type="email" className={CAMPO} value={p.email} maxLength={254} onChange={e => muda(i, { email: e.target.value })} disabled={salvando} autoComplete="off" /></div>
            {pessoas.length > 1 && <button type="button" onClick={() => onMudar?.(pessoas.filter((_, x) => x !== i))} disabled={salvando} aria-label={`Tirar ${p.nome || `a pessoa ${i + 1}`}`} className={`${ACAO} justify-self-start sm:mb-1`}>Tirar</button>}
          </div>
        ))}
        <p className="max-w-[44rem] text-[0.75rem] leading-relaxed text-black/50">A pessoa só vende e confere ingressos: não vê relatórios, repasses nem configurações. Se ainda não tiver conta no Jards, recebe um e-mail para criar a senha.</p>
        {erro && <Aviso texto={erro} />}
      </div>
    </NaPagina>
  );
}

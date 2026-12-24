"use client";

import { useMemo, useState } from "react";
import { FraseComLacunas, type Lacuna } from "@/components/ticketeria/FraseComLacunas";
import { AJUDAR, DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { MAX_BYTES_DO_ARQUIVO, lerCsv } from "@/lib/ticketeria/historico";
import { lerPlanilhaDoExcel, type AbaLida } from "@/lib/ticketeria/historico-xlsx";
import { MAX_CONTATOS_POR_IMPORTACAO, MODELO_DE_CONTATOS, adivinharColunasDeContatos, lerContatos, textoDaDeclaracao, type CorpoDaImportacaoDeContatos, type MapaDeContatos } from "@/lib/ticketeria/contatos-importados";
import { lerTextoDoArquivo } from "@/components/ticketeria/HistoricoView";
import { Aviso, ROTULO } from "@/components/ticketeria/FolhasDosEventos";

// Importar contatos para o Público, na própria página: solta-se o arquivo (CSV ou Excel), o Jards diz numa frase onde achou cada coisa, mostra os três primeiros como amostra e pede a
// declaração de que as pessoas aceitaram receber novidades. Só então entram todos. O arquivo é lido aqui,
// no navegador; só os contatos já conferidos são enviados. Só desenho: os dados e as ações chegam por props.

const BORDA = "rgba(13,13,13,.08)";
const NENHUMA = "-1";
const EXCEL = /\.(xlsx|xls)$/i;
const numero = (n: number) => n.toLocaleString("pt-BR");

export type ArquivoDeContatos = { nome: string; cabecalho: string[]; linhas: string[][]; truncado: boolean; abas?: AbaLida[]; aba?: number };

/** A aba que mais parece a de contatos: a que tem coluna de e-mail; em empate, a com mais linhas. -1 se não há aba. */
function escolherAbaDeContatos(abas: AbaLida[]): number {
  let melhor = -1;
  let pontos = -1;
  abas.forEach((a, i) => {
    const p = (adivinharColunasDeContatos(a.cabecalho).email !== null ? 100000 : 0) + Math.min(a.linhas.length, 99999);
    if (p > pontos) { pontos = p; melhor = i; }
  });
  return melhor;
}

export function ImportarContatos({ loja, erro, importando, arquivoInicial = null, declaroInicial = false, onClose, onImportar }: {
  loja: string; erro?: string | null; importando?: boolean; arquivoInicial?: ArquivoDeContatos | null; declaroInicial?: boolean; onClose: () => void; onImportar?: (corpo: CorpoDaImportacaoDeContatos) => void;
}) {
  const [arquivo, setArquivo] = useState<ArquivoDeContatos | null>(arquivoInicial);
  const [mapa, setMapa] = useState<MapaDeContatos>(arquivoInicial ? adivinharColunasDeContatos(arquivoInicial.cabecalho) : { nome: null, email: null, whatsapp: null });
  const [declaro, setDeclaro] = useState(declaroInicial);
  const [aviso, setAviso] = useState<string | null>(null);
  const [sobre, setSobre] = useState(false);

  async function escolher(f: File | undefined) {
    setAviso(null);
    if (!f) return;
    if (f.size > MAX_BYTES_DO_ARQUIVO) { setAviso("O arquivo passa de 5 MB. Divida em partes menores."); return; }
    if (EXCEL.test(f.name)) {
      let abas: AbaLida[];
      try {
        const X = await import("xlsx");
        abas = lerPlanilhaDoExcel(X, await f.arrayBuffer());
      } catch { setAviso("Não consegui abrir esse arquivo do Excel. Salve de novo como .xlsx ou como CSV."); return; }
      const i = escolherAbaDeContatos(abas);
      if (i < 0) { setAviso("Não encontrei linhas nesse arquivo. Confira se a primeira linha de alguma aba é o cabeçalho."); return; }
      usarAba({ nome: f.name, cabecalho: [], linhas: [], truncado: false, abas, aba: i }, i);
      return;
    }
    if (!/\.(csv|txt)$/i.test(f.name) && !/csv|text\/plain/.test(f.type)) { setAviso("Use um arquivo do Excel (.xlsx) ou CSV."); return; }
    const csv = lerCsv(await lerTextoDoArquivo(f));
    if (csv.cabecalho.length < 1 || csv.linhas.length === 0) { setAviso("Não encontrei linhas nesse arquivo. Confira se a primeira linha é o cabeçalho."); return; }
    setArquivo({ nome: f.name, cabecalho: csv.cabecalho, linhas: csv.linhas, truncado: csv.truncado });
    setMapa(adivinharColunasDeContatos(csv.cabecalho));
  }

  function usarAba(a: ArquivoDeContatos, i: number) {
    const aba = (a.abas ?? [])[i];
    if (!aba) return;
    setArquivo({ ...a, aba: i, cabecalho: aba.cabecalho, linhas: aba.linhas, truncado: aba.truncado });
    setMapa(adivinharColunasDeContatos(aba.cabecalho));
  }

  const lido = useMemo(() => (arquivo && mapa.email !== null ? lerContatos(arquivo.linhas, mapa) : null), [arquivo, mapa]);
  const colunas = arquivo ? arquivo.cabecalho.map((c, i) => ({ value: String(i), label: c || `Coluna ${i + 1}` })) : [];
  const lacuna = (chave: keyof MapaDeContatos, rotulo: string, obrigatoria = false): Lacuna => ({ chave, rotulo, valor: mapa[chave] === null ? (obrigatoria ? "" : NENHUMA) : String(mapa[chave]), opcoes: obrigatoria ? colunas : [...colunas, { value: NENHUMA, label: "não tem" }], vazio: "escolher a coluna" });
  const total = lido?.contatos.length ?? 0;
  const pode = !!lido && total > 0 && !importando;

  return (
    <NaPagina titulo="Importar planilha" aoFechar={onClose} ocupado={importando} pe={arquivo && (
      <>
        <button type="button" onClick={onClose} disabled={importando} className={DESISTIR}>Cancelar</button>
        <button type="button" onClick={() => { if (lido && arquivo) onImportar?.({ arquivo: arquivo.nome, declaro, contatos: lido.contatos }); }} disabled={!pode} className={FAZER}>{importando ? "Importando…" : total > 0 ? `Importar ${numero(total)} ${total === 1 ? "contato" : "contatos"}` : "Importar"}</button>
      </>
    )}>
      <div className="space-y-4">
        {erro && <Aviso texto={erro} />}
        {aviso && <Aviso texto={aviso} />}
        <div onDragOver={e => { e.preventDefault(); if (!importando) setSobre(true); }} onDragLeave={() => setSobre(false)} onDrop={e => { e.preventDefault(); setSobre(false); if (!importando) void escolher(e.dataTransfer.files[0]); }}
          className={`rounded-xl border border-dashed px-4 text-center transition ${arquivo ? "py-3" : "py-8"} ${sobre ? "border-[#7259B5] bg-[#7259B5]/[.08]" : "border-black/20 bg-white"}`}>
          {arquivo ? <p className="text-[0.8125rem] text-black/60"><span className="text-[#282525]">{arquivo.nome}</span> · {arquivo.abas ? "Excel" : "CSV"} · {numero(arquivo.linhas.length)} {arquivo.linhas.length === 1 ? "linha" : "linhas"}{arquivo.truncado ? " (só as primeiras)" : ""}</p> : <p className="text-[0.8125rem] text-black/60">Solte a planilha aqui, com nome, e-mail e, se tiver, WhatsApp</p>}
          <label className={`mt-2 inline-flex cursor-pointer items-center focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#7259B5] ${AJUDAR}`}>
            {arquivo ? "Trocar arquivo" : "Escolher arquivo"}
            <input type="file" accept=".csv,.txt,.xlsx,.xls,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" className="sr-only" disabled={importando} onChange={e => { void escolher(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <p className="mt-2 text-[0.6875rem] text-black/40">Aceita Excel (.xlsx) e CSV. <a className="underline underline-offset-2" href={`data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${MODELO_DE_CONTATOS}`)}`} download="modelo-contatos.csv">Baixar o modelo</a></p>
        </div>
        {arquivo && (
          <>
            {arquivo.abas && arquivo.abas.length > 1 && (
              <div>
                <span className={ROTULO}>Qual aba usar</span>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Qual aba usar">
                  {arquivo.abas.map((a, i) => (
                    <button key={a.nome} type="button" onClick={() => usarAba(arquivo, i)} aria-pressed={arquivo.aba === i}
                      className={`rounded-xl border px-3 py-1.5 text-[0.8125rem] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] ${arquivo.aba === i ? "border-[#7259B5] bg-[#F5F2FB] font-normal text-[#1C0E33]" : "bg-white text-black/60 hover:bg-black/[.04]"}`}
                      style={arquivo.aba === i ? undefined : { borderColor: BORDA }}>{a.nome}</button>
                  ))}
                </div>
              </div>
            )}
            <FraseComLacunas travada={importando} aoMudar={(chave, v) => setMapa(m => ({ ...m, [chave]: v === NENHUMA ? null : Number(v) }))}
              partes={["O e-mail está em ", lacuna("email", "Coluna do e-mail", true), ", o nome em ", lacuna("nome", "Coluna do nome"), " e o WhatsApp em ", lacuna("whatsapp", "Coluna do WhatsApp"), "."]} />
            {lido && total > 0 && (
              <div>
                <span className={ROTULO}>{total > 3 ? "Os 3 primeiros vão entrar assim" : "Vai entrar assim"}</span>
                <div className="overflow-x-auto rounded-xl border bg-white px-4" style={{ borderColor: BORDA }}>
                <table className="w-full min-w-[26rem] border-collapse text-[0.8125rem]">
                  <thead><tr>{["Nome", "E-mail", "WhatsApp"].map(h => <th key={h} className="py-1.5 pr-3 text-left text-[0.5625rem] font-normal uppercase tracking-[.08em] text-black/35">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-black/[.08]">
                    {lido.contatos.slice(0, 3).map(c => (
                      <tr key={c.email} className="text-[#282525]"><td className="py-1.5 pr-3">{c.nome}</td><td className="py-1.5 pr-3">{c.email}</td><td className="py-1.5 pr-3 tabular-nums text-black/60">{c.whatsapp ? `+${c.whatsapp}` : "—"}</td></tr>
                    ))}
                  </tbody>
                </table>
                </div>
                <p className="mt-2 text-[0.75rem] text-black/50">
                  {numero(total)} {total === 1 ? "contato para importar" : "contatos para importar"}.
                  {lido.repetidos > 0 ? ` ${numero(lido.repetidos)} ${lido.repetidos === 1 ? "repetido" : "repetidos"} na planilha.` : ""}
                  {lido.problemas_total > 0 ? ` ${numero(lido.problemas_total)} ${lido.problemas_total === 1 ? "linha ficou" : "linhas ficaram"} de fora por e-mail ausente ou inválido.` : ""}
                  {lido.whatsapp_invalidos > 0 ? ` ${numero(lido.whatsapp_invalidos)} ${lido.whatsapp_invalidos === 1 ? "WhatsApp" : "WhatsApps"} fora do formato entram sem o número.` : ""}
                  {lido.passou_do_limite ? ` Só os primeiros ${numero(MAX_CONTATOS_POR_IMPORTACAO)} entram; importe o resto em outra planilha.` : ""}
                </p>
              </div>
            )}
            {lido && total === 0 && <p className="text-[0.75rem] text-[#B23B3B]" role="alert">Nenhuma linha deu para ler com essa coluna de e-mail. Confira qual coluna tem os e-mails.</p>}
            {!lido && <p className="text-[0.75rem] text-[#B23B3B]" role="alert">Escolha qual coluna tem os e-mails.</p>}
            <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-white px-4 py-3.5 text-[0.8125rem] leading-snug" style={{ borderColor: BORDA }}>
              <input type="checkbox" checked={declaro} onChange={e => setDeclaro(e.target.checked)} disabled={importando} className="mt-0.5 h-5 w-5 shrink-0 accent-[#282525]" />
              <span>{textoDaDeclaracao(loja)}</span>
            </label>
            {!declaro && <p className="text-[0.6875rem] text-black/45">Sem a declaração, as pessoas entram no Público, mas não recebem nenhum envio.</p>}
          </>
        )}
      </div>
    </NaPagina>
  );
}

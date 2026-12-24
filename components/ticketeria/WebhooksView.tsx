"use client";

import { useEffect, useState } from "react";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { FraseComLacunas, type Lacuna } from "@/components/ticketeria/FraseComLacunas";
import { BotaoCopiar } from "@/components/ticketeria/IntegracoesView";
import { DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { EVENTOS_DO_WEBHOOK, MAX_WEBHOOKS_POR_LOJA, ROTULO_DO_EVENTO, type EventoDoWebhook } from "@/lib/ticketeria/webhooks-eventos";
import { AVISO_DO_SEGREDO, AVISO_DOS_DADOS_DO_COMPRADOR, enderecoCurto, eventosEmTexto, lerEntregasDaLista, linhaDoAviso, type EntregaDaLista, type WebhookDaLista } from "@/lib/ticketeria/webhooks-tela";

// Os avisos para outros sistemas (webhooks), na página Integrações. Cada endereço é uma frase que se edita ali mesmo ("avisa … quando houver …"); testar, os últimos
// avisos, o segredo e apagar abrem na própria linha (Luan, 23/12/2026: sem janelas).

const LINK = "rounded-xl text-[0.75rem] text-black/55 underline-offset-2 transition hover:text-black/75 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";
const PERIGO = LINK.replace("text-black/55", "text-[#B23B3B]").replace("hover:text-black/75", "");
const COR_DO_RESULTADO = { verde: "text-[#2E8932]", ambar: "text-[#8A5A00]", vermelho: "text-[#B23B3B]", cinza: "text-black/50" } as const;
const MINUSCULO = EVENTOS_DO_WEBHOOK.map(e => ({ value: e, label: ROTULO_DO_EVENTO[e].toLowerCase() }));

function Etiqueta({ cor, texto }: { cor: string; texto: string }) {
  return <span className="shrink-0 rounded-xl border bg-white px-2 py-1 text-[0.625rem] font-normal" style={{ borderColor: cor + "47", color: cor }}>{texto}</span>;
}
/** "O Jards avisa [endereço] quando houver [venda paga e reembolso]". */
const fraseDoAviso = (url: string, eventos: readonly EventoDoWebhook[]): (string | Lacuna)[] => [
  "O Jards avisa ", { chave: "url", rotulo: "Endereço que recebe os avisos", valor: url, opcoes: [], vazio: "cole o endereço", ...(url ? { mostrar: enderecoCurto(url) } : {}), campo: { tipo: "texto", exemplo: "https://", max: 2000 } },
  " quando houver ", { chave: "eventos", rotulo: "O que ele recebe", valor: "", opcoes: MINUSCULO, marcadas: eventos, vazio: "o quê" },
];
const trocar = (atuais: readonly EventoDoWebhook[], e: string) => EVENTOS_DO_WEBHOOK.filter(x => (x === e ? !atuais.includes(x) : atuais.includes(x)));

export type MudancaDoAviso = { url?: string; eventos?: EventoDoWebhook[]; ativo?: boolean };
export function CartaoDosWebhooks({ lojaId, webhooks, podeEditar = false, trabalhando = null, avisosDe = null, segredo = null, testado = null, novo, onNovo, onMudar, onTestar, onAvisos, onGirar, onApagar, onFecharSegredo }: {
  lojaId: string; webhooks: readonly WebhookDaLista[]; podeEditar?: boolean; /** O endereço que está sendo mudado. */ trabalhando?: string | null; /** De quem os últimos avisos estão abertos. */ avisosDe?: string | null;
  /** O segredo que acabou de nascer: aparece uma vez, na linha do endereço. */ segredo?: { id: string; valor: string } | null; /** O teste recém-pedido, com o que dizer dele. */ testado?: { id: string; texto: string } | null; novo?: React.ReactNode;
  onNovo?: () => void; onMudar?: (id: string, m: MudancaDoAviso) => void; onTestar?: (id: string) => void; onAvisos?: (id: string | null) => void; onGirar?: (id: string) => void; onApagar?: (id: string) => void; onFecharSegredo?: () => void;
}) {
  return (
    <section aria-label="Avisos para outros sistemas" className="mt-4 rounded-xl border border-black/[.1] bg-white px-5 py-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[0.9375rem] font-normal text-[#282525]">Avisos para outros sistemas</h2>
          <p className="mt-1 max-w-xl text-[0.8125rem] text-black/60">O Jards avisa o endereço que você cadastrar quando algo acontece na loja: ERP, CRM, e-mail marketing, Zapier ou Make.</p>
        </div>
        {podeEditar && onNovo && !novo && webhooks.length < MAX_WEBHOOKS_POR_LOJA && <button type="button" onClick={onNovo} className={`shrink-0 text-[0.8125rem] ${LINK}`}>Novo endereço</button>}
      </div>
      {novo && <div className="mt-3">{novo}</div>}
      {webhooks.length > 0 && (
        <ul className="mt-3 space-y-2">
          {webhooks.map(w => (
            <li key={w.id} aria-busy={trabalhando === w.id || undefined} className="rounded-xl border border-black/[.1] px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1" title={w.url}>
                  {podeEditar ? (
                    <FraseComLacunas travada={trabalhando === w.id} className="text-[0.875rem]" partes={fraseDoAviso(w.url, w.eventos)} aoMudar={(chave, v) => {
                      if (chave === "url") { if (v && v !== w.url) onMudar?.(w.id, { url: v }); return; }
                      const eventos = trocar(w.eventos, v);
                      // Um endereço sem nada para receber não serve: a última marca não sai.
                      if (eventos.length) onMudar?.(w.id, { eventos });
                    }} />
                  ) : <><p className="break-all text-[0.8125rem] text-[#282525]">{enderecoCurto(w.url)}</p><p className="mt-1 text-[0.75rem] text-black/55">{eventosEmTexto(w.eventos)}</p></>}
                </div>
                {w.ativo ? <Etiqueta cor="#2E8932" texto="LIGADO" /> : <Etiqueta cor="#B07A14" texto="DESLIGADO" />}
              </div>
              {podeEditar && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <button type="button" onClick={() => onTestar?.(w.id)} className={LINK}>Testar</button>
                  <button type="button" aria-expanded={avisosDe === w.id} onClick={() => onAvisos?.(avisosDe === w.id ? null : w.id)} className={LINK}>Últimos avisos</button>
                  <button type="button" disabled={trabalhando === w.id} onClick={() => onMudar?.(w.id, { ativo: !w.ativo })} className={LINK}>{w.ativo ? "Desligar" : "Ligar"}</button>
                  <ConfirmarAqui rotulo="Gerar outro segredo" pergunta="O segredo atual deixa de valer na hora: o outro sistema precisa receber o novo" sim="Gerar outro" ocupado={trabalhando === w.id} onSim={() => onGirar?.(w.id)} className={LINK} />
                  <ConfirmarAqui rotulo="Apagar" pergunta="O endereço para de receber avisos e não dá para desfazer" sim="Apagar de vez" ocupado={trabalhando === w.id} onSim={() => onApagar?.(w.id)} className={PERIGO} />
                </div>
              )}
              {testado?.id === w.id && <p role="status" className="painel-entra mt-2 text-[0.75rem] text-[#5B4596]">{testado.texto}</p>}
              {segredo?.id === w.id && <Segredo valor={segredo.valor} aoFechar={() => onFecharSegredo?.()} />}
              {avisosDe === w.id && <UltimosAvisos lojaId={lojaId} webhook={w.id} />}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[0.6875rem] text-black/50">Até {MAX_WEBHOOKS_POR_LOJA} endereços. {podeEditar && webhooks.length > 0 ? AVISO_DOS_DADOS_DO_COMPRADOR : "Cada aviso vai assinado: a referência técnica explica como conferir."}</p>
    </section>
  );
}

/** O segredo, mostrado uma vez, com o botão de copiar. */
function Segredo({ valor, aoFechar }: { valor: string; aoFechar: () => void }) {
  return (
    <div role="status" className="painel-entra mt-2 rounded-xl border border-[#7259B5]/25 bg-[#FBFAFD] p-3">
      <p className="text-[0.8125rem] text-[#282525]">Guarde o segredo agora</p>
      <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-black/[.1] bg-white px-3 py-2"><span className="min-w-0 break-all font-mono text-[0.6875rem] text-[#282525]">{valor}</span><BotaoCopiar texto={valor} rotulo="Copiar" /></div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><p className="min-w-0 flex-1 basis-56 text-[0.75rem] text-black/55">{AVISO_DO_SEGREDO}</p><button type="button" onClick={aoFechar} className={DESISTIR}>Já guardei</button></div>
    </div>
  );
}

/** Um endereço novo: a mesma frase da lista, com o endereço por preencher. */
export function AvisoNovo({ url: inicial = "", eventos: marcados = ["pedido.pago"], salvando = false, erro = null, onCriar, onFechar }: { url?: string; eventos?: readonly EventoDoWebhook[]; salvando?: boolean; erro?: string | null; onCriar?: (url: string, eventos: EventoDoWebhook[]) => void; onFechar?: () => void }) {
  const [url, setUrl] = useState(inicial);
  const [eventos, setEventos] = useState<EventoDoWebhook[]>([...marcados]);
  return (
    <NaPagina titulo="Endereço novo" ocupado={salvando} aoFechar={() => onFechar?.()}
      pe={<><button type="button" className={DESISTIR} disabled={salvando} onClick={onFechar}>Desistir</button><button type="button" className={FAZER} disabled={salvando || !url || eventos.length === 0} onClick={() => onCriar?.(url, eventos)}>{salvando ? "Criando…" : "Criar o aviso"}</button></>}>
      <FraseComLacunas travada={salvando} className="text-[1rem] sm:text-[1.0625rem]" partes={fraseDoAviso(url, eventos)} aoMudar={(chave, v) => { if (chave === "url") setUrl(v && !/^https?:\/\//i.test(v) ? `https://${v}` : v); else setEventos(a => trocar(a, v)); }} />
      {erro && <div className="mt-3"><Aviso texto={erro} /></div>}
      <p className="mt-3 text-[0.75rem] text-black/55">O outro sistema mostra esse endereço quando você cria um webhook nele. {AVISO_DOS_DADOS_DO_COMPRADOR}</p>
    </NaPagina>
  );
}

/** Os últimos avisos de um endereço, na linha dele. */
export function UltimosAvisos({ lojaId, webhook }: { lojaId: string; webhook: string }) {
  const [estado, setEstado] = useState<{ entregas: EntregaDaLista[] } | "erro" | null>(null);
  useEffect(() => {
    let ativo = true;
    void (async () => {
      try {
        const r = await fetch(`/api/ticketeria/lojas/${lojaId}/webhooks/${webhook}/entregas`, { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const dados = await r.json();
        if (ativo) setEstado({ entregas: lerEntregasDaLista(dados) });
      } catch {
        if (ativo) setEstado("erro");
      }
    })();
    return () => { ativo = false; };
  }, [lojaId, webhook]);
  return (
    <div role="group" aria-label="Últimos avisos" className="painel-entra mt-2 border-t border-black/[.07] pt-2">
      {estado === null && <p className="text-[0.75rem] text-black/55">Carregando…</p>}
      {estado === "erro" && <Aviso texto="Não foi possível carregar os avisos. Tente de novo." />}
      {estado && estado !== "erro" && (estado.entregas.length === 0
        ? <p className="text-[0.75rem] text-black/55">Nenhum aviso ainda. Use Testar para mandar um.</p>
        : (
          <ul className="max-h-72 divide-y divide-black/[.06] overflow-y-auto">
            {estado.entregas.map(e => {
              const l = linhaDoAviso(e);
              return (
                <li key={e.id} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5 py-1.5 text-[0.75rem]">
                  <span className="text-[#282525]">{l.titulo}</span>
                  <span className={COR_DO_RESULTADO[l.cor]}>{l.resultado}</span>
                </li>
              );
            })}
          </ul>
        ))}
    </div>
  );
}

"use client";

import { CustomDropdown } from "@/components/ui/CustomDropdown";
import { useEffect, useState } from "react";
import { Send } from "lucide-react";
import { FraseComLacunas } from "@/components/ticketeria/FraseComLacunas";
import { AJUDAR, DESISTIR, FAZER, NaPagina } from "@/components/ticketeria/NaPagina";
import { COR_DO_BOTAO_DO_EMAIL, MAX_ASSUNTO, MAX_MENSAGEM, acaoDoEnvio, enderecoDeCompraDoEnvio, type CanalDoEnvio, type PessoaDoWhatsapp } from "@/lib/ticketeria/envios";
import { porcentagem } from "@/lib/ticketeria/eventos-de-email";
import { whatsappEmTexto } from "@/lib/ticketeria/publico";
import { formatarMoeda } from "@/lib/ticketeria/recebimentos";
import { faltaNoEnvio, quemRecebe, segmentosDoCanal, trocarCanal, type OpcoesDoEnvio, type RascunhoDoEnvio, type SessaoDoEnvio } from "@/lib/ticketeria/chat-do-publico";
import { Aviso } from "@/components/ticketeria/FolhasDosEventos";
import { SeloDePrecisao } from "@/components/ticketeria/PainelView";
import type { EfeitoDoEnvio } from "@/lib/ticketeria/envios-controle";
import type { ParaQuemFunciona } from "@/lib/ticketeria/envios-controle-servidor";

// Os envios do Público (a tela do produtor): a lista com o resultado em vendas e, na própria página, um novo envio: uma frase com lacunas, o e-mail como ele chega e o plano antes de sair. Só desenho: os dados e as ações chegam por props.

const BORDA = "rgba(13,13,13,.08)";
// `relative`: o texto `sr-only` do cabeçalho (posicionado de forma absoluta) fica dentro da célula; solto, contava como parte da página e criava um segundo scroll, com espaço em branco, em listas compridas.
const CABECALHO = "relative px-4 py-2.5 text-left text-[0.625rem] font-normal uppercase tracking-[.08em] text-black/35";
const CELULA = "px-4 py-3 text-[0.8125rem] text-[#282525]";
const SECUNDARIO = "rounded-xl border bg-white px-3.5 py-2.5 text-[0.75rem] font-normal text-[#282525] transition hover:bg-black/[.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";

export type EnvioParaLista = { /** O que o envio trouxe a mais (grupo de comparação) e os ingressos de quem recebeu em 90 dias (lib/ticketeria/envios-controle.ts). */ efeito?: EfeitoDoEnvio | null; de_quem_recebeu?: number | null; id: string; assunto: string; canal: string; quando: string; destinatarios: number; enviados: number; falhas: number; abertos?: number; cliques?: number; devolvidos?: number; situacao: string; ingressos: number; vendido_centavos: number };
export type SessaoParaEscolher = SessaoDoEnvio;

const dia = (iso: string) => { try { return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)).replace(",", " às"); } catch { return iso; } };

/** Abriram ou clicaram: a porcentagem dos enviados e, embaixo, quantas pessoas. No WhatsApp não há como saber (traço). */
function Taxa({ canal, parte, total }: { canal: string; parte: number; total: number }) {
  const p = canal === "whatsapp" ? null : porcentagem(parte, total);
  if (p === null) return <span className="text-black/30">—</span>;
  return <>{p}%<span className="block text-[0.6875rem] text-black/45">{parte.toLocaleString("pt-BR")}</span></>;
}

/** Os envios feitos, do mais novo ao mais antigo, com o que cada um vendeu. */
export function EnviosDaLoja({ envios, onContinuar }: { envios: EnvioParaLista[]; onContinuar?: (id: string) => void }) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-white" style={{ borderColor: BORDA }}>
      {envios.length === 0 ? (
        <div className="flex flex-col items-center px-4 py-10 text-center">
          <Send size={28} className="mb-3 text-black/15" aria-hidden="true" />
          <p className="text-[0.875rem] font-medium text-black/55">Nenhum envio ainda</p>
        </div>
      ) : (
        <table className="w-full min-w-[52rem] border-collapse">
          <thead><tr className="border-b" style={{ borderColor: BORDA }}><th className={CABECALHO}>Envio</th><th className={CABECALHO}>Canal</th><th className={`${CABECALHO} text-right`}>Enviados</th><th className={`${CABECALHO} text-right`}>Abriram</th><th className={`${CABECALHO} text-right`}>Clicaram</th><th className={`${CABECALHO} text-right`}>Ingressos de quem recebeu</th><th className={`${CABECALHO} text-right`}>Trouxe a mais</th></tr></thead>
          <tbody className="divide-y divide-black/[.08]">
            {envios.map(e => (
              <tr key={e.id}>
                <td className={CELULA}><p>{e.assunto}</p><p className="text-[0.6875rem] text-black/45">{dia(e.quando)}</p></td>
                <td className={`${CELULA} whitespace-nowrap`}>{e.canal === "whatsapp" ? "WhatsApp" : "E-mail"}</td>
                <td className={`${CELULA} text-right tabular-nums`}>{e.canal === "whatsapp" || e.situacao === "enviando" ? `${e.enviados.toLocaleString("pt-BR")} de ${e.destinatarios.toLocaleString("pt-BR")}` : e.enviados.toLocaleString("pt-BR")}{e.canal === "whatsapp" && e.enviados < e.destinatarios && <button type="button" onClick={() => onContinuar?.(e.id)} className="mt-0.5 block w-full rounded-xl text-right text-[0.6875rem] text-[#7259B5] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5]">Continuar</button>}{e.falhas > 0 && <span className="block text-[0.6875rem] text-[#B23B3B]">{e.falhas.toLocaleString("pt-BR")} não saíram</span>}{(e.devolvidos ?? 0) > 0 && <span className="block text-[0.6875rem] text-[#B23B3B]">{(e.devolvidos ?? 0).toLocaleString("pt-BR")} {e.devolvidos === 1 ? "voltou" : "voltaram"}</span>}{e.situacao === "enviando" && e.canal !== "whatsapp" && <span className="block text-[0.6875rem] text-black/45">enviando…</span>}</td>
                <td className={`${CELULA} text-right tabular-nums`}><Taxa canal={e.canal} parte={e.abertos ?? 0} total={e.enviados} /></td>
                <td className={`${CELULA} text-right tabular-nums`}><Taxa canal={e.canal} parte={e.cliques ?? 0} total={e.enviados} /></td>
                <td className={`${CELULA} text-right tabular-nums`}>{(e.de_quem_recebeu ?? e.ingressos).toLocaleString("pt-BR")}{e.vendido_centavos > 0 && <span className="block text-[0.6875rem] text-black/45">{formatarMoeda(e.vendido_centavos)} pelo link</span>}</td>
                <td className={`${CELULA} text-right`}><TrouxeAMais efeito={e.efeito ?? null} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

const sinal = (n: number) => (n > 0 ? `+${n.toLocaleString("pt-BR")}` : n.toLocaleString("pt-BR"));
/** "+21 ingressos, entre +9 e +33", "não deu para ver diferença", "medindo: faltam 87 dias" ou um traço (envio sem grupo de comparação). */
function TrouxeAMais({ efeito }: { efeito: EfeitoDoEnvio | null }) {
  if (!efeito || efeito.tipo === "sem_comparacao") return <span className="text-black/30">—</span>;
  if (efeito.tipo === "medindo") return <span className="text-[0.75rem] text-black/45">medindo: {efeito.faltam === 1 ? "falta 1 dia" : `faltam ${efeito.faltam} dias`}</span>;
  if (efeito.tipo === "sem_diferenca") return <span className="text-[0.75rem] text-black/45">não deu para ver diferença</span>;
  return <><span className="tabular-nums text-[#2E8932]">{sinal(efeito.ingressos)} {Math.abs(efeito.ingressos) === 1 ? "ingresso" : "ingressos"}</span><span className="block text-[0.6875rem] tabular-nums text-black/45">entre {sinal(efeito.baixo)} e {sinal(efeito.alto)}</span></>;
}

const umaCasa = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ","));
/** Para quem o e-mail funciona na casa: somando os envios medidos, os ingressos a mais a cada 100 e-mails por tipo de público, e a conta de "só para quem comprou no último ano". */
export function ParaQuemFuncionaView({ dados }: { dados: ParaQuemFunciona | null }) {
  if (!dados) return <p className="rounded-xl border bg-white px-4 py-3 text-[0.75rem] leading-relaxed text-black/50" style={{ borderColor: BORDA }}>Cada envio por e-mail separa 10% das pessoas, sorteadas, que não recebem. Noventa dias depois do primeiro envio assim, aparece aqui para quem o e-mail funciona na sua casa.</p>;
  const maior = Math.max(0.1, ...dados.tipos.map(t => t.porCem));
  return (
    <section aria-labelledby="para-quem-funciona" className="space-y-2.5">
      <div className="overflow-hidden rounded-xl border bg-white" style={{ borderColor: BORDA }}>
        <div className="flex items-start justify-between gap-3 px-4 pb-2 pt-3.5">
          <div><p id="para-quem-funciona" className="text-[0.875rem] text-[#282525]">Para quem o e-mail funciona na sua casa</p><p className="mt-0.5 text-[0.75rem] text-black/45">Somando {dados.envios === 1 ? "o envio" : `os ${dados.envios} envios`} com grupo de comparação e 90 dias medidos: os ingressos que o e-mail trouxe a mais, a cada 100 e-mails, por há quanto tempo a pessoa comprou pela última vez.</p></div>
          <SeloDePrecisao selo={dados.envios >= 5 ? "razoavel" : "impreciso"} />
        </div>
        <ul className="divide-y divide-black/[.08] border-t" style={{ borderColor: BORDA }}>
          {dados.tipos.map(t => (
            <li key={t.tipo} className="grid grid-cols-[minmax(7rem,16rem)_1fr_auto] items-center gap-3 sm:gap-4 px-4 py-2.5">
              <span className="text-[0.8125rem] text-[#282525]">{t.rotulo}<span className="block text-[0.6875rem] text-black/45">{t.pessoas.toLocaleString("pt-BR")} {t.pessoas === 1 ? "pessoa" : "pessoas"}</span></span>
              <span className="h-2.5 rounded-full" style={{ width: `${Math.max(2, (Math.max(0, t.porCem) / maior) * 100)}%`, background: t.pesa ? "#7259B5" : "#D9D6DE" }} aria-hidden="true" />
              <span className="text-right text-[0.8125rem] tabular-nums text-[#282525]">{t.porCem > 0 ? `+${umaCasa(t.porCem)}` : umaCasa(t.porCem)}<span className="block text-[0.6875rem] text-black/45">{t.pesa ? "a cada 100 e-mails" : "não faz diferença"}</span></span>
            </li>
          ))}
        </ul>
      </div>
      {dados.soUltimoAno && <p className="rounded-xl border px-4 py-3 text-[0.78rem] leading-relaxed text-black/60" style={{ borderColor: "rgba(114,89,181,.28)", background: "#FAF8FE" }}><span className="text-[#282525]">Se os envios tivessem ido só para quem comprou no último ano:</span> teriam trazido cerca de {Math.round(dados.soUltimoAno.parteDoEfeito * 100)}% dos ingressos a mais, com {Math.round(dados.soUltimoAno.menosEmails * 100)}% menos e-mails. A conta usa os próprios grupos de comparação, sem precisar de um teste novo.</p>}
      <p className="max-w-4xl text-[0.75rem] leading-relaxed text-black/45">“Trouxe a mais” compara quem recebeu com o grupo de comparação, que não recebeu, nos 90 dias seguintes, em qualquer canal de compra. Isto é da sua casa: em outra pode ser diferente, e muda com mais envios.</p>
    </section>
  );
}

/** "Últimas vagas" → "{nome}, últimas vagas". */
export const comNomeNoAssunto = (a: string) => (/\{nome\}/i.test(a) ? a : `{nome}, ${a.trim().charAt(0).toLowerCase()}${a.trim().slice(1)}`.trim());

/** O limite de e-mails de divulgação por pessoa em 7 dias, com o botão de mudar. */
export function LimitePorSemana({ limite, onMudar }: { limite: number; onMudar: (n: number) => void }) {
  return (
    <div className="text-[0.75rem] text-black/50">Limite: cada pessoa recebe no máximo
      <CustomDropdown value={String(limite)} onChange={v => onMudar(Number(v))} emphasized={false} compact
        options={Array.from({ length: 14 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))}
        className="mx-1.5 inline-block w-[3.25rem] align-middle [&>button]:rounded-lg [&>button]:px-2 [&>button]:py-1" />
      {limite === 1 ? "e-mail" : "e-mails"} seus por semana. Quem já recebeu fica de fora do próximo envio.
    </div>
  );
}

export type PreviaDoEnvio = { segmento: number; enviar: number; comparacao: number; fora_pelo_limite: number; fora_pelas_preferencias: number; limite: number; sugestao: { ficam: number; total: number } | null };
export type DadosDoNovoEnvio = { canal: CanalDoEnvio; assunto: string; mensagem: string; sessao_id: string; segmento: string; comparacao: boolean; so_ultimo_ano: boolean };
export const dadosDoRascunho = (r: RascunhoDoEnvio): DadosDoNovoEnvio => ({ canal: r.canal, assunto: r.assunto, mensagem: r.mensagem, sessao_id: r.sessao, segmento: r.segmento?.id ?? "", comparacao: r.comparacao, so_ultimo_ano: r.soUltimoAno });

const pessoas = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "pessoa" : "pessoas"}`;
const LIGACAO = "text-[#7259B5] underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50";
/** O texto se edita no lugar dele, como vai chegar: sem caixa de formulário, só o fundo que aparece ao passar. */
const NO_LUGAR = "block w-full rounded-lg bg-transparent px-2 -mx-2 text-[#282525] outline-none transition placeholder:text-black/35 enabled:hover:bg-[#7259B5]/[.05] focus:bg-[#7259B5]/[.06] focus-visible:ring-2 focus-visible:ring-[#7259B5]/50";

/**
 * Um novo envio na própria página. Em cima, a frase do que vai acontecer, com as lacunas que se trocam (canal, quem recebe, sessão); no meio, o e-mail ou a conversa como
 * chega, com o texto editado no lugar; embaixo, o plano com o número de pessoas. Nada sai sem a confirmação. Quem guarda o rascunho é a tela: o chat escreve no mesmo.
 */
export function NovoEnvio({ rascunho, onMudar, opcoes, ligado, motivoDoBloqueio, origem, loja, remetente, erro, aviso, trabalhando, escrevendo, confirmando, onConfirmando, onEscrever, onTeste, onEnviar, onPrevia, onClose }: {
  rascunho: RascunhoDoEnvio; onMudar: (r: RascunhoDoEnvio) => void; opcoes: OpcoesDoEnvio; ligado: boolean; /** Por que o e-mail não pode sair agora (assinatura, domínio…); sem isso, o texto padrão de "não está ligado". */ motivoDoBloqueio?: string | null;
  origem: string; loja: string; /** De quem o e-mail vem: "Cia <ingressos@…>". */ remetente?: string | null; erro?: string | null; aviso?: string | null; trabalhando?: boolean; /** A IA está escrevendo o texto. */ escrevendo?: boolean;
  /** Na última conferência, com o plano. */ confirmando: boolean; onConfirmando: (v: boolean) => void;
  /** Pedir o texto à IA. */ onEscrever?: () => void; onTeste?: (d: DadosDoNovoEnvio) => void; onEnviar?: (d: DadosDoNovoEnvio) => void; onClose: () => void;
  /** O que o envio por e-mail mandaria (grupo de comparação, limite, preferências, sugestão); sem isto, vale o total do grupo. */ onPrevia?: (d: DadosDoNovoEnvio) => Promise<PreviaDoEnvio | null>;
}) {
  const { canal, assunto, mensagem, sessao, segmento, comparacao, soUltimoAno } = rascunho;
  const whatsapp = canal === "whatsapp";
  const lista = segmentosDoCanal(opcoes, canal, segmento);
  const [previa, setPrevia] = useState<{ chave: string; p: PreviaDoEnvio | null } | null>(null);
  const grupo = segmento?.id ?? "";
  // A prévia do e-mail: quantas pessoas recebem de fato (grupo de comparação, limite da semana, preferências) e a sugestão de para quem mandar.
  const chaveDaPrevia = `${grupo}|${sessao}|${comparacao}|${soUltimoAno}`;
  const temPrevia = !whatsapp && Boolean(onPrevia && grupo && sessao);
  useEffect(() => {
    if (!temPrevia || !onPrevia) return;
    let ativo = true;
    void onPrevia({ canal: "email", assunto: "", mensagem: "", sessao_id: sessao, segmento: grupo, comparacao, so_ultimo_ano: soUltimoAno }).then(p => { if (ativo) setPrevia({ chave: chaveDaPrevia, p }); });
    return () => { ativo = false; };
  }, [temPrevia, onPrevia, grupo, sessao, comparacao, soUltimoAno, chaveDaPrevia]);
  const lida = previa?.chave === chaveDaPrevia;
  const p = temPrevia && lida ? previa.p : null;
  const contando = temPrevia && !lida;
  const total = contando ? null : p ? p.enviar : segmento?.total ?? null;
  const travado = Boolean(trabalhando) || confirmando;
  const falta = faltaNoEnvio(rascunho), completo = !falta;
  const pronto = (whatsapp || ligado) && segmento !== null && total !== 0 && !contando && completo && !escrevendo;
  const link = sessao !== "" && assunto.trim() !== "" ? enderecoDeCompraDoEnvio(origem, sessao, acaoDoEnvio(assunto, new Date(), canal), canal) : null;
  const mudar = (m: Partial<RascunhoDoEnvio>) => onMudar({ ...rascunho, ...m });
  const da = opcoes.sessoes.find(s => s.id === sessao);
  return (
    <NaPagina titulo={confirmando ? "Conferir e enviar" : "Novo envio"} aoFechar={onClose} ocupado={trabalhando} pe={whatsapp ? (
      <>
        {falta && <span className="mr-auto text-[0.75rem] text-black/55 max-sm:w-full">{falta}</span>}
        <button type="button" onClick={onClose} disabled={trabalhando} className={DESISTIR}>Cancelar</button>
        <button type="button" onClick={() => onEnviar?.(dadosDoRascunho(rascunho))} disabled={trabalhando || !pronto} className={FAZER}>{trabalhando ? "Preparando…" : total ? `Preparar envio para ${pessoas(total)}` : "Preparar envio"}</button>
      </>
    ) : confirmando ? (
      <>
        <button type="button" onClick={() => onConfirmando(false)} disabled={trabalhando} className={DESISTIR}>Voltar</button>
        <button type="button" onClick={() => onEnviar?.(dadosDoRascunho(rascunho))} disabled={trabalhando || !pronto} className={FAZER}>{trabalhando ? "Enviando…" : contando ? "Contando as pessoas…" : total ? `Confirmar o envio para ${pessoas(total)}` : "Confirmar o envio"}</button>
      </>
    ) : (
      <>
        {falta && <span className="mr-auto text-[0.75rem] text-black/55 max-sm:w-full">{falta}</span>}
        <button type="button" onClick={onClose} disabled={trabalhando} className={DESISTIR}>Cancelar</button>
        <button type="button" onClick={() => onTeste?.(dadosDoRascunho(rascunho))} disabled={trabalhando || !ligado || !completo || escrevendo} className={AJUDAR}>Enviar teste para mim</button>
        <button type="button" onClick={() => onConfirmando(true)} disabled={trabalhando || !pronto} className={FAZER}>{total ? `Enviar para ${pessoas(total)}` : "Enviar"}</button>
      </>
    )}>
      <div className="space-y-4">
        {!ligado && !whatsapp && <Aviso texto={motivoDoBloqueio ?? "O envio de e-mail ainda não está ligado. Fale com o suporte do Jards."} />}
        {erro && <Aviso texto={erro} />}
        {aviso && <p role="status" className="rounded-xl border bg-white px-3 py-2 text-[0.75rem] text-[#2E8932]" style={{ borderColor: "#2E893247" }}>{aviso}</p>}
        {confirmando ? <PlanoDoEnvio total={total} p={p} assunto={assunto} sessao={da ? `${da.evento} · ${da.quando}` : ""} quem={segmento ? quemRecebe(segmento.rotulo) : ""} soUltimoAno={soUltimoAno} /> : (
          <>
            <FraseComLacunas travada={travado} aoMudar={(chave, v) => {
              if (chave === "canal") onMudar(trocarCanal(rascunho, v as CanalDoEnvio, opcoes));
              else if (chave === "quem") mudar({ segmento: lista.find(x => x.id === v) ?? null });
              else mudar({ sessao: v });
            }} partes={[
              "Mandar por ", { chave: "canal", rotulo: "Canal", valor: canal, opcoes: [{ value: "email", label: "e-mail" }, { value: "whatsapp", label: "WhatsApp" }], vazio: "escolher" },
              " para ", { chave: "quem", rotulo: "Para quem", valor: grupo, opcoes: lista.map(x => ({ value: x.id, label: `${quemRecebe(x.rotulo)}${x.total === null ? "" : ` (${x.total.toLocaleString("pt-BR")})`}` })), vazio: "ninguém ainda" },
              " com o link de ", { chave: "sessao", rotulo: "Sessão que você quer vender", valor: sessao, opcoes: opcoes.sessoes.map(x => ({ value: x.id, label: `${x.evento} · ${x.quando}` })), vazio: opcoes.sessoes.length ? "escolher a sessão" : "nenhuma sessão à venda" }, ".",
            ]} />
            <div aria-busy={escrevendo || undefined} className={`rounded-xl border border-black/[.08] bg-white px-4 py-3 transition sm:px-5 sm:py-4 ${escrevendo ? "animate-pulse motion-reduce:animate-none" : ""}`}>
              <div className="mb-1 flex items-start justify-between gap-x-3 max-sm:flex-col">
                <p className="min-w-0 pt-1 text-[0.75rem] text-black/50 [overflow-wrap:anywhere]">{whatsapp ? "A conversa que abre para cada pessoa" : `De ${remetente ?? loja}`}</p>
                {onEscrever && <button type="button" onClick={onEscrever} disabled={travado || escrevendo} className="flex-none rounded-full px-2.5 py-1 text-[0.75rem] text-[#7259B5] max-sm:-ml-2.5 transition hover:bg-[#7259B5]/[.08] focus-visible:outline-2 focus-visible:outline-[#7259B5] disabled:opacity-50">{escrevendo ? "Escrevendo…" : "Escrever para mim"}</button>}
              </div>
              <input aria-label={whatsapp ? "Nome do envio" : "Assunto"} placeholder={whatsapp ? "Nome do envio, só para você achar depois" : "Assunto"} className={`${NO_LUGAR} py-1.5 text-[1rem] font-medium`} value={assunto} onChange={e => mudar({ assunto: e.target.value })} maxLength={MAX_ASSUNTO} disabled={travado || escrevendo} />
              <textarea aria-label="Mensagem" placeholder="Escreva a mensagem, ou peça ao chat" className={`${NO_LUGAR} mt-1 min-h-[7rem] resize-none py-1.5 text-[0.9375rem] leading-relaxed [field-sizing:content]`} rows={5} value={mensagem} onChange={e => mudar({ mensagem: e.target.value })} maxLength={MAX_MENSAGEM} disabled={travado || escrevendo} />
              {whatsapp
                ? <p className="mt-2 text-[0.8125rem] leading-relaxed text-black/50 [overflow-wrap:anywhere]">{link ?? "O link de compra entra aqui"}<br />Para sair da lista de novidades de {loja}: o link de cada pessoa</p>
                : <>
                    <span className="mt-2 inline-block rounded-xl px-4 py-2.5 text-[0.8125rem] text-white" style={{ background: COR_DO_BOTAO_DO_EMAIL }} aria-hidden="true">Comprar ingressos</span>
                    <p className="mt-3 text-[0.75rem] leading-relaxed text-black/45">O e-mail termina com o motivo de a pessoa receber e o link para sair da lista.{link && <span className="mt-1 block break-all text-[0.6875rem]">O botão leva a {link}</span>}</p>
                  </>}
            </div>
            <p className="text-[0.75rem] text-black/50">{"{nome}"} vira o primeiro nome de cada pessoa.{!whatsapp && !/\{nome\}/i.test(assunto) && <> Com ele no assunto, mais gente abre e menos gente sai da lista. <button type="button" onClick={() => mudar({ assunto: comNomeNoAssunto(assunto) })} disabled={travado || escrevendo} className={LIGACAO}>Pôr o nome no assunto</button></>}</p>
            {p && <BlocosDoControle p={p} soUltimoAno={soUltimoAno} comparacao={comparacao} desligado={travado} onSoUltimoAno={v => mudar({ soUltimoAno: v })} onComparacao={v => mudar({ comparacao: v })} />}
          </>
        )}
      </div>
    </NaPagina>
  );
}

/** O que vai acontecer, passo a passo, antes de sair (padrão Action plan do shapeof.ai): o número de pessoas, o que elas recebem e quem fica de fora. */
function PlanoDoEnvio({ total, p, assunto, sessao, quem, soUltimoAno }: { total: number | null; p: PreviaDoEnvio | null; assunto: string; sessao: string; quem: string; soUltimoAno: boolean }) {
  const fora = p ? p.fora_pelo_limite + p.fora_pelas_preferencias : 0;
  const passos = [
    <><span className="font-medium">{total === null ? "Contando as pessoas…" : pessoas(total)}</span> {total === 1 ? "recebe" : "recebem"} “{assunto.trim()}” em poucos minutos: {quem}{soUltimoAno ? ", só quem comprou no último ano" : ""}</>,
    <>O botão do e-mail leva à compra de {sessao}</>,
    ...(p && p.comparacao > 0 ? [<>{pessoas(p.comparacao)} {p.comparacao === 1 ? "sorteada não recebe" : "sorteadas não recebem"}, para o Jards medir em 90 dias o que o e-mail trouxe a mais</>] : []),
    ...(fora > 0 ? [<>{pessoas(fora)} {fora === 1 ? "fica" : "ficam"} de fora, pelo limite da semana ou pelo que {fora === 1 ? "escolheu" : "escolheram"} receber</>] : []),
  ];
  return (
    <div>
      <ol className="space-y-2.5">
        {passos.map((x, i) => <li key={i} className="flex gap-3 text-[0.9375rem] leading-relaxed text-[#282525]"><span aria-hidden="true" className="mt-0.5 grid size-5 flex-none place-items-center rounded-full bg-[#7259B5]/[.12] text-[0.6875rem] tabular-nums text-[#5B4596]">{i + 1}</span><span className="min-w-0 [overflow-wrap:anywhere]">{x}</span></li>)}
      </ol>
      <p className="mt-3 text-[0.8125rem] text-black/55">Depois de confirmar, não dá para trazer os e-mails de volta.</p>
    </div>
  );
}

/** A lista de um envio por WhatsApp: cada pessoa com o botão que abre a conversa (a mensagem já escrita, o link de compra marcado e o link para sair da lista); ao abrir, ela fica "enviada". */
export function ListaDoWhatsApp({ assunto, pessoas, erro, onAbrir, onClose }: { assunto: string; pessoas: PessoaDoWhatsapp[]; erro?: string | null; onAbrir?: (p: PessoaDoWhatsapp) => void; onClose: () => void }) {
  const enviadas = pessoas.filter(p => p.enviada).length;
  return (
    <NaPagina titulo="Envio por WhatsApp" etiqueta={assunto} aoFechar={onClose}>
      <div className="space-y-4">
        {erro && <Aviso texto={erro} />}
        <p className="text-[0.75rem] text-black/55">{enviadas.toLocaleString("pt-BR")} de {pessoas.length.toLocaleString("pt-BR")} {pessoas.length === 1 ? "enviada" : "enviadas"}</p>
        {pessoas.length === 0 ? <p className="text-[0.8125rem] text-black/45">Ninguém na lista: quem saiu da lista depois de o envio ser preparado não aparece mais.</p> : (
          <div className="max-h-[28rem] overflow-y-auto rounded-xl border bg-white" style={{ borderColor: BORDA }}>
            <ul className="divide-y divide-black/[.08]">
              {pessoas.map(p => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0"><p className="truncate text-[0.8125rem] text-[#282525]">{p.nome}</p><p className="text-[0.6875rem] tabular-nums text-black/45">{whatsappEmTexto(p.whatsapp)}</p></div>
                  {p.enviada
                    ? <span className="inline-flex shrink-0 rounded-xl border bg-white px-2 py-1 text-[0.625rem] font-normal" style={{ borderColor: "#2E893247", color: "#2E8932" }}>ENVIADA</span>
                    : <button type="button" onClick={() => onAbrir?.(p)} className={SECUNDARIO} style={{ borderColor: BORDA }}>Abrir no WhatsApp</button>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </NaPagina>
  );
}

/** No novo envio por e-mail: a sugestão "mandar só para quem comprou no último ano", o grupo de comparação (desligável) e quem fica de fora pelo limite e pelas preferências. */
function BlocosDoControle({ p, soUltimoAno, comparacao, desligado, onSoUltimoAno, onComparacao }: { p: PreviaDoEnvio; soUltimoAno: boolean; comparacao: boolean; desligado: boolean; onSoUltimoAno: (v: boolean) => void; onComparacao: (v: boolean) => void }) {
  const bloco = "rounded-xl border px-3.5 py-3 text-[0.75rem] leading-relaxed text-black/60";
  const roxo = { borderColor: "rgba(114,89,181,.28)", background: "#FAF8FE" };
  const fora = p.fora_pelo_limite + p.fora_pelas_preferencias;
  return (
    <div className="space-y-2.5">
      {p.sugestao && !soUltimoAno && (
        <div className={`${bloco} flex flex-wrap items-center justify-between gap-3`} style={roxo}>
          <span className="min-w-0 flex-1 basis-64"><span className="text-[#282525]">Na sua casa, o e-mail faz diferença para quem comprou no último ano.</span> Destas {p.sugestao.total.toLocaleString("pt-BR")} pessoas, {p.sugestao.ficam.toLocaleString("pt-BR")} compraram no último ano; as outras quase não respondem a e-mail.</span>
          <button type="button" disabled={desligado} onClick={() => onSoUltimoAno(true)} className="inline-flex h-9 shrink-0 items-center rounded-xl bg-[#7259B5] px-3.5 text-[0.75rem] font-normal text-white transition hover:bg-[#634CA3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-50">Mandar só para elas</button>
        </div>
      )}
      {soUltimoAno && <p className={bloco} style={roxo}><span className="text-[#282525]">Só quem comprou no último ano.</span> <button type="button" disabled={desligado} onClick={() => onSoUltimoAno(false)} className="text-[#7259B5] hover:underline">Voltar para todos</button></p>}
      {comparacao && p.comparacao > 0
        ? <p className={bloco} style={roxo}><span className="text-[#282525]">Grupo de comparação: {p.comparacao.toLocaleString("pt-BR")} {p.comparacao === 1 ? "pessoa não recebe" : "pessoas não recebem"} este e-mail.</span> O Jards sorteia quem fica de fora e, nos 90 dias seguintes, compara quanto os dois grupos compraram. Assim você sabe o que o e-mail trouxe a mais, e não só quem abriu. <button type="button" disabled={desligado} onClick={() => onComparacao(false)} className="text-[#7259B5] hover:underline">Desligar neste envio</button></p>
        : <p className={bloco} style={{ borderColor: BORDA }}>{comparacao ? "Envio pequeno: sem grupo de comparação (precisa de 50 pessoas ou mais)." : <>Sem grupo de comparação neste envio: ele não vai dizer o que trouxe a mais. <button type="button" disabled={desligado} onClick={() => onComparacao(true)} className="text-[#7259B5] hover:underline">Ligar de novo</button></>}</p>}
      {fora > 0 && <p className={bloco} style={{ borderColor: BORDA }}><span className="text-[#282525]">{fora.toLocaleString("pt-BR")} {fora === 1 ? "pessoa fica" : "pessoas ficam"} de fora</span>{p.fora_pelo_limite > 0 ? ` (${p.fora_pelo_limite.toLocaleString("pt-BR")} já receberam ${p.limite} e-mails seus nesta semana)` : ""}{p.fora_pelas_preferencias > 0 ? `${p.fora_pelo_limite > 0 ? " e" : ""} (${p.fora_pelas_preferencias.toLocaleString("pt-BR")} pelo que escolheram na central de preferências)` : ""}. Vai para {p.enviar.toLocaleString("pt-BR")} {p.enviar === 1 ? "pessoa" : "pessoas"}{p.comparacao > 0 ? `, mais ${p.comparacao.toLocaleString("pt-BR")} do grupo de comparação` : ""}.</p>}
    </div>
  );
}

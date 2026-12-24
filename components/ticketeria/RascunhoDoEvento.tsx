"use client";

import { X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { clienteDaTicketeria } from "@/lib/ticketeria/cliente";
import { precoDaMeia } from "@/lib/ticketeria/comecar";
import { lerEvento, lerLocal, lerSessao, mensagemDoErroDoEvento } from "@/lib/ticketeria/eventos";
import { salaDaSessao } from "@/lib/ticketeria/salas";
import { diasDoPeriodo, emendarEvento, type EspacoConhecido, type EventoExtraido } from "@/lib/ticketeria/extrair-evento";
import { garantirLoja } from "@/components/ticketeria/FolhasDosEventos";
import { PolvoCarregando } from "@/components/ticketeria/PolvoCarregando";

/**
 * O evento novo como rascunho NA LISTA, feito pelo chat ("tudo vira chat", dono, 18/12/2026): sem janela nem formulário. A pessoa
 * descreve no chat, o rascunho aparece no alto da lista com o que foi entendido, e as frases seguintes o corrigem (emendarEvento).
 * "Criar" (o botão ou "pode criar" no chat) grava o evento em rascunho e, com o que houver: o espaço novo, as sessões e os
 * ingressos (inteira e meia, por setor do espaço). O que faltar é dito numa linha, como pedido ao chat.
 */

export type LocalDoRascunho = EspacoConhecido & { fuso: string; arquivado: boolean };

const FUSO_PADRAO = "America/Sao_Paulo";
const dinheiro = (centavos: number) => `R$ ${(centavos / 100).toLocaleString("pt-BR", { minimumFractionDigits: centavos % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const rotuloDoDia = (dia: string) => new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "").replace(" de ", " ");
const rotuloCurto = (dia: string) => new Date(`${dia}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", day: "numeric", month: "short" }).replace(/\./g, "").replace(" de ", " ");
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const juntar = (itens: string[]) => (itens.length > 1 ? `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}` : itens[0] ?? "");

/** "qui a dom", "sex e sáb", "todo dia". */
function textoDaSemana(semana: number[] | null): string {
  if (!semana || semana.length === 7) return "todo dia";
  // Uma sequência seguida (com a volta de sábado para domingo) de 3 ou mais dias vira "de … a …".
  for (let inicio = 0; inicio < 7 && semana.length >= 3; inicio++) {
    const seguida = Array.from({ length: semana.length }, (_, i) => (inicio + i) % 7);
    if (seguida.every(d => semana.includes(d))) return `${SEMANA[seguida[0]]} a ${SEMANA[seguida[seguida.length - 1]]}`;
  }
  return juntar([...semana].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => SEMANA[d]));
}

/** Os dias do rascunho numa pílula: poucos, um a um; muitos, do primeiro ao último. */
function textoDosDias(r: EventoExtraido): string | null {
  if (r.periodo && !r.periodo.ate) return `a partir de ${rotuloCurto(r.periodo.de)} · até quando?`;
  if (!r.datas.length) return null;
  if (r.periodo?.ate) return `${rotuloCurto(r.periodo.de)} a ${rotuloCurto(r.periodo.ate)} · ${textoDaSemana(r.periodo.semana)} · ${r.datas.length} dias${r.periodo.pular.length ? ` · sem ${juntar(r.periodo.pular)}` : ""}`;
  if (r.datas.length > 4) return `${rotuloCurto(r.datas[0])} a ${rotuloCurto(r.datas[r.datas.length - 1])} · ${r.datas.length} dias`;
  return r.datas.map(rotuloDoDia).join(", ");
}

/** "1h30", "2h", "45 min". */
export const textoDaDuracao = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`);
/** A hora do fim: o início mais a duração (passando da meia-noite, a sessão termina no dia seguinte). */
export const horaDoFim = (hora: string, min: number) => { const [h, m] = hora.split(":").map(Number); const t = (h * 60 + m + min) % 1440; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };

/** O que dá para criar com o rascunho, e a próxima coisa a dizer no chat. */
export function planoDoRascunho(r: EventoExtraido, locais: readonly LocalDoRascunho[]) {
  const local = r.espaco ? locais.find(l => l.id === r.espaco) ?? null : null;
  const temOnde = Boolean(local || r.espacoNovo);
  const sessoes = temOnde ? r.datas.length * r.horas.length : 0;
  const falta = !r.titulo ? "Diga o nome do evento."
    : !r.datas.length ? "Diga quando: \"dia 20/12 às 20h\"."
    : !temOnde ? "Diga onde: \"no Teatro Guaíra\"."
    : !r.horas.length ? "Diga a hora: \"às 20h\"."
    : r.preco === null ? "Diga o preço: \"R$ 50 com meia\" ou \"gratuito\"."
    : r.espacoNovo && !r.lugares ? "Diga quantos lugares: \"300 lugares\"."
    : null;
  return { local, sessoes, falta };
}

/** Grava o rascunho. Devolve o id do evento (o resto que não der fica para a página do evento) ou o erro. */
export async function criarDoRascunho(r: EventoExtraido, locais: readonly LocalDoRascunho[], organizationId: string, nomeDaOrganizacao: string): Promise<{ evento: string } | { erro: string }> {
  const ev = lerEvento({ titulo: r.titulo ?? "", descricao: "", imagem: "", classificacao: "" });
  if (!ev.ok) return { erro: "Diga o nome do evento." };
  const ticketeria = clienteDaTicketeria(createClient());
  const loja = await garantirLoja(ticketeria, organizationId, nomeDaOrganizacao);
  if (typeof loja !== "string") return loja;
  let evento: string;
  if (r.evento) {
    // Mudanças num evento que já existe: o nome novo, se mudou; depois o lugar e as sessões, como no evento novo.
    evento = r.evento.id;
    if (ev.valor.titulo !== r.evento.titulo) {
      const { error } = await ticketeria.from("ticketeria_eventos").update({ titulo: ev.valor.titulo }).eq("id", evento);
      if (error) return { erro: mensagemDoErroDoEvento(error) };
    }
  } else {
    const criado = await ticketeria.from("ticketeria_eventos").insert({ organization_id: organizationId, loja_id: loja, ...ev.valor }).select("id").single();
    if (criado.error || !criado.data) return { erro: mensagemDoErroDoEvento(criado.error ?? {}) };
    evento = criado.data.id;
  }
  const { local, sessoes } = planoDoRascunho(r, locais);
  if (!sessoes) return { evento };

  let localId = local?.id ?? "";
  let fuso = local?.fuso ?? FUSO_PADRAO;
  if (!local && r.espacoNovo) {
    const l = lerLocal({ nome: r.espacoNovo, endereco: "", cidade: r.cidade ?? "", uf: r.uf ?? "", fuso: FUSO_PADRAO });
    if (!l.ok) return { evento };
    const novo = await ticketeria.from("ticketeria_locais").insert({ organization_id: organizationId, loja_id: loja, ...l.valor }).select("id, fuso").single();
    if (novo.error || !novo.data) return { evento };
    localId = novo.data.id;
    fuso = novo.data.fuso;
  }
  const [setores, salas] = local
    ? await Promise.all([
        ticketeria.from("ticketeria_setores").select("id, sala_id, lugares, arquivado").eq("local_id", localId),
        ticketeria.from("ticketeria_salas").select("id, local_id, nome, ordem, arquivado").eq("local_id", localId),
      ]).then(([s, sa]) => [s.data ?? [], sa.data ?? []] as const)
    : [[], []] as const;
  const sala = local ? salaDaSessao(salas, localId) : "";
  // Todas as sessões de uma vez (uma temporada passa de cem): cada dia em cada hora, com o fim pela duração.
  const linhas = r.datas.flatMap(dia => r.horas.map(hora => lerSessao({ dia, hora, fim: r.duracao ? horaDoFim(hora, r.duracao) : "", portas: "" }, fuso)))
    .flatMap(s => (s.ok ? [{ organization_id: organizationId, evento_id: evento, local_id: localId, ...(sala ? { sala_id: sala } : {}), ...s.valor }] : []));
  for (let i = 0; i < linhas.length; i += 200) await ticketeria.from("ticketeria_sessoes").insert(linhas.slice(i, i + 200));
  if (r.preco === null || r.evento) return { evento };

  let alvo = setores.filter(s => !s.arquivado && (!sala || !s.sala_id || s.sala_id === sala)).map(s => ({ id: s.id, lugares: s.lugares }));
  if (!alvo.length) {
    if (!r.lugares) return { evento };
    const geral = await ticketeria.from("ticketeria_setores").insert({ organization_id: organizationId, local_id: localId, nome: "Geral", lugares: r.lugares, ...(sala ? { sala_id: sala } : {}) }).select("id, lugares").single();
    if (geral.error || !geral.data) return { evento };
    alvo = [geral.data];
  }
  for (const [i, setor] of alvo.entries()) {
    const gratis = r.preco === 0;
    const inteira = await ticketeria.from("ticketeria_ingressos").insert({ organization_id: organizationId, evento_id: evento, setor_id: setor.id, nome: gratis ? "Gratuito" : "Inteira", categoria: gratis ? "gratuito" : "inteira", ordem: i * 2 }).select("id").single();
    if (inteira.error || !inteira.data) return { evento };
    await ticketeria.from("ticketeria_lotes").insert({ organization_id: organizationId, ingresso_id: inteira.data.id, nome: "Lote 1", preco_centavos: r.preco, quantidade: setor.lugares });
    // A meia é o desconto da inteira: o banco espelha o lote (metade do preço).
    if (r.meia && !gratis) await ticketeria.from("ticketeria_ingressos").insert({ organization_id: organizationId, evento_id: evento, setor_id: setor.id, nome: "Meia-entrada", categoria: "meia", ordem: i * 2 + 1, meia_de: inteira.data.id });
  }
  return { evento };
}

/**
 * O próximo passo do rascunho, como acompanhamento (padrão "Follow-up" do shapeof.ai, Luan, 18/12/2026): uma pergunta sobre o que
 * falta, ancorada no que acabou de ser dito, e até 4 respostas prontas para tocar. Toda resposta é uma frase que o próprio chat
 * entende (emendarEvento), então tocar é o mesmo que escrever; quem quiser outra resposta escreve no chat.
 */
export function proximoPasso(r: EventoExtraido, locais: readonly LocalDoRascunho[], hoje: string): { pergunta: string; opcoes: { rotulo: string; frase: string }[] } {
  const temOnde = Boolean(r.espaco || r.espacoNovo);
  const p = r.periodo;
  if (!r.titulo) return { pergunta: "Qual o nome do evento?", opcoes: [] };
  // A temporada sem fim dito: pergunta por quanto tempo, ancorada no começo entendido.
  if (p && !p.ate) return { pergunta: `A partir de ${rotuloCurto(p.de)}, por quanto tempo?`, opcoes: [4, 8, 12].map(n => ({ rotulo: `${n} semanas`, frase: `${n} semanas` })) };
  if (!r.datas.length) {
    const vistas = new Set<string>();
    const opcoes = [["Hoje", "hoje"], ["Amanhã", "amanhã"], ["Sexta", "sexta"], ["Sábado", "sábado"], ["Domingo", "domingo"]]
      .filter(([, frase]) => {
        const dia = emendarEvento(r, frase, locais, hoje).rascunho.datas[0];
        if (!dia || vistas.has(dia)) return false;
        vistas.add(dia);
        return true;
      })
      .slice(0, 4).map(([rotulo, frase]) => ({ rotulo, frase }));
    return { pergunta: "Quando vai ser?", opcoes };
  }
  // A temporada sem dias da semana ditos: todo dia é só um palpite, então pergunta (Luan, 18/12/2026: o que não ficou claro se
  // acerta no acompanhamento). A pergunta se ancora no que foi entendido (padrão "Follow up"): o período dito, e o que faltou nele.
  if (p?.ate && !p.semana) return { pergunta: `De ${rotuloCurto(p.de)} a ${rotuloCurto(p.ate)}, sem os dias da semana: todo dia ou só alguns?`, opcoes: [
    { rotulo: "Todo dia", frase: "todos os dias" }, { rotulo: "Qui a dom", frase: "só de quinta a domingo" },
    { rotulo: "Sex e sáb", frase: "só sextas e sábados" }, { rotulo: "Sáb e dom", frase: "só sábados e domingos" },
  ] };
  // Pulou carnaval ou feriados numa temporada contada em semanas: sobram menos sessões; pergunta se estende para repor.
  if (p?.ate && p.semanas && p.pular.length && !p.conferido) {
    const todos = diasDoPeriodo(p, false);
    const pulados = todos.filter(d => !r.datas.includes(d));
    if (pulados.length) {
      const porSemana = Math.max(1, p.semana?.length ?? 7);
      const semanas = Math.ceil(pulados.length / porSemana);
      return {
        pergunta: `Sem ${juntar(p.pular)}, saem ${pulados.length === 1 ? "1 dia" : `${pulados.length} dias`} (${juntar(pulados.slice(0, 3).map(rotuloCurto))}${pulados.length > 3 ? "…" : ""}). Estender para manter as ${p.semanas} semanas?`,
        opcoes: [{ rotulo: `Estender ${semanas} semana${semanas > 1 ? "s" : ""}`, frase: `estende ${semanas} semana${semanas > 1 ? "s" : ""}` }, { rotulo: "Assim está bom", frase: "assim está bom" }],
      };
    }
  }
  if (!temOnde) return { pergunta: "Onde vai ser?", opcoes: locais.filter(l => !l.arquivado).slice(0, 4).map(l => ({ rotulo: l.titulo, frase: `no ${l.titulo}` })) };
  if (!r.horas.length) return { pergunta: "Que horas começa?", opcoes: ["19h", "20h", "21h"].map(h => ({ rotulo: h, frase: `às ${h}` })) };
  // Num evento que já existe, os ingressos já estão lá: o rascunho só muda nome, lugar e sessões.
  if (r.evento) return { pergunta: "Tudo certo. Aplico as mudanças?", opcoes: [] };
  if (r.preco === null) return { pergunta: "Quanto custa o ingresso?", opcoes: [{ rotulo: "Gratuito", frase: "gratuito" }, { rotulo: "R$ 30 com meia", frase: "R$ 30 com meia" }, { rotulo: "R$ 50 com meia", frase: "R$ 50 com meia" }] };
  if (r.espacoNovo && !r.lugares) return { pergunta: "Quantos lugares cabem?", opcoes: [100, 200, 300].map(n => ({ rotulo: `${n} lugares`, frase: `${n} lugares` })) };
  return { pergunta: "Tudo certo. Pode criar?", opcoes: [] };
}

/**
 * O rascunho em cima do chat, como o Claude mostra o que está em andamento acima do campo (Luan, 18/12/2026): o nome, o que já foi
 * entendido em pílulas, e embaixo a pergunta do próximo passo com as respostas prontas.
 */
export function RascunhoDoEvento({ rascunho: r, locais, hoje, criando, erro, onCriar, onDescartar, aoResponder }: {
  rascunho: EventoExtraido; locais: readonly LocalDoRascunho[]; hoje: string; criando: boolean; erro: string | null; onCriar: () => void; onDescartar: () => void; aoResponder: (frase: string) => void;
}) {
  const { local, sessoes } = planoDoRascunho(r, locais);
  const passo = proximoPasso(r, locais, hoje);
  const pronto = passo.opcoes.length === 0 && Boolean(r.titulo);
  const renomeia = r.evento && r.titulo && r.titulo !== r.evento.titulo;
  const onde = local ? local.titulo : r.espacoNovo ? `${r.espacoNovo}${r.cidade ? ` · ${r.cidade}` : ""}${r.uf ? `/${r.uf}` : ""} (novo)` : null;
  const preco = r.preco === null ? null : r.preco === 0 ? "Gratuito" : `${dinheiro(r.preco)}${r.meia ? ` · meia ${dinheiro(precoDaMeia(r.preco))}` : ""}`;
  const partes: { texto: string | null; vazio: string }[] = [
    { texto: textoDosDias(r), vazio: "sem data" },
    { texto: r.horas.length ? juntar(r.horas) : null, vazio: "sem hora" },
    ...(r.duracao ? [{ texto: textoDaDuracao(r.duracao), vazio: "" }] : []),
    { texto: onde, vazio: "sem lugar" },
    // Num evento que já existe, preço e lotação ficam com os ingressos dele.
    ...(r.evento ? [] : [{ texto: preco, vazio: "sem preço" }]),
    ...(r.espacoNovo && !r.evento ? [{ texto: r.lugares ? `${r.lugares.toLocaleString("pt-BR")} lugares` : null, vazio: "sem lotação" }] : []),
    // Quantas sessões o "Criar" vai gravar, quando passa de uma por dia ou de uns poucos dias.
    ...(sessoes > 4 || (sessoes > 0 && r.horas.length > 1) ? [{ texto: `${sessoes.toLocaleString("pt-BR")} sessões`, vazio: "" }] : []),
  ];
  return (
    <section aria-label={r.evento ? `Mudanças em ${r.evento.titulo}, em rascunho` : "Evento novo, em rascunho"} className="painel-entra mb-2 rounded-2xl border border-black/[.08] bg-[#FAF9FC] px-4 pb-3 pt-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[0.6875rem] text-[#5B4596]">{r.evento ? `Mudanças em ${r.evento.titulo}` : "Evento novo"}</p>
          <p className="mt-0.5 truncate text-[0.9375rem] text-[#282525]">{renomeia ? <><span className="text-black/35 line-through">{r.evento!.titulo}</span> {r.titulo}</> : r.titulo ?? <span className="text-black/35">Sem nome ainda</span>}</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5 text-[0.75rem] tabular-nums" aria-label="O que já foi entendido">
            {partes.map((p, i) => (
              <li key={i} className={`rounded-full px-2 py-0.5 ${p.texto ? "bg-black/[.05] text-black/65" : "border border-dashed border-black/15 text-black/35"}`}>{p.texto ?? p.vazio}</li>
            ))}
          </ul>
        </div>
        <div className="flex flex-none items-center gap-1">
          {criando ? <PolvoCarregando tamanho={24} rotulo="Criando o evento" /> : (
            <>
              <button type="button" onClick={onDescartar} aria-label="Descartar o rascunho" title="Descartar"
                className="grid size-7 place-items-center rounded text-black/35 transition hover:bg-black/[.05] hover:text-black/65 focus-visible:outline-2 focus-visible:outline-[#7259B5]"><X size={14} aria-hidden="true" /></button>
              <button type="button" onClick={onCriar} disabled={!r.titulo}
                className={`h-7 rounded px-3 text-[0.75rem] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7259B5] disabled:opacity-40 ${pronto ? "bg-[#1C0E33] text-white hover:bg-[#2a1748]" : "text-black/55 hover:bg-black/[.05] hover:text-[#282525]"}`}>{r.evento ? "Aplicar" : "Criar"}</button>
            </>
          )}
        </div>
      </div>
      {/* O próximo passo: a pergunta e as respostas prontas. Separado do que já foi entendido por um respiro, como convite leve. */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <p role="status" aria-live="polite" className={`mr-1 text-[0.8125rem] ${erro ? "text-[#B23B3B]" : "text-[#282525]"}`}>{erro ?? passo.pergunta}</p>
        {!erro && !criando && passo.opcoes.map(o => (
          <button key={o.frase} type="button" onClick={() => aoResponder(o.frase)}
            className="h-7 rounded-full border border-black/12 bg-white px-3 text-[0.75rem] text-[#282525] transition hover:border-[#7259B5]/50 hover:bg-[#7259B5]/[.06] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#7259B5]">{o.rotulo}</button>
        ))}
        {!erro && !criando && !pronto && <span className="text-[0.75rem] text-black/35">ou escreva no chat</span>}
      </div>
    </section>
  );
}

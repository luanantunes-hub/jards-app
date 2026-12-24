"use client";

import { conversarSobre } from "@/lib/ticketeria/conversa";
import { useEffect, useRef, useState } from "react";
import type { Marca } from "@/components/ticketeria/ChatDaTela";
import { chaveDoDado, idNaTela } from "@/components/ticketeria/TelaMontavel";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { cheia, daIADaMontagem, entenderMontagem, idDoItem, levarPara, pecaDoPainel, porDado, telaPropria, type Lugar, type Montado, type Montagem, type Tela } from "@/lib/ticketeria/montagem";
import type { VersoesAbertas } from "@/components/ticketeria/VersoesDaTela";
import { ehNao, ehSim, limparFrase } from "@/lib/ticketeria/chat-de-tela";
import { lerPedidoDeVersao, quandoFoi, versaoDoDia, type PedidoDeVersao, type Versao } from "@/lib/ticketeria/meu-espaco";
import { espacoAgora } from "@/lib/ticketeria/meu-espaco-guardado";
import { lerVersoesDoBanco, mudarOutraTela, useMontagem } from "@/lib/ticketeria/montagem-guardada";
import type { PainelCalculado } from "@/lib/ticketeria/paineis-calculo";
import type { AcoesDaMontagem, AvisoDoPainel } from "@/lib/ticketeria/paineis-cliente";
import type { Receita } from "@/lib/ticketeria/paineis";

/** Rola até uma peça, depois que a mudança já está desenhada. */
export const irPara = (id: string) => setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }), 60);
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Montar e desmontar uma tela pelo chat: igual em Pedidos, no Início e em Marketing. A tela diz quais são as peças (lib/ticketeria/montagem.ts) e chama `pedir`
 * antes do leitor dela; aqui ficam a mudança na hora com “Desfazer”, os gráficos trazidos do Início e os blocos levados a outra tela.
 */
export function useTelaPeloChat({ tela, lojaId, pessoa, acoes, avisarDuvida, avisarMarca, versao = null, vazias = {}, aoMontar, irAte, opcoesDoAviso, rascunho }: {
  /** A tela ainda não existe: a montagem mora em quem chama, e nada é gravado. */ rascunho?: { montagem: Montagem; trocar: (m: Montagem) => void };
  tela: Tela; lojaId: string; /** De quem é a montagem. */ pessoa: string; acoes: AcoesDaMontagem; avisarDuvida: (d: Duvida | null) => void; avisarMarca: (m: Marca | null) => void;
  /** Quando muda, os gráficos se calculam de novo. */ versao?: unknown; /** Peças que agora não têm o que mostrar, e a frase que diz isso. */ vazias?: Record<string, string>;
  /** A tela mudou: a peça à vista, ou null. Sem ele, só rola até ela. */ aoMontar?: (foco: string | null) => void; irAte?: (peca: string) => void; opcoesDoAviso?: (a: AvisoDoPainel) => Duvida["opcoes"];
}) {
  const guardada = useMontagem(tela, lojaId, pessoa, !rascunho);
  const { montagem: atual, pronta, trocar } = rascunho ? { ...rascunho, pronta: true } : guardada;
  // Como a tela já esteve: a linha do tempo aberta e a versão que a pessoa está olhando. Olhar não muda nada; só “Ficar com esta” muda.
  const [historico, setHistorico] = useState<{ versoes: Versao[]; desde: string | null; vendo: number | null } | null>(null);
  const vista = historico && historico.vendo !== null ? historico.versoes[historico.vendo] : undefined;
  const montagem = vista?.montagem ?? atual;
  // As montagens desta visita, para “desfaz” voltar uma a uma, mesmo depois de outro pedido.
  const anteriores = useRef<Montagem[]>([]);
  const [dados, setDados] = useState<Record<string, PainelCalculado | null>>({});
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const receitas = JSON.stringify(montagem.flatMap(i => ("dado" in i ? [i.dado] : [])));
  useEffect(() => {
    const lista = JSON.parse(receitas) as Receita[];
    if (!lista.length) return;
    let ativo = true;
    void acoes.calcular(lista).then(p => { if (ativo) setDados(d => ({ ...d, ...Object.fromEntries(lista.map((r, i) => [chaveDoDado(r), p?.[i] ?? null])) })); });
    return () => { ativo = false; };
  }, [receitas, versao, acoes]);

  const irAteAPeca = (id: string) => (irAte ? irAte(id) : void irPara(idNaTela(tela, id)));
  const voltarUma = () => { const antes = anteriores.current.pop(); if (antes) trocar(antes); };

  /** Muda a tela na hora, com “Desfazer”. */
  function montar(nova: Montagem, texto: string, foco: string | null = null) {
    if (!nova.length) return avisarDuvida({ frase: "", pergunta: "Sem esse bloco a tela fica vazia.", opcoes: rascunho ? [] : [{ rotulo: "Apagar a tela", frase: "apague esta tela" }] });
    anteriores.current.push(atual);
    setHistorico(null);
    avisarDuvida(null);
    trocar(nova);
    const nada = foco ? vazias[foco] : undefined;
    avisarMarca({ texto: nada ? `${texto}. ${nada}` : texto, volta: { rotulo: "Desfazer", fazer: async () => { voltarUma(); return null; } } });
    const visto = nada ? null : foco;
    if (aoMontar) aoMontar(visto); else if (visto) irAteAPeca(visto);
  }

  /** Um dado que só os painéis do Início sabem montar. */
  async function trazer(pergunta: string, lugar: Lugar | null, frase: string, base = atual, jaFeito = ""): Promise<void> {
    const r = await acoes.perguntarPainel(pergunta);
    if (!vivo.current) return;
    if ("aviso" in r) {
      if (jaFeito) montar(base, jaFeito);
      return avisarDuvida({ frase, pergunta: r.aviso, opcoes: [...(r.alternativas ?? []).slice(0, 4).map(a => ({ rotulo: a, frase: `ponha um gráfico de ${a}` })), ...(opcoesDoAviso?.(r) ?? []), ...(r.conversar ? [conversarSobre(pergunta)] : [])] });
    }
    const dado = pecaDoPainel(r.receita, !r.pronto);
    const nova = porDado(base, dado, lugar);
    if (!nova) return aplicar(cheia, frase);
    montar(nova, [jaFeito, `“${dado.titulo}” entrou na tela`].filter(Boolean).join(". "), idDoItem(nova.find(i => "dado" in i && chaveDoDado(i.dado) === chaveDoDado(dado))!));
  }

  /** Blocos desta tela que vão também para outra. No Início, um gráfico vira mais um painel. */
  async function levar(e: Extract<Montado, { tipo: "levar" }>, frase: string): Promise<void> {
    const varios = e.pecas.length + e.dados.length > 1 || /^[ao]s /.test(e.nomes);
    const noInicio = e.tela.id === "inicio" ? e.dados : [], naTela = e.tela.id === "inicio" ? [] : e.dados;
    const voltas: (() => Promise<unknown>)[] = [];
    let mudou = false;
    if (e.pecas.length || naTela.length) {
      const r = await mudarOutraTela(e.tela, lojaId, pessoa, m => levarPara(e.tela, m, e.pecas, naTela, e.lugar));
      if (!vivo.current) return;
      if (r === "recusada") return avisarDuvida({ frase, pergunta: `Já há gráficos demais ${e.tela.em}. Tire um de lá para levar outro.`, opcoes: [] });
      if (!r) return avisarDuvida({ frase, pergunta: "Sem conexão. Tente de novo.", opcoes: [{ rotulo: "Tentar de novo", frase }] });
      if (r.mudou) { mudou = true; voltas.push(() => mudarOutraTela(e.tela, lojaId, pessoa, () => r.antes)); }
    }
    for (const receita of noInicio) {
      const volta = await acoes.guardarNoInicio(receita);
      if (!volta) return avisarDuvida({ frase, pergunta: `Não deu para levar ${e.nomes}. Tente de novo.`, opcoes: [{ rotulo: "Tentar de novo", frase }] });
      mudou = true; voltas.push(volta);
    }
    if (!vivo.current) return;
    avisarDuvida(null);
    if (!mudou) return avisarMarca({ texto: `${maiuscula(e.nomes)} já ${varios ? "estão" : "está"} ${e.tela.em}` });
    avisarMarca({ texto: `${maiuscula(e.nomes)} ${varios ? "estão" : "está"} também ${e.tela.em}`, volta: { rotulo: "Desfazer", fazer: async () => { for (const v of voltas) if ((await v()) === null) return "Não deu para desfazer. Tente de novo."; return null; } } });
  }

  async function aplicar(e: Montado | null, frase: string): Promise<void> {
    if (!e || e.tipo === "desfazer") return;
    if (e.tipo === "montagem") return montar(e.montagem, e.texto, e.foco);
    if (e.tipo === "duvida") return avisarDuvida({ frase, pergunta: e.pergunta, opcoes: e.opcoes });
    if (e.tipo === "trazer") return trazer(e.pergunta, e.lugar, frase);
    if (e.tipo === "levar") return levar(e, frase);
    if (vazias[e.peca]) return avisarMarca({ texto: vazias[e.peca].replace(/\.$/, "") });
    irAteAPeca(e.peca);
  }

  /** A tela montada pela IA: a ordem, o dado novo e o que não deu. */
  async function montarPelaIA(r: { ordem: string[]; trazer: string; nao_da: string }, frase: string): Promise<boolean> {
    const ordem = daIADaMontagem(tela, atual, r.ordem);
    const base = ordem?.tipo === "montagem" ? ordem.montagem : atual, feito = ordem?.tipo === "montagem" ? ordem.texto : "";
    const naoDa = r.nao_da ? `Não dá para “${r.nao_da}” nesta tela.` : "";
    if (r.trazer) {
      const local = entenderMontagem(`ponha ${r.trazer}`, tela, base);
      if (local?.tipo === "montagem") montar(local.montagem, [feito, local.texto].filter(Boolean).join(". "), local.foco);
      else await trazer(r.trazer, null, frase, base, feito);
    } else if (feito) montar(base, feito, ordem?.tipo === "montagem" ? ordem.foco : null);
    else if (!naoDa) return false;
    if (naoDa) avisarDuvida({ frase, pergunta: naoDa, opcoes: [] });
    return true;
  }

  /** Abre a linha do tempo; `pedido` já escolhe a versão ("como estava ontem"). */
  async function verVersoes(pedido: PedidoDeVersao, frase: string): Promise<void> {
    if (rascunho) return avisarDuvida({ frase, pergunta: "Esta tela ainda não foi criada: as versões começam depois.", opcoes: [] });
    const r = await lerVersoesDoBanco(tela, lojaId);
    if (!vivo.current) return;
    if (!r) return avisarDuvida({ frase, pergunta: "Não deu para ler as versões agora. Tente de novo.", opcoes: [{ rotulo: "Tentar de novo", frase }] });
    if (!r.versoes.length) return avisarMarca({ texto: "Esta tela ainda não tem versões: cada arrumação que você faz passa a ficar guardada" });
    let vendo: number | null = null;
    if (pedido.tipo === "anterior") vendo = 0;
    if (pedido.tipo === "dia") {
      const v = versaoDoDia(r.versoes, pedido.dia, r.desde);
      if (v === "atual") avisarMarca({ texto: `${maiuscula(pedido.dito)} a tela já estava como agora` });
      else if (v) vendo = r.versoes.indexOf(v);
      else avisarMarca({ texto: `Não há versão guardada de tão longe. A mais antiga é de ${quandoFoi(r.versoes.at(-1)!.em, new Date())}` });
    }
    setHistorico({ ...r, vendo });
    void irPara("versoes-da-tela");
  }
  function ficarComEsta() {
    if (!vista) return setHistorico(null);
    const texto = `A tela voltou a ser a de ${quandoFoi(vista.ate, new Date())}`;
    if (JSON.stringify(vista.montagem) === JSON.stringify(atual)) { setHistorico(null); return avisarMarca({ texto: "A tela já está assim" }); }
    montar(vista.montagem, texto);
  }
  const versoes: VersoesAbertas | null = historico && { ...historico, atual, ver: vendo => setHistorico(h => (h ? { ...h, vendo } : h)), ficar: ficarComEsta, fechar: () => setHistorico(null) };

  /** A frase, se for de montar a tela (ou de desfazer); false = segue para o leitor da tela. `limpar` apaga os recados de antes. */
  async function pedir(frase: string, marca: Marca | null, limpar: () => void): Promise<boolean> {
    const versao = lerPedidoDeVersao(frase, new Date());
    if (versao) { limpar(); await verVersoes(versao, frase); return true; }
    if (historico) {
      const f = limparFrase(frase);
      if (ehSim(frase) || /^(?:fic\w+|quero|use|usar|volt\w+|restaur\w+)\s+(?:com\s+|para\s+|a\s+)?(?:ess[ae]|est[ae])(?:\s+(?:versao|mesmo|ai))?$/.test(f)) { limpar(); ficarComEsta(); return true; }
      if (ehNao(frase) || /^(?:fech\w+|sair|voltar)$/.test(f)) { limpar(); setHistorico(null); return true; }
      setHistorico(null);
    }
    const e = entenderMontagem(frase, tela, atual, espacoAgora().espaco.telas.filter(t => t.id !== tela.id).map(telaPropria));
    if (!e) return false;
    if (e.tipo !== "desfazer") { limpar(); await aplicar(e, frase); return true; }
    if (!marca?.volta && !anteriores.current.length && tela.convive) return false;
    limpar();
    if (marca?.volta) avisarMarca({ texto: (await marca.volta.fazer()) ?? "Desfeito" });
    else if (anteriores.current.length) { voltarUma(); avisarMarca({ texto: "A tela voltou como estava" }); }
    else avisarDuvida({ frase, pergunta: "Não há mudança para desfazer.", opcoes: [{ rotulo: "Voltar a tela ao original", frase: "volte a tela ao original" }] });
    return true;
  }

  return { montagem, pronta, dados, versoes, montar, trazer, aplicar, montarPelaIA, pedir };
}

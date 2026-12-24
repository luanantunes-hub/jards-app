"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { LinksDaEquipe, type IngressoAchado, type LinkDaEquipe } from "@/components/ticketeria/PortaExtrasView";
import { PortaView, type ResultadoDaConferencia } from "@/components/ticketeria/PortaView";
import { useLeitorDeQr } from "@/components/ticketeria/useLeitorDeQr";
import { useReescrita, type PerguntarATela } from "@/components/ticketeria/useReescrita";
import { entenderNaPorta, entradaDe, type EntendidoNaPorta } from "@/lib/ticketeria/chat-da-porta";
import { acharPorNome } from "@/lib/ticketeria/chat-de-tela";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { normalizarCodigo, type ResumoDaPorta } from "@/lib/ticketeria/porta";
import { lerPortaBlocos, type BlocoDaPorta } from "@/lib/ticketeria/porta-blocos";
import { CONTEUDO } from "@/components/ticketeria/EstiloDaTela";

export type SessaoDaTela = { id: string; rotulo: string; eventoId: string };
type Erro = { erro: string };
/** O que a porta pede ao servidor, já em frases. */
export type AcoesDaPorta = {
  resumo: (sessao: string) => Promise<(ResumoDaPorta & { blocos: BlocoDaPorta[] }) | null>;
  conferir: (sessao: string, codigo: string) => Promise<ResultadoDaConferencia | Erro>;
  buscar: (sessao: string, nome: string) => Promise<IngressoAchado[] | Erro>;
  /** null = desfeita. */ desfazer: (sessao: string, codigo: string) => Promise<string | null>;
  links: (sessao: string) => Promise<LinkDaEquipe[] | Erro>; criarLink: (sessao: string) => Promise<LinkDaEquipe[] | Erro>; desligarLink: (id: string) => Promise<string | null>;
  ajustar: (evento: string, frase: string) => Promise<{ blocos: unknown[]; antes: unknown[]; resposta: string } | { aviso: string; fora?: boolean }>; voltarAjuste: (evento: string, antes: readonly unknown[]) => Promise<string | null>;
  abrir: (href: string) => void; perguntarAIA: PerguntarATela;
};
const SAIDAS = [{ rotulo: "Ler o QR Code", frase: "abra a câmera" }, { rotulo: "Quantos entraram", frase: "quantos entraram" }, { rotulo: "Criar um link para a equipe", frase: "crie um link para a equipe" }];

/** O Controle de entrada sem janela: conferir, achar pelo nome e os links da equipe na mesma página. No chat, um nome acha o ingresso e um código confere na hora; dar entrada pelo nome é o toque da pessoa. */
export function PortaPeloChat({ lojaId, hoje, sessoes, inicial, acoes }: { lojaId: string; hoje: string; sessoes: readonly SessaoDaTela[]; inicial: string; acoes: AcoesDaPorta }) {
  const [sessaoId, setSessaoId] = useState(inicial);
  const [resumo, setResumo] = useState<ResumoDaPorta | null>(null);
  const [blocos, setBlocos] = useState<BlocoDaPorta[]>(() => lerPortaBlocos(null));
  const [codigo, setCodigo] = useState("");
  const [resultado, setResultado] = useState<ResultadoDaConferencia | null>(null);
  const [conferindo, setConferindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [termo, setTermo] = useState("");
  const [achados, setAchados] = useState<IngressoAchado[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [desfazer, setDesfazer] = useState<{ codigo: string; comprador: string; ingresso: string; trabalhando?: boolean; erro?: string | null } | null>(null);
  const [links, setLinks] = useState<LinkDaEquipe[] | null>(null);
  const [linksAbertos, setLinksAbertos] = useState(false);
  const [erroDoLink, setErroDoLink] = useState<string | null>(null);
  const [criandoLink, setCriandoLink] = useState(false);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [ajustando, setAjustando] = useState(false);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const conferindoAgora = useRef(false), atual = useRef(inicial);
  const reescrever = useReescrita({ perguntar: acoes.perguntarAIA, avisarDuvida: setDuvida, saidas: SAIDAS });
  const sessao = sessoes.find(s => s.id === sessaoId);
  const limpar = () => { setDuvida(null); setMarca(null); setErro(null); };

  // A resposta que chega depois de trocar de sessão não vale mais.
  const atualizar = useCallback(async () => {
    const r = await acoes.resumo(sessaoId);
    if (r && atual.current === sessaoId) { setResumo(r); setBlocos(r.blocos); }
  }, [acoes, sessaoId]);
  useEffect(() => { queueMicrotask(() => void atualizar()); }, [atualizar]);

  const buscar = useCallback(async (nome: string) => {
    if (nome.trim().length < 2) { setAchados(null); setBuscando(false); return; }
    const r = await acoes.buscar(sessaoId, nome.trim());
    if (atual.current !== sessaoId) return;
    setBuscando(false);
    if ("erro" in r) { setAchados(null); setErro(r.erro); } else setAchados(r);
  }, [acoes, sessaoId]);
  // A busca espera a pessoa parar de digitar.
  useEffect(() => {
    let valida = true;
    const curto = termo.trim().length < 2;
    queueMicrotask(() => { if (valida) { setAchados(null); setBuscando(!curto); } });
    const espera = curto ? undefined : setTimeout(() => void buscar(termo), 350);
    return () => { valida = false; clearTimeout(espera); };
  }, [termo, buscar]);

  const conferir = useCallback(async (bruto: string) => {
    const limpo = normalizarCodigo(bruto);
    if (limpo === "" || conferindoAgora.current) return;
    conferindoAgora.current = true;
    setConferindo(true); setErro(null); setMarca(null); setDuvida(null);
    const r = await acoes.conferir(sessaoId, limpo);
    conferindoAgora.current = false;
    setConferindo(false);
    if (atual.current !== sessaoId) return;
    if ("erro" in r) return setErro(r.erro);
    setResultado(r); setCodigo("");
    if (termo.trim().length >= 2) void buscar(termo);
    try { navigator.vibrate?.(r.tipo === "pode_entrar" ? 80 : [120, 60, 120]); } catch { /* sem vibração */ }
    void atualizar();
  }, [acoes, sessaoId, termo, buscar, atualizar]);
  const { video, lendo, semCamera, erro: erroDoLeitor, alternar } = useLeitorDeQr(useCallback((valor: string) => void conferir(valor), [conferir]));
  const lerQr = () => { setResultado(null); setErro(null); void alternar(); };

  function mudarSessao(id: string) {
    if (id === sessaoId) return;
    atual.current = id;
    limpar(); setSessaoId(id); setResumo(null); setResultado(null); setTermo(""); setDesfazer(null); setLinksAbertos(false); setLinks(null); setErroDoLink(null);
  }

  async function confirmarDesfazer() {
    if (!desfazer || desfazer.trabalhando) return;
    const { codigo: c, comprador, ingresso } = desfazer;
    setDesfazer({ codigo: c, comprador, ingresso, trabalhando: true });
    const e = await acoes.desfazer(sessaoId, c);
    if (atual.current !== sessaoId) return;
    if (e) return setDesfazer({ codigo: c, comprador, ingresso, erro: e });
    setDesfazer(null); setMarca({ texto: `Entrada de ${comprador} desfeita` });
    setResultado(r => (r?.codigo === c ? null : r));
    void atualizar();
    if (termo.trim().length >= 2) void buscar(termo);
  }

  /** Os links da sessão, lidos uma vez; null = não deu. */
  async function lerLinks(): Promise<LinkDaEquipe[] | null> {
    if (links) return links;
    const r = await acoes.links(sessaoId);
    if (atual.current !== sessaoId) return null;
    if ("erro" in r) { setErroDoLink(r.erro); return null; }
    setLinks(r);
    return r;
  }
  function abrirLinks() { setErroDoLink(null); setLinksAbertos(true); return lerLinks(); }
  async function criarLink() {
    if (criandoLink) return;
    setErroDoLink(null); setLinksAbertos(true); setCriandoLink(true);
    const r = await acoes.criarLink(sessaoId);
    setCriandoLink(false);
    if (atual.current !== sessaoId) return;
    if ("erro" in r) setErroDoLink(r.erro); else setLinks(r);
  }
  async function desligarLink(id: string): Promise<boolean> {
    setErroDoLink(null);
    const e = await acoes.desligarLink(id);
    if (e) { setErroDoLink(e); return false; }
    setLinks(l => l && l.map(x => (x.id === id ? { ...x, ativo: false } : x)));
    return true;
  }
  async function copiarLink(id: string) {
    const link = links?.find(l => l.id === id);
    if (!link) return;
    try { await navigator.clipboard.writeText(link.endereco); setCopiado(id); setTimeout(() => setCopiado(c => (c === id ? null : c)), 3000); } catch { setErroDoLink("Não foi possível copiar. Selecione o endereço e copie."); }
  }

  async function ajustar(pedido: string, frase: string) {
    if (!sessao) return;
    setAjustando(true);
    const evento = sessao.eventoId, r = await acoes.ajustar(evento, pedido);
    setAjustando(false);
    if ("aviso" in r) return setDuvida({ frase, pergunta: r.aviso, opcoes: r.fora ? SAIDAS : [{ rotulo: "Tentar de novo", frase }] });
    setBlocos(lerPortaBlocos(r.blocos));
    setMarca({ texto: r.resposta, volta: { rotulo: "Desfazer", fazer: async () => { const e = await acoes.voltarAjuste(evento, r.antes); if (!e) setBlocos(lerPortaBlocos(r.antes)); return e; } } });
  }

  const faltaEntrar = !resultado && !buscando && achados?.length === 1 && achados[0].situacao === "nao_entrou" ? achados[0] : null;

  async function aplicar(e: EntendidoNaPorta, frase: string): Promise<void> {
    const dizer = (pergunta: string, opcoes: Duvida["opcoes"] = []) => setDuvida({ frase, pergunta, opcoes });
    switch (e.tipo) {
      case "sim": return desfazer ? confirmarDesfazer() : faltaEntrar ? conferir(faltaEntrar.codigo) : undefined;
      case "fechar": if (desfazer) setDesfazer(null); else if (faltaEntrar) setTermo(""); else setLinksAbertos(false); return;
      case "duvida": return dizer(e.pergunta, e.opcoes);
      case "conferir": return conferir(e.codigo);
      case "buscar":
        setResultado(null); setTermo(e.nome);
        return void setTimeout(() => document.getElementById("porta-busca")?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
      case "desfazer": {
        let quem: { codigo: string; comprador: string; ingresso: string }[] = e.codigo ? (resumo?.recentes ?? []).filter(r => r.codigo === e.codigo) : entradaDe(resumo?.recentes ?? [], e.nome ?? "");
        if (!quem.length) {
          const r = await acoes.buscar(sessaoId, e.codigo ?? e.nome ?? "");
          if (atual.current !== sessaoId) return;
          if ("erro" in r) return dizer(r.erro);
          quem = r.filter(x => x.situacao === "entrou");
        }
        if (!quem.length) return dizer(`Não achei entrada de “${e.codigo ?? e.nome}” nesta sessão.`);
        if (quem.length > 1) return dizer("Qual entrada?", quem.slice(0, 5).map(q => ({ rotulo: `${q.comprador}, ${q.ingresso}`, frase: `desfaça a entrada de ${q.codigo}` })));
        return setDesfazer({ codigo: quem[0].codigo, comprador: quem[0].comprador, ingresso: quem[0].ingresso });
      }
      case "quantos": {
        if (!resumo) return dizer("A contagem ainda não chegou. Tente de novo.", [{ rotulo: "Quantos entraram", frase: "quantos entraram" }]);
        const falta = Math.max(0, resumo.validos - resumo.entraram), n = (x: number) => x.toLocaleString("pt-BR");
        return setMarca({ texto: resumo.validos === 0 ? "Nenhum ingresso vendido para esta sessão" : `${n(resumo.entraram)} de ${n(resumo.validos)} ${resumo.entraram === 1 ? "entrou" : "entraram"}. ${falta === 0 ? "Não falta ninguém" : `${falta === 1 ? "Falta" : "Faltam"} ${n(falta)}`}` });
      }
      case "sessao": mudarSessao(e.id); return setMarca({ texto: `Conferindo ${sessoes.find(s => s.id === e.id)?.rotulo ?? ""}` });
      case "camera": return semCamera ? dizer("Este navegador não abre a câmera. Escreva aqui o nome de quem comprou ou o código do ingresso.") : lendo ? undefined : lerQr();
      case "criar_link": return criarLink();
      case "ver_links": return void abrirLinks();
      case "desligar_link": {
        const ligados = (await abrirLinks())?.filter(l => l.ativo);
        if (!ligados) return;
        const alvo = e.nome ? acharPorNome(ligados, e.nome, l => [l.rotulo]) : ligados;
        if (alvo.length === 1) { if (await desligarLink(alvo[0].id)) setMarca({ texto: `Link ${alvo[0].rotulo} desligado` }); return; }
        return dizer(ligados.length ? "Qual link?" : "Nenhum link está ligado nesta sessão.", (alvo.length ? alvo : ligados).slice(0, 5).map(l => ({ rotulo: l.rotulo, frase: `desligue o link ${l.rotulo}` })));
      }
      case "relatorio": return acoes.abrir(`/ingressos/porta/relatorio?sessao=${sessaoId}`);
      case "ajustar": return ajustar(e.pedido, frase);
    }
  }

  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (ajustando || desfazer?.trabalhando) return { aviso: "Espere um instante." };
    const ctx = { sessoes, sessaoId, recentes: resumo?.recentes ?? [], esperando: Boolean(desfazer || faltaEntrar), linksAbertos, hoje };
    const e = entenderNaPorta(frase, ctx);
    limpar();
    if (e) { await aplicar(e, frase); return {}; }
    // Entrada e desfazer são da pessoa: a IA só acha o ingresso.
    return reescrever(frase, { nomes: sessoes.map(s => s.rotulo), tentar: async c => { const x = entenderNaPorta(c, ctx); if (!x || x.tipo === "sim" || x.tipo === "conferir") return false; await aplicar(x, frase); return true; } });
  }

  return (
    <>
      <ListPageHeader title="Controle de entrada" />
      <main className={CONTEUDO}>
        {(erro ?? erroDoLeitor) && <p role="alert" className="mb-4 max-w-[34rem] rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro ?? erroDoLeitor}</p>}
        {linksAbertos && <div className="mb-6 max-w-[34rem]"><LinksDaEquipe sessao={sessao?.rotulo ?? ""} links={links ?? []} carregando={links === null && !erroDoLink} erro={erroDoLink} trabalhando={criandoLink} copiado={copiado} onCriar={() => void criarLink()} onCopiar={id => void copiarLink(id)} onRevogar={id => void desligarLink(id)} onClose={() => setLinksAbertos(false)} /></div>}
        <div className="max-w-[34rem]"><PortaView
          sessoes={sessoes as SessaoDaTela[]} sessaoId={sessaoId} onSessao={mudarSessao} blocos={blocos} guardarMarcas={sessaoId}
          entraram={resumo?.entraram ?? 0} lugares={resumo?.validos ?? 0} recentes={resumo?.recentes ?? []}
          codigo={codigo} onCodigo={setCodigo} onConferir={() => void conferir(codigo)} onLerQr={lerQr} lendo={lendo} conferindo={conferindo} semCamera={semCamera}
          resultado={resultado} onProximo={() => { setResultado(null); setTermo(""); }}
          busca={{ termo, resultados: achados, buscando }} onBusca={setTermo} onDarEntrada={c => void conferir(c)}
          desfazer={desfazer} onDesfazer={c => { const e = resumo?.recentes.find(x => x.codigo === c); if (e) { limpar(); setDesfazer({ codigo: e.codigo, comprador: e.comprador, ingresso: e.ingresso }); } }}
          onConfirmarDesfazer={() => void confirmarDesfazer()} onCancelarDesfazer={() => setDesfazer(null)}
          relatorioHref={`/ingressos/porta/relatorio?sessao=${sessaoId}`}
          acoes={!linksAbertos && <button type="button" onClick={() => { limpar(); void abrirLinks(); }} className="rounded-xl text-black/55 underline underline-offset-2 hover:text-black/75">Links da equipe</button>}
          previa={lendo ? <video ref={video} muted playsInline className="mb-3 aspect-video w-full rounded-xl border border-black/10 bg-[#1C0E33] object-cover" aria-label="Câmera lendo o QR Code" /> : undefined}
        /></div>
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Controle de entrada", titulos: sessoes.map(s => s.rotulo.split(" · ")[0]), respondendo: Boolean(desfazer) }} dica={["Dê entrada para Ana Souza", "Quantos entraram", "Crie um link para a equipe", "Lembre a equipe de pedir o documento da meia"]}
        etiqueta={null} aoLimpar={limpar} duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={marca} aoMudarMarca={setMarca} />
    </>
  );
}

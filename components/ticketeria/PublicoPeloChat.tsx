"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FileUp, Send } from "lucide-react";
import { ListPageHeader, PrimaryListAction, SecondaryListAction } from "@/components/list/ListPagePrimitives";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { DominioDoEmail, EmailDaLoja, type DadosDoDominio } from "@/components/ticketeria/EmailView";
import type { EnvioTrazido } from "@/lib/ticketeria/divulgar";
import { EnviosDaLoja, LimitePorSemana, ListaDoWhatsApp, NovoEnvio, ParaQuemFuncionaView, dadosDoRascunho, type DadosDoNovoEnvio, type EnvioParaLista, type PreviaDoEnvio } from "@/components/ticketeria/EnviosView";
import { EventosEmComum, type DadosEmComum, type LinhaEmComum } from "@/components/ticketeria/EventosEmComumView";
import { ROTULO } from "@/components/ticketeria/FolhasDosEventos";
import { ImportarContatos } from "@/components/ticketeria/ImportarContatos";
import { usePecasDePedidos } from "@/components/ticketeria/PecasDePedidos";
import { ApagarDadosDaPessoa, ContatosDoPublico, NumerosDoPublico } from "@/components/ticketeria/PublicoView";
import { TelaMontavel, idNaTela } from "@/components/ticketeria/TelaMontavel";
import { avisouTeto } from "@/components/ticketeria/TetoDaIA";
import { irPara, useTelaPeloChat } from "@/components/ticketeria/useTelaPeloChat";
import { MENSAGEM_INICIAL, acharPessoas, daIADoPublico, entenderNoPublico, eventosDosSegmentos, faltaNoEnvio, rascunhoNovo, type ContextoDoPublico, type EntendidoNoPublico, type EventoDoPublico, type LidoPelaIA, type RascunhoDoEnvio, type SessaoDoEnvio } from "@/lib/ticketeria/chat-do-publico";
import type { CorpoDaImportacaoDeContatos } from "@/lib/ticketeria/contatos-importados";
import { ehPergunta } from "@/lib/ticketeria/conversa";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import type { PessoaDoWhatsapp, Segmento } from "@/lib/ticketeria/envios";
import type { ParaQuemFunciona } from "@/lib/ticketeria/envios-controle-servidor";
import { TELA_DO_PUBLICO, entenderMontagem, idDoItem, temPecaDePedidos, type Montagem } from "@/lib/ticketeria/montagem";
import type { AcoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { FILTROS_DO_PUBLICO, filtrarPublico, type ContatoDoPublico, type FiltroDoPublico, type PublicoDaLoja } from "@/lib/ticketeria/publico";
import type { RemetenteParaATela } from "@/lib/ticketeria/remetente";
import { CONTEUDO } from "@/components/ticketeria/EstiloDaTela";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";

export type DadosDosEnvios = { ligado: boolean; email: RemetenteParaATela; segmentos: Segmento[]; segmentos_whatsapp?: Segmento[]; sessoes: SessaoDoEnvio[]; envios: EnvioParaLista[]; para_quem?: ParaQuemFunciona | null; limite_por_semana?: number };
type Feito = { ok: true } | { erro: string };
/** O que a página sabe fazer com o Público; aqui não se fala com o servidor. */
export type AcoesDoPublico = AcoesDaMontagem & {
  importar: (c: CorpoDaImportacaoDeContatos) => Promise<{ aviso: string } | { erro: string }>;
  /** Manda (ou só o teste). No WhatsApp nada sai: volta a lista, para abrir cada conversa. */ enviar: (d: DadosDoNovoEnvio, teste: boolean) => Promise<{ ok: true; lista?: ListaAberta } | { erro: string }>;
  previa: (d: DadosDoNovoEnvio) => Promise<PreviaDoEnvio | null>;
  listaDoWhatsapp: (envio: string) => Promise<PessoaDoWhatsapp[] | null>;
  marcarEnviada: (envio: string, pessoa: string) => Promise<boolean>;
  apagar: (email: string) => Promise<Feito>;
  mudarLimite: (n: number) => Promise<Feito>;
  emComum: (evento?: string) => Promise<DadosEmComum | null>;
  perguntarAIA: (frase: string, rascunho: RascunhoDoEnvio | null, montagem: Montagem) => Promise<{ lido?: LidoPelaIA; eventos?: EventoDoPublico[]; montar?: { ordem: string[]; trazer: string; nao_da: string }; fora?: boolean; teto?: boolean; desligada?: boolean; aviso?: string }>;
};
export type EmailDoPublico = {
  ocupado: boolean; aviso: string | null; erro: string | null; onAtivar: () => void; onVerificar: () => void; onGerenciar: () => void; onTeste: () => void;
  salvarDominio: (d: DadosDoDominio) => Promise<Feito>;
};
type ListaAberta = { envio: string; assunto: string; pessoas: PessoaDoWhatsapp[] };

const DICAS = ["Escreva um convite para todos que aceitaram", "Importar uma planilha", "Só quem aceitou novidades", "Procure a Ana Souza", "Limite de 2 e-mails por semana", "Tire os eventos em comum", "Compradores novos por mês"];
const DICAS_DO_ENVIO = ["Escreva o texto para mim", "Deixe mais curto", "Mude para quem já comprou", "Troque para WhatsApp", "Mande um teste para mim"];
const DICAS_DO_PLANO = ["Pode enviar", "Voltar"];
const SEM_AGENDAR = "Ainda não dá para marcar dia e hora: o envio sai quando você confirmar.";
const Titulo = ({ children }: { children: ReactNode }) => <h2 className={`mb-2 ${ROTULO}`}>{children}</h2>;

/**
 * O Público sem janela (Luan, 23/12/2026): os blocos que a pessoa monta e, no pé, o chat. Importar a planilha, preparar um envio e abrir a lista do WhatsApp acontecem num
 * trecho no alto da própria página. O chat preenche o envio e escreve o texto; enviar e apagar só depois do plano ou da pergunta, com o sim da pessoa.
 */
export function PublicoPeloChat({ lojaId, lojaNome, pessoa, origem, publico, envios, bloqueio, email, acoes, abrirEmail, trazido }: {
  lojaId: string; lojaNome: string; pessoa: string; origem: string; publico: PublicoDaLoja; envios: DadosDosEnvios; /** Por que o e-mail não pode sair agora. */ bloqueio: string | null; email: EmailDoPublico; acoes: AcoesDoPublico;
  /** Voltou do pagamento do e-mail: a tela já abre nesse bloco. */ abrirEmail?: boolean; /** O texto que veio de “Divulgar”, na página do evento: abre como um envio, para conferir. */ trazido?: EnvioTrazido | null;
}) {
  const [aberto, setAberto] = useState<"importar" | "envio" | null>(null);
  const [rascunho, setRascunho] = useState<RascunhoDoEnvio | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [lista, setLista] = useState<ListaAberta | null>(null);
  const [filtro, setFiltro] = useState<FiltroDoPublico>("todos");
  const [busca, setBusca] = useState("");
  const [apagar, setApagar] = useState<ContatoDoPublico | null>(null);
  const [dominio, setDominio] = useState(false);
  const [emComum, setEmComum] = useState<DadosEmComum | null | undefined>(undefined);
  const [ocupado, setOcupado] = useState<"importar" | "enviar" | "apagar" | "dominio" | "texto" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const semIA = useRef(false);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const tela = useTelaPeloChat({
    tela: TELA_DO_PUBLICO, lojaId, pessoa, acoes, avisarDuvida: setDuvida, avisarMarca: setMarca, versao: publico,
    opcoesDoAviso: a => (a.alternativas?.length ? [] : [{ rotulo: "Preparar um envio", frase: "novo envio" }, { rotulo: "Compradores por evento", frase: "ponha compradores por evento" }]),
  });
  const { montagem, pronta } = tela;
  const naTela = (id: string) => montagem.some(i => idDoItem(i) === id);
  const vendas = usePecasDePedidos(lojaId, temPecaDePedidos(montagem));
  const contatos = useMemo(() => filtrarPublico(publico.contatos, filtro, busca), [publico, filtro, busca]);
  const opcoes = { segmentos: envios.segmentos, segmentosWhatsapp: envios.segmentos_whatsapp ?? [], sessoes: envios.sessoes };
  const ctx: ContextoDoPublico = { ...opcoes, rascunho: aberto === "envio" ? rascunho : null, confirmando };

  const titulo = eventosDosSegmentos(opcoes)[0]?.titulo;
  const dicas = titulo ? [`Avise quem foi a ${titulo} por e-mail`, ...DICAS] : DICAS;

  const comEmComum = naTela("em_comum"), carregarEmComum = acoes.emComum;
  useEffect(() => {
    if (!comEmComum) return;
    let ativo = true;
    void carregarEmComum().then(d => { if (ativo) setEmComum(d); });
    return () => { ativo = false; };
  }, [comEmComum, carregarEmComum]);
  useEffect(() => { if (abrirEmail && pronta) irPara(idNaTela(TELA_DO_PUBLICO, "email")); }, [abrirEmail, pronta]);

  const limpar = () => { setDuvida(null); setMarca(null); setErro(null); setAviso(null); };
  const fechar = () => { setAberto(null); setRascunho(null); setConfirmando(false); setErro(null); setAviso(null); };
  /** Uma peça à vista; se a pessoa a tinha tirado, ela volta, com “Desfazer”. */
  function mostrar(peca: string, frase: string) {
    if (naTela(peca)) return void irPara(idNaTela(TELA_DO_PUBLICO, peca));
    void tela.aplicar(entenderMontagem(`ponha ${TELA_DO_PUBLICO.pecas.find(p => p.id === peca)!.nome}`, TELA_DO_PUBLICO, montagem), frase);
  }
  function abrirEnvio(r: RascunhoDoEnvio) { setErro(null); setAviso(null); setConfirmando(false); setLista(null); setRascunho(r); setAberto("envio"); }
  // Uma vez só, quando as sessões e os grupos chegaram.
  const trouxe = useRef(false), comOpcoes = opcoes.sessoes.length > 0;
  useEffect(() => {
    if (!trazido || trouxe.current || !comOpcoes) return;
    trouxe.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    abrirEnvio(rascunhoNovo(opcoes, { canal: trazido.canal, assunto: trazido.assunto, mensagem: trazido.mensagem, ...(opcoes.sessoes.some(s => s.id === trazido.sessao) ? { sessao: trazido.sessao } : {}) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trazido, comOpcoes]);
  function abrirImportar() { limpar(); fechar(); setLista(null); setAberto("importar"); }

  async function importar(c: CorpoDaImportacaoDeContatos) {
    setOcupado("importar"); setErro(null);
    const r = await acoes.importar(c);
    if (!vivo.current) return;
    setOcupado(null);
    if ("erro" in r) return setErro(r.erro);
    fechar(); setFiltro("importados"); setBusca(""); setMarca({ texto: r.aviso });
    irPara(idNaTela(TELA_DO_PUBLICO, "contatos"));
  }

  async function enviar(d: DadosDoNovoEnvio, teste: boolean) {
    if (ocupado) return;
    setOcupado("enviar"); setErro(null); setAviso(null);
    const r = await acoes.enviar(d, teste);
    if (!vivo.current) return;
    setOcupado(null);
    if ("erro" in r) return setErro(r.erro);
    if (teste) return setAviso("Enviamos um teste para o seu e-mail.");
    fechar();
    if (r.lista) return setLista(r.lista);
    setMarca({ texto: `“${d.assunto.trim()}” está saindo` });
    mostrar("envios", "");
  }

  async function abrirLista(envio: string) {
    limpar();
    const pessoas = await acoes.listaDoWhatsapp(envio);
    if (!vivo.current) return;
    if (!pessoas) return setMarca({ texto: "Não foi possível abrir a lista do WhatsApp. Tente de novo." });
    fechar(); setLista({ envio, assunto: envios.envios.find(e => e.id === envio)?.assunto ?? "", pessoas });
  }
  /** Abre a conversa (já no clique, para o navegador não bloquear) e marca a pessoa como enviada. */
  async function abrirConversa(p: PessoaDoWhatsapp) {
    if (!lista) return;
    window.open(p.link, "_blank", "noopener,noreferrer");
    const marcar = (enviada: boolean) => setLista(l => (l ? { ...l, pessoas: l.pessoas.map(x => (x.id === p.id ? { ...x, enviada } : x)) } : l));
    marcar(true); setErro(null);
    if (!(await acoes.marcarEnviada(lista.envio, p.id)) && vivo.current) { marcar(false); setErro("Não consegui marcar como enviada. Tente de novo."); }
  }

  async function apagarDados() {
    if (!apagar) return;
    setOcupado("apagar"); setErro(null);
    const r = await acoes.apagar(apagar.email);
    if (!vivo.current) return;
    setOcupado(null);
    if ("erro" in r) return setErro(r.erro);
    setMarca({ texto: `Os dados de ${apagar.nome} foram apagados` }); setApagar(null);
  }
  function pedirParaApagar(c: ContatoDoPublico) { limpar(); setApagar(c); }

  async function mudarLimite(n: number) {
    const antes = envios.limite_por_semana ?? 3;
    if (n === antes) return setMarca({ texto: `O limite já é de ${n} por semana` });
    const r = await acoes.mudarLimite(n);
    if (!vivo.current) return;
    setMarca("erro" in r ? { texto: r.erro } : { texto: `Cada pessoa recebe no máximo ${n} ${n === 1 ? "e-mail" : "e-mails"} por semana`, volta: { rotulo: "Desfazer", fazer: async () => { const v = await acoes.mudarLimite(antes); return "erro" in v ? v.erro : null; } } });
  }

  async function salvarDominio(d: DadosDoDominio) {
    setOcupado("dominio"); setErro(null);
    const r = await email.salvarDominio(d);
    if (!vivo.current) return;
    setOcupado(null);
    if ("erro" in r) return setErro(r.erro);
    setDominio(false); irPara(idNaTela(TELA_DO_PUBLICO, "email"));
  }
  const assinou = envios.email.assinatura === "ativa" || envios.email.assinatura === "inadimplente";
  function abrirDominio() { limpar(); fechar(); setDominio(true); if (!naTela("email")) mostrar("email", ""); }

  function enviarParaQuemNaoComprou(l: LinhaEmComum, titulo: string) {
    if (!l.segmento) return;
    limpar();
    abrirEnvio(rascunhoNovo(opcoes, { segmento: { id: l.segmento, rotulo: `Foram a ${titulo} e não compraram ${l.titulo}`, total: l.alcancaveis }, ...(opcoes.sessoes.some(s => s.evento === l.titulo) ? { sessao: opcoes.sessoes.find(s => s.evento === l.titulo)!.id } : {}) }));
  }

  /** A IA lê a frase (e escreve o texto). `base`: o que o leitor daqui já entendeu, que continua valendo se ela não ajudar. */
  async function pedirAIA(frase: string, base: RascunhoDoEnvio | null): Promise<{ conversar?: boolean }> {
    const antes = aberto === "envio" ? rascunho : null;
    const semTexto = () => setDuvida({ frase, pergunta: "O envio está aberto, sem o texto: a IA não respondeu agora. Escreva nele mesmo ou tente de novo.", opcoes: [{ rotulo: "Tentar de novo", frase }] });
    if (semIA.current) { if (base) semTexto(); return base ? {} : { conversar: ehPergunta(frase) }; }
    if (base) { abrirEnvio(base); setOcupado("texto"); }
    const r = await acoes.perguntarAIA(frase, base, montagem);
    if (!vivo.current) return {};
    setOcupado(null);
    if (avisouTeto(r, frase)) return {};
    if (r.desligada) semIA.current = true;
    if (!base && r.montar && await tela.montarPelaIA(r.montar, frase)) return {};
    const e = r.lido ? daIADoPublico(r.lido, r.eventos ?? eventosDosSegmentos(opcoes), { ...ctx, rascunho: base ?? ctx.rascunho }, frase) : null;
    if (e && (!base || e.tipo === "envio" || e.tipo === "duvida")) {
      await aplicar(e, frase);
      // Texto que a pessoa já tinha escrito não se perde.
      if (e.tipo === "envio" && antes && (antes.assunto || antes.mensagem.trim() !== MENSAGEM_INICIAL.trim()) && (antes.assunto !== e.rascunho.assunto || antes.mensagem !== e.rascunho.mensagem)) setMarca({ texto: "O texto mudou", volta: { rotulo: "Desfazer", fazer: async () => { setRascunho(x => (x ? { ...x, assunto: antes.assunto, mensagem: antes.mensagem } : x)); return null; } } });
      return {};
    }
    if (base) { semTexto(); return {}; }
    if (r.aviso) { setDuvida({ frase, pergunta: r.aviso, opcoes: [{ rotulo: "Tentar de novo", frase }] }); return {}; }
    if (ehPergunta(frase)) return { conversar: true };
    const curta = frase.length > 60 ? `${frase.slice(0, 57).trimEnd()}…` : frase;
    setDuvida({ frase, pergunta: `Não entendi “${curta}”. Era para:`, opcoes: aberto === "envio" ? [{ rotulo: "Escrever o texto do envio", frase: "escreva o texto para mim" }, { rotulo: "Fechar o envio", frase: "cancelar" }] : [{ rotulo: "Preparar um envio", frase: "novo envio" }, { rotulo: "Procurar um contato", frase: `procure ${curta}` }, { rotulo: "Importar uma planilha", frase: "importar planilha" }] });
    return {};
  }

  async function aplicar(e: EntendidoNoPublico, frase: string): Promise<void> {
    switch (e.tipo) {
      case "sim": if (rascunho) await enviar(dadosDoRascunho(rascunho), false); return;
      case "nao": return setConfirmando(false);
      case "fechar": return fechar();
      case "teste": if (rascunho) { const f = faltaNoEnvio(rascunho); if (f) return setDuvida({ frase, pergunta: `${f}.`, opcoes: [{ rotulo: "Escrever para mim", frase: "escreva o texto para mim" }] }); await enviar(dadosDoRascunho(rascunho), true); } return;
      case "enviar": {
        if (!rascunho) return;
        const f = faltaNoEnvio(rascunho);
        if (f) return setDuvida({ frase, pergunta: `${f}.`, opcoes: [{ rotulo: "Escrever para mim", frase: "escreva o texto para mim" }] });
        if (rascunho.canal === "whatsapp") return enviar(dadosDoRascunho(rascunho), false);
        if (bloqueio) return setDuvida({ frase, pergunta: bloqueio, opcoes: [{ rotulo: "Ver o e-mail da casa", frase: "ativar o e-mail" }, { rotulo: "Mandar por WhatsApp", frase: "troque para WhatsApp" }] });
        return setConfirmando(true);
      }
      case "importar": return abrirImportar();
      case "numeros": return mostrar("numeros", frase);
      case "envio":
        abrirEnvio(e.rascunho);
        if (e.agendar) setDuvida({ frase, pergunta: SEM_AGENDAR, opcoes: [] });
        else if (e.sobra) setDuvida({ frase, pergunta: `Não deu para fazer “${e.sobra}”. O resto está no envio.`, opcoes: [] });
        return;
      case "recorte": setFiltro(e.filtro); setBusca(e.busca); return void irPara(idNaTela(TELA_DO_PUBLICO, "contatos"));
      case "apagar": {
        const quem = acharPessoas(publico.contatos, e.busca);
        if (quem.length === 1) return pedirParaApagar(quem[0]);
        return setDuvida(quem.length === 0 ? { frase, pergunta: `Não achei “${e.busca}” no Público. Escreva o nome completo ou o e-mail.`, opcoes: [] } : { frase, pergunta: `Achei ${quem.length} pessoas. De quem são os dados?`, opcoes: quem.slice(0, 5).map(c => ({ rotulo: `${c.nome}, ${c.email}`, frase: `apague os dados de ${c.email}` })) });
      }
      case "limite": return mudarLimite(e.n);
      case "email":
        if (e.o === "ver" || !assinou) return mostrar("email", frase);
        if (e.o === "dominio") return abrirDominio();
        mostrar("email", frase);
        return e.o === "teste" ? email.onTeste() : email.onVerificar();
      case "duvida": return setDuvida({ frase, pergunta: e.pergunta, opcoes: e.opcoes });
    }
  }

  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (ocupado) return { aviso: ocupado === "texto" ? "Escrevendo o texto. Espere um instante." : "Espere um instante." };
    const e = entenderNoPublico(frase, ctx);
    if (!e && await tela.pedir(frase, marca, limpar)) return {};
    limpar();
    if (!e) return pedirAIA(frase, ctx.rascunho);
    // A frase diz o que a mensagem deve contar: a IA escreve, a pessoa confere.
    if (e.tipo === "envio" && (e.sobra || e.escrever)) {
      const r = await pedirAIA(frase, e.rascunho);
      if (e.agendar && vivo.current) setDuvida({ frase, pergunta: SEM_AGENDAR, opcoes: [] });
      return r;
    }
    await aplicar(e, frase);
    return {};
  }
  const pelaTela = (frase: string) => { void pedir(frase); };

  const partes: Record<string, ReactNode> = {
    ...vendas,
    numeros: <NumerosDoPublico resumo={publico.resumo} />,
    contatos: (
      <>
        {apagar && <ApagarDadosDaPessoa nome={apagar.nome} email={apagar.email} trabalhando={ocupado === "apagar"} erro={erro} onConfirmar={() => void apagarDados()} onCancelar={() => { setApagar(null); setErro(null); }} />}
        <ContatosDoPublico contatos={contatos} vazio={publico.resumo.contatos === 0} filtro={filtro} busca={busca} onFiltrar={setFiltro} onBuscar={setBusca} onApagar={pedirParaApagar} sem={montagem.flatMap(i => ("peca" in i && i.peca === "contatos" ? i.sem ?? [] : []))} />
      </>
    ),
    envios: <section aria-label="Envios" className="space-y-3"><div><Titulo>Envios</Titulo><EnviosDaLoja envios={envios.envios} onContinuar={id => void abrirLista(id)} /></div><LimitePorSemana limite={envios.limite_por_semana ?? 3} onMudar={n => void mudarLimite(n)} /></section>,
    em_comum: <section aria-label="Eventos em comum"><Titulo>Eventos em comum</Titulo><EventosEmComum dados={emComum ?? null} carregando={emComum === undefined} onEscolher={id => { setEmComum(undefined); void acoes.emComum(id).then(d => { if (vivo.current) setEmComum(d); }); }} onEnviar={enviarParaQuemNaoComprou} /></section>,
    funciona: <section aria-label="Resultado dos e-mails"><Titulo>Resultado dos e-mails</Titulo><ParaQuemFuncionaView dados={envios.para_quem ?? null} /></section>,
    email: (
      <section aria-label="E-mail da casa"><Titulo>E-mail da casa</Titulo>
        {dominio
          ? <DominioDoEmail inicial={{ dominio: envios.email.dominio ?? "", endereco_local: envios.email.endereco_local, nome_exibicao: envios.email.nome_exibicao ?? lojaNome, responder_para: envios.email.responder_para ?? "" }} trabalhando={ocupado === "dominio"} erro={erro} onSalvar={d => void salvarDominio(d)} onClose={() => { setDominio(false); setErro(null); }} />
          : <EmailDaLoja email={envios.email} ocupado={email.ocupado} aviso={email.aviso} erro={email.erro} onAtivar={email.onAtivar} onEscolherDominio={abrirDominio} onVerificar={email.onVerificar} onGerenciar={email.onGerenciar} onTeste={email.onTeste} />}
      </section>
    ),
  };
  const remetente = envios.email.dominio ? `${envios.email.nome_exibicao || lojaNome} <${envios.email.endereco_local}@${envios.email.dominio}>` : null;

  return (
    <>
      <ListPageHeader title="Público" actions={<><SecondaryListAction onClick={abrirImportar}><FileUp size={13} aria-hidden="true" /> Importar planilha</SecondaryListAction><PrimaryListAction onClick={() => { limpar(); if (aberto === "envio") irPara("publico-aberto"); else abrirEnvio(rascunhoNovo(opcoes)); }}><Send size={13} aria-hidden="true" /> Novo envio</PrimaryListAction></>} />
      <main className={`${CONTEUDO} ${pronta ? "" : "invisible"}`}>
        {/* A arrumação da pessoa ainda está chegando: o polvo continua até a tela poder aparecer já no lugar certo. */}
        {!pronta && <TelaCarregando />}
        {(aberto || lista) && (
          <div id="publico-aberto" className="mb-12 max-w-[60rem] scroll-mt-8">
            {aberto === "importar" && <ImportarContatos loja={lojaNome} erro={erro} importando={ocupado === "importar"} onClose={fechar} onImportar={c => void importar(c)} />}
            {aberto === "envio" && rascunho && (
              <NovoEnvio rascunho={rascunho} onMudar={setRascunho} opcoes={opcoes} ligado={!bloqueio} motivoDoBloqueio={bloqueio} origem={origem} loja={lojaNome} remetente={remetente} erro={erro} aviso={aviso} trabalhando={ocupado === "enviar"} escrevendo={ocupado === "texto"}
                confirmando={confirmando} onConfirmando={v => { setConfirmando(v); setErro(null); setAviso(null); }} onEscrever={() => pelaTela("escreva o texto para mim")} onTeste={d => void enviar(d, true)} onEnviar={d => void enviar(d, false)} onPrevia={acoes.previa} onClose={() => { limpar(); fechar(); }} />
            )}
            {!aberto && lista && <ListaDoWhatsApp assunto={lista.assunto} pessoas={lista.pessoas} erro={erro} onAbrir={p => void abrirConversa(p)} onClose={() => { setLista(null); setErro(null); }} />}
          </div>
        )}
        <TelaMontavel versoes={tela.versoes} tela={TELA_DO_PUBLICO} montagem={montagem} dados={tela.dados} onTrocar={(m, t) => { limpar(); tela.montar(m, t); }} partes={partes} />
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Público", titulos: [...eventosDosSegmentos(opcoes).map(e => e.titulo), ...opcoes.sessoes.map(s => s.evento)], respondendo: confirmando }} dica={confirmando ? DICAS_DO_PLANO : aberto === "envio" ? DICAS_DO_ENVIO : dicas}
        etiqueta={aberto === "envio" ? "Novo envio" : busca || (filtro === "todos" ? null : FILTROS_DO_PUBLICO.find(([id]) => id === filtro)?.[1] ?? null)} aoLimpar={() => { if (aberto === "envio") return fechar(); limpar(); setFiltro("todos"); setBusca(""); }}
        duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={marca} aoMudarMarca={setMarca} />
    </>
  );
}

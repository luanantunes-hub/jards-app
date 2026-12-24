"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { AvisarQuemEspera, EsperaDaLoja } from "@/components/ticketeria/ListaDeEsperaView";
import { usePecasDePedidos } from "@/components/ticketeria/PecasDePedidos";
import { TelaMontavel, idNaTela } from "@/components/ticketeria/TelaMontavel";
import { useReescrita, type PerguntarATela } from "@/components/ticketeria/useReescrita";
import { irPara, useTelaPeloChat } from "@/components/ticketeria/useTelaPeloChat";
import { entenderNaEspera, queEsperam, type AlvoDoAviso, type EntendidoNaEspera } from "@/lib/ticketeria/chat-da-espera";
import { acharPorNome, plural } from "@/lib/ticketeria/chat-de-tela";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { opcoesDeAviso, quantasAvisarPorPadrao, type SessaoComEspera } from "@/lib/ticketeria/espera";
import { TELA_DA_ESPERA as TELA, temPecaDePedidos } from "@/lib/ticketeria/montagem";
import type { AcoesDaMontagem } from "@/lib/ticketeria/paineis-cliente";
import { CONTEUDO } from "@/components/ticketeria/EstiloDaTela";
import { TelaCarregando } from "@/components/ticketeria/PolvoCarregando";

export type AcoesDaEspera = AcoesDaMontagem & {
  /** Manda os e-mails: a frase do que aconteceu, ou o erro. */ avisar: (a: AlvoDoAviso, quantas: number) => Promise<{ texto: string } | { erro: string }>;
  recarregar: () => Promise<void>; perguntarAIA: PerguntarATela;
};
const SO_QUEM_EDITA = "Só quem edita a Ticketeria avisa quem está na lista.";

/** A Lista de espera sem janela: avisar abre ali mesmo na fila, com a frase do que vai acontecer e o e-mail à vista. O chat preenche; mandar é só com o sim da pessoa. */
export function EsperaPeloChat({ lojaId, pessoa, hoje, sessoes, podeEditar, acoes }: { lojaId: string; pessoa: string; hoje: string; sessoes: readonly SessaoComEspera[]; podeEditar: boolean; acoes: AcoesDaEspera }) {
  const [alvo, setAlvo] = useState<AlvoDoAviso | null>(null);
  const [quantas, setQuantas] = useState("1");
  const [filtro, setFiltro] = useState<{ titulo: string } | { busca: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const vivo = useRef(true);
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);

  const tela = useTelaPeloChat({ tela: TELA, lojaId, pessoa, acoes, avisarDuvida: setDuvida, avisarMarca: setMarca, versao: sessoes });
  const { montagem, pronta } = tela;
  const vendas = usePecasDePedidos(lojaId, temPecaDePedidos(montagem));
  const achar = (a: AlvoDoAviso | null) => { const s = a && sessoes.find(x => x.id === a.sessao), i = a && s ? s.ingressos.find(x => x.id === a.ingresso) : undefined; return s && i ? { s, i, esperam: queEsperam(i) } : null; };
  const aberto = achar(alvo);
  const comLugar = sessoes.find(s => s.ingressos.some(i => i.livres > 0 && queEsperam(i).length > 0));
  const reescrever = useReescrita({ perguntar: acoes.perguntarAIA, avisarDuvida: setDuvida, saidas: [...(comLugar ? [{ rotulo: `Avisar quem espera ${comLugar.titulo}`, frase: `avise quem espera ${comLugar.titulo}` }] : []), { rotulo: "Quantas pessoas esperam", frase: "quantas pessoas esperam" }, { rotulo: "Ver a fila toda", frase: "mostre todas" }] });

  const visiveis = useMemo(() => {
    if (!filtro) return sessoes;
    if ("titulo" in filtro) return sessoes.filter(s => s.titulo === filtro.titulo);
    return sessoes.map(s => ({ ...s, ingressos: s.ingressos.map(i => ({ ...i, pessoas: acharPorNome(i.pessoas, filtro.busca, p => [p.nome, p.email]) })).filter(i => i.pessoas.length) })).filter(s => s.ingressos.length);
  }, [sessoes, filtro]);

  const limpar = () => { setDuvida(null); setMarca(null); };
  const fechar = () => { setAlvo(null); setErro(null); };
  const naFila = () => void irPara(idNaTela(TELA, "fila"));
  function abrir(a: AlvoDoAviso, n: number | null) {
    const x = achar(a);
    if (!x) return;
    // Um filtro por nome esconderia parte de quem vai receber.
    if (filtro && !("titulo" in filtro && filtro.titulo === x.s.titulo)) setFiltro(null);
    setErro(null); setQuantas(String(n ?? quantasAvisarPorPadrao(x.esperam, x.i.livres))); setAlvo(a);
  }
  async function enviar() {
    if (!alvo || !aberto || ocupado) return;
    setOcupado(true); setErro(null);
    const r = await acoes.avisar(alvo, Number(quantas));
    if (!vivo.current) return;
    if ("erro" in r) { setOcupado(false); return setErro(r.erro); }
    await acoes.recarregar();
    if (!vivo.current) return;
    setOcupado(false); fechar(); setMarca({ texto: r.texto });
  }

  async function aplicar(e: EntendidoNaEspera, frase: string): Promise<void> {
    switch (e.tipo) {
      case "sim": return enviar();
      case "fechar": return fechar();
      case "duvida": return setDuvida({ frase, pergunta: e.pergunta, opcoes: e.opcoes });
      case "avisar": return podeEditar ? abrir(e, e.quantas) : setDuvida({ frase, pergunta: SO_QUEM_EDITA, opcoes: [] });
      case "quantas": return setQuantas(String(e.n));
      case "mostrar": setFiltro({ titulo: e.titulo }); return naFila();
      case "procurar": setFiltro({ busca: e.busca }); return naFila();
      case "todas": setFiltro(null); return naFila();
      case "contagem": {
        const porEvento = new Map<string, number>();
        for (const s of sessoes) for (const i of s.ingressos) porEvento.set(s.titulo, (porEvento.get(s.titulo) ?? 0) + queEsperam(i).length);
        const total = [...porEvento.values()].reduce((a, b) => a + b, 0);
        return setMarca({ texto: total === 0 ? "Ninguém está esperando agora" : `${plural(total, "pessoa espera", "pessoas esperam")}${porEvento.size > 1 ? `: ${[...porEvento].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, n]) => `${t} ${n}`).join(", ")}` : ""}` });
      }
    }
  }

  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (ocupado) return { aviso: "Enviando os avisos. Espere um instante." };
    const ctx = { sessoes, aberto: alvo && aberto ? { ...alvo, esperando: aberto.esperam.length } : null, hoje };
    const e = entenderNaEspera(frase, ctx);
    if (!e && await tela.pedir(frase, marca, limpar)) return {};
    limpar();
    if (e) { await aplicar(e, frase); return {}; }
    return reescrever(frase, {
      nomes: sessoes.flatMap(s => s.ingressos.map(i => `${s.titulo}, ${i.nome}, ${s.quando}`)), montagem, montarPelaIA: tela.montarPelaIA,
      // A IA nunca confirma um envio: o “sim” só vale escrito pela pessoa.
      tentar: async c => { const x = entenderNaEspera(c, ctx); if (!x || x.tipo === "sim") return false; await aplicar(x, frase); return true; },
    });
  }

  const partes: Record<string, ReactNode> = {
    ...vendas,
    fila: (
      <EsperaDaLoja sessoes={visiveis} vazio={sessoes.length === 0} sem={montagem.flatMap(i => ("peca" in i && i.peca === "fila" ? i.sem ?? [] : []))} onAvisar={podeEditar ? (s, i) => { limpar(); abrir({ sessao: s, ingresso: i }, null); } : undefined} aberto={alvo}
        avisar={aberto && <AvisarQuemEspera ingresso={aberto.i.nome} sessao={`${aberto.s.titulo} · ${aberto.s.quando}`} livres={aberto.i.livres} opcoes={comEscolhida(opcoesDeAviso(aberto.esperam), quantas)} quantas={quantas} erro={erro} enviando={ocupado} onQuantas={setQuantas} onClose={fechar} onEnviar={() => void enviar()} />} />
    ),
  };
  return (
    <>
      <ListPageHeader title="Lista de espera" />
      <main className={`${CONTEUDO} ${pronta ? "" : "invisible"}`}>
        {/* A arrumação da pessoa ainda está chegando: o polvo continua até a tela poder aparecer já no lugar certo. */}
        {!pronta && <TelaCarregando />}
        <TelaMontavel versoes={tela.versoes} tela={TELA} montagem={montagem} dados={tela.dados} onTrocar={(m, t) => { limpar(); tela.montar(m, t); }} partes={partes} />
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Lista de espera", titulos: sessoes.map(s => s.titulo), respondendo: Boolean(aberto) }} dica={aberto ? ["Só as 3 primeiras", "Pode enviar", "Voltar"] : [...(comLugar ? [`Avise quem espera ${comLugar.titulo}`] : []), ...(sessoes[0] ? [`Mostre só ${sessoes[0].titulo}`] : []), "Quantas pessoas esperam", "Tire a coluna do e-mail", "Ponha as vendas por dia"]}
        etiqueta={aberto ? "Avisar quem espera" : !filtro ? null : "titulo" in filtro ? filtro.titulo : filtro.busca} aoLimpar={() => { if (aberto) return fechar(); limpar(); setFiltro(null); }}
        duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={marca} aoMudarMarca={setMarca} />
    </>
  );
}

/** “As 12 primeiras”, pedido no chat, não está entre as opções prontas: entra na ordem. */
function comEscolhida(opcoes: { value: string; label: string }[], quantas: string) {
  if (opcoes.some(o => o.value === quantas)) return opcoes;
  return [...opcoes, { value: quantas, label: `As ${quantas} primeiras` }].sort((a, b) => Number(a.value) - Number(b.value));
}

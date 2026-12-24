"use client";

import { useRef, useState } from "react";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { ChatDaTela, type Marca } from "@/components/ticketeria/ChatDaTela";
import { CartaoDaChave, CartaoDoCodigo, PERGUNTA_DA_CHAVE, type ChaveDaLoja } from "@/components/ticketeria/IntegracoesView";
import { CartaoDosPixels } from "@/components/ticketeria/PixelsView";
import { AvisoNovo, CartaoDosWebhooks, type MudancaDoAviso } from "@/components/ticketeria/WebhooksView";
import { perguntarATela, useReescrita } from "@/components/ticketeria/useReescrita";
import { entenderNasIntegracoes, temEndereco, type EntendidoNasIntegracoes } from "@/lib/ticketeria/chat-das-integracoes";
import { juntarNomes } from "@/lib/ticketeria/chat-de-tela";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { codigoDoWidget } from "@/lib/ticketeria/integracao";
import { REDES_DO_PIXEL, nomeDaRede, type Pixels, type RedeDoPixel } from "@/lib/ticketeria/pixels";
import { ROTULO_DO_EVENTO, type EventoDoWebhook } from "@/lib/ticketeria/webhooks-eventos";
import { frasesDoErroDeRota, nomeDoEndereco, type WebhookDaLista } from "@/lib/ticketeria/webhooks-tela";
import { CONTEUDO } from "@/components/ticketeria/EstiloDaTela";

type Pergunta = { tipo: "girar_chave" } | { tipo: "apagar_aviso" | "girar_segredo"; id: string };
const SAIDAS = [{ rotulo: "Ligar um pixel de anúncio", frase: "ligue um pixel" }, { rotulo: "Avisar outro sistema das vendas", frase: "avise outro sistema quando houver venda" }, { rotulo: "Pôr os ingressos no meu site", frase: "copie o código dos ingressos" }];
const DICA = ["Ligue o pixel do Meta", "Avise o Zapier quando houver venda", "Teste o endereço", "Copie o código dos ingressos"];
const COLE = ["Cole aqui o código do pixel ou um endereço https", ...DICA];

/**
 * Integrações sem janelas: o código do site, os endereços que o Jards avisa e os pixels se mudam onde estão, na hora e com Desfazer. O chat no pé é mais um caminho, e
 * aceita colar: o código diz sozinho de que rede é, e um endereço vira um aviso por conferir. Endereço e código não vão para a IA.
 */
export function IntegracoesPeloChat({ lojaId, chave: chaveInicial, webhooks: lista, pixels: pixelsIniciais, origem, podeEditar, erro: erroInicial, reler, gravarPixels }: {
  lojaId: string; chave: ChaveDaLoja | null; webhooks: WebhookDaLista[]; pixels: Pixels; origem: string; podeEditar: boolean; erro: string | null; reler: () => Promise<WebhookDaLista[] | null>; /** null = salvo. */ gravarPixels: (p: Pixels) => Promise<string | null>;
}) {
  const [chave, setChave] = useState(chaveInicial);
  const [webhooks, setWebhooks] = useState(lista);
  const [pixels, setPixels] = useState(pixelsIniciais);
  const [erro, setErro] = useState<string | null>(erroInicial);
  const [ocupado, setOcupado] = useState<string | null>(null); // "chave", "pixels", "novo" ou o id do endereço
  const [colando, setColando] = useState<RedeDoPixel | "qualquer" | null>(null);
  const [novo, setNovo] = useState<{ url: string; eventos: EventoDoWebhook[]; vez: number } | null>(null);
  const [erroDoNovo, setErroDoNovo] = useState<string | null>(null);
  const [avisosDe, setAvisosDe] = useState<string | null>(null);
  const [segredo, setSegredo] = useState<{ id: string; valor: string } | null>(null);
  const [testado, setTestado] = useState<{ id: string; texto: string } | null>(null);
  const [pergunta, setPergunta] = useState<Pergunta | null>(null);
  const [duvida, setDuvida] = useState<Duvida | null>(null);
  const [marca, setMarca] = useState<Marca | null>(null);
  const vez = useRef(0);
  const reescrever = useReescrita({ perguntar: perguntarATela(lojaId, "integracoes"), avisarDuvida: setDuvida, saidas: SAIDAS });
  const limpar = () => { setDuvida(null); setMarca(null); setPergunta(null); setErro(null); };
  const nomeDe = (id: string) => nomeDoEndereco(webhooks.find(w => w.id === id)?.url ?? "");

  /** Fala com a rota; devolve os dados, ou a frase do erro. */
  async function chamar(caminho: string, metodo: string, corpo?: object): Promise<{ dados: Record<string, unknown> } | { erro: string }> {
    try {
      const r = await fetch(`/api/ticketeria/lojas/${lojaId}/${caminho}`, { method: metodo, headers: { "content-type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
      const dados = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      return r.ok ? { dados } : { erro: frasesDoErroDeRota(r.status, dados) };
    } catch { return { erro: "Sem conexão. Tente de novo." }; }
  }
  const atualizar = async () => { const l = await reler(); if (l) setWebhooks(l); };

  async function mudarChave(acao: "ligar" | "desligar" | "girar") {
    limpar();
    setOcupado("chave");
    const r = await chamar("integracao", "POST", { acao });
    setOcupado(null);
    if ("erro" in r) { setErro("Não foi possível mudar a chave. Tente de novo."); return; }
    setChave(r.dados as unknown as ChaveDaLoja);
    setMarca(acao === "girar" ? { texto: "Chave nova no lugar. Cole o código novo nos sites que mostram os ingressos" }
      : { texto: acao === "ligar" ? "Chave ligada" : "Chave desligada: os sites pararam de mostrar os ingressos", volta: { rotulo: "Desfazer", fazer: async () => { await mudarChave(acao === "ligar" ? "desligar" : "ligar"); return null; } } });
  }

  async function porPixels(novos: Pixels, texto: string) {
    limpar();
    const antes = pixels;
    setOcupado("pixels");
    const falha = await gravarPixels(novos);
    setOcupado(null);
    if (falha) { setErro(falha); return; }
    setPixels(novos);
    setColando(null);
    setMarca({ texto, volta: { rotulo: "Desfazer", fazer: async () => { const f = await gravarPixels(antes); if (!f) setPixels(antes); return f; } } });
  }
  function ligarPixels(achados: Pixels) {
    const redes = REDES_DO_PIXEL.filter(r => achados[r.rede]).map(r => nomeDaRede(r.rede));
    return porPixels({ ...pixels, ...achados }, `${redes.length > 1 ? "Pixels ligados" : "Pixel ligado"}: ${juntarNomes(redes)}`);
  }
  const tirarPixel = (rede: RedeDoPixel) => { const resto = { ...pixels }; delete resto[rede]; return porPixels(resto, `Pixel do ${nomeDaRede(rede)} desligado`); };

  async function mudarAviso(id: string, m: MudancaDoAviso, semMarca = false) {
    const antes = webhooks.find(w => w.id === id);
    if (!antes) return "Esse endereço não existe mais.";
    if (!semMarca) limpar();
    setOcupado(id);
    // A rota troca o endereço e os acontecimentos juntos.
    const r = await chamar(`webhooks/${id}`, "PATCH", m.ativo !== undefined ? { ativo: m.ativo } : { url: m.url ?? antes.url, eventos: m.eventos ?? antes.eventos });
    setOcupado(null);
    if ("erro" in r) { if (!semMarca) setErro(r.erro); return r.erro; }
    setWebhooks(l => l.map(w => (w.id === id ? { ...w, ...m } : w)));
    if (!semMarca) setMarca({ texto: m.ativo !== undefined ? `${nomeDoEndereco(antes.url)} ${m.ativo ? "ligado" : "desligado"}` : m.eventos ? `${nomeDoEndereco(antes.url)} recebe ${juntarNomes(m.eventos.map(e => ROTULO_DO_EVENTO[e].toLowerCase()))}` : "Endereço trocado",
      volta: { rotulo: "Desfazer", fazer: () => mudarAviso(id, m.ativo !== undefined ? { ativo: antes.ativo } : { url: antes.url, eventos: antes.eventos }, true) } });
    return null;
  }
  async function criarAviso(url: string, eventos: EventoDoWebhook[]) {
    limpar();
    setErroDoNovo(null);
    setOcupado("novo");
    const r = await chamar("webhooks", "POST", { url, eventos });
    if ("erro" in r) { setOcupado(null); setErroDoNovo(r.erro); return; }
    const novos = await reler();
    setOcupado(null);
    setNovo(null);
    if (novos) setWebhooks(novos);
    const nascido = novos?.find(w => !webhooks.some(x => x.id === w.id));
    if (typeof r.dados.segredo === "string") setSegredo({ id: nascido?.id ?? "", valor: r.dados.segredo });
    setMarca({ texto: `Pronto: o Jards avisa ${nomeDoEndereco(url)}` });
  }
  async function girarSegredo(id: string) {
    limpar();
    setOcupado(id);
    const r = await chamar(`webhooks/${id}/girar`, "POST");
    setOcupado(null);
    if ("erro" in r) setErro(r.erro);
    else if (typeof r.dados.segredo === "string") setSegredo({ id, valor: r.dados.segredo });
  }
  async function apagarAviso(id: string) {
    const nome = nomeDe(id);
    limpar();
    setOcupado(id);
    const r = await chamar(`webhooks/${id}`, "DELETE");
    setOcupado(null);
    if ("erro" in r) { setErro(r.erro); return; }
    setWebhooks(l => l.filter(w => w.id !== id));
    setMarca({ texto: `${nome} apagado` });
    void atualizar();
  }
  async function testar(id: string) {
    setTestado({ id, texto: "Pedindo o teste…" });
    const r = await chamar(`webhooks/${id}/teste`, "POST");
    setTestado({ id, texto: "erro" in r ? "Não foi possível pedir o teste. Tente de novo." : "Aviso de teste na fila: sai em até um minuto. O resultado aparece em Últimos avisos." });
  }
  const abrirNovo = (url: string, eventos: EventoDoWebhook[]) => { setErroDoNovo(null); setNovo({ url, eventos, vez: ++vez.current }); };

  async function aplicar(e: EntendidoNasIntegracoes, frase: string) {
    const perguntar = (p: Pergunta, texto: string, sim: string) => { setPergunta(p); setDuvida({ frase, pergunta: `${texto}.`, opcoes: [{ rotulo: sim, frase: "sim" }, { rotulo: "Manter", frase: "não" }] }); };
    switch (e.tipo) {
      case "sim": {
        const p = pergunta;
        if (!p) return;
        return p.tipo === "girar_chave" ? mudarChave("girar") : p.tipo === "girar_segredo" ? girarSegredo(p.id) : apagarAviso(p.id);
      }
      case "fechar": setAvisosDe(null); return;
      case "duvida": setDuvida({ frase, pergunta: e.pergunta, opcoes: e.opcoes }); return;
      case "pixels": return ligarPixels(e.pixels);
      case "pedir_pixel": setColando(e.rede ?? "qualquer"); return;
      case "tirar_pixel": return tirarPixel(e.rede);
      case "novo_aviso": abrirNovo(e.url ?? "", e.eventos); return;
      case "eventos": await mudarAviso(e.id, { eventos: e.eventos }); return;
      case "testar": return testar(e.id);
      case "ver_avisos": setAvisosDe(e.id); return;
      case "ligar_aviso": await mudarAviso(e.id, { ativo: e.ligar }); return;
      case "girar_segredo": return perguntar({ tipo: "girar_segredo", id: e.id }, `O segredo atual de ${nomeDe(e.id)} deixa de valer na hora`, "Gerar outro segredo");
      case "apagar_aviso": return perguntar({ tipo: "apagar_aviso", id: e.id }, `${nomeDe(e.id)} para de receber avisos e não dá para desfazer`, "Apagar de vez");
      case "ligar_chave": return mudarChave(e.ligar ? "ligar" : "desligar");
      case "girar_chave": return perguntar({ tipo: "girar_chave" }, PERGUNTA_DA_CHAVE, "Gerar outra chave");
      case "copiar_codigo": {
        if (!chave) { setErro("A chave da loja não carregou. Recarregue a página."); return; }
        const copiou = await navigator.clipboard.writeText(codigoDoWidget(origem, chave.chave)).then(() => true, () => false);
        document.querySelector('[aria-label="Mostrar os ingressos no seu site"]')?.scrollIntoView({ block: "center", behavior: "smooth" });
        setMarca({ texto: copiou ? "Código copiado: cole no seu site, onde os ingressos devem aparecer" : "O código está na tela, pronto para copiar" });
      }
    }
  }

  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    if (ocupado) return { aviso: "Espere um instante." };
    const ctx = { webhooks, pixels, aberto: avisosDe, esperando: pergunta !== null };
    const e = entenderNasIntegracoes(frase, ctx);
    limpar();
    if (e) { await aplicar(e, frase); return {}; }
    if (temEndereco(frase)) { setDuvida({ frase: "", pergunta: "Não reconheci esse código. O endereço de um sistema começa com https://, e o do pixel vem inteiro da rede. Era para:", opcoes: SAIDAS }); return {}; }
    // A IA só vê o site de cada endereço, e apagar ou trocar a chave continua perguntando à pessoa.
    return reescrever(frase, { nomes: webhooks.map(w => nomeDoEndereco(w.url)), tentar: async c => { const x = entenderNasIntegracoes(c, { ...ctx, esperando: false }); if (!x || x.tipo === "sim") return false; await aplicar(x, frase); return true; } });
  }

  return (
    <>
      <ListPageHeader title="Integrações" />
      <main className={CONTEUDO}>
        {erro && <p role="alert" className="mb-4 rounded-xl border bg-white px-4 py-2.5 text-[0.75rem] text-[#B23B3B]" style={{ borderColor: "#B23B3B47" }}>{erro}</p>}
        {chave && (
          <>
            <CartaoDaChave chave={chave} podeEditar={podeEditar} trabalhando={ocupado === "chave"} onLigar={ligada => void mudarChave(ligada ? "ligar" : "desligar")} onGirar={() => void mudarChave("girar")} />
            <CartaoDoCodigo chave={chave.chave} origem={origem} />
            <CartaoDosWebhooks lojaId={lojaId} webhooks={webhooks} podeEditar={podeEditar} trabalhando={ocupado} avisosDe={avisosDe} segredo={segredo} testado={testado}
              novo={novo && <AvisoNovo key={novo.vez} url={novo.url} eventos={novo.eventos} salvando={ocupado === "novo"} erro={erroDoNovo} onCriar={(u, e) => void criarAviso(u, e)} onFechar={() => setNovo(null)} />}
              onNovo={() => abrirNovo("", ["pedido.pago"])} onMudar={(id, m) => void mudarAviso(id, m)} onTestar={id => void testar(id)} onAvisos={setAvisosDe} onGirar={id => void girarSegredo(id)} onApagar={id => void apagarAviso(id)} onFecharSegredo={() => setSegredo(null)} />
          </>
        )}
        <CartaoDosPixels pixels={pixels} podeEditar={podeEditar} trabalhando={ocupado === "pixels"} colando={colando} onColar={setColando} onLigar={p => void ligarPixels(p)} onTirar={r => void tirarPixel(r)} />
      </main>
      {podeEditar && <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Integrações", respondendo: pergunta !== null, guardar: temEndereco }} dica={COLE} etiqueta={null} aoLimpar={limpar} duvida={duvida} aoFecharDuvida={() => { setDuvida(null); setPergunta(null); }} marca={marca} aoMudarMarca={setMarca} />}
    </>
  );
}

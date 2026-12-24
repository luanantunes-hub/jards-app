"use client";

import { useRef, useState, type ReactNode } from "react";
import { Pencil, X } from "lucide-react";
import { ListPageHeader } from "@/components/list/ListPagePrimitives";
import { ExemploDoChat } from "@/components/ticketeria/PeDoChat";
import { ChatDaTela, focarChat, type Marca } from "@/components/ticketeria/ChatDaTela";
import { ConfirmarAqui } from "@/components/ticketeria/ConfirmarAqui";
import { ehPergunta } from "@/lib/ticketeria/conversa";
import type { Duvida } from "@/lib/ticketeria/duvida-do-chat";
import { MAX_DA_LEMBRANCA, quandoFoi, temDadoSensivel, type Lembranca } from "@/lib/ticketeria/meu-espaco";
import { CONTEUDO, SUPERFICIE } from "@/components/ticketeria/EstiloDaTela";

export type AcoesDaMemoria = {
  mudar: (memoria: Lembranca[], texto: string) => Promise<boolean>;
  esquecerPerguntas: (qual: string | null) => void;
  /** Volta uma tela, ou o menu, a como veio; devolve como desfazer, ou null se não deu. */ original: (id: string) => Promise<(() => Promise<string | null>) | null>;
};
const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#7259B5]";
const ICONE = `grid size-9 flex-none place-items-center rounded-lg text-black/40 transition hover:bg-black/[.05] hover:text-[#282525] ${FOCO}`;
const TEXTO = `min-h-9 flex-none rounded-lg px-2.5 text-[0.8125rem] text-black/55 transition hover:bg-black/[.04] hover:text-[#282525] disabled:opacity-50 ${FOCO}`;

const Parte = ({ titulo, apoio, acao, children }: { titulo: string; apoio: string; acao?: ReactNode; children: ReactNode }) => (
  <section aria-label={titulo} className="min-w-0">
    <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0 flex-1 basis-64"><h2 className="m-0 text-[0.9375rem] font-medium text-[#282525]">{titulo}</h2><p className="m-0 mt-1 max-w-[44rem] text-[0.8125rem] leading-relaxed text-black/55">{apoio}</p></div>
      {acao}
    </div>
    <div className={`overflow-hidden ${SUPERFICIE}`}>{children}</div>
  </section>
);
const Vazio = ({ children }: { children: ReactNode }) => <div className="px-6 py-6 text-[0.8125rem] text-black/60">{children}</div>;
const LINHA = "flex min-w-0 items-center gap-1 border-b border-black/[.06] py-1.5 pl-5 pr-2 last:border-b-0";

/**
 * Tudo que a IA guarda da pessoa, à vista e apagável (padrão Memory do shapeof.ai): o que ela pediu para lembrar, as perguntas que viraram painel e as telas que arrumou.
 * Nada entra aqui sozinho: só o que ela pede.
 */
export function MemoriaDaIA({ lojaId, memoria, perguntas, arrumadas, acoes }: { lojaId: string | null; memoria: readonly Lembranca[]; perguntas: readonly string[]; arrumadas: readonly { id: string; nome: string }[]; acoes: AcoesDaMemoria }) {
  const [editando, setEditando] = useState<string | null>(null), [erro, setErro] = useState<string | null>(null), [ocupada, setOcupada] = useState<string | null>(null);
  const [duvida, setDuvida] = useState<Duvida | null>(null), [marca, setMarca] = useState<Marca | null>(null);
  const [todas, setTodas] = useState(false), agora = new Date(), desistiu = useRef(false);
  const limpar = () => { setDuvida(null); setMarca(null); };
  async function gravar(l: Lembranca, escrito: string) {
    const texto = escrito.replace(/\s+/g, " ").trim().slice(0, MAX_DA_LEMBRANCA);
    if (desistiu.current || texto.length < 3 || texto === l.texto) return setEditando(null);
    if (temDadoSensivel(texto)) return setErro("Senha, documento, conta, e-mail e telefone não ficam na memória da IA.");
    setEditando(null); setErro(null);
    await acoes.mudar(memoria.map(x => (x.id === l.id ? { ...x, texto } : x)), `Corrigido: “${texto}”`);
  }
  async function original(id: string, nome: string) {
    limpar(); setOcupada(id);
    const volta = await acoes.original(id);
    setOcupada(null);
    setMarca(volta ? { texto: `${nome} voltou ao original`, volta: { rotulo: "Desfazer", fazer: volta } } : { texto: "Não deu para voltar ao original. Tente de novo." });
  }
  async function pedir(frase: string): Promise<{ aviso?: string; conversar?: boolean }> {
    limpar();
    if (ehPergunta(frase)) return { conversar: true };
    setDuvida({ frase, pergunta: "Era para guardar isso?", opcoes: [{ rotulo: "Guardar", frase: `guarde que ${frase}` }] });
    return {};
  }
  return (
    <>
      <ListPageHeader title="Memória da IA" description="Só você vê o que está aqui, e nada é guardado sem você pedir" />
      <main className={CONTEUDO}>
        <div className="flex max-w-[52rem] flex-col gap-10">
          <Parte titulo="O que você pediu para lembrar" apoio="A IA lê estas frases quando responde a uma pergunta sua. Elas não vão para as buscas na internet." acao={memoria.length > 0 && <button type="button" onClick={focarChat} className={`max-sm:-ml-2.5 ${TEXTO}`}>Guardar outra</button>}>
            {memoria.length === 0 ? (
              <Vazio><p className="m-0">Nada guardado ainda. Peça assim, em qualquer página: <ExemploDoChat frase="Guarde que a casa fecha às segundas" /></p></Vazio>
            ) : (
              <ul className="m-0 list-none p-0">
                {memoria.map(l => (
                  <li key={l.id} className={LINHA}>
                    {editando === l.id ? (
                      <div className="min-w-0 flex-1 py-1">
                        <input autoFocus aria-label="Corrigir a lembrança" defaultValue={l.texto} maxLength={MAX_DA_LEMBRANCA} onFocus={() => { desistiu.current = false; }} onBlur={e => void gravar(l, e.target.value)}
                          onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } if (e.key === "Escape") { desistiu.current = true; setErro(null); setEditando(null); } }}
                          className="h-10 w-full rounded-xl border border-black/[.12] bg-white px-3 text-[0.875rem] text-[#282525] outline-none transition focus:border-[#7259B5]/40 focus:ring-2 focus:ring-[#7259B5]/10" />
                        {erro && <p role="alert" className="m-0 mt-1.5 text-[0.75rem] text-[#B23B3B]">{erro}</p>}
                      </div>
                    ) : (
                      <p className="m-0 min-w-0 flex-1 py-2 text-[0.875rem] leading-snug text-[#282525] [overflow-wrap:anywhere]">{l.texto}{Date.parse(l.em) > 0 && <span className="ml-2 whitespace-nowrap text-[0.75rem] text-black/45">{quandoFoi(l.em, agora)}</span>}</p>
                    )}
                    {editando !== l.id && <button type="button" onClick={() => { limpar(); setErro(null); setEditando(l.id); }} aria-label={`Corrigir “${l.texto}”`} className={ICONE}><Pencil size={14} aria-hidden="true" /></button>}
                    {editando !== l.id && <button type="button" onClick={() => { limpar(); void acoes.mudar(memoria.filter(x => x.id !== l.id), `Esquecido: “${l.texto}”`); }} aria-label={`Esquecer “${l.texto}”`} className={ICONE}><X size={16} aria-hidden="true" /></button>}
                  </li>
                ))}
              </ul>
            )}
          </Parte>
          <Parte titulo="Telas que você arrumou" apoio="Cada tela abre do jeito que você deixou. Voltar ao original não apaga nada das vendas.">
            {arrumadas.length === 0 ? <Vazio>Todas as telas estão como vieram</Vazio> : (
              <ul className="m-0 list-none p-0">
                {arrumadas.map(a => <li key={a.id} className={LINHA}><span className="min-w-0 flex-1 py-2 text-[0.875rem] text-[#282525]">{a.nome}</span><button type="button" disabled={ocupada !== null} onClick={() => void original(a.id, a.nome)} className={TEXTO}>{ocupada === a.id ? "Voltando…" : "Voltar ao original"}</button></li>)}
              </ul>
            )}
          </Parte>
          <Parte titulo="Perguntas que viraram painel" apoio="Feitas de novo, elas abrem na hora, sem gastar tokens. Ficam só neste navegador." acao={perguntas.length > 1 && <ConfirmarAqui rotulo="Esquecer todas" pergunta="Esquecer todas as perguntas? Os painéis continuam no Início." sim="Esquecer" onSim={() => acoes.esquecerPerguntas(null)} className={TEXTO} />}>
            {perguntas.length === 0 ? <Vazio>Nenhuma pergunta guardada neste navegador</Vazio> : (
              <ul className="m-0 list-none p-0">
                {(todas ? perguntas : perguntas.slice(0, 8)).map(q => <li key={q} className={LINHA}><span className="min-w-0 flex-1 py-2 text-[0.875rem] text-[#282525] [overflow-wrap:anywhere]">{q.charAt(0).toUpperCase() + q.slice(1)}</span><button type="button" onClick={() => acoes.esquecerPerguntas(q)} aria-label={`Esquecer a pergunta “${q}”`} className={ICONE}><X size={16} aria-hidden="true" /></button></li>)}
                {!todas && perguntas.length > 8 && <li className="px-2.5 py-1.5"><button type="button" onClick={() => setTodas(true)} className={TEXTO}>Mostrar as outras {perguntas.length - 8}</button></li>}
              </ul>
            )}
          </Parte>
        </div>
      </main>
      <ChatDaTela pedir={pedir} conversa={{ lojaId, tela: "Memória da IA" }} dica={["Guarde que a casa fecha às segundas", "Guarde que a meta é 70% de lotação", "Esqueça a meta", "Esqueça tudo"]} aoLimpar={limpar} duvida={duvida} aoFecharDuvida={() => setDuvida(null)} marca={marca} aoMudarMarca={setMarca} />
    </>
  );
}

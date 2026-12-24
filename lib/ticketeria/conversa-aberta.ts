// A conversa de cada tela da Ticketeria fica recolhida num botão pequeno (Luan, 24/12/2026: a tela se usa tocando nas coisas; o chat é para o que foge disso).
// Aqui mora se ela está aberta, para que qualquer botão da tela possa abri-la, com o foco no campo e, se quiser, com uma frase já escrita.

export const CAMPO_DO_CHAT = "assistente-programacao", BOTAO_DO_CHAT = "abrir-conversa";

let aberta = false;
const ouvintes = new Set<() => void>(), camposVivos = new Set<(frase: string) => void>();
const mudar = (v: boolean) => { if (v !== aberta) { aberta = v; ouvintes.forEach(o => o()); } };
export const conversaAberta = () => aberta;
export const ouvirConversa = (o: () => void) => { ouvintes.add(o); return () => { ouvintes.delete(o); }; };
export const abrirConversa = () => mudar(true);
export const recolherConversa = () => mudar(false);
/** O campo do chat, enquanto existe, recebe por aqui a frase de um exemplo tocado. */
export const ouvirFrase = (f: (frase: string) => void) => { camposVivos.add(f); return () => { camposVivos.delete(f); }; };

const campo = () => document.getElementById(CAMPO_DO_CHAT);
const aVista = (el: HTMLElement | null) => el !== null && el.getClientRects().length > 0;
/** Foco no campo do chat. Só abre a conversa se ele não estiver à vista: um cartão que a pessoa preenche já o mostra, e ao fechar o cartão a tela volta a ficar livre. */
export const focarChat = () => requestAnimationFrame(() => {
  if (aVista(campo())) { campo()?.focus(); return; }
  abrirConversa();
  requestAnimationFrame(() => campo()?.focus());
});
/** Um exemplo tocado: a frase aparece no campo, para a pessoa mudar ou enviar. */
export const escreverNoChat = (frase: string) => { camposVivos.forEach(f => f(frase)); focarChat(); };

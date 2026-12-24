// Um lugar criado na lista de eventos aparece também no chat e na aba Espaços, que já estavam lidos: quem mostra lugares ouve este aviso e lê de novo.
const AVISO = "ticketeria-lugares";
export const avisarLugares = () => window.dispatchEvent(new Event(AVISO));
export function ouvirLugares(ler: () => void): () => void {
  window.addEventListener(AVISO, ler);
  return () => window.removeEventListener(AVISO, ler);
}

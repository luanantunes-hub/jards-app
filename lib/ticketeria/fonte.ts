// A Ticketeria usa a mesma fonte do resto do Jards, a Satoshi (carregada em app/layout.tsx; decisão do dono
// de 09/12/2026, que substituiu a Plus Jakarta Sans leve de 20/11/2026). Esta classe não troca a fonte: ela só
// liga as regras de idioma de globals.css (.fonte-ticketeria:lang(...)), que põem a fonte de cada escrita
// (russo, chinês, japonês, árabe) na frente da Satoshi. `contents` não cria caixa: o conteúdo continua onde estava.
export const CLASSE_FONTE_TICKETERIA = "fonte-ticketeria contents";

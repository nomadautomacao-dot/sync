/**
 * Brasília não é município. O Distrito Federal é ente único — acumula as
 * competências de estado e de município — e por isso cada fonte o identifica
 * de um jeito: o IBGE e o Inep por 5300108, o FNDE e o Siconfi por 53, como
 * se fosse estado. O sistema inteiro fala em código de município de 7 dígitos;
 * este arquivo é o único lugar que sabe da diferença.
 *
 * Sem a tradução, o levantamento de Brasília parava na conciliação da receita
 * (o FNDE lista o DF como "DF;53;GOVERNO DO ESTADO"), e mesmo passando dela
 * saía com rede zerada, fiscal em branco e o SIOPE "não declarado".
 */
export const CODIGO_IBGE_DF = "5300108";
export const CODIGO_ENTE_DF = "53";

export function ehDistritoFederal(codigo: string | number | null | undefined): boolean {
  return String(codigo ?? "").replace(/\D/g, "") === CODIGO_IBGE_DF;
}

/** O Siconfi publica o DF na esfera estadual, com id_ente 53. */
export function idEnteSiconfi(codigoIbge: string): string {
  return ehDistritoFederal(codigoIbge) ? CODIGO_ENTE_DF : codigoIbge;
}

/** Linha do DF nas planilhas do FNDE: código 53, não 5300108. */
export function codigoFndeParaIbge(codigo: string): string {
  return codigo === CODIGO_ENTE_DF ? CODIGO_IBGE_DF : codigo;
}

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

/**
 * O fundo do DF tem um beneficiário só, e isso muda o que a matrícula vale.
 *
 * Em cada estado o FUNDEB é um fundo dividido entre o governo estadual e os
 * municípios pela matrícula ponderada: quem declara mais leva uma fatia maior
 * do mesmo bolo. No DF não há com quem dividir — o Governo do Distrito Federal
 * já recebe o fundo inteiro (R$ 3,63 bi em 2026, 100% em redistribuição).
 * Matrícula a mais só baixa o valor por aluno; a receita fica onde está.
 *
 * Até 2026-12-16 o levantamento do DF ignorava isso e projetava +R$ 429 mi de
 * "ganho do trabalho" sobre matrícula e declaração — número que qualquer
 * pessoa da Secretaria de Educação do DF que conheça o fundo desmonta na hora.
 * O que mexe na receita do DF é complementação da União (VAAR, e o VAAT só se
 * o valor por aluno cair abaixo do mínimo) e o crescimento da própria
 * arrecadação.
 */
export function fundoDeBeneficiarioUnico(uf: string | null | undefined): boolean {
  return String(uf ?? "").trim().toUpperCase() === "DF";
}

/**
 * O levantamento foi escrito para município: "rede municipal", "o município",
 * "gestor municipal", "fundo estadual". Brasília é o Distrito Federal — ente
 * único, sem prefeitura, cuja rede o Inep chama de estadual e o FNDE paga por
 * um fundo próprio. Os números já saem certos da coleta (`distrito-federal.ts`);
 * aqui só o texto muda de sujeito.
 *
 * É troca de frase, e não um vocabulário costurado nas 3.900 linhas do modelo,
 * de propósito: o DF é um ente só, e espalhar `ehDf ? … : …` por cada parágrafo
 * deixaria o modelo dos 5.569 municípios ilegível para atender um. O risco da
 * troca é frase nova escapar da lista — `sobrasMunicipais()` existe para isso, e
 * o teste a roda sobre o documento emitido.
 *
 * Plural fica: "as redes municipais do país" e "os municípios atendidos pela
 * Global" falam dos outros, e continuam verdadeiros no relatório do DF.
 */
const TROCAS: ReadonlyArray<readonly [RegExp, string]> = [
  [/Inteligência municipal/g, "Inteligência educacional"],
  [/INTELIGÊNCIA MUNICIPAL/g, "INTELIGÊNCIA EDUCACIONAL"],
  [/RELATÓRIO MUNICIPAL/g, "RELATÓRIO DISTRITAL"],
  [/contorno municipal/g, "contorno do Distrito Federal"],
  [/\bMatrículas municipais\b/g, "Matrículas da rede"],
  [/\bmatrículas municipais\b/g, "matrículas da rede"],
  [/\bMATRÍCULAS MUNICIPAIS\b/g, "MATRÍCULAS DA REDE"],
  [/\bescolas municipais\b/g, "escolas da rede distrital"],
  [/\brede municipal\b/g, "rede distrital"],
  [/\bRede municipal\b/g, "Rede distrital"],
  [/\bREDE MUNICIPAL\b/g, "REDE DISTRITAL"],
  [/\bFUNDEB municipal\b/g, "FUNDEB do DF"],
  [/\b[Gg]estores municipais\b/g, "gestores da Secretaria de Educação"],
  [/\bGestor municipal\b/g, "Secretaria de Educação"],
  [/\bgestor municipal\b/g, "Secretaria de Educação"],
  [/\bfundo estadual\b/g, "fundo do Distrito Federal"],
  [/\bfundo do estado\b/g, "fundo do Distrito Federal"],
  [/\bFUNDO DO ESTADO\b/g, "FUNDO DO DISTRITO FEDERAL"],
  [/\bfundo de DF\b/g, "fundo do DF"],
  [/\bm[ée]dia do município\b/g, "média do DF"],
  [/\bneste município\b/g, "no Distrito Federal"],
  [/\beste município\b/g, "o Distrito Federal"],
  [/\bEste município\b/g, "O Distrito Federal"],
  [/\bo município\b/g, "o Distrito Federal"],
  [/\bO município\b/g, "O Distrito Federal"],
  [/\bdo município\b/g, "do Distrito Federal"],
  [/\bno município\b/g, "no Distrito Federal"],
  [/\bao município\b/g, "ao Distrito Federal"],
  [/\bpelo município\b/g, "pelo Distrito Federal"],
  [/e à IV, que depende do estado e independe de esforço municipal\./g, "e à IV, o regime de colaboração entre estado e municípios na legislação do ICMS."],
  [/Conferir a quota-parte do ICMS e a aplicação/g, "Conferir a aplicação"],
  [/lei orgânica municipal pode fixar/g, "a Lei Orgânica do Distrito Federal pode fixar"],
  [/\bA prefeitura\b/g, "O Governo do Distrito Federal"],
  [/\ba prefeitura\b/g, "o Governo do Distrito Federal"],
  [/\bda prefeitura\b/g, "do Governo do Distrito Federal"],
  [/à prefeitura\b/g, "ao Governo do Distrito Federal"],
];

function trocarTexto(texto: string): string {
  return TROCAS.reduce((acc, [de, para]) => acc.replace(de, para), texto);
}

/** Troca só o texto: atributo, CSS e script ficam como estão. */
export function adaptarAoDistritoFederal(html: string): string {
  let dentroDeBloco = false;
  return html
    .split(/(<[^>]+>)/)
    .map((parte) => {
      if (parte.startsWith("<")) {
        if (/^<(style|script)\b/i.test(parte)) dentroDeBloco = true;
        else if (/^<\/(style|script)>/i.test(parte)) dentroDeBloco = false;
        return parte;
      }
      return dentroDeBloco ? parte : trocarTexto(parte);
    })
    .join("");
}

/**
 * Frases que, no relatório do DF, falariam de um município que não existe.
 * Lista o que sobrou — vazio é o esperado.
 */
export function sobrasMunicipais(texto: string): string[] {
  const achados = texto.match(
    /[^.\n]{0,40}\b(rede municipal|matrículas municipais|escolas municipais|gestor municipal|o município|do município|no município|prefeit\w*|fundo estadual|fundo do estado)\b[^.\n]{0,40}/gi,
  );
  return achados ?? [];
}

import {
  calcularMetasCenario,
  equivalentesDoCenario,
  equivalentesParaEntrarNoVaat,
  matriculasDoCenario,
  valorDosEquivalentes,
  type Horizonte,
  type MecanismoDoFundo,
} from "@/core/lib/fundeb-cenario-metas";
import { getFundebVaatContext, vaatInabilitado } from "@/core/lib/fundeb-fnde";
import { janelaDoCenso } from "@/core/lib/calendario-fundeb";
import { padraoGlobal } from "@/core/lib/fundeb-padrao-global";
import { getPonderacaoMunicipal } from "@/core/lib/fundeb-ponderacao";
import { getValorAlunoAno } from "@/core/lib/fundeb-valor-aluno";
import { fundoDeBeneficiarioUnico } from "@/core/lib/distrito-federal";
import type { RelatorioFundeb } from "@/modules/levantamento-fundeb/types";
import { getFundebReceitasHistoricas } from "@/core/lib/fundeb-fnde";
import {
  getInepCensoMunicipalHistory,
  type InepCensoMunicipalRecord,
} from "@/core/lib/inep-censo";
import { getIdebMunicipalRecord } from "@/core/lib/ideb-municipal";
import { getQeduMunicipalIndicators } from "@/core/lib/qedu-indicators";

function formatPercent(value: number) {
  const signal = value >= 0 ? "+" : "";
  return `${signal}${value.toFixed(1).replace(".", ",")}%`;
}

function calcPercentDelta(base: number, current: number) {
  if (!base) {
    return null;
  }

  return ((current - base) / base) * 100;
}

function calcAbsoluteDelta(base: number, current: number) {
  return current - base;
}


function getTempoIntegralTotal(record: InepCensoMunicipalRecord | null | undefined) {
  if (!record) {
    return 0;
  }

  // Prefer municipal data for FUNDEB scope
  if (record.tempoIntegralBasicaMunicipal !== null && record.tempoIntegralBasicaMunicipal !== undefined) {
    return record.tempoIntegralBasicaMunicipal;
  }

  if (record.tempoIntegralBasicaPublica !== null && record.tempoIntegralBasicaPublica !== undefined) {
    return record.tempoIntegralBasicaPublica;
  }

  return (
    (record.tempoIntegralEducacaoInfantilMunicipal ?? record.tempoIntegralEducacaoInfantilPublica ?? 0) +
    (record.tempoIntegralEnsinoFundamentalMunicipal ?? record.tempoIntegralEnsinoFundamentalPublica ?? 0) +
    (record.tempoIntegralEnsinoMedioMunicipal ?? 0) +
    (record.tempoIntegralEjaMunicipal ?? record.tempoIntegralEjaPublica ?? 0) +
    (record.tempoIntegralEducacaoEspecialMunicipal ?? record.tempoIntegralEducacaoEspecialPublica ?? 0)
  );
}

function pickCensoComparisonYears(codigoIBGE: string, exercicio: number) {
  const history = getInepCensoMunicipalHistory(codigoIBGE).sort((a, b) => a.anoReferencia - b.anoReferencia);
  const candidates = history.filter((item) => item.anoReferencia <= exercicio);

  if (candidates.length >= 2) {
    return candidates.slice(-2);
  }

  return history.slice(-2);
}

function buildMatriculasComparativas(
  primeiro: InepCensoMunicipalRecord | null,
  segundo: InepCensoMunicipalRecord | null,
) {
  if (!primeiro && !segundo) {
    return [];
  }

  return [
    {
      etapa: "Creche municipal",
      valor_ano_1: primeiro?.crecheMunicipal ?? null,
      valor_ano_2: segundo?.crecheMunicipal ?? null,
    },
    {
      etapa: "Pre-escola municipal",
      valor_ano_1: primeiro?.preEscolaMunicipal ?? null,
      valor_ano_2: segundo?.preEscolaMunicipal ?? null,
    },
    {
      etapa: "Educacao infantil municipal",
      valor_ano_1: primeiro?.educacaoInfantilMunicipal ?? null,
      valor_ano_2: segundo?.educacaoInfantilMunicipal ?? null,
    },
    {
      etapa: "Matriculas municipais",
      valor_ano_1: primeiro?.matriculasMunicipaisTotal ?? null,
      valor_ano_2: segundo?.matriculasMunicipaisTotal ?? null,
    },
    {
      etapa: "Matriculas publicas",
      valor_ano_1: primeiro?.matriculasPublicasTotal ?? primeiro?.matriculasBasicaTotal ?? null,
      valor_ano_2: segundo?.matriculasPublicasTotal ?? segundo?.matriculasBasicaTotal ?? null,
    },
    {
      etapa: "Escolas municipais",
      valor_ano_1: primeiro?.escolasMunicipaisTotal ?? null,
      valor_ano_2: segundo?.escolasMunicipaisTotal ?? null,
    },
    {
      etapa: "Docentes municipais",
      valor_ano_1: primeiro?.docentesMunicipaisTotal ?? null,
      valor_ano_2: segundo?.docentesMunicipaisTotal ?? null,
    },
    {
      etapa: "TOTAL",
      valor_ano_1: primeiro?.matriculasPublicasTotal ?? primeiro?.matriculasBasicaTotal ?? null,
      valor_ano_2: segundo?.matriculasPublicasTotal ?? segundo?.matriculasBasicaTotal ?? null,
    },
  ];
}

function buildHistoricoCenso(history: InepCensoMunicipalRecord[]) {
  return history.map((item) => ({
    ano: item.anoReferencia,
    matriculasPublicas: item.matriculasPublicasTotal ?? item.matriculasBasicaTotal,
    matriculasMunicipais: item.matriculasMunicipaisTotal,
    eja: item.ejaMunicipal ?? item.ejaPublica ?? item.ejaTotal ?? 0,
    tempoIntegral: getTempoIntegralTotal(item),
    educacaoEspecial: item.educacaoEspecialMunicipal ?? item.educacaoEspecialPublica ?? item.educacaoEspecialTotal ?? 0,
  }));
}

/**
 * O que o fundo paga por matrícula-equivalente neste município: o valor
 * aluno/ano da UF e, para quem está habilitado, a posição no VAAT.
 */
async function mecanismoDoFundo(codigoIBGE: string, uf: string, exercicio: number): Promise<MecanismoDoFundo | null> {
  const valorPorEquivalente = getValorAlunoAno(uf)?.fundamentalParcialAnosIniciais ?? 0;
  if (!(valorPorEquivalente > 0)) return null;
  const [vaat, ponderacao] = [await getFundebVaatContext(codigoIBGE, exercicio).catch(() => null), getPonderacaoMunicipal(codigoIBGE)];
  return {
    valorPorEquivalente,
    fundoExclusivo: fundoDeBeneficiarioUnico(uf),
    vaat:
      vaat && vaat.vaatMinimo && vaat.vaatAnterior > 0 && (ponderacao?.ponderadaVaat ?? 0) > 0
        ? {
            proprio: vaat.vaatAnterior,
            minimo: vaat.vaatMinimo,
            equivalentes: ponderacao?.ponderadaVaat ?? 0,
            habilitado: !vaatInabilitado(vaat.habilitacao),
          }
        : null,
  };
}

function buildCenarioEstruturacao(
  relatorio: RelatorioFundeb,
  censoAtual: InepCensoMunicipalRecord | null | undefined,
  mecanismo: MecanismoDoFundo | null,
) {
  const totalPublico =
    censoAtual?.matriculasPublicasTotal ??
    relatorio.censoEscolar?.totalMatriculas ??
    0;
  const matriculasMunicipais =
    censoAtual?.matriculasMunicipaisTotal ??
    relatorio.perfilComercial?.matriculasMunicipais ??
    0;
  const ejaAtual =
    censoAtual?.ejaMunicipal ??
    censoAtual?.ejaPublica ??
    censoAtual?.ejaTotal ??
    relatorio.censoEscolar?.matriculasEtapa.eja ??
    0;
  const integralAtual =
    getTempoIntegralTotal(censoAtual) ||
    relatorio.censoEscolar?.tempoIntegral.total ||
    0;
  const especialAtual =
    censoAtual?.educacaoEspecialMunicipal ??
    censoAtual?.educacaoEspecialPublica ??
    censoAtual?.educacaoEspecialTotal ??
    relatorio.censoEscolar?.matriculasEtapa.educacaoEspecial ??
    0;

  // As metas saem de `fundeb-cenario-metas.ts`: o que as redes municipais do
  // país fizeram de um Censo para o outro, por porte. Ver o cabeçalho de lá.
  const metas = calcularMetasCenario({
    matriculasMunicipais,
    eja: ejaAtual,
    integral: integralAtual,
    educacaoEspecial: especialAtual,
  });

  const baseFinanceiraPorMatricula =
    matriculasMunicipais > 0
      ? relatorio.receitas.totalReceitas / matriculasMunicipais
      : totalPublico > 0
        ? relatorio.receitas.totalReceitas / totalPublico
        : 0;

  // Cada matrícula a mais vale o que o fundo paga por ela — o valor aluno/ano
  // da UF, ou o VAAT-MIN inteiro em quem a União completa. Sem o valor da UF
  // não há conta, e o cenário sai só em matrículas.
  const valor = (horizonte: Horizonte) =>
    mecanismo ? valorDosEquivalentes(equivalentesDoCenario(metas, horizonte), mecanismo) : null;
  const padrao = valor("padrao");
  const acelerado = valor("acelerado");
  const tresAnos = valor("tresAnos");
  const aceleradoTresAnos = valor("aceleradoTresAnos");
  const paraEntrarNoVaat = mecanismo ? equivalentesParaEntrarNoVaat(mecanismo) : null;

  // Quando a matrícula vira receita depende do mês da emissão: o Censo fotografa
  // a rede na última quarta-feira de maio. Emitido depois disso, o primeiro ciclo
  // é o Censo do ano seguinte, com só a parte do ano que sobra até ele.
  const calendario = janelaDoCenso(new Date());
  const fracao = calendario.fracaoDoPrimeiroCiclo;
  const padraoPrimeiroCiclo =
    mecanismo && fracao > 0 ? valorDosEquivalentes(equivalentesDoCenario(metas, "padrao") * fracao, mecanismo) : null;

  // O Padrão Global: o ritmo de matrícula que os municípios atendidos alcançaram,
  // aplicado a esta rede — primeiro ciclo proporcional ao tempo, depois anos cheios.
  const casosGlobal = padraoGlobal();
  const global =
    casosGlobal && mecanismo && matriculasMunicipais > 0
      ? (() => {
          // O ano do contrato vai no melhor ano real de um caso; os dois
          // seguintes, no ritmo mediano dos casos.
          const porCiclo = casosGlobal.porAno * matriculasMunicipais;
          const ciclo1 = casosGlobal.altaPerformance * matriculasMunicipais * fracao;
          const tresCiclos = ciclo1 + porCiclo * 2;
          const v1 = valorDosEquivalentes(ciclo1, mecanismo);
          const v3 = valorDosEquivalentes(tresCiclos, mecanismo);
          return {
            porAno: casosGlobal.porAno,
            altaPerformance: casosGlobal.altaPerformance,
            casoAltaPerformance: casosGlobal.casoAltaPerformance,
            melhorAno: casosGlobal.melhorAno,
            acumulado: casosGlobal.acumulado,
            casos: casosGlobal.casos.map((c) => ({ nome: c.nome, uf: c.uf, ganhoAcumulado: c.ganhoAcumulado, melhorAno: c.melhorAno, transicoes: c.transicoes })),
            ciclo1: { equivalentes: ciclo1, valor: v1.valor, via: v1.via, exercicio: calendario.receitaDaMatricula },
            tresCiclos: { equivalentes: tresCiclos, valor: v3.valor, via: v3.via, exercicio: calendario.receitaDaMatricula + 2 },
          };
        })()
      : null;

  const moeda = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const textoMecanismo = !padrao || !mecanismo
    ? "valor aluno/ano da UF não disponível nesta emissão"
    : mecanismo.fundoExclusivo && padrao.via === "fundo"
      ? "o fundo do Distrito Federal tem um beneficiário só: matrícula a mais reduz o valor por aluno, não aumenta a receita"
    : padrao.via === "vaat"
      ? `cada matrícula-equivalente a mais vale o VAAT-MIN (R$ ${moeda(mecanismo.vaat?.minimo ?? 0)}): a União completa a rede até ele`
      : padrao.via === "entra"
        ? `com mais matrícula ponderada a rede cruza o VAAT-MIN e passa a receber complementação — em média R$ ${moeda(padrao.porEquivalente)} por matrícula-equivalente`
        : `cada matrícula-equivalente a mais vale R$ ${moeda(mecanismo.valorPorEquivalente)} no fundo de ${relatorio.identificacao.uf}`;

  const porFrente = <
    K extends
      | "meta" | "metaAcelerada" | "metaTresAnos" | "metaAceleradaTresAnos"
      | "ganho" | "ganhoAcelerado" | "ganhoTresAnos" | "ganhoAceleradoTresAnos",
  >(campo: K) => ({
    eja: metas.eja[campo],
    integral: metas.integral[campo],
    educacaoEspecial: metas.educacaoEspecial[campo],
  });

  return {
    anoAlvo: relatorio.identificacao.exercicio + 1,
    baseAtual: {
      eja: metas.eja.base,
      integral: metas.integral.base,
      educacaoEspecial: metas.educacaoEspecial.base,
    },
    /** Um ano no ritmo que uma em cada quatro redes do país alcançou. */
    metas: porFrente("meta"),
    /** Um ano no ritmo que uma em cada dez alcançou. */
    metasAceleradas: porFrente("metaAcelerada"),
    /** Três anos seguidos no ritmo padrão. */
    metasTresAnos: porFrente("metaTresAnos"),
    /** Três anos seguidos no ritmo acelerado — o cenário otimista. */
    metasAceleradasTresAnos: porFrente("metaAceleradaTresAnos"),
    ganhosMatriculas: { ...porFrente("ganho"), total: matriculasDoCenario(metas, "padrao") },
    ganhosAcelerados: { ...porFrente("ganhoAcelerado"), total: matriculasDoCenario(metas, "acelerado") },
    ganhosTresAnos: { ...porFrente("ganhoTresAnos"), total: matriculasDoCenario(metas, "tresAnos") },
    ganhosAceleradosTresAnos: {
      ...porFrente("ganhoAceleradoTresAnos"),
      total: matriculasDoCenario(metas, "aceleradoTresAnos"),
    },
    /** Em que ponto do ano do Censo a emissão cai, e o que ainda dá tempo de fazer. */
    calendario,
    /** O ritmo dos municípios atendidos, aplicado a esta rede. */
    padraoGlobal: global,
    /** A regra que gerou cada meta — impressa ao lado dela no relatório. */
    criterios: {
      eja: metas.eja.criterio,
      integral: metas.integral.criterio,
      educacaoEspecial: metas.educacaoEspecial.criterio,
    },
    impactoFinanceiroIndicativo: {
      // `minimo`/`maximo` continuam existindo para os geradores em Python: a
      // faixa agora é padrão–acelerado, não ±20% em torno de um ponto.
      minimo: padrao?.valor ?? 0,
      maximo: acelerado?.valor ?? 0,
      padrao: padrao?.valor ?? 0,
      acelerado: acelerado?.valor ?? 0,
      tresAnos: tresAnos?.valor ?? 0,
      aceleradoTresAnos: aceleradoTresAnos?.valor ?? 0,
      porEquivalente: padrao?.porEquivalente ?? 0,
      via: padrao?.via ?? null,
      /** Por onde a receita entra em cada horizonte — `entra` é a rede cruzando o VAAT-MIN. */
      viaAcelerado: acelerado?.via ?? null,
      viaAceleradoTresAnos: aceleradoTresAnos?.via ?? null,
      /** Matrículas-equivalentes que faltam para a rede entrar na faixa do VAAT. */
      equivalentesParaEntrarNoVaat: paraEntrarNoVaat,
      /** Ritmo padrão no primeiro ciclo, proporcional aos meses até o Censo. */
      padraoPrimeiroCiclo: padraoPrimeiroCiclo?.valor ?? 0,
      equivalentesAceleradoTresAnos: equivalentesDoCenario(metas, "aceleradoTresAnos"),
      mecanismo: textoMecanismo,
      basePorMatricula: baseFinanceiraPorMatricula,
    },
    leituraExecutiva:
      `Com agenda dirigida de EJA, tempo integral e educação especial, ${relatorio.identificacao.municipioNome} pode reverter a estagnação recente da base e entrar em ${relatorio.identificacao.exercicio + 1} com uma rede mais favorável para financiamento e leitura técnica do FUNDEB.`,
    frentes: [
      "busca ativa e reorganização da oferta de EJA com apoio territorial",
      "expansão de jornada ampliada e oficinas em escolas com capacidade de absorção",
      "qualificação cadastral e pedagógica para fortalecer educação especial e permanência",
      "consultoria Global Sync para monitorar Censo, sistemas FNDE e consistência da base",
    ],
  };
}

function buildQeduSnapshot(
  qeduIndicators: Awaited<ReturnType<typeof getQeduMunicipalIndicators>>,
  censoAnoBase2: InepCensoMunicipalRecord | null | undefined,
) {
  if (qeduIndicators) {
    return [
      {
        indicador: `IDEB anos iniciais (${qeduIndicators.anoReferencia})`,
        valor: qeduIndicators.anosIniciais?.idebObservado ?? null,
      },
      {
        indicador: `IDEB anos finais (${qeduIndicators.anoReferencia})`,
        valor: qeduIndicators.anosFinais?.idebObservado ?? null,
      },
      {
        indicador: `Aprovação anos iniciais (${qeduIndicators.anoReferencia})`,
        valor: qeduIndicators.anosIniciais?.taxaAprovacao ?? null,
      },
      {
        indicador: `Aprovação anos finais (${qeduIndicators.anoReferencia})`,
        valor: qeduIndicators.anosFinais?.taxaAprovacao ?? null,
      },
      {
        indicador: `Nota português anos iniciais (${qeduIndicators.anoReferencia})`,
        valor: qeduIndicators.anosIniciais?.notaPortugues ?? null,
      },
      {
        indicador: `Nota matemática anos iniciais (${qeduIndicators.anoReferencia})`,
        valor: qeduIndicators.anosIniciais?.notaMatematica ?? null,
      },
      {
        indicador: `Nota português anos finais (${qeduIndicators.anoReferencia})`,
        valor: qeduIndicators.anosFinais?.notaPortugues ?? null,
      },
      {
        indicador: `Nota matemática anos finais (${qeduIndicators.anoReferencia})`,
        valor: qeduIndicators.anosFinais?.notaMatematica ?? null,
      },
      {
        indicador: `Distorção anos iniciais (${qeduIndicators.anoReferencia})`,
        valor: qeduIndicators.distorcaoIdadeSerie?.anosIniciais ?? null,
      },
      {
        indicador: `Distorção anos finais (${qeduIndicators.anoReferencia})`,
        valor: qeduIndicators.distorcaoIdadeSerie?.anosFinais ?? null,
      },
    ].filter((item) => item.valor !== null);
  }

  const anoCensoBase2 = censoAnoBase2?.anoReferencia ?? null;

  return [
    {
      indicador: `Escolas publicas${anoCensoBase2 ? ` (${anoCensoBase2})` : ""}`,
      valor: censoAnoBase2?.escolasPublicasTotal ?? censoAnoBase2?.escolasTotal ?? null,
    },
    {
      indicador: `Docentes publicos${anoCensoBase2 ? ` (${anoCensoBase2})` : ""}`,
      valor: censoAnoBase2?.docentesPublicosTotal ?? censoAnoBase2?.docentesTotal ?? null,
    },
    {
      indicador: `Matriculas publicas${anoCensoBase2 ? ` (${anoCensoBase2})` : ""}`,
      valor: censoAnoBase2?.matriculasPublicasTotal ?? censoAnoBase2?.matriculasBasicaTotal ?? null,
    },
    {
      indicador: `Educacao infantil municipal${anoCensoBase2 ? ` (${anoCensoBase2})` : ""}`,
      valor: censoAnoBase2?.educacaoInfantilMunicipal ?? null,
    },
    {
      indicador: `Creche municipal${anoCensoBase2 ? ` (${anoCensoBase2})` : ""}`,
      valor: censoAnoBase2?.crecheMunicipal ?? null,
    },
    {
      indicador: `Pre-escola municipal${anoCensoBase2 ? ` (${anoCensoBase2})` : ""}`,
      valor: censoAnoBase2?.preEscolaMunicipal ?? null,
    },
  ].filter((item) => item.valor !== null);
}

export async function buildFundebComparativeSnapshot(relatorio: RelatorioFundeb) {
  const codigoIBGE = relatorio.identificacao.codigoIBGE;
  const exercicio = relatorio.identificacao.exercicio;
  const isPlaceholderText = (value: string | null | undefined) => {
    const normalized = (value ?? "").trim().toLowerCase();
    if (!normalized) return true;
    return (
      normalized === "undefined" ||
      normalized === "null" ||
      normalized === "nan" ||
      normalized === "-" ||
      normalized === "uf" ||
      normalized === "undefined/uf" ||
      normalized === "undefined - uf" ||
      normalized === "null/uf" ||
      normalized === "null - uf" ||
      (normalized.includes("undefined") && normalized.includes("uf")) ||
      (normalized.includes("null") && normalized.includes("uf"))
    );
  };
  const cleanDisplayText = (value: string | null | undefined, fallback = "") => {
    if (isPlaceholderText(value)) return fallback;
    return (value ?? "").trim();
  };
  const municipioNome = cleanDisplayText(relatorio.identificacao.municipioNome);
  const municipioCompleto = cleanDisplayText(relatorio.identificacao.municipio);
  const uf = cleanDisplayText(relatorio.identificacao.uf, "UF");
  const municipioLabel = municipioNome || municipioCompleto || "Município";
  const idebRecord = getIdebMunicipalRecord(codigoIBGE);
  const censoHistory = getInepCensoMunicipalHistory(codigoIBGE).sort((a, b) => a.anoReferencia - b.anoReferencia);
  const [receitasHistoricas, qeduIndicators] = await Promise.all([
    getFundebReceitasHistoricas(codigoIBGE, exercicio, {
      anosRetroativos: 4,
      atualOverride: {
        codigoIBGE,
        municipio: municipioLabel,
        uf,
        ...relatorio.receitas,
        fonte: relatorio.identificacao.fonte,
      },
    }),
    getQeduMunicipalIndicators(codigoIBGE).catch(() => null),
  ]);
  const receitaAnoBase1 = receitasHistoricas.at(-2) ?? null;
  const receitaAnoBase2 = receitasHistoricas.at(-1) ?? null;
  const [censoAnoBase1, censoAnoBase2] = pickCensoComparisonYears(codigoIBGE, exercicio);
  const matriculasComparativas = buildMatriculasComparativas(censoAnoBase1 ?? null, censoAnoBase2 ?? null);
  const historicoCenso = buildHistoricoCenso(censoHistory);
  const cenarioEstruturacao = buildCenarioEstruturacao(
    relatorio,
    censoAnoBase2,
    await mecanismoDoFundo(codigoIBGE, uf, relatorio.identificacao.exercicio),
  );
  const deltaTotalPercent =
    receitaAnoBase1 && receitaAnoBase2
      ? calcPercentDelta(receitaAnoBase1.totalReceitas, receitaAnoBase2.totalReceitas)
      : null;
  const deltaTotalAbsolute =
    receitaAnoBase1 && receitaAnoBase2
      ? calcAbsoluteDelta(receitaAnoBase1.totalReceitas, receitaAnoBase2.totalReceitas)
      : null;

  const receitasComparativas =
    receitaAnoBase1 && receitaAnoBase2
      ? [
          {
            componente: "Contribuição de estados e municípios",
            valor_ano_1: receitaAnoBase1.receitaContribuicaoMunicipal,
            valor_ano_2: receitaAnoBase2.receitaContribuicaoMunicipal,
          },
          {
            componente: "Complementacao VAAF",
            valor_ano_1: receitaAnoBase1.complementacaoVAAF,
            valor_ano_2: receitaAnoBase2.complementacaoVAAF,
          },
          {
            componente: "Complementacao VAAT",
            valor_ano_1: receitaAnoBase1.complementacaoVAAT,
            valor_ano_2: receitaAnoBase2.complementacaoVAAT,
          },
          {
            componente: "Complementacao VAAR",
            valor_ano_1: receitaAnoBase1.complementacaoVAAR,
            valor_ano_2: receitaAnoBase2.complementacaoVAAR,
          },
          {
            componente: "Complementacao da Uniao Total",
            valor_ano_1:
              receitaAnoBase1.complementacaoVAAF +
              receitaAnoBase1.complementacaoVAAT +
              receitaAnoBase1.complementacaoVAAR,
            valor_ano_2:
              receitaAnoBase2.complementacaoVAAF +
              receitaAnoBase2.complementacaoVAAT +
              receitaAnoBase2.complementacaoVAAR,
          },
          {
            componente: "TOTAL",
            valor_ano_1: receitaAnoBase1.totalReceitas,
            valor_ano_2: receitaAnoBase2.totalReceitas,
          },
        ]
      : [];

  const anoCensoBase1 = censoAnoBase1?.anoReferencia ?? null;
  const anoCensoBase2 = censoAnoBase2?.anoReferencia ?? null;
  const qeduSnapshot = buildQeduSnapshot(qeduIndicators, censoAnoBase2);

  const textoSintese =
    receitaAnoBase1 && receitaAnoBase2
      ? `A comparação entre ${receitaAnoBase1.ano} e ${receitaAnoBase2.ano} mostra a evolução oficial da receita total do Fundeb para ${municipioNome || municipioLabel}. A receita passou de ${receitaAnoBase1.totalReceitas.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })} para ${receitaAnoBase2.totalReceitas.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })}, com variação de ${deltaTotalPercent !== null ? formatPercent(deltaTotalPercent) : "-"}.`
      : `O comparativo financeiro ainda depende de séries oficiais completas para ${municipioNome || municipioLabel}, mas o Sync já consolidou a base disponível para análise do exercício ${exercicio}.`;

  const textoQedu =
    qeduIndicators
      ? `A camada educacional usa divulgação oficial do INEP ${qeduIndicators.anoReferencia}, em recorte ${qeduIndicators.recorteRede.toLowerCase()}, com IDEB observado, proficiência de português e matemática, taxa de aprovação e distorção idade-série. ${idebRecord ? `O IDEB público consolidado mais recente do município segue referenciado em ${idebRecord.anoReferencia}.` : ""}`
      : anoCensoBase1 && anoCensoBase2
      ? `Na malha educacional disponível, o Sync está comparando ${anoCensoBase1} e ${anoCensoBase2} com base no Censo Escolar consolidado. Esse recorte substitui o QEdu quando o dado de proficiência ainda não foi coletado diretamente, preservando a leitura da estrutura da rede municipal.${idebRecord ? ` Como referência adicional, o IDEB público mais recente do município é ${idebRecord.anoReferencia}.` : ""}`
      : "O Censo Escolar consolidado está sendo usado como base substituta da camada QEdu enquanto a coleta direta de proficiência não é integrada ao Sync.";

  const textoMovimentos =
    receitaAnoBase1 && receitaAnoBase2 && deltaTotalAbsolute !== null
      ? `O principal movimento financeiro observado foi uma variação absoluta de ${deltaTotalAbsolute.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })} entre ${receitaAnoBase1.ano} e ${receitaAnoBase2.ano}, puxada pela composição das complementações federais e pela linha de contribuição do fundo estadual. No entanto, a leitura do Censo mostra que a base de matrículas públicas não evoluiu na mesma intensidade, abrindo espaço para uma agenda corretiva e expansiva com foco em EJA, integral e educação especial.`
      : "O principal movimento técnico desta rodada é a consolidação da série histórica oficial do Fundeb dentro do próprio Sync.";

    const textoComoEntra =
    `A Global Sync entra na leitura comparativa validando as bases oficiais, cruzando Censo, FNDE e indicadores territoriais para transformar histórico fraco em agenda de virada. No caso atual, a prioridade passa por oficinas, reorganização de jornada, busca ativa de EJA, saneamento cadastral e monitoramento técnico para que ${municipioLabel} entre em ${cenarioEstruturacao.anoAlvo} com uma base mais forte e financeiramente melhor posicionada.`;

    const textoConclusao =
    receitaAnoBase1 && receitaAnoBase2 && deltaTotalAbsolute !== null
      ? `No cenário comparado, ${municipioLabel} apresenta variação oficial de ${Math.abs(deltaTotalAbsolute).toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })} entre ${receitaAnoBase1.ano} e ${receitaAnoBase2.ano}. A leitura comparativa agora não para no retrovisor: ela projeta uma agenda ${cenarioEstruturacao.anoAlvo} com meta de ${cenarioEstruturacao.metas.eja.toLocaleString("pt-BR")} matrículas em EJA e ${cenarioEstruturacao.metas.integral.toLocaleString("pt-BR")} matrículas em tempo integral. Com a Global Sync, a comparativa passa a defender melhora de base, ganho de indicador e faixa indicativa de ${cenarioEstruturacao.impactoFinanceiroIndicativo.minimo.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })} a ${cenarioEstruturacao.impactoFinanceiroIndicativo.maximo.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
        })} se a reestruturação for bem executada.` 
      : `O comparativo de ${municipioLabel} já está preparado para receber as próximas séries oficiais, com agenda projetada de reestruturação da rede para o próximo exercício.`;

  return {
    receitasHistoricas,
    historicoRepasses: receitasHistoricas.map((item) => ({
      ano: item.ano,
      fonte: item.fonte,
      receita_total_prevista: item.totalReceitas,
      contribuicao_estados_municipios: item.receitaContribuicaoMunicipal,
      complementacao_vaaf: item.complementacaoVAAF,
      complementacao_vaat: item.complementacaoVAAT,
      complementacao_vaar: item.complementacaoVAAR,
    })),
    comparativaPdfInput: {
      ...relatorio,
      ano_base_1: receitaAnoBase1?.ano ?? exercicio - 1,
      ano_base_2: receitaAnoBase2?.ano ?? exercicio,
      receitasComparativas,
      matriculasComparativas,
      historicoCenso,
      cenarioEstruturacao,
      qeduSnapshot,
      texto_sintese: textoSintese,
      texto_qedu: textoQedu,
      texto_movimentos_relevantes: textoMovimentos,
      texto_como_consultoria_entra: textoComoEntra,
      texto_conclusao: textoConclusao,
    },
  };
}

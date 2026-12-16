import { ehDistritoFederal } from "./distrito-federal";
import { adaptarAoDistritoFederal } from "./relatorio-distrito-federal";
import type { IDEBDado, RelatorioFundeb } from "@/modules/levantamento-fundeb/types";
import { vaatInabilitado } from "@/core/lib/fundeb-fnde";
import { DESCRICAO_CONDICIONALIDADE, type Condicionalidade } from "@/core/lib/fundeb-vaar";
import { CENSO_2026, situacaoCalendario } from "@/core/lib/calendario-educacional";
import type { InteligenciaRelatorio } from "@/core/lib/relatorio-inteligencia";
import type { QualidadeRelatorio } from "@/core/lib/relatorio-snapshot";
import { evolucaoDoFundo, evolucaoEm, type EvolucaoDoFundo } from "@/core/lib/fundeb-evolucao-do-fundo";

/**
 * Template do Levantamento FUNDEB — "novo modelo".
 *
 * Porte fiel de `LEVANTAMENTO_FUNDEB_NOVO_MODELO.html` (raiz do repositório),
 * que substitui o gerador ReportLab (`gerador.py`, o primeiro modelo do
 * produto). O CSS de impressão é o mesmo do arquivo de referência — ele já está
 * calibrado para Letter sem margem, e reescrevê-lo só reintroduziria bugs de
 * paginação já resolvidos.
 *
 * O relatório tem 10 páginas fixas; `section.page` é o contrato que o renderer
 * confere antes de devolver o PDF.
 */

export const LEVANTAMENTO_TOTAL_PAGINAS = 17;

/** Payload do `buildGoviaMunicipioCompleto`, na parte que este template lê. */
export interface LevantamentoPayload {
  demografia?: {
    populacao?: number | null;
    populacao_ano_referencia?: string | null;
  } | null;
  educacao?: Record<string, unknown> | null;
  fiscal?: {
    situacao_lrf?: string | null;
    /**
     * Receita **realizada** do RREO — execução acumulada até o bimestre da
     * entrega, não o exercício fechado. Não confundir com RCL: o denominador
     * dos limites da LRF é `siconfi.rcl_ajustada`.
     */
    receita_total?: number | null;
    despesa_pessoal?: number | null;
    pib_per_capita?: number | null;
    historico_repasses?: Array<Record<string, unknown>> | null;
    /**
     * Bloco fiscal oficial do SICONFI. É a fonte de verdade dos limites da
     * LRF: o percentual e os limites vêm calculados na própria entrega RGF e
     * não devem ser recalculados aqui.
     */
    siconfi?: {
      ano_referencia?: number | null;
      rcl?: number | null;
      rcl_ajustada?: number | null;
      despesa_pessoal_total?: number | null;
      percentual_despesa_pessoal?: number | null;
      limite_maximo_pessoal?: number | null;
      limite_prudencial_pessoal?: number | null;
      limite_alerta_pessoal?: number | null;
      espaco_fiscal_pessoal?: number | null;
      receita_total_realizada?: number | null;
    } | null;
  } | null;
  fontes_utilizadas?: unknown[] | null;
  /**
   * Blocos já derivados pelo backend. O template **consome** estes valores em
   * vez de recalcular: duplicar a regra aqui foi o que produziu um cenário de
   * estruturação 3,4× maior que o do motor e um recurso por aluno 14% menor.
   */
  relatorio_dirigido_base?: {
    equidade?: {
      anoCenso?: number;
      municipal?: {
        total?: number;
        branca?: number;
        preta?: number;
        parda?: number;
        amarela?: number;
        indigena?: number;
        naoDeclarada?: number;
      } | null;
      escolas?: {
        municipaisTotal?: number;
        municipaisRurais?: number;
        municipaisTerraIndigena?: number;
        municipaisQuilombolas?: number;
        municipaisAssentamento?: number;
        municipaisEducacaoIndigena?: number;
      } | null;
      negraMunicipal?: number;
      naoDeclaradaPct?: number | null;
      cadastroFragil?: boolean;
    } | null;
    /**
     * Situação no VAAR — ver `core/lib/fundeb-vaar.ts`. É a única parcela do
     * FUNDEB que se perde inteira por descumprimento, e a única que o gestor
     * reverte por ato próprio.
     */
    vaar?: {
      exercicio?: number;
      habilitado?: boolean;
      beneficiario?: boolean;
      complementacao?: number;
      coeficiente?: number | null;
      condicionalidades?: Record<string, boolean | null>;
      reprovadas?: string[];
      evoluiuAtendimento?: boolean | null;
      evoluiuAprendizagem?: boolean | null;
      pendencia?: string | null;
      condIVEstadual?: boolean;
      habilitadoSemRepasse?: boolean;
      referencia?: {
        medianaNacional?: number;
        medianaUf?: number | null;
        ufBeneficiadas?: number;
        ufAvaliadas?: number;
      } | null;
      /** Habilitação do exercício seguinte, quando o FNDE já publicou. */
      seguinte?: {
        exercicio?: number;
        fonte?: string;
        habilitado?: boolean;
        reprovadas?: string[];
        semEvolucao?: boolean;
      } | null;
    } | null;
    /**
     * Matrícula ponderada — ver `core/lib/fundeb-ponderacao.ts`. É o
     * denominador real da receita: o fundo paga Σ(matrícula × fator), não
     * matrícula.
     */
    ponderacao?: {
      exercicio?: number;
      matriculas?: number;
      ponderadaVaaf?: number;
      ponderadaVaat?: number;
      fatorMedio?: number | null;
      segmentos?: Array<{
        nome?: string;
        matriculas?: number;
        fatorVaaf?: number | null;
        equivalentes?: number;
        participacao?: number;
      }>;
      oportunidades?: Array<{
        chave?: string;
        titulo?: string;
        matriculas?: number;
        ganhoEquivalentes?: number;
        indicador?: number;
        mediana?: number;
        matriculasAteMediana?: number;
        ganhoEquivalentesMediana?: number;
        detalhe?: string;
      }>;
    } | null;
    /**
     * Ganho **apurado** em reais — ver `core/lib/fundeb-ganho-apurado.ts`.
     * Substitui o antigo KPI "Já evidenciado", que na verdade era
     * `VAAF × 1,40 + VAAT × 1,30 + VAAR × 1,25` e não saía de base nenhuma.
     */
    ganho?: {
      valorPorEquivalente?: number;
      total?: number;
      percentualSobreReceita?: number | null;
      componentes?: Array<{
        chave?: string;
        titulo?: string;
        valor?: number;
        certeza?: "apurado" | "referencia";
        origem?: string;
        conferir?: string;
      }>;
      referencias?: Array<{
        chave?: string;
        titulo?: string;
        valor?: number;
        certeza?: "apurado" | "referencia";
        origem?: string;
        conferir?: string;
      }>;
    } | null;
    /**
     * Vinculações da educação apuradas pelo SIOPE — ver
     * `core/lib/siope-indicadores.ts`. Não bloqueiam o FUNDEB, mas entram no
     * CAUC e viciam a prestação de contas.
     */
    conformidade?: {
      ano?: number;
      defasado?: boolean;
      indicadores?: Array<{
        cod?: string;
        chave?: string;
        rotulo?: string;
        valor?: number;
        unidade?: "percentual" | "reais";
        limite?: number | null;
        sentido?: "min" | "max" | null;
        base?: string | null;
        conforme?: boolean | null;
        folga?: number | null;
      }>;
      descumpridas?: Array<{ cod?: string; rotulo?: string; valor?: number; limite?: number | null }>;
    } | null;
    /**
     * Remuneração do magistério e adimplência ao piso — ver
     * `core/lib/remuneracao-docente.ts`.
     */
    remuneracao?: {
      ano?: number;
      piso?: number;
      jornadaReferencia?: number;
      magisterioDeclarado?: number;
      magisterio?: number;
      cobertura?: number;
      confiavel?: boolean;
      docentes?: number;
      efetivos?: number;
      temporarios?: number;
      medianaMagisterio?: number | null;
      medianaDocentes?: number | null;
      abaixoDoPiso?: number;
      abaixoDoPisoPct?: number;
      razaoMedianaPiso?: number | null;
      temporariosPct?: number | null;
    } | null;
    /** Estimativa do PNAE — ver `core/lib/fundeb-pnae.ts`. */
    pnae?: {
      exercicio?: number;
      diasLetivos?: number;
      matriculasConsideradas?: number;
      valorAnual?: number;
      faixas?: Array<{ rotulo?: string; perCapita?: number; matriculas?: number; valorAnual?: number }>;
    } | null;
    /**
     * Leitura prospectiva do VAAT: quanto falta para o VAAT próprio alcançar o
     * mínimo, e sobre qual exercício a conta foi feita.
     */
    vaat?: {
      exercicio?: number;
      proprio?: number;
      minimo?: number;
      complementacao?: number;
      distanciaPercentual?: number | null;
      folgaPercentual?: number | null;
      exercicioBaseReceita?: number;
      habilitacao?: string;
      pendencia?: string | null;
      ieiPercentual?: number | null;
    } | null;
    perfilIBGE?: {
      /** O IBGE devolve o ano como texto; não assuma número. */
      pibAnoReferencia?: string | number | null;
      populacaoUltimoCenso?: number | null;
      populacaoAnoReferencia?: string | null;
    } | null;
    /** Receita FUNDEB ÷ matrículas **municipais** — a base correta por aluno. */
    recursosPorAluno?: {
      valor?: number | null;
      receitaBase?: number | null;
      totalAlunosMunicipais?: number | null;
      anoReferencia?: number | null;
    } | null;
    cenarioEstruturacao?: {
      anoAlvo?: number | null;
      baseAtual?: Record<string, number> | null;
      metas?: Record<string, number> | null;
      /** Um ano no ritmo que uma em cada dez redes alcançou. */
      metasAceleradas?: Record<string, number> | null;
      /** Três anos seguidos no ritmo padrão. */
      metasTresAnos?: Record<string, number> | null;
      /** Três anos seguidos no ritmo acelerado — o cenário otimista. */
      metasAceleradasTresAnos?: Record<string, number> | null;
      ganhosMatriculas?: Record<string, number> | null;
      ganhosAcelerados?: Record<string, number> | null;
      ganhosTresAnos?: Record<string, number> | null;
      ganhosAceleradosTresAnos?: Record<string, number> | null;
      /** A regra que gerou cada meta (`fundeb-cenario-metas.ts`). */
      criterios?: Record<string, string> | null;
      /** Ponto do ano do Censo em que a emissão cai (`calendario-fundeb.ts`). */
      calendario?: {
        fase?: string;
        emitidoEm?: string;
        censoDaMatricula?: number;
        receitaDaMatricula?: number;
        dataDeReferencia?: string;
        mesesAteReferencia?: number;
        fracaoDoPrimeiroCiclo?: number;
        censoDaDeclaracao?: number;
        receitaDaDeclaracao?: number;
        fimDaRetificacao?: string;
        retificacaoEstimada?: boolean;
        titulo?: string;
        acoes?: string[];
      } | null;
      /** O ritmo dos municípios atendidos (`fundeb-padrao-global.ts`). */
      padraoGlobal?: {
        porAno?: number;
        melhorAno?: number;
        acumulado?: number;
        casos?: Array<{ nome: string; uf: string; ganhoAcumulado: number; melhorAno: number; transicoes: number }>;
      } | null;
      impactoFinanceiroIndicativo?: {
        minimo?: number | null;
        maximo?: number | null;
        padrao?: number | null;
        acelerado?: number | null;
        tresAnos?: number | null;
        aceleradoTresAnos?: number | null;
        porEquivalente?: number | null;
        via?: "vaat" | "fundo" | "entra" | null;
        viaAcelerado?: "vaat" | "fundo" | "entra" | null;
        viaAceleradoTresAnos?: "vaat" | "fundo" | "entra" | null;
        equivalentesParaEntrarNoVaat?: number | null;
        equivalentesAceleradoTresAnos?: number | null;
        padraoPrimeiroCiclo?: number | null;
        mecanismo?: string | null;
        basePorMatricula?: number | null;
      } | null;
      leituraExecutiva?: string | null;
      frentes?: string[] | null;
    } | null;
  } | null;
}

export interface LevantamentoTemplateInput {
  /**
   * Execução do RREO, indicadores do VAAR e triagem de escolas — a camada que
   * a coleta acrescenta ao levantamento. Opcional: sem ela as 17 páginas saem
   * iguais, só sem os blocos que dependem desses dados.
   */
  inteligencia?: InteligenciaRelatorio | null;
  /** Identidade da coleta (snapshot, versão da portaria). Vai só ao caderno técnico. */
  qualidade?: QualidadeRelatorio | null;
  relatorio: RelatorioFundeb;
  payload?: LevantamentoPayload | null;
  /** Logo em data-URI. Ausente → a marca sai só como texto. */
  logoDataUri?: string | null;
}

// ── Formatação ──────────────────────────────────────────────────────────────

const NBSP = "\u00a0";

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/**
 * Recorte municipal da rede — a base de qualquer conta de FUNDEB.
 *
 * `censoEscolar.total*` carrega a rede **pública** (municipal + estadual),
 * mantida para comparação com o QEdu. O fundo municipal remunera só a rede
 * municipal, então dividir a receita por matrícula pública subestima o
 * recurso por aluno. Em Canindé de São Francisco a diferença era de 14%:
 * R$ 11.107,99 impressos contra R$ 12.980,12 reais.
 *
 * `recursosPorAluno` já vem calculado pelo backend; recalcular aqui só
 * reintroduz a chance de usar o denominador errado.
 */
function redeMunicipal(i: LevantamentoTemplateInput) {
  const censo = i.relatorio.censoEscolar;
  const perfil = i.relatorio.perfilComercial;
  const derivado = i.payload?.relatorio_dirigido_base;

  const matriculas = num(perfil?.matriculasMunicipais) || num(censo?.totalMatriculasMunicipais);
  const escolas = num(perfil?.escolasMunicipais) || num(censo?.totalEscolasMunicipais);
  const docentes = num(censo?.totalDocentesMunicipais);

  return {
    matriculas,
    escolas,
    docentes,
    anoCenso: censo?.anoReferencia ?? null,
    recursoAluno:
      num(derivado?.recursosPorAluno?.valor) ||
      (matriculas > 0 ? i.relatorio.receitas.totalReceitas / matriculas : 0),
  };
}

/** `R$ 128.516.949,21` — usado em tabela, onde o centavo importa. */
function brl(value: unknown): string {
  return num(value).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** `R$ 128,52 mi` — usado em KPI, onde a ordem de grandeza é a mensagem. */
function brlCompact(value: unknown): string {
  const v = num(value);
  const abs = Math.abs(v);
  if (abs >= 1_000_000) {
    return `R$${NBSP}${(v / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${NBSP}mi`;
  }
  if (abs >= 1_000) {
    return `R$${NBSP}${(v / 1_000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}${NBSP}mil`;
  }
  return `R$${NBSP}${brl(v)}`;
}

function int(value: unknown): string {
  return num(value).toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

function pct(value: unknown, casas = 1): string {
  return `${num(value).toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas })}%`;
}

/** Participação de `parte` sobre `total`, protegida contra divisão por zero. */
function share(parte: unknown, total: unknown): number {
  const t = num(total);
  return t > 0 ? (num(parte) / t) * 100 : 0;
}

/** Largura de barra relativa ao maior valor da série. */
function barWidth(valor: unknown, maior: number): string {
  if (maior <= 0) return "0";
  return `${Math.max(0, Math.min(100, (num(valor) / maior) * 100)).toFixed(1)}%`;
}

/** Escapa texto vindo de base externa antes de entrar no HTML. */
function esc(value: unknown): string {
  const s = value == null ? "" : String(value);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const ORDEM_CONDICIONALIDADES: Condicionalidade[] = ["I", "II", "III", "IV", "V"];

/**
 * Situação no VAAR — a parcela do FUNDEB que se perde inteira.
 *
 * VAAF e VAAT saem por fórmula: todo município recebe algo. O VAAR é filtro
 * binário — reprovar em uma das cinco condicionalidades do art. 14, §1º da Lei
 * 14.113/2020 zera a parcela. Por isso este bloco não mostra só o valor: mostra
 * *qual* condicionalidade reprovou, porque é isso que o gestor pode agir.
 *
 * A referência por UF existe para dar ordem de grandeza a quem está fora. Não é
 * previsão: o rateio entre habilitados é proporcional à evolução dos
 * indicadores, então o município que se habilitar não recebe necessariamente a
 * mediana. O texto diz isso.
 */
function blocoVaar(i: LevantamentoTemplateInput): string {
  const v = i.payload?.relatorio_dirigido_base?.vaar;
  if (!v || (v.habilitado === undefined && v.beneficiario === undefined)) return "";

  const ref = v.referencia;
  const habilitado = v.habilitado === true;
  const complementacao = num(v.complementacao);
  const medianaUf = num(ref?.medianaUf);
  const reprovadas = (v.reprovadas ?? []) as Condicionalidade[];
  const seguinte = v.seguinte ?? null;
  const conquistado = vaarConquistado(v);

  const celula = (estado: boolean | null | undefined) =>
    `<td class="r"${estado === false ? ' style="color:var(--red)"' : ""}><b>${estado === true ? "✓" : estado === false ? "✕" : "—"}</b></td>`;
  // Com a lista do exercício seguinte publicada, as duas aferições lado a lado:
  // é ali que se vê o que a rede corrigiu, ou o que passou a reprovar.
  const linhas = ORDEM_CONDICIONALIDADES.map((n) => {
    const depois = seguinte ? (seguinte.habilitado || seguinte.semEvolucao ? true : !(seguinte.reprovadas ?? []).includes(n)) : null;
    return `<tr>
      ${celula(v.condicionalidades?.[n])}${seguinte ? celula(depois) : ""}
      <td><b>${n}.</b> ${esc(DESCRICAO_CONDICIONALIDADE[n])}</td>
    </tr>`;
  }).join("");
  const cabecalhoCond = seguinte
    ? `<tr><th class="r">${ou(v.exercicio, "")}</th><th class="r">${ou(seguinte.exercicio, "")}</th><th>Condicionalidade</th></tr>`
    : "";

  // Quem está fora precisa de um número para dimensionar o que perde; quem
  // está dentro precisa saber o que está em risco se cair.
  const chamada = conquistado && parcelaDoVaar(i)
    ? `<div class="kpi"><div class="kpi-v">${brlCompact(parcelaDoVaar(i)?.valor)}</div>
       <div class="kpi-l">VAAR estimado para ${conquistado.exercicio} &middot; habilitado</div></div>`
    : habilitado
    ? `<div class="kpi"><div class="kpi-v">${brlCompact(complementacao)}</div>
       <div class="kpi-l">recebidos de VAAR em ${ou(v.exercicio, "—")}</div></div>`
    : `<div class="kpi"><div class="kpi-v" style="color:var(--red)">R$${NBSP}0</div>
       <div class="kpi-l">não habilitado ao VAAR em ${ou(v.exercicio, "—")}</div></div>`;

  const diagnostico = (() => {
    if (conquistado) {
      return `${reprovadas.length ? `Em ${ou(v.exercicio, "—")} a rede reprovou ${reprovadas.length === 1 ? "na condicionalidade" : "nas condicionalidades"} <b>${reprovadas.join(", ")}</b> e ficou sem a parcela. ` : ""}
        Para ${conquistado.exercicio} <b>cumpriu as cinco e evoluiu nos indicadores</b>: está na lista de habilitados da
        ${esc(atoVaar(conquistado.fonte))}. O valor sai na portaria de estimativas, no fim de dezembro; a estimativa
        divide o rateio de ${ou(v.exercicio, "—")} entre a lista de ${conquistado.exercicio}, que é maior. Daqui em diante
        a prioridade é não perder a habilitação, aferida de novo a cada exercício.`;
    }
    if (vaarEmRisco(v)) {
      const r2 = (seguinte?.reprovadas ?? []) as string[];
      return `Recebeu <b>${brlCompact(complementacao)}</b> em ${ou(v.exercicio, "—")}, mas <b>ficou fora da lista de
        habilitados de ${ou(seguinte?.exercicio, "—")}</b>${r2.length ? `, reprovado ${r2.length === 1 ? "na condicionalidade" : "nas condicionalidades"} <b>${r2.join(", ")}</b>` : ", por não evoluir nos indicadores"}.
        O VAAR não se acumula: sem a habilitação, a parcela inteira deixa de entrar no exercício seguinte.`;
    }
    if (v.condIVEstadual && !seguinte) {
      return `<b>A reprovação não é do município.</b> A Condicionalidade IV é avaliada no estado, e a
        Resolução CIF nº 15/2025 (art. 3º, §2º) aplica aos municípios a habilitação do respectivo estado.
        Os ${int(ref?.ufAvaliadas)} municípios do estado ficaram sem VAAR em ${ou(v.exercicio, "—")} pelo
        mesmo motivo. <b>Nenhuma ação municipal reverte isso</b> &mdash; a agenda é de articulação junto
        ao governo estadual.`;
    }
    if (v.habilitadoSemRepasse) {
      return `O município <b>cumpriu as cinco condicionalidades</b>, mas não evoluiu em nenhum dos dois
        indicadores no período. O rateio entre habilitados é proporcional ao avanço, então habilitação sem
        evolução não gera repasse. A habilitação está preservada: basta evoluir para passar a receber.`;
    }
    if (!habilitado && reprovadas.length) {
      const nomes = reprovadas.map((n) => `<b>${n}</b>`).join(", ");
      return `Reprovado ${reprovadas.length === 1 ? "na condicionalidade" : "nas condicionalidades"} ${nomes}.
        ${
          medianaUf > 0
            ? `Os ${int(ref?.ufBeneficiadas)} municípios habilitados do estado receberam, na mediana,
               <b>${brlCompact(medianaUf)}</b> em ${ou(v.exercicio, "—")} &mdash; referência de ordem de
               grandeza, não previsão: o rateio é proporcional à evolução dos indicadores.${
                 parcelaDoVaar(i)
                   ? ` Esse é o valor de um município de porte mediano; para uma rede deste tamanho, a mesma
               mediana <b>por matrícula</b> dá <b>${brlCompact(parcelaDoVaar(i)?.valor)}</b>.`
                   : ""
               }`
            : ""
        }
        ${
          reprovadas.length === 1
            ? "Como a reprovação é isolada, a habilitação depende de corrigir um único item."
            : ""
        }`;
    }
    if (habilitado) {
      return `Habilitado nas cinco condicionalidades e beneficiário do rateio. O VAAR é reavaliado a cada
        exercício e <b>não se acumula</b>: perder uma condicionalidade zera a parcela inteira no ano
        seguinte. ${
          seguinte?.habilitado
            ? `Para ${seguinte.exercicio} a rede <b>segue na lista de habilitados</b> da ${esc(atoVaar(seguinte.fonte))}; o valor sai na portaria de estimativas, no fim de dezembro. `
            : ""
        }${
          medianaUf > 0
            ? `A mediana dos habilitados do estado é ${brlCompact(medianaUf)}.`
            : ""
        }`;
    }
    return "";
  })();

  return `
    <div class="sec-label">Complementação VAAR &middot; exercício ${ou(v.exercicio, "—")}</div>
    <div class="grid-2">
      <div class="card">
        <h3>As cinco condicionalidades</h3>
        <table class="tb">${cabecalhoCond}${linhas}</table>
        ${
          v.pendencia
            ? `<p class="micro" style="margin-top:.05in">Pendência registrada pelo FNDE:
               <i>${esc(v.pendencia)}</i></p>`
            : ""
        }
      </div>
      <div class="card">
        <h3>Situação e o que está em jogo</h3>
        ${chamada}
        <p class="micro" style="margin-top:.05in">${diagnostico}</p>
        <p class="micro">Diferente do VAAF e do VAAT, que são calculados por fórmula e alcançam todo
        município, o VAAR é filtro: basta reprovar em uma condicionalidade para perder a parcela inteira.
        É a única parcela do FUNDEB que depende de ato de gestão &mdash; e o art. 26 a exclui da base dos
        70%, o que a torna também a de aplicação mais livre.</p>
      </div>
    </div>
`;
}

/**
 * Composição da rede por cor/raça e condições que a portaria do FUNDEB pondera
 * acima da matrícula urbana comum: campo, terra indígena e remanescente de
 * quilombo. Declarar errado no Censo custa receita no exercício seguinte.
 *
 * Quando a não declaração é alta, a distribuição descreve o preenchimento do
 * Censo e não os alunos — nesse caso o bloco diz isso em vez de deixar o
 * leitor concluir que o município não tem alunos negros ou indígenas.
 */
function blocoEquidade(i: LevantamentoTemplateInput): string {
  const eq = i.payload?.relatorio_dirigido_base?.equidade;
  const m = eq?.municipal;
  const total = num(m?.total);
  if (!eq || total === 0) return "";

  const esc2 = eq.escolas;
  const pctDe = (valor: unknown) => pct(share(num(valor), total));
  const negra = num(eq.negraMunicipal);
  const naoDecl = num(eq.naoDeclaradaPct);

  const condicoes = (
    [
      ["Escolas no campo", num(esc2?.municipaisRurais)],
      ["Escolas em terra indígena", num(esc2?.municipaisTerraIndigena)],
      ["Escolas quilombolas", num(esc2?.municipaisQuilombolas)],
      ["Escolas em assentamento", num(esc2?.municipaisAssentamento)],
      ["Escolas de educação indígena", num(esc2?.municipaisEducacaoIndigena)],
    ] satisfies Array<[string, number]>
  ).filter(([, valor]) => valor > 0);

  return `
    <div class="sec-label">Equidade e condições de ponderação &middot; Censo ${ou(eq.anoCenso, "—")}</div>
    <div class="grid-2">
      <div class="card">
        <h3>Matrícula por cor/raça &middot; rede municipal</h3>
        ${barras([
          { nome: "Parda", valor: num(m?.parda), rotulo: pctDe(m?.parda) },
          { nome: "Branca", valor: num(m?.branca), rotulo: pctDe(m?.branca) },
          { nome: "Preta", valor: num(m?.preta), rotulo: pctDe(m?.preta) },
          { nome: "Indígena", valor: num(m?.indigena), rotulo: pctDe(m?.indigena) },
          { nome: "Amarela", valor: num(m?.amarela), rotulo: pctDe(m?.amarela) },
          { nome: "Não declarada", valor: num(m?.naoDeclarada), rotulo: pctDe(m?.naoDeclarada) },
        ])}
        <p class="micro" style="margin-top:.05in">População negra (preta + parda): <b>${int(negra)}</b>
        matrículas, ${pct(share(negra, total))} da rede.${
          eq.cadastroFragil
            ? ` <b>Atenção:</b> ${pct(naoDecl)} da rede está sem cor/raça declarada no Censo &mdash;
              acima desse patamar a distribuição mede o preenchimento do formulário, não a composição dos alunos.`
            : ""
        }</p>
      </div>
      <div class="card">
        <h3>Condições que pesam na ponderação</h3>
        ${
          condicoes.length
            ? `<table class="tb">${condicoes
                .map(([rotulo, valor]) => `<tr><td>${rotulo}</td><td class="r"><b>${int(valor)}</b></td></tr>`)
                .join("")}<tr><td>Total de escolas municipais</td><td class="r">${int(esc2?.municipaisTotal)}</td></tr></table>`
            : `<p class="micro">Nenhuma escola municipal declarada em campo, terra indígena, quilombo ou assentamento.</p>`
        }
        <p class="micro" style="margin-top:.05in">A portaria do FUNDEB pondera matrícula de campo, indígena e
        quilombola acima da urbana comum. Condição não declarada no Censo é receita não recebida no exercício
        seguinte &mdash; e a correção só vale a partir do próximo levantamento.</p>
      </div>
    </div>
`;
}

function ou(value: unknown, fallback = "—"): string {
  if (value == null) return fallback;
  const s = String(value).trim();
  if (!s || /^n[aã]o informado$/i.test(s)) return fallback;
  return esc(s);
}

function dataCurta(iso: string | undefined): string {
  if (!iso) return new Date().toLocaleDateString("pt-BR");
  // `geradoEm` chega como "12/11/2026, 14:30" da coleta. `new Date()` lê isso como
  // mês/dia americano e imprime 11/12 — só não aparecia quando dia e mês coincidiam.
  const br = iso.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[1]}/${br[2]}/${br[3]}`;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? esc(iso)
    : d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

// ── Blocos reutilizáveis ────────────────────────────────────────────────────

function cabecalho(municipio: string, secao: string): string {
  return `<div class="page-header">
    <span><strong>Diagnóstico FUNDEB</strong> &middot; ${esc(municipio)}</span>
    <span>${esc(secao)}</span>
  </div>`;
}

function rodape(pagina: number, extra = ""): string {
  return `<div class="page-footer">
    <span>Global Sync &middot; Global Company Consultorias &mdash; Inteligência municipal &middot; Confidencial</span>
    <span>${pagina} / ${LEVANTAMENTO_TOTAL_PAGINAS}${extra}</span>
  </div>`;
}

interface Barra {
  nome: string;
  valor: number;
  rotulo: string;
  tom2?: boolean;
  vermelho?: boolean;
}

function barras(itens: Barra[]): string {
  const maior = Math.max(0, ...itens.map((i) => i.valor));
  return itens
    .map(
      (i) => `<div class="hb">
        <div class="hb-name">${esc(i.nome)}</div>
        <div class="hb-track"><div class="hb-fill${i.tom2 ? " t2" : ""}" style="width:${barWidth(i.valor, maior)}"></div></div>
        <div class="hb-val"${i.vermelho ? ' style="color:var(--red)"' : ""}>${esc(i.rotulo)}</div>
      </div>`,
    )
    .join("");
}

function kpi(rotulo: string, valor: string, apoio: string, classe = ""): string {
  return `<div class="kpi${classe ? ` ${classe}` : ""}"><em>${esc(rotulo)}</em><b>${valor}</b><span>${apoio}</span></div>`;
}

// ── CSS de impressão (idêntico ao modelo de referência) ─────────────────────

const CSS = `
@page{size:letter;margin:0}*{box-sizing:border-box}
:root{--navy:#10263f;--blue:#176b87;--teal:#27a69a;--gold:#e6a23c;--red:#c75050;--ink:#19242e;--muted:#647380;--line:#d9e1e5;--paper:#fbfcfc;--wash:#eef4f5;--good:#22856f;--warn:#a66a10;
--data1:#2f6bbf;--data2:#27a69a;--data3:#e6a23c;--brandark:#0C2E29}
html,body{margin:0;padding:0;background:#dfe6e9;color:var(--ink)}
body{font-family:Arial,"Noto Sans",sans-serif;font-size:9pt;line-height:1.38}
.page{width:8.5in;height:11in;margin:0 auto;background:var(--paper);overflow:hidden;page-break-after:always;position:relative}
.page:last-child{page-break-after:auto}
.content-page{display:grid;grid-template-rows:auto 1fr auto}
.page-header{min-height:.48in;padding:.22in .62in .11in;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:end;color:var(--muted);font-size:7.4pt;letter-spacing:.07em;text-transform:uppercase}
.page-header strong{color:var(--navy);font-weight:800}
.page-body{padding:.24in .62in .16in;overflow:hidden}
.page-footer{min-height:.39in;padding:.1in .62in .2in;border-top:1px solid var(--line);color:var(--muted);font-size:7pt;display:flex;justify-content:space-between;align-items:start}
h1,h2,h3,p{margin:0}
h2{color:var(--navy);font-size:20pt;line-height:1.04;letter-spacing:-.025em}
h2:after{content:"";display:block;width:.55in;height:.03in;margin-top:.1in;background:var(--teal)}
h3{color:var(--navy);font-size:10.5pt;line-height:1.15;margin-bottom:.06in}
p+p{margin-top:.08in}
.kicker{color:var(--teal);font-size:8pt;font-weight:800;letter-spacing:.12em;text-transform:uppercase;margin-bottom:.08in}
.lede{margin-top:.12in;max-width:6.7in;color:#344551;font-size:9.8pt;line-height:1.42}
.small{font-size:7.7pt;color:var(--muted)}
.micro{font-size:6.8pt;color:var(--muted)}
.strong{font-weight:800;color:var(--navy)}
.divider{height:1px;background:var(--line);margin:.14in 0}
.grid-2{display:grid;grid-template-columns:1fr 1fr;gap:.15in}
.grid-3{display:grid;grid-template-columns:1fr 1fr 1fr;gap:.12in}
.grid-4{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:.1in}
.mt-1{margin-top:.11in}.mt-2{margin-top:.18in}
.card{background:#fff;border:1px solid var(--line);border-radius:7px;padding:.13in}
.note{background:#fdf9ee;border:1px solid #eddfb8;border-radius:7px;padding:.1in .13in;color:#584416}
.insight{background:#f2f8f7;border:1px solid #cde4e0;border-radius:7px;padding:.1in .13in}
.sec-label{color:var(--muted);font-size:7.2pt;font-weight:800;letter-spacing:.11em;text-transform:uppercase;margin:.14in 0 .07in}
.sec-label:first-child{margin-top:0}
.kpi{background:#fff;border:1px solid var(--line);border-radius:7px;padding:.11in .13in}
.kpi em{display:block;font-style:normal;color:var(--muted);font-size:6.6pt;font-weight:800;letter-spacing:.09em;text-transform:uppercase}
.kpi b{display:block;color:var(--navy);font-size:14pt;letter-spacing:-.02em;margin-top:.035in;line-height:1}
.kpi span{display:block;color:var(--muted);font-size:6.9pt;margin-top:.035in}
.kpi.up b{color:var(--good)}
.kpi.hero{background:#f2f8f7;border:1px solid #cde4e0;border-left:.05in solid var(--teal)}
.kpi.hero em{color:#1d6a58}.kpi.hero b{color:var(--navy);font-size:15pt}.kpi.hero span{color:#5b7a72}
.tb{width:100%;border-collapse:collapse;background:#fff;border:1px solid var(--line);border-radius:7px;overflow:hidden}
.tb th{background:var(--wash);color:var(--navy);font-size:6.9pt;letter-spacing:.06em;text-transform:uppercase;text-align:left;padding:.06in .1in;border-bottom:1px solid var(--line)}
.tb th.r,.tb td.r{text-align:right}
.tb td{padding:.055in .1in;border-bottom:1px solid var(--line);font-size:8pt;line-height:1.28;color:#33454f;vertical-align:top}
.tb tr:last-child td{border-bottom:none}
.tb td b{color:var(--navy)}
.tb tr.total td{background:var(--wash);font-weight:800;color:var(--navy)}
.hb{display:grid;grid-template-columns:1.5in 1fr .8in;gap:.08in;align-items:center;padding:.038in 0}
.hb-name{color:#33454f;font-size:7.8pt;line-height:1.15;text-align:right}
.hb-track{height:.14in;background:var(--wash);border-radius:3px;position:relative}
.hb-fill{height:100%;border-radius:3px;background:var(--data1);min-width:2px}
.hb-fill.t2{background:var(--data2)}
.hb-val{color:var(--navy);font-size:7.8pt;font-weight:800}
.vchart{display:flex;align-items:flex-end;gap:.14in;height:1.35in;padding:0 .05in;border-bottom:1.5px solid #b9c6cd}
.vbar{flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%}
.vbar-val{color:var(--navy);font-size:7.4pt;font-weight:800;margin-bottom:.03in;white-space:nowrap}
.vbar-fill{width:70%;background:var(--data1);border-radius:4px 4px 0 0}
.vbar-fill.now{background:var(--data2)}
.vxlab{display:flex;gap:.14in;padding:.04in .05in 0}
.vxlab span{flex:1;text-align:center;color:var(--muted);font-size:7.2pt}
.pair{display:grid;grid-template-columns:.85in 1fr;gap:.1in;align-items:center;padding:.05in 0}
.pair-name{color:var(--navy);font-size:8pt;font-weight:800;text-align:right}
.pair-bars{display:grid;gap:2px}
.pair-row{display:flex;align-items:center;gap:.06in}
.pair-fill{height:.13in;border-radius:3px;min-width:2px}
.pair-fill.a{background:var(--data1)}
.pair-fill.b{background:var(--data2)}
.pair-lab{color:#33454f;font-size:7.3pt;white-space:nowrap}
.legend{display:flex;gap:.22in;align-items:center;margin:.06in 0 .02in}
.legend i{display:inline-block;width:.13in;height:.13in;border-radius:3px;margin-right:.05in;vertical-align:-.02in}
.legend span{color:#33454f;font-size:7.4pt}
.status{display:flex;align-items:center;gap:.09in;border-radius:7px;padding:.09in .13in;font-weight:800;font-size:9pt}
.status.bad{background:#faeeee;border:1px solid #e7c6c6;color:#8f3a3a}
.status.good{background:#ecf5f1;border:1px solid #cbe2d8;color:#1d6a58}
.status .dot{width:.14in;height:.14in;border-radius:50%;flex:none}
.status.bad .dot{background:var(--red)}
.status.good .dot{background:var(--good)}
.cover{background:#fff;color:var(--ink);display:grid;grid-template-rows:auto 1fr auto;position:relative;overflow:hidden;border-top:.09in solid var(--teal)}
.cover:before{content:"";position:absolute;right:-1.6in;top:-1.9in;width:5.2in;height:5.2in;border-radius:50%;border:.55in solid rgba(39,166,154,.07)}
.cover:after{content:"";position:absolute;left:-1.2in;bottom:-2.2in;width:4.4in;height:4.4in;border-radius:50%;border:.4in solid rgba(39,166,154,.05)}
.cover-top{padding:.5in .7in 0;display:flex;justify-content:space-between;align-items:center;position:relative;z-index:1}
.cover-mid{padding:0 .7in;position:relative;z-index:1;display:flex;flex-direction:column;justify-content:center}
.cover-tag{display:inline-block;background:rgba(39,166,154,.09);border:1px solid rgba(39,166,154,.35);color:#1d7d72;font-size:7.6pt;font-weight:800;letter-spacing:.14em;text-transform:uppercase;border-radius:999px;padding:.05in .16in;margin-bottom:.22in;width:fit-content}
.cover h1{font-size:33pt;line-height:1.05;letter-spacing:-.03em;font-weight:700;max-width:6.4in;color:var(--navy)}
.cover h1 .thin{color:var(--teal);font-weight:400}
.cover-sub{margin-top:.18in;color:#44545f;font-size:10.5pt;line-height:1.45;max-width:5.6in}
.cover-muni{margin-top:.42in}
.cover-muni em{display:block;font-style:normal;color:var(--muted);font-size:7.4pt;font-weight:800;letter-spacing:.13em;text-transform:uppercase}
.cover-muni b{display:block;color:var(--navy);font-size:19pt;letter-spacing:-.02em;margin-top:.05in}
/* O ganho é a cereja da capa: o único número em teal da marca, no maior corpo
   do documento. Os dois KPIs de apoio caíram para meio-tom de propósito —
   hierarquia se faz tirando peso do resto, não só somando ao destaque. */
.cover-hero{margin-top:.36in;max-width:5.75in;position:relative;border-radius:12px;padding:.24in .3in .26in;
  background:linear-gradient(135deg,rgba(39,166,154,.11) 0%,rgba(39,166,154,.03) 62%,rgba(255,255,255,0) 100%);
  border:1px solid rgba(39,166,154,.28);border-left:.055in solid var(--teal)}
.cover-hero em{display:block;font-style:normal;color:#1d7d72;font-size:7.2pt;font-weight:800;letter-spacing:.15em;text-transform:uppercase}
.cover-hero .val{display:flex;align-items:baseline;gap:.14in;margin-top:.09in}
.cover-hero .val b{color:var(--teal);font-size:44pt;font-weight:700;letter-spacing:-.035em;line-height:.92}
.cover-hero .val i{font-style:normal;background:var(--teal);color:#fff;font-size:9pt;font-weight:800;
  letter-spacing:.01em;border-radius:999px;padding:.045in .13in;white-space:nowrap}
.cover-hero p{margin-top:.11in;color:#44545f;font-size:8.4pt;line-height:1.42;max-width:4.6in}
.cover-kpis{display:grid;grid-template-columns:1fr 1fr;gap:.14in;margin-top:.2in;max-width:5.75in}
.ckpi{background:#f8fafb;border:1px solid var(--line);border-left:.03in solid #cfe3e0;border-radius:7px;padding:.1in .13in}
.ckpi em{display:block;font-style:normal;color:var(--muted);font-size:6.6pt;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
.ckpi b{display:block;color:var(--navy);font-size:13pt;letter-spacing:-.02em;margin-top:.04in;line-height:1}
.ckpi span{display:block;color:var(--muted);font-size:6.8pt;margin-top:.03in}
.cover-bot{padding:0 .7in .5in;display:flex;justify-content:space-between;align-items:end;position:relative;z-index:1;color:var(--muted);font-size:7.6pt;line-height:1.4}
.cover-bot b{display:block;color:var(--navy);font-size:8.4pt}
.conf{display:inline-block;border:1px solid #e2c084;color:#a66a10;background:#fdf9ee;border-radius:4px;padding:.03in .09in;font-size:6.8pt;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
`;

// ── Camada da coleta: execução, calendário, VAAR e escolas ──────────────────
//
// Estes blocos entram nas páginas que tinham folha sobrando — receita, série,
// qualidade e fiscal. O levantamento continua com 17 folhas: dado novo que só
// cabe abrindo página nova empurra a decisão e o prazo para mais longe de quem
// lê, e o documento existe para chegar lá.

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/**
 * Data da emissão. `geradoEm` chega em ISO nos testes e como
 * "dd/mm/aaaa, hh:mm" na coleta — e `new Date("27/10/2026")` é data inválida.
 */
function dataEmissao(i: LevantamentoTemplateInput): Date {
  const candidatos = [i.qualidade?.coletadoEm, i.relatorio.geradoEm];
  for (const bruto of candidatos) {
    if (!bruto) continue;
    const br = bruto.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
    const data = new Date(br ? `${br[3]}-${br[2]}-${br[1]}T12:00:00-03:00` : bruto);
    if (!Number.isNaN(data.getTime())) return data;
  }
  return new Date();
}

/** `2026-10-23` → `23/10/2026`, sem passar por fuso. */
function dataBr(iso: string | null | undefined): string {
  const m = (iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

interface JanelaCenso {
  /** Texto do prazo, pronto para a célula da tabela. */
  prazo: string;
  /** A retificação do exercício já fechou na data da emissão. */
  encerrada: boolean;
}

/**
 * A janela de retificação do Censo, com a data de verdade quando ela é
 * conhecida.
 *
 * O texto fixo "30 dias da publicação" estava certo como regra e errado como
 * informação: um levantamento emitido em novembro dizia "até quando ainda dá"
 * sobre uma janela fechada em outubro. Na frente do secretário, é o tipo de
 * frase que desmonta o resto da página.
 */
function janelaRetificacao(i: LevantamentoTemplateInput): JanelaCenso {
  const exercicio = i.relatorio.identificacao.exercicio;
  const situacao = situacaoCalendario(exercicio, dataEmissao(i)).situacao;
  if (situacao === "a_confirmar") return { prazo: "30 dias da publicação", encerrada: false };
  const fim = dataBr(CENSO_2026.retificacaoFim);
  return situacao === "encerrada"
    ? { prazo: `encerrada em ${fim}`, encerrada: true }
    : { prazo: `até ${fim}`, encerrada: false };
}

/**
 * Execução do exercício — o que já entrou, contra o que está previsto.
 *
 * A receita da página é a estimativa anual do FNDE. O RREO diz quanto dela o
 * município já declarou ter recebido, e a comparação que vale é com o mesmo
 * bimestre do ano anterior: o crédito não é linear (janeiro carrega o ajuste
 * do exercício anterior), então medir contra "1/6 por bimestre" acusaria atraso
 * onde não há.
 */
function blocoExecucao(i: LevantamentoTemplateInput): string {
  const f = i.inteligencia?.financeiro;
  const a = f?.atual;
  if (!f || !a || a.receitaFundeb == null || !a.bimestre) return "";

  const exercicio = a.ano;
  const estimativa = num(f.estimativaAnualFnde) || i.relatorio.receitas.totalReceitas;
  const proporcao = f.proporcaoDaEstimativa ?? share(a.receitaFundeb, estimativa);
  const decorrido = (a.bimestre / 6) * 100;
  const variacao = f.variacaoMesmoBimestre;
  const anterior = f.anterior?.receitaFundeb ?? null;
  const previsao = a.previsaoMunicipal;
  const desvio = previsao != null && estimativa > 0 ? (previsao / estimativa - 1) * 100 : null;

  const mensais = (a.transferenciasMensais ?? []).filter((m) => m.mes >= 1 && m.mes <= 12);
  const maiorMes = Math.max(0, ...mensais.map((m) => m.valor));
  const emMilhoes = maiorMes >= 1_000_000;
  const rotuloMes = (valor: number) =>
    (valor / (emMilhoes ? 1_000_000 : 1_000)).toLocaleString("pt-BR", {
      minimumFractionDigits: emMilhoes ? 1 : 0,
      maximumFractionDigits: emMilhoes ? 1 : 0,
    });

  const grafico = mensais.length
    ? `<div class="card">
        <h3>Crédito mês a mês &middot; R$ ${emMilhoes ? "milhões" : "mil"}</h3>
        <div class="vchart" style="height:1.05in">
          ${mensais
            .map(
              (m) => `<div class="vbar"><span class="vbar-val">${rotuloMes(m.valor)}</span><div class="vbar-fill" style="height:${((m.valor / maiorMes) * 88).toFixed(0)}%"></div></div>`,
            )
            .join("")}
        </div>
        <div class="vxlab">${mensais.map((m) => `<span>${MESES_CURTOS[m.mes - 1]}</span>`).join("")}</div>
      </div>`
    : "";

  const leituraPrevisao =
    desvio != null && Math.abs(desvio) >= 2
      ? `<p style="font-size:7.9pt;line-height:1.42;color:#33454f;margin-top:.07in">O orçamento do município prevê
         <b>${brlCompact(previsao)}</b>, ${pct(Math.abs(desvio))} ${desvio > 0 ? "acima" : "abaixo"} da estimativa do FNDE.
         ${
           desvio > 0
             ? "Despesa empenhada contra receita que a portaria não confirma fica descoberta no fechamento."
             : "A diferença é receita sem dotação: só é gasta com crédito adicional aberto a tempo."
         }</p>`
      : "";

  const leitura = `<div class="card">
        <h3>${pct(proporcao)} da estimativa do ano já entrou</h3>
        <div style="position:relative;height:.17in;background:var(--wash);border-radius:3px;margin-top:.09in">
          <div style="height:100%;width:${Math.min(100, proporcao).toFixed(1)}%;background:var(--data2);border-radius:3px"></div>
          <div style="position:absolute;top:-.04in;bottom:-.04in;left:${decorrido.toFixed(1)}%;border-left:1.5px solid var(--navy)"></div>
        </div>
        <p class="micro" style="margin-top:.06in">A marca indica ${a.bimestre} de 6 bimestres decorridos
        (${pct(decorrido)} do ano).</p>
        <p style="font-size:7.9pt;line-height:1.42;color:#33454f;margin-top:.07in">O crédito não é linear &mdash;
        janeiro carrega o ajuste do exercício anterior &mdash;, então a leitura que vale é contra o mesmo período
        de ${exercicio - 1}${
          variacao != null
            ? `: <b>${variacao >= 0 ? "+" : "−"}${pct(Math.abs(variacao))}</b>${anterior != null ? `, sobre ${brlCompact(anterior)}` : ""}.`
            : ", que não foi localizado no Siconfi."
        }</p>
        ${leituraPrevisao}
      </div>`;

  return `<div class="sec-label" style="margin-top:.2in">Execução de ${exercicio} &middot; o que já entrou até o ${a.bimestre}º bimestre</div>
    <div class="grid-4">
      ${kpi(`Recebido até o ${a.bimestre}º bimestre`, brlCompact(a.receitaFundeb), "transferências do FUNDEB &middot; RREO, Anexo 6", "up")}
      ${kpi("Da estimativa anual", pct(proporcao), `de ${brlCompact(estimativa)} na portaria`)}
      ${kpi(
        `Sobre ${exercicio - 1}`,
        variacao != null ? `${variacao >= 0 ? "+" : "−"}${pct(Math.abs(variacao))}` : "—",
        "mesmo bimestre do ano anterior",
        variacao != null && variacao >= 0 ? "up" : "",
      )}
      ${kpi("Previsão do município", previsao != null ? brlCompact(previsao) : "—", "orçamento atualizado no RREO")}
    </div>
    <div class="${grafico ? "grid-2" : ""} mt-1">
      ${grafico}
      ${leitura}
    </div>
    <p class="micro mt-1">Fonte: Tesouro Nacional/Siconfi &mdash; RREO do ${a.bimestre}º bimestre de ${exercicio}${
      a.entregueEm ? `, entregue em ${dataBr(a.entregueEm)}` : ""
    }. Valor acumulado declarado pelo próprio ente.</p>`;
}

/** "Aplicação em MDE" → "aplicação em MDE"; sigla no início ("FUNDEB em…") fica como está. */
function minusculaInicial(texto: string): string {
  return /^[A-ZÀ-Ý][a-zà-ÿ]/.test(texto) ? texto.charAt(0).toLowerCase() + texto.slice(1) : texto;
}

interface VinculacaoNoAno {
  nome: string;
  base: string;
  /** Percentual no RREO, Anexo 14 (Tesouro). */
  rreo: number | null;
  /** Percentual no SIOPE do mesmo bimestre (FNDE). */
  siope: number | null;
  minimo: number | null;
  /**
   * O que o RREO declarou quando o valor não é percentual de aplicação possível
   * (abaixo de 0 ou acima de 100). Senhor do Bonfim/BA declarou −19,02% em MDE
   * no 5º bimestre de 2026, e o sumário dizia "faltam 44 pontos até dezembro" —
   * conta feita sobre erro de preenchimento.
   */
  rreoInconsistente?: number | null;
}

/** Percentual de aplicação só existe entre 0 e 100. */
const percentualPossivel = (v: number | null) => (v != null && v >= 0 && v <= 100 ? v : null);
const percentualImpossivel = (v: number | null) => (v != null && (v < 0 || v > 100) ? v : null);

/**
 * As vinculações no exercício em curso, nas duas declarações do próprio ente.
 *
 * A página seguinte traz a declaração anual ao SIOPE, que é do exercício
 * fechado. Esta é a mesma régua medida no meio do ano — e é a que ainda dá
 * tempo de mexer: 57% em remuneração no 4º bimestre não é descumprimento, é
 * quanto falta aplicar até dezembro.
 *
 * RREO e SIOPE saem lado a lado porque nem todo município preenche as linhas de
 * educação do Anexo 14 (Senador Canedo/GO não preenche), e porque onde os dois
 * existem eles nem sempre concordam: Serra do Ramalho/BA declara 57,03% em
 * remuneração ao Tesouro e 67,42% ao FNDE, no mesmo bimestre. Escolher um em
 * silêncio seria esconder a divergência que a conciliação existe para resolver.
 */
function apurarVinculacoesNoAno(i: LevantamentoTemplateInput) {
  const a = i.inteligencia?.financeiro?.atual;
  if (!a || !a.bimestre) return null;
  const recebeVaat = i.relatorio.receitas.complementacaoVAAT > 0;

  const siopeDe = (conta: string) =>
    a.indicadores.find((r) => r.unidade === "%" && r.origem.startsWith("SIOPE") && r.conta === conta)?.valor ?? null;
  const rreoDe = (conta: RegExp) =>
    a.indicadores.find((r) => r.unidade === "%" && r.origem === "RREO-Anexo 14" && conta.test(r.conta))?.valor ?? null;

  const reguaDeclarada: Array<VinculacaoNoAno & { soVaat?: boolean }> = [
    { nome: "Aplicação em MDE", base: "CF art. 212", minimo: 25, rreo: rreoDe(/^MinimoAnualDasReceitasDeImpostos/), siope: siopeDe("1.1") },
    { nome: "FUNDEB em remuneração dos profissionais", base: "Lei 14.113/2020, art. 26", minimo: 70, rreo: rreoDe(/^MinimoAnualDoFUNDEBNaRemuneracao/), siope: siopeDe("1.2") },
    { nome: "Complementação VAAT em educação infantil", base: "art. 28", minimo: a.ieiMinimoRreo ?? siopeDe("1.7"), rreo: rreoDe(/^ComplementacaoDaUniaoAoFUNDEBEducacaoInfantil/), siope: siopeDe("1.6"), soVaat: true },
    { nome: "Complementação VAAT em despesas de capital", base: "art. 27", minimo: 15, rreo: rreoDe(/^ComplementacaoDaUniaoAoFUNDEBEmDespesasDeCapital/), siope: siopeDe("1.5"), soVaat: true },
  ];
  const regua = reguaDeclarada.map((l) => ({
    ...l,
    rreo: percentualPossivel(l.rreo),
    siope: percentualPossivel(l.siope),
    rreoInconsistente: percentualImpossivel(l.rreo),
  }));
  const linhas = regua.filter((l) => (!l.soVaat || recebeVaat) && (l.rreo != null || l.siope != null || l.rreoInconsistente != null));
  if (!linhas.length) return null;

  // Vale a declaração ao Tesouro; o SIOPE entra quando o Anexo 14 veio sem a linha.
  const aplicado = (l: VinculacaoNoAno) => (l.rreo ?? l.siope) as number;
  const temAplicado = (l: VinculacaoNoAno) => l.rreo != null || l.siope != null;
  return {
    a,
    linhas,
    aplicado,
    inconsistentes: linhas.filter((l) => l.rreoInconsistente != null),
    abaixo: linhas.filter((l) => l.minimo != null && temAplicado(l) && aplicado(l) < l.minimo),
    comMinimo: linhas.filter((l) => l.minimo != null && temAplicado(l)).length,
    temRreo: linhas.some((l) => l.rreo != null || l.rreoInconsistente != null),
    temSiope: linhas.some((l) => l.siope != null),
    divergentes: linhas.filter((l) => l.rreo != null && l.siope != null && Math.abs(l.rreo - l.siope) >= 2),
  };
}

function blocoAplicacaoNoAno(i: LevantamentoTemplateInput): string {
  const apurado = apurarVinculacoesNoAno(i);
  if (!apurado) return "";
  const { a, linhas, aplicado, abaixo, comMinimo, temRreo, temSiope, divergentes, inconsistentes } = apurado;

  const faixa = abaixo.length
    ? `<div class="status bad"><span class="dot"></span> ${abaixo.length === 1 ? "1 vinculação ainda abaixo" : `${abaixo.length} vinculações ainda abaixo`} do mínimo anual no ${a.bimestre}º bimestre de ${a.ano}</div>`
    : comMinimo === 0
    ? `<div class="status bad"><span class="dot"></span> Declaração do ${a.bimestre}º bimestre de ${a.ano} sem percentual de aplicação válido</div>`
    : `<div class="status good"><span class="dot"></span> ${comMinimo === 1 ? "A vinculação já está" : `As ${comMinimo} vinculações já estão`} no mínimo anual ou acima no ${a.bimestre}º bimestre de ${a.ano}</div>`;

  const siope = a.educacaoSiope;
  const blocoSiope =
    siope && siope.empenhadas != null && siope.liquidadas != null && siope.pagas != null
      ? `<div class="grid-3 mt-1">
          ${kpi("Educação empenhada", brlCompact(siope.empenhadas), "todas as fontes &middot; SIOPE")}
          ${kpi("Liquidada", brlCompact(siope.liquidadas), `${pct(share(siope.liquidadas, siope.empenhadas), 0)} do empenhado`)}
          ${kpi("Paga", brlCompact(siope.pagas), `${pct(share(siope.pagas, siope.empenhadas), 0)} do empenhado`)}
        </div>`
      : "";

  const celula = (v: number | null) => (v != null ? pct(v, 2) : "&mdash;");

  return `<div class="sec-label" style="margin-top:.2in">As vinculações em ${a.ano} &middot; acumulado até o ${a.bimestre}º bimestre</div>
    ${faixa}
    <table class="tb mt-1">
      <tr><th>Vinculação</th>${temRreo ? '<th class="r">RREO</th>' : ""}${temSiope ? '<th class="r">SIOPE</th>' : ""}<th class="r">Mínimo anual</th><th class="r">Folga</th></tr>
      ${linhas
        .map((l) => {
          const folga = l.minimo != null && (l.rreo != null || l.siope != null) ? aplicado(l) - l.minimo : null;
          const cor = folga == null ? "" : folga < 0 ? "color:var(--red)" : "color:var(--good)";
          const destaque = (v: number | null, principal: boolean) => (principal && v != null ? `<b>${celula(v)}</b>` : celula(v));
          return `<tr><td>${esc(l.nome)} <span class="micro">${esc(l.base)}</span></td>
            ${temRreo ? `<td class="r">${l.rreoInconsistente != null ? `<span style="color:var(--red)">${pct(l.rreoInconsistente, 2).replace(/^-/, "−")}*</span>` : destaque(l.rreo, true)}</td>` : ""}
            ${temSiope ? `<td class="r">${destaque(l.siope, l.rreo == null)}</td>` : ""}
            <td class="r">${l.minimo != null ? pct(l.minimo, 2) : "&mdash;"}</td>
            <td class="r" style="${cor}">${folga == null ? "&mdash;" : `${folga >= 0 ? "+" : "−"}${pct(Math.abs(folga), 2)}`}</td></tr>`;
        })
        .join("")}
    </table>
    ${blocoSiope}
    ${
      inconsistentes.length
        ? `<p class="small mt-1"><b>* Percentual impossível no RREO.</b> ${inconsistentes
            .map((l) => `${esc(l.nome)}: ${pct(l.rreoInconsistente as number, 2).replace(/^-/, "−")}`)
            .join("; ")} no Anexo 14 do ${a.bimestre}º bimestre. Aplicação não fica abaixo de zero nem acima de 100%:
            é erro de preenchimento ou de dedução no demonstrativo, e a contabilidade precisa retificá-lo antes do
            fechamento &mdash; o tribunal de contas lê o que foi declarado. Por isso esta linha não entra na folga.</p>`
        : ""
    }
    ${
      divergentes.length
        ? `<p class="small mt-1"><b>As duas declarações não batem</b> em ${divergentes
            .map((l) => `${esc(minusculaInicial(l.nome))} (${pct(l.rreo as number, 2)} ao Tesouro, ${pct(l.siope as number, 2)} ao FNDE)`)
            .join(" e ")}. Mesmo ente, mesmo bimestre: a diferença é o que a conciliação entre a contabilidade e a
            secretaria de educação precisa explicar antes do fechamento.</p>`
        : ""
    }
    <p class="small mt-1">O mínimo é <b>anual</b>: ficar abaixo dele no ${a.bimestre}º bimestre não é descumprimento,
    é o que ainda precisa ser aplicado até dezembro &mdash; e é exatamente o que dá tempo de corrigir. A folga usa
    ${temRreo ? "o RREO, Anexo 14 (Tesouro), e o SIOPE onde o anexo veio sem a linha" : "o SIOPE do bimestre, porque o Anexo 14 do RREO deste ente veio sem as linhas da educação"}.
    A página seguinte traz a mesma régua na declaração anual, do exercício já fechado.</p>`;
}

/**
 * De onde veio a diferença entre o exercício anterior e o atual.
 *
 * A série mostra que a receita subiu; não mostra qual parcela subiu. Um
 * município pode crescer no total com o VAAT caindo, e é essa linha que avisa
 * a saída da faixa antes de ela acontecer.
 */
function blocoVariacaoReceita(i: LevantamentoTemplateInput): string {
  const linhas = i.inteligencia?.variacaoReceita ?? [];
  if (!linhas.length) return "";
  const { anoBase, anoAtual } = linhas[0];
  const antes = linhas.reduce((s, l) => s + l.antes, 0);
  const depois = linhas.reduce((s, l) => s + l.depois, 0);
  const sinal = (v: number) => (Math.abs(v) < 0.005 ? "0,00" : `${v > 0 ? "+" : "−"}${brl(Math.abs(v))}`);
  const variacao = (a: number, d: number) =>
    a > 0 ? `${d >= a ? "+" : "−"}${pct(Math.abs((d / a - 1) * 100))}` : d > 0 ? "nova" : "&mdash;";

  const maior = [...linhas].sort((x, y) => y.diferenca - x.diferenca)[0];
  // Queda de 0,1% é arredondamento de portaria, não notícia: só entra na leitura
  // a parcela que perdeu mais de 1% do que tinha.
  const quedas = linhas.filter((l) => l.antes > 0 && l.diferenca / l.antes < -0.01);
  const leitura =
    maior && maior.diferenca > 0
      ? `A maior parte da diferença veio de <b>${esc(maior.componente)}</b> (${sinal(maior.diferenca)}).${
          quedas.length
            ? ` Na contramão, <b>${quedas.map((q) => esc(q.componente)).join(" e ")}</b> ${quedas.length === 1 ? "caiu" : "caíram"} ${brlCompact(Math.abs(quedas.reduce((s, q) => s + q.diferenca, 0)))} &mdash; parcela que encolhe com a receita total subindo é a que merece acompanhamento.`
            : ""
        }`
      : "";

  return `<div class="sec-label" style="margin-top:.2in">De ${anoBase} para ${anoAtual} &middot; qual parcela mudou</div>
    <table class="tb">
      <tr><th>Componente</th><th class="r">${anoBase}</th><th class="r">${anoAtual}</th><th class="r">Diferença (R$)</th><th class="r">Variação</th></tr>
      ${linhas
        .map(
          (l) => `<tr><td>${esc(l.componente)}</td><td class="r">${brl(l.antes)}</td><td class="r">${brl(l.depois)}</td>
            <td class="r"${l.diferenca < 0 ? ' style="color:var(--red)"' : ""}><b>${sinal(l.diferenca)}</b></td>
            <td class="r">${variacao(l.antes, l.depois)}</td></tr>`,
        )
        .join("")}
      <tr class="total"><td>Receita total</td><td class="r">${brl(antes)}</td><td class="r">${brl(depois)}</td><td class="r">${sinal(depois - antes)}</td><td class="r">${variacao(antes, depois)}</td></tr>
    </table>
    ${leitura ? `<p class="small mt-1">${leitura}</p>` : ""}`;
}

/**
 * O número que reprova na Condicionalidade III, tirado da planilha do Inep.
 *
 * "Atacar a desigualdade de aprendizagem" é providência que serve para
 * qualquer município. O que muda a conversa é mostrar de quanto para quanto
 * caiu o aprendizado adequado nos dois grupos que a condicionalidade mede.
 */
function detalheCondicionalidadeIII(i: LevantamentoTemplateInput): string {
  const campos = i.inteligencia?.vaar?.componentes.find((c) => c.tipo === "condicionalidadeIII")?.campos;
  if (!campos) return "";
  const prop = (chave: string): number | null => {
    const v = campos[chave];
    return typeof v === "number" && Number.isFinite(v) ? v * 100 : null;
  };
  const grupos: Array<[string, number | null, number | null]> = [
    ["estudantes pretos, pardos e indígenas", prop("Prop_adeq_PPI_2019"), prop("Prop_adeq_PPI_2023")],
    ["estudantes de menor nível socioeconômico", prop("Prop_adeq_baixo_2019"), prop("Prop_adeq_baixo_2023")],
  ];
  const frases = grupos
    .filter((g): g is [string, number, number] => g[1] != null && g[2] != null)
    .map(([grupo, de, para]) => `entre ${grupo}, de <b>${pct(de)}</b> para <b>${pct(para)}</b>`);
  if (!frases.length) return "";
  return ` Na aferição do Inep, o aprendizado adequado foi, ${frases.join("; ")} (Saeb 2019 &rarr; 2023).`;
}

/**
 * Por onde começar na rede.
 *
 * A triagem da coleta ordena por quantidade de sinais e desempata por
 * matrícula — o que, numa rede grande, põe no topo escolas a 0,05 ponto da
 * mediana. Aqui o desempate é a distância pesada pelo número de alunos: sobe
 * quem está mais longe com mais gente dentro, que é quem justifica a primeira
 * visita.
 */
function blocoEscolas(i: LevantamentoTemplateInput): string {
  const escolas = i.inteligencia?.escolas ?? [];
  const comSinal = escolas.filter((e) => e.sinais.length > 0);
  if (!comSinal.length) return "";

  // Distância à mediana pesada pela matrícula: 19% de distorção em 600 alunos
  // pede visita antes de 19% em 45.
  const distancia = (e: (typeof escolas)[number]) =>
    e.sinais.reduce((s, x) => s + Math.abs(x.valor - x.referencia), 0) * Math.max(1, e.matriculas ?? 1);
  const ordenadas = [...comSinal].sort(
    (a, b) => b.sinais.length - a.sinais.length || distancia(b) - distancia(a),
  );
  const topo = ordenadas.slice(0, 6);

  const colunas = [
    { chave: "Abandono", titulo: "Abandono" },
    { chave: "Distorção", titulo: "Distorção idade-série" },
    { chave: "Adequação", titulo: "Adequação docente" },
  ];
  const referencia = (chave: string) => {
    for (const e of escolas) {
      const m = e.medidas.find((x) => x.indicador.startsWith(chave));
      if (m) return m.referencia;
    }
    return null;
  };
  const celula = (e: (typeof escolas)[number], chave: string) => {
    const medida = e.medidas.find((x) => x.indicador.startsWith(chave));
    if (!medida) return `<td class="r">&mdash;</td>`;
    const fora = e.sinais.some((x) => x.indicador.startsWith(chave));
    return `<td class="r"${fora ? ' style="color:var(--red);font-weight:800"' : ""}>${pct(medida.valor)}</td>`;
  };

  return `<div class="sec-label" style="margin-top:.2in">Por onde começar &middot; escolas mais distantes da mediana da própria rede</div>
    <table class="tb">
      <tr><th>Escola</th><th class="r">Matrículas</th>${colunas
        .map((c) => {
          const ref = referencia(c.chave);
          return `<th class="r">${c.titulo}${ref != null ? `<br><span style="font-weight:400;letter-spacing:0;text-transform:none">rede ${pct(ref)}</span>` : ""}</th>`;
        })
        .join("")}</tr>
      ${topo
        .map(
          (e) => `<tr><td><b>${esc(e.nome)}</b> <span class="micro">INEP ${esc(e.codigo)}</span></td>
            <td class="r">${e.matriculas != null ? int(e.matriculas) : "&mdash;"}</td>${colunas.map((c) => celula(e, c.chave)).join("")}</tr>`,
        )
        .join("")}
    </table>
    <p class="small mt-1">Em vermelho, o indicador pior que a mediana das escolas da rede &mdash; abandono e
    distorção acima, adequação docente abaixo. <b>${int(comSinal.length)} das ${int(escolas.length)} escolas</b> têm
    ao menos um; o Dossiê das Escolas abre todas, uma a uma.</p>`;
}

// ── Páginas ─────────────────────────────────────────────────────────────────

/**
 * A frase da capa diz de que o número é feito. "Cenário otimizado" não dizia
 * nada — e era a frase que acompanhava o maior número do documento.
 */
function descricaoDoPotencial(parcelas: RelatorioFundeb["projecao"]["parcelas"]): string {
  const nomes: Record<string, string> = {
    vaar: "VAAR a recuperar",
    lacunas: "lacunas de declaração ao Censo",
    matriculas: "cenário de matrículas de um ano",
  };
  const lista = (parcelas ?? []).map((p) => (p.natureza === "habilitado" ? "VAAR já habilitado" : nomes[p.chave])).filter(Boolean);
  if (!lista.length) return "Potencial sobre a receita atual do município. A conta está aberta na Parte I.";
  const juntas = lista.length === 1 ? lista[0] : `${lista.slice(0, -1).join(", ")} e ${lista[lista.length - 1]}`;
  return `${lista.length === 1 ? "Vem de" : "Soma de"} ${juntas}. A conta de cada parcela está aberta na Parte I.`;
}

/**
 * A receita projetada de um exercício: a de hoje, mais a evolução do fundo até
 * lá (`fundeb-evolucao-do-fundo.ts`), mais o ganho do trabalho. É o número que a
 * prefeitura vai comparar no ano seguinte — e a composição fica aberta na Parte I.
 */
function evolucaoDoMunicipio(i: LevantamentoTemplateInput): EvolucaoDoFundo | null {
  return evolucaoDoFundo(serieHistorica(i).map((a) => ({ ano: a.ano, contribuicao: a.contribuicao })));
}

function receitaProjetada(i: LevantamentoTemplateInput, ano: number, ganho: number): number {
  const exercicio = i.relatorio.identificacao.exercicio;
  return i.relatorio.receitas.totalReceitas + evolucaoEm(evolucaoDoMunicipio(i), ano - exercicio) + ganho;
}

function paginaCapa(i: LevantamentoTemplateInput): string {
  const { relatorio: r, logoDataUri } = i;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const exercicio = id.exercicio;
  const responsavel = r.parametros?.responsavelTecnico ?? "Adriel Tavares";

  // Com o Padrão Global calculado, a capa lidera pelo **próximo ciclo**, no
  // ritmo de alta performance (o melhor ano do maior caso atendido): prefeitura
  // contrata por um ano, e o número que decide a contratação é o que entra com
  // o próximo Censo. Capa e sumário falam só desse ano — decisão do dono em
  // 2026-11-30. Os três ciclos e o conservador seguem abertos na Parte I.
  const global =
    r.projecao.otimista?.base === "global" && r.projecao.otimista.tresAnos.total > r.projecao.totalGanho
      ? r.projecao.otimista
      : null;

  // "+R$ 0,00 mi" como cereja da capa é pior que não ter cereja: o município
  // sem projeção apurada recebe a receita do exercício como âncora, e o texto
  // diz por que o outro número não está ali.
  const temGanho = r.projecao.totalGanho > 0;
  const ano1 = global?.exercicioPrimeiro ?? exercicio + 2;
  const ano3 = global?.exercicioTerceiro ?? exercicio + 4;
  const projetada1 = global ? receitaProjetada(i, ano1, global.umAno.total) : 0;

  const marca = logoDataUri
    ? `<img src="${logoDataUri}" alt="" style="width:.42in;height:.42in;border-radius:8px">`
    : "";

  return `<section class="page cover">
  <div class="cover-top">
    <div style="display:flex;align-items:center;gap:.13in">
      ${marca}
      <div>
        <div style="font-size:15pt;font-weight:700;letter-spacing:-.02em;line-height:1;color:var(--navy)">Global Sync</div>
        <div style="margin-top:.04in;font-size:7.2pt;color:var(--muted)">Global Company Consultorias</div>
      </div>
    </div>
    <span class="conf">Documento confidencial</span>
  </div>

  <div class="cover-mid">
    <span class="cover-tag">Análise corporativa FUNDEB &middot; exercício ${exercicio}</span>
    <h1>Diagnóstico<br>e análise corporativa<br><span class="thin">do FUNDEB</span></h1>
    <p class="cover-sub">Leitura executiva, financeira e comparativa da rede municipal de ensino,
    com base oficial FNDE, INEP, IBGE e SICONFI consolidada no Global Sync.</p>

    <div class="cover-muni">
      <em>Município analisado</em>
      <b>${esc(municipio)}</b>
    </div>

    ${
      ehDf(i)
        ? capaDoDistritoFederal(i)
        : global
        ? `<div class="cover-hero" data-capa-destaque>
      <em>Receita FUNDEB projetada &middot; ${ano1}</em>
      <div class="val">
        <b>${brlCompact(projetada1)}</b>
        <i>+${pct(share(projetada1 - r.receitas.totalReceitas, r.receitas.totalReceitas))} sobre ${exercicio}</i>
      </div>
      <p>A receita do exercício de ${ano1}, projetada sobre a base oficial com a rede crescendo no ritmo de
      alta performance das redes atendidas pela Global. A conta de cada parcela está aberta na Parte I.</p>
    </div>

    <div class="cover-kpis">
      <div class="ckpi"><em>Receita FUNDEB ${exercicio}</em><b>${brlCompact(r.receitas.totalReceitas)}</b><span>base oficial do exercício</span></div>
      <div class="ckpi"><em>A mais em ${ano1}</em><b>+${brlCompact(projetada1 - r.receitas.totalReceitas)}</b><span>sobre a receita de ${exercicio}</span></div>
    </div>`
        : temGanho
        ? `<div class="cover-hero" data-capa-destaque>
      <em>Potencial de incremento &middot; ${r.projecao.exercicioDoGanho ? `a partir de ${r.projecao.exercicioDoGanho}` : `exercício ${exercicio + 1}`}</em>
      <div class="val">
        <b>+${brlCompact(r.projecao.totalGanho)}</b>
        <i>+${pct(r.projecao.ganhoPercentual)} sobre ${exercicio}</i>
      </div>
      <p>${descricaoDoPotencial(r.projecao.parcelas)}</p>
    </div>

    <div class="cover-kpis">
      <div class="ckpi"><em>Receita FUNDEB ${exercicio}</em><b>${brlCompact(r.receitas.totalReceitas)}</b><span>base oficial do exercício</span></div>
      ${
        r.projecao.otimista && r.projecao.otimista.tresAnos.total > r.projecao.totalGanho
          ? `<div class="ckpi"><em>${
              r.projecao.otimista.base === "global"
                ? `Padrão Global até ${r.projecao.otimista.exercicioTerceiro ?? exercicio + 3}`
                : `Cenário otimista até ${exercicio + 3}`
            }</em><b>+${brlCompact(r.projecao.otimista.tresAnos.total)}</b><span>${
              r.projecao.otimista.base === "global" ? "no ritmo dos municípios atendidos pela Global" : "teto deste município em três anos"
            }</span></div>`
          : `<div class="ckpi"><em>Estimativa ${exercicio + 1}</em><b>${brlCompact(r.projecao.totalProjetado)}</b><span>receita total no cenário</span></div>`
      }
    </div>`
        : `<div class="cover-hero">
      <em>Receita FUNDEB &middot; exercício ${exercicio}</em>
      <div class="val"><b>${brlCompact(r.receitas.totalReceitas)}</b></div>
      <p>A projeção do próximo ciclo não foi apurada nesta emissão. O relatório traz a composição
      da receita, a série histórica e os pontos de conferência, sem estimar o que a base não sustenta.</p>
    </div>`
    }
  </div>

  <div class="cover-bot">
    <div>
      <b>${esc(responsavel)} &middot; Responsável Técnico</b>
      Global Company Consultorias
    </div>
    <div style="text-align:right">
      <b>Emitido em ${dataCurta(r.geradoEm)}</b>
      Exercício de análise: ${exercicio}
    </div>
  </div>
</section>`;
}

/**
 * A parcela do VAAR no potencial — o que esta rede receberia pela mediana por
 * matrícula dos habilitados do estado. A mediana **em reais** continua impressa
 * como dado do estado, mas é o valor de um município de porte mediano: citar só
 * ela fazia a página do VAAR dizer R$ 528 mil e a Parte I dizer R$ 17,8 milhões.
 */
function parcelaDoVaar(i: LevantamentoTemplateInput) {
  return i.relatorio.projecao.parcelas?.find((p) => p.chave === "vaar" && p.valor > 0) ?? null;
}

type VaarDoPayload = NonNullable<NonNullable<LevantamentoTemplateInput["payload"]>["relatorio_dirigido_base"]>["vaar"];

/*
 * A habilitação ao VAAR do exercício seguinte sai em novembro, um mês antes do
 * valor. Sem estas três perguntas o relatório dizia "reprovado, R$ 11 mi em
 * jogo" sobre uma rede que já estava na lista do ano seguinte (Governador
 * Valadares/MG, 2026 → 2027), e calava sobre a que recebeu e ficou de fora.
 */

/** Ficou sem VAAR no exercício e já está na lista do seguinte. */
function vaarConquistado(v: VaarDoPayload | null | undefined) {
  return v && !v.beneficiario && num(v.complementacao) <= 0 && v.seguinte?.habilitado === true ? v.seguinte : null;
}

/** Recebe VAAR hoje e não está na lista do seguinte. */
function vaarEmRisco(v: VaarDoPayload | null | undefined) {
  return v && (v.beneficiario || num(v.complementacao) > 0) && v.seguinte && v.seguinte.habilitado === false ? v.seguinte : null;
}

/** As reprovadas que valem: as da lista do exercício seguinte, quando já saiu. */
function reprovadasVigentes(v: VaarDoPayload | null | undefined): string[] {
  return (v?.seguinte ? v.seguinte.reprovadas : v?.reprovadas) ?? [];
}

/** "Portaria FNDE nº 1.068/2026", a partir da fonte por extenso. */
function atoVaar(fonte: string | undefined): string {
  const m = String(fonte ?? "").match(/^(Portaria [^,]+?nº [\d.]+), de .*?(\d{4})/);
  return m ? `${m[1]}/${m[2]}` : "portaria do FNDE";
}

const nomesCondicionalidades = (r: string[]) => `${r.length === 1 ? "condicionalidade" : "condicionalidades"} ${r.join(" e ")}`;

function calendarioDoCenso(i: LevantamentoTemplateInput) {
  const c = i.payload?.relatorio_dirigido_base?.cenarioEstruturacao?.calendario;
  return c?.titulo && c.censoDaMatricula ? c : null;
}

const MESES_EXTENSO = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** "6,5 meses" — uma casa basta, e "6,4516 meses" seria falsa precisão. */
function meses(v: unknown): string {
  return `${num(v).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${num(v) === 1 ? "mês" : "meses"}`;
}

/**
 * Quando a matrícula vira receita, numa frase — o mesmo levantamento diz coisas
 * diferentes em março e em novembro, e o leitor precisa saber em qual dos dois
 * está antes de olhar qualquer número de matrícula.
 */
function fraseDoCalendario(i: LevantamentoTemplateInput): string {
  const c = calendarioDoCenso(i);
  if (!c) return "";
  const mes = MESES_EXTENSO[Number(c.emitidoEm?.slice(5, 7)) - 1] ?? "";
  const ref = dataBrDoIso(c.dataDeReferencia);
  const fracao = num(c.fracaoDoPrimeiroCiclo);
  const base = `Emitido em ${mes} &mdash; ${esc(c.titulo ?? "")}.`;
  return fracao >= 1
    ? `${base} Até a data de referência (${ref}) cabe um ano inteiro de trabalho, e a matrícula vira receita em ${c.receitaDaMatricula}.`
    : `${base} Até a data de referência do Censo ${c.censoDaMatricula} (${ref}) sobram <b>${meses(c.mesesAteReferencia)}</b> &mdash;
      ${pct(fracao * 100, 0)} de um ano de trabalho &mdash;, e a matrícula desse ciclo vira receita em <b>${c.receitaDaMatricula}</b>.
      Por isso a parcela de matrícula do primeiro ciclo é proporcional ao tempo.`;
}

function dataBrDoIso(iso: string | undefined): string {
  const m = (iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** "Padrão Global" quando o otimista vem dos casos; "Otimista" no caso contrário. */
function rotuloDoOtimista(o: RelatorioFundeb["projecao"]["otimista"]): string {
  return o?.base === "global" ? "Padrão Global" : "Otimista";
}

interface Achado {
  valor: string;
  titulo: string;
  texto: string;
  pagina: number;
  tom: "risco" | "oportunidade";
}

/**
 * O que este levantamento encontrou — os achados do município, no sumário.
 *
 * O sumário dizia quanto o município recebe e como o documento se organiza,
 * mas quem só lê a segunda página saía sem saber o que há de específico ali.
 * Cada achado é um número que já está no relatório, com a página onde ele se
 * abre: nada aqui é calculado de novo, e nada é projeção. A ordem é a de quanto
 * custa não olhar — parcela perdida inteira, obrigação a vencer no ano, e só
 * depois o que é oportunidade.
 */
function achadosDoMunicipio(i: LevantamentoTemplateInput): Achado[] {
  const r = i.relatorio;
  const id = r.identificacao;
  const base = i.payload?.relatorio_dirigido_base;
  const achados: Achado[] = [];

  // 1. VAAR zerado: a parcela que se perde inteira.
  const v = base?.vaar;
  const reprovadas = reprovadasVigentes(v);
  const conquistado = vaarConquistado(v);
  const emRisco = vaarEmRisco(v);
  if (conquistado) {
    const antes = (v?.reprovadas ?? []) as string[];
    achados.push({
      valor: parcelaDoVaar(i) ? brlCompact(parcelaDoVaar(i)?.valor) : "VAAR",
      titulo: `de VAAR em ${conquistado.exercicio}`,
      texto: `Sem VAAR em ${id.exercicio}${antes.length ? ` (${nomesCondicionalidades(antes)})` : ""}, a rede entrou na lista de habilitados de ${conquistado.exercicio} (${atoVaar(conquistado.fonte)}). Estimativa com o rateio dividido entre a lista maior; o valor oficial sai na portaria de estimativas.`,
      pagina: 5,
      tom: "oportunidade",
    });
  } else if (emRisco) {
    achados.push({
      valor: brlCompact(v?.complementacao),
      titulo: `de VAAR em risco em ${emRisco.exercicio}`,
      texto: `Recebido em ${id.exercicio}, não se repete: a rede ficou fora da lista de habilitados de ${emRisco.exercicio} (${atoVaar(emRisco.fonte)})${reprovadas.length ? `, na ${nomesCondicionalidades(reprovadas)}` : emRisco.semEvolucao ? ", por não evoluir nos indicadores" : ""}.`,
      pagina: 5,
      tom: "risco",
    });
  } else if (r.receitas.complementacaoVAAR <= 0 && v && reprovadas.length) {
    const mediana = num(v.referencia?.medianaUf);
    const emJogo = parcelaDoVaar(i);
    achados.push({
      valor: "R$ 0",
      titulo: `de VAAR em ${id.exercicio}`,
      texto: `Reprovado ${reprovadas.length === 1 ? "na condicionalidade" : "nas condicionalidades"} ${reprovadas.join(" e ")}${v.seguinte ? ` também na lista de ${v.seguinte.exercicio}` : ""}${
        emJogo
          ? `; pela mediana por matrícula dos habilitados do estado, são ${brlCompact(emJogo.valor)} por ano em jogo`
          : mediana > 0
            ? `; os habilitados do estado receberam, na mediana, ${brlCompact(mediana)}`
            : ""
      }.`,
      pagina: 5,
      tom: "risco",
    });
  }

  // 2. Quanto tempo sobra até o Censo — é o que decide se o ganho é deste ciclo.
  const cal = calendarioDoCenso(i);
  if (cal) {
    const fracao = num(cal.fracaoDoPrimeiroCiclo);
    achados.push({
      valor: meses(cal.mesesAteReferencia),
      titulo: ehDf(i)
        ? `até o Censo ${cal.censoDaMatricula}, a próxima coleta da rede distrital`
        : `até o Censo ${cal.censoDaMatricula} — a matrícula vira receita em ${cal.receitaDaMatricula}`,
      texto: ehDf(i)
        ? "No DF a coleta não muda o total do fundo, que é todo do GDF; muda o valor por aluno e o retrato de atendimento que o VAAR lê."
        : cal.fase === "preparacao"
          ? `Ainda há tempo para crescer a rede antes da data de referência (${dataBrDoIso(cal.dataDeReferencia)}).`
          : cal.fase === "reta-final"
            ? "Só cabe o que é rápido: EJA, AEE e jornada integral já praticada."
            : `O Censo ${num(cal.censoDaMatricula) - 1} já não muda o FUNDEB de ${cal.censoDaMatricula}. Começando agora, cabem ${pct(fracao * 100, 0)} de um ano de trabalho até o próximo.`,
      pagina: 16,
      tom: "risco",
    });
  }

  // 3. Vinculação abaixo do mínimo no ano em curso — ainda dá tempo.
  const vinc = apurarVinculacoesNoAno(i);
  if (vinc?.abaixo.length) {
    const pior = [...vinc.abaixo].sort((x, y) => vinc.aplicado(x) - (x.minimo ?? 0) - (vinc.aplicado(y) - (y.minimo ?? 0)))[0];
    achados.push({
      valor: pct(vinc.aplicado(pior), 1),
      titulo: `${minusculaInicial(pior.nome)}, até o ${vinc.a.bimestre}º bimestre`,
      texto: `O mínimo anual é ${pct(pior.minimo ?? 0, 0)}: faltam ${pct((pior.minimo ?? 0) - vinc.aplicado(pior), 1).replace("%", "")} pontos a aplicar até dezembro.`,
      pagina: 10,
      tom: "risco",
    });
  } else if (vinc?.inconsistentes.length) {
    const l = vinc.inconsistentes[0];
    achados.push({
      valor: pct(l.rreoInconsistente as number, 1).replace(/^-/, "−"),
      titulo: `${minusculaInicial(l.nome)} declarada no RREO do ${vinc.a.bimestre}º bimestre`,
      texto: "Percentual impossível de aplicação: erro de preenchimento no Anexo 14, a retificar antes do fechamento.",
      pagina: 10,
      tom: "risco",
    });
  } else if (vinc?.divergentes.length) {
    const d = vinc.divergentes[0];
    achados.push({
      valor: `${pct(Math.abs((d.rreo as number) - (d.siope as number)), 1).replace("%", "")} p.p.`,
      titulo: "entre o que foi declarado ao Tesouro e ao FNDE",
      texto: `${d.nome}: ${pct(d.rreo as number, 2)} no RREO e ${pct(d.siope as number, 2)} no SIOPE, no mesmo bimestre.`,
      pagina: 10,
      tom: "risco",
    });
  }

  // 3. Despesa de pessoal: só entra a partir do limite de alerta (90% do máximo).
  const siconfi = i.payload?.fiscal?.siconfi;
  const pessoal = num(siconfi?.percentual_despesa_pessoal);
  const limite = num(siconfi?.limite_maximo_pessoal) || 54;
  if (pessoal > limite * 0.9 && pessoal <= 100) {
    const faixa = pessoal > limite ? `acima do limite máximo de ${pct(limite, 0)}` : pessoal > limite * 0.95 ? `acima do limite prudencial de ${pct(limite * 0.95, 1)}` : `acima do limite de alerta de ${pct(limite * 0.9, 1)}`;
    achados.push({
      valor: pct(pessoal, 1),
      titulo: "da receita corrente líquida em pessoal",
      texto: `Está ${faixa} da LRF. Receita nova do fundo financia a folha da educação sem pressionar esse limite.`,
      pagina: 10,
      tom: "risco",
    });
  }

  // 4. VAAT: quem está perto da borda, de um lado ou de outro.
  const t = base?.vaat;
  const habilitacao = (t?.habilitacao ?? r.perfilComercial?.habilitacaoVaat ?? "").trim();
  const recebeVaat = num(t?.complementacao) > 0;
  const distancia = num(t?.distanciaPercentual);
  const folga = num(t?.folgaPercentual);
  const paraEntrarNoVaat = num(base?.cenarioEstruturacao?.impactoFinanceiroIndicativo?.equivalentesParaEntrarNoVaat);
  if (vaatInabilitado(habilitacao)) {
    achados.push({
      valor: "Inabilitado",
      titulo: `ao VAAT de ${id.exercicio}`,
      texto: "Sem os dados no Siconfi e no SIOPE em 31 de agosto o VAAT não é apurado, e a complementação se perde inteira no exercício.",
      pagina: 5,
      tom: "risco",
    });
  } else if (recebeVaat && distancia > 0 && distancia < 10) {
    achados.push({
      valor: pct(distancia, 1),
      titulo: "de distância até o VAAT-MIN",
      texto: `Alta de arrecadação por aluno dessa ordem zera a complementação de ${brlCompact(t?.complementacao)} — visível com dois anos de antecedência.`,
      pagina: 5,
      tom: "risco",
    });
  } else if (!recebeVaat && folga > 0 && folga < 10) {
    achados.push({
      valor: pct(folga, 1),
      titulo: "acima do VAAT-MIN — fora da faixa por pouco",
      texto:
        paraEntrarNoVaat > 0
          ? `Faltam ${int(paraEntrarNoVaat)} matrículas-equivalentes para a rede entrar na faixa. Cruzado esse ponto, cada matrícula nova passa a valer o VAAT-MIN inteiro.`
          : "Se o mínimo nacional subir mais que a arrecadação por aluno da rede, o município passa a ter direito à complementação — e só recebe quem estiver habilitado.",
      pagina: 5,
      tom: "oportunidade",
    });
  }

  // 5. Lacuna de declaração com valor apurado.
  const ganho = base?.ganho;
  if (ganho && num(ganho.total) > 0) {
    const maior = [...(ganho.componentes ?? [])].sort((a, b) => num(b.valor) - num(a.valor))[0];
    achados.push({
      valor: `+${brlCompact(ganho.total)}`,
      titulo: "por ano em lacuna de declaração ao Censo",
      texto: `${maior?.titulo ? `${maior.titulo}: é` : "É"} o que o fundo pagaria a mais se a declaração alcançasse a mediana nacional.`,
      pagina: 8,
      tom: "oportunidade",
    });
  }

  // 6. Piso do magistério.
  const rem = base?.remuneracao;
  if (rem && rem.confiavel !== false && num(rem.abaixoDoPisoPct) >= 10) {
    achados.push({
      valor: pct(rem.abaixoDoPisoPct, 1),
      titulo: "do magistério abaixo do piso nacional",
      texto: `${int(rem.abaixoDoPiso)} de ${int(rem.magisterio)} profissionais, na declaração de ${ou(rem.ano, "—")} ao SIOPE, com o salário proporcionalizado à jornada.`,
      pagina: 11,
      tom: "risco",
    });
  }

  // 7. Escolas fora da mediana da própria rede.
  const escolas = i.inteligencia?.escolas ?? [];
  const comSinal = escolas.filter((e) => e.sinais.length > 0).length;
  if (escolas.length >= 4 && comSinal > 0) {
    achados.push({
      valor: `${int(comSinal)} de ${int(escolas.length)}`,
      titulo: "escolas com indicador pior que a mediana da rede",
      texto: "Abandono, distorção idade-série ou adequação docente. A lista das mais distantes diz por onde começar.",
      pagina: 9,
      tom: "oportunidade",
    });
  }

  return achados.slice(0, 4);
}

function blocoAchados(i: LevantamentoTemplateInput): string {
  const achados = achadosDoMunicipio(i);
  // Um achado sozinho não sustenta um bloco: fica parecendo que só havia aquilo.
  if (achados.length < 2) return "";
  return `<div class="sec-label" style="margin-top:.2in">O que este levantamento encontrou em ${esc(i.relatorio.identificacao.municipioNome)}</div>
    <div class="grid-2" style="gap:.1in">
      ${achados
        .map(
          (a) => `<div class="card" style="padding:.1in .13in;border-left:.045in solid ${a.tom === "risco" ? "var(--red)" : "var(--teal)"}">
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:.1in">
          <b style="font-size:14pt;letter-spacing:-.02em;line-height:1;color:${a.tom === "risco" ? "var(--red)" : "var(--good)"};white-space:nowrap">${a.valor}</b>
          <span class="micro" style="white-space:nowrap">pág. ${a.pagina}</span>
        </div>
        <div style="margin-top:.035in;font-size:8pt;font-weight:800;color:var(--navy);line-height:1.2">${esc(a.titulo)}</div>
        <p style="margin-top:.03in;font-size:7.4pt;line-height:1.36;color:#48585f">${esc(a.texto)}</p>
      </div>`,
        )
        .join("")}
    </div>`;
}

function paginaSumario(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const rec = r.receitas;
  const perfil = r.perfilComercial;
  const total = rec.totalReceitas;

  const composicao = barras([
    { nome: "Redistribuição do fundo", valor: rec.receitaContribuicaoMunicipal, rotulo: pct(share(rec.receitaContribuicaoMunicipal, total)) },
    { nome: "União · VAAF", valor: rec.complementacaoVAAF, rotulo: pct(share(rec.complementacaoVAAF, total)) },
    { nome: "União · VAAT", valor: rec.complementacaoVAAT, rotulo: pct(share(rec.complementacaoVAAT, total)) },
    { nome: "União · VAAR", valor: rec.complementacaoVAAR, rotulo: pct(share(rec.complementacaoVAAR, total)), vermelho: rec.complementacaoVAAR <= 0 },
  ]);

  const vaarZerado = rec.complementacaoVAAR <= 0;

  // O KPI que ficava aqui se chamava "Já evidenciado" e mostrava
  // `projecaoRecuperavel` — multiplicadores fixos (1,40 / 1,30 / 1,25) iguais
  // para todo município do país. "Evidenciado" quer dizer comprovado, e o
  // gestor lia "esse dinheiro já existe e estou perdendo". Nada ali saía de
  // base nenhuma. Agora o número é apurado sobre o dado do próprio município.
  const ganho = i.payload?.relatorio_dirigido_base?.ganho ?? null;
  const ganhoTotal = ganho?.total ?? 0;
  // "Sem lacuna" era a leitura crua do dado e a pior manchete possível numa
  // peça comercial: o gestor lia "não há nada a fazer aqui". O fato é o mesmo
  // — a rede declara na mediana nacional ou acima —, mas o que ele significa
  // é outro: a base está limpa, então o ganho vem de crescer a rede, não de
  // corrigir cadastro. Isso é notícia boa, e precisa ser dita como tal.
  const kpiGanho =
    ganho && ganhoTotal > 0
      ? kpi(
          "Ganho apurado",
          `+${brlCompact(ganhoTotal)}`,
          "lacunas de declaração, com fonte",
          "up",
        )
      : ganho
        ? kpi("Base cadastral", "íntegra", "declara na mediana nacional ou acima")
        : kpi("Base cadastral", "—", "matrícula ponderada não disponível");

  // As duas frases abaixo eram fixas. "Vetores de trabalho: condicionalidades
  // de desempenho e regularidade informacional para VAAR" saía igual para quem
  // já estava habilitado, e "recuperar matrícula perdida no Censo, habilitar o
  // VAAR" saía até para município cuja reprovação é do estado e que nenhuma
  // ação local reverte. Prometer o que não se pode entregar é o mesmo defeito
  // do antigo "Já evidenciado", em prosa.
  const v = i.payload?.relatorio_dirigido_base?.vaar ?? null;
  const reprovadas = reprovadasVigentes(v);
  const conquistado = vaarConquistado(v);
  const emRisco = vaarEmRisco(v);

  const vetorDeTrabalho = ehDf(i)
    ? "Vetores de trabalho: as condicionalidades do VAAR, única parcela que o trabalho na rede move no DF, e a conformidade das vinculações da educação."
    : !v
    ? "Vetores de trabalho: conferência cadastral do Censo e acompanhamento das vinculações da educação."
    : conquistado
      ? `Vetores de trabalho: o VAAR de ${conquistado.exercicio} está conquistado &mdash; manter as cinco condicionalidades e a evolução dos indicadores, que decidem o rateio &mdash; e a conferência cadastral do Censo.`
      : emRisco
        ? `Vetores de trabalho: recuperar a habilitação ao VAAR, perdida para ${emRisco.exercicio}${reprovadas.length ? ` (${nomesCondicionalidades(reprovadas)})` : ""}, e a conferência cadastral do Censo.`
    : !v.seguinte && v.condIVEstadual
      ? `Vetor de trabalho: a reprovação no VAAR vem da condicionalidade IV, avaliada <b>no estado</b> &mdash; nenhuma ação municipal a reverte neste ciclo.`
      : reprovadas.length
        ? `Vetores de trabalho: ${reprovadas.length === 1 ? "a condicionalidade" : "as condicionalidades"} <b>${reprovadas.join(", ")}</b> do VAAR e a conferência cadastral do Censo.`
        : v.habilitadoSemRepasse
          ? "Vetor de trabalho: o município está habilitado ao VAAR, mas o rateio é proporcional ao avanço em atendimento e aprendizagem &mdash; o que falta é resultado medido, não habilitação."
          : "Vetores de trabalho: manutenção das condicionalidades do VAAR já cumpridas e conferência cadastral do Censo.";

  const maiorParcela = [...(ganho?.componentes ?? [])].sort((a, b) => num(b.valor) - num(a.valor))[0];

  const alavanca =
    ganhoTotal > 0 && maiorParcela
      ? `A maior parcela verificável está em <b>${esc(String(maiorParcela.titulo ?? ""))}</b>, que vale
      <b>+${brlCompact(ganhoTotal)}</b> por ano se a declaração alcançar a mediana nacional &mdash; conferência
      de Censo, não obra nem contratação.`
      : v && reprovadas.length && !v.condIVEstadual
        ? `Com a declaração cadastral já na mediana nacional, a alavanca que resta é a habilitação ao VAAR:
      ${reprovadas.length === 1 ? "a condicionalidade" : "as condicionalidades"} <b>${reprovadas.join(", ")}</b>.`
        : "Sem lacuna cadastral e sem condicionalidade pendente, o ganho passa a depender de resultado educacional medido &mdash; expansão de jornada integral e de matrícula, que mudam a rede antes de mudar o repasse.";

  return `<section class="page content-page">
  ${cabecalho(municipio, "Sumário executivo")}
  <div class="page-body">
    <div class="kicker">Sumário executivo</div>
    <h2>O que os números dizem &mdash;<br>e onde está a alavanca</h2>

    <p class="lede">${ehDf(i) ? `${GESTOR_DF}.` : `Gestor municipal de ${esc(municipio)}: ${ou(id.prefeito, "gestor não identificado na base")}.`}
    Este relatório organiza a leitura do FUNDEB de ${id.exercicio} em linguagem direta: quanto o município
    recebeu, qual a estimativa para o próximo ciclo e o que precisa ser conferido nas bases oficiais
    antes de qualquer decisão.</p>

    <div class="grid-4 mt-2">
      ${kpi(`Receita ${id.exercicio}`, brlCompact(rec.totalReceitas), "base oficial do ano")}
      ${
        ehDf(i)
          ? kpisDoDistritoFederal(i)
          : r.projecao.otimista?.base === "global" && r.projecao.otimista.tresAnos.total > r.projecao.totalGanho
          ? (() => {
              const o = r.projecao.otimista!;
              const a1 = o.exercicioPrimeiro ?? id.exercicio + 2;
              const v1 = receitaProjetada(i, a1, o.umAno.total);
              return `${kpi(`Receita projetada ${a1}`, brlCompact(v1), `+${pct(share(v1 - rec.totalReceitas, rec.totalReceitas))} sobre ${id.exercicio}`, "up")}
      ${kpi(`A mais em ${a1}`, `+${brlCompact(v1 - rec.totalReceitas)}`, `sobre a receita de ${id.exercicio}`)}`;
            })()
          : `${
        r.projecao.totalGanho > 0
          ? kpi("Ganho potencial", `+${brlCompact(r.projecao.totalGanho)}`, `+${pct(r.projecao.ganhoPercentual)} sobre o exercício atual`, "up")
          : kpi("Ganho potencial", "—", "projeção não apurada nesta emissão")
      }
      ${
        r.projecao.otimista && r.projecao.otimista.tresAnos.total > r.projecao.totalGanho
          ? kpi(
              `${rotuloDoOtimista(r.projecao.otimista)} até ${r.projecao.otimista.exercicioTerceiro ?? id.exercicio + 3}`,
              `+${brlCompact(r.projecao.otimista.tresAnos.total)}`,
              `+${pct(r.projecao.otimista.tresAnos.percentual)} &middot; ${r.projecao.otimista.base === "global" ? "ritmo dos casos da Global" : "teto deste município"}`,
            )
          : kpi(`Estimativa ${id.exercicio + 1}`, brlCompact(r.projecao.totalProjetado), "receita com o potencial identificado")
      }`
      }
      ${ehDf(i) ? "" : kpiGanho}
    </div>

    <div class="grid-2 mt-2">
      <div class="card">
        <h3>Leitura executiva</h3>
        <p style="font-size:8.2pt;line-height:1.45;color:#33454f">
        &bull; ${ehDf(i) ? `Ente: <span class="strong">${GESTOR_DF}</span>` : `Gestor identificado na base atual: <span class="strong">${ou(id.prefeito)}${id.partido && id.partido !== "Nao informado" ? ` (${esc(id.partido)})` : ""}</span>`}.<br>
        &bull; Habilitação VAAT no exercício ${id.exercicio}: <span class="strong">${ou(perfil?.habilitacaoVaat, "não informada")}</span>.<br>
        &bull; VAAR atual: <span class="strong">R$ ${brl(rec.complementacaoVAAR)}</span>${
          conquistado
            ? ` &mdash; e <span class="strong">habilitado para ${conquistado.exercicio}</span> (${atoVaar(conquistado.fonte)}).`
            : emRisco
              ? ` &mdash; <span class="strong">fora da lista de ${emRisco.exercicio}</span>.`
              : vaarZerado
                ? " &mdash; o município não captura a complementação de resultado."
                : "."
        }<br>
        &bull; ${vetorDeTrabalho}</p>
      </div>
      <div class="card">
        <h3>Composição da receita ${id.exercicio}</h3>
        ${composicao}
        <p class="micro" style="margin-top:.05in">Total: R$ ${brl(total)} &middot; ${esc(id.fonte)}</p>
      </div>
    </div>

    <div class="insight mt-2">
      <h3>A alavanca em uma frase</h3>
      <p style="font-size:8.6pt;line-height:1.42">${ehDf(i) ? alavancaDoDistritoFederal(i) : `${pct(share(rec.receitaContribuicaoMunicipal, total), 0)} da receita vem da redistribuição do
      fundo estadual, proporcional à matrícula ponderada${
        vaarConquistado(i.payload?.relatorio_dirigido_base?.vaar)
          ? ` &mdash; e a fatia que premia resultado (VAAR), zerada em ${id.exercicio}, já está <span class="strong">habilitada para ${vaarConquistado(i.payload?.relatorio_dirigido_base?.vaar)?.exercicio}</span>`
          : vaarZerado
            ? ' &mdash; e a fatia que premia resultado (VAAR) está <span class="strong">zerada</span>'
            : ""
      }.
      ${alavanca}`}</p>
    </div>

    ${blocoAchados(i)}

    <div class="sec-label" style="margin-top:.2in">Como este relatório está organizado</div>
    <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:.1in">
      ${[
        ["I", "Receita e projeção", `composição ${id.exercicio} e cenário ${id.exercicio + 1}`],
        ["II", "Série histórica", "evolução por exercício"],
        ["III", "Rede e qualidade", "Censo, IDEB e infraestrutura"],
        ["IV", "Fiscal e sistemas", "LRF e situação MEC/FNDE"],
        ["V", `Cenário ${id.exercicio + 1}`, "frentes e faixa de ganho"],
      ]
        .map(
          ([n, t, s]) => `<div class="card" style="padding:.1in .11in"><b style="color:var(--teal);font-size:9pt">${n}</b>
        <p style="font-size:7.4pt;line-height:1.3;color:#33454f;margin-top:.03in"><b style="color:var(--navy)">${t}</b><br>${s}</p></div>`,
        )
        .join("")}
    </div>
    <p class="micro" style="margin-top:.08in">Depois da Parte V: <b>como a Global Company atua</b> em cada frente, com a
    janela legal de cada uma, e <b>a decisão e o prazo</b> &mdash; a data que o calendário do Censo impõe a este exercício.</p>
  </div>
  ${rodape(pagina)}
</section>`;
}

function paginaReceita(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const rec = r.receitas;
  const total = rec.totalReceitas;
  const demo = i.payload?.demografia;
  const fiscal = i.payload?.fiscal;
  const populacao = num(demo?.populacao);
  const perfil = r.perfilComercial;
  const anoPib = String(i.payload?.relatorio_dirigido_base?.perfilIBGE?.pibAnoReferencia ?? "").trim();
  const rclAjustada = num(fiscal?.siconfi?.rcl_ajustada) || num(fiscal?.siconfi?.rcl);
  // `censoEscolar.totalMatriculas` é da rede **pública** (municipal + estadual)
  // apesar do rótulo da fonte dizer "municipal". O recorte municipal correto
  // é o do perfil comercial — é ele que divide a receita do FUNDEB municipal.
  const matriculasMunicipais = num(perfil?.matriculasMunicipais);

  const linhas: Array<[string, number, boolean]> = [
    ["Redistribuição do fundo estadual", rec.receitaContribuicaoMunicipal, false],
    ["Complementação da União — VAAF", rec.complementacaoVAAF, false],
    ["Complementação da União — VAAT", rec.complementacaoVAAT, false],
    ["Complementação da União — VAAR", rec.complementacaoVAAR, rec.complementacaoVAAR <= 0],
  ];

  return `<section class="page content-page">
  ${cabecalho(municipio, `Parte I · Receita ${id.exercicio}`)}
  <div class="page-body">
    <div class="kicker">Parte I &middot; Receita e identificação</div>

    <div class="sec-label">Composição das receitas do FUNDEB &mdash; exercício ${id.exercicio}</div>
    <table class="tb">
      <tr><th>Componente da receita</th><th class="r">Valor estimado (R$)</th><th class="r">Participação</th></tr>
      ${linhas
        .map(
          ([rotulo, valor, alerta]) => `<tr><td>${rotulo}</td><td class="r">${
            alerta ? `<b style="color:var(--red)">${brl(valor)}</b>` : brl(valor)
          }</td><td class="r">${pct(share(valor, total))}</td></tr>`,
        )
        .join("")}
      <tr class="total"><td>Total de receitas</td><td class="r">${brl(total)}</td><td class="r">100,0%</td></tr>
    </table>
    ${(() => {
      // Este parágrafo já existiu como conjectura ("a ausência pode estar
      // ligada às condições de habilitação"). Desde que o dataset do VAAR
      // entrou, a razão é conhecida por município e nomeada aqui.
      if (rec.complementacaoVAAR > 0) return "";
      const v = i.payload?.relatorio_dirigido_base?.vaar;
      const reprovadas = (v?.reprovadas ?? []) as string[];
      const conquistado = vaarConquistado(v);
      if (conquistado) {
        return `<p class="small mt-1">O município não recebeu VAAR em ${ou(v?.exercicio, "")}${reprovadas.length ? `, reprovado ${reprovadas.length === 1 ? "na condicionalidade" : "nas condicionalidades"} <b>${reprovadas.join(", ")}</b>` : ""},
    e <b>já está habilitado para ${conquistado.exercicio}</b> (${atoVaar(conquistado.fonte)})&nbsp;&mdash; detalhamento na página seguinte.</p>`;
      }
      if (!v || !reprovadas.length) {
        return `<p class="small mt-1">O município não captura hoje a complementação VAAR (vinculada a
    resultados). A Parte I detalha as condicionalidades de habilitação.</p>`;
      }
      return `<p class="small mt-1">O município <b>não captura a complementação VAAR</b> porque foi reprovado
    ${reprovadas.length === 1 ? "na condicionalidade" : "nas condicionalidades"}
    <b>${reprovadas.join(", ")}</b> do art. 14 da Lei nº 14.113/2020&nbsp;&mdash; detalhamento e agenda de
    correção na página seguinte.</p>`;
    })()}

    <div class="divider"></div>

    <div class="grid-2">
      <div>
        <div class="sec-label">Identificação do ente</div>
        <table class="tb">
          <tr><td>${ehDf(i) ? "Ente" : "Município"}</td><td class="r"><b>${ehDf(i) ? "Distrito Federal" : esc(municipio)}</b></td></tr>
          <tr><td>Código IBGE</td><td class="r">${esc(id.codigoIBGE)}</td></tr>
          <tr><td>${ehDf(i) ? "Gestão" : "Gestor municipal"}</td><td class="r">${ehDf(i) ? GESTOR_DF : `${ou(id.prefeito)}${id.partido && id.partido !== "Nao informado" ? ` (${esc(id.partido)})` : ""}`}</td></tr>
          <tr><td>Mesorregião</td><td class="r">${ou(id.mesorregiao)}</td></tr>
          <tr><td>Microrregião</td><td class="r">${ou(id.microrregiao)}</td></tr>
          <tr><td>Base legal</td><td class="r">Lei nº 14.113/2020 (Novo FUNDEB)</td></tr>
          <tr><td>Fonte primária</td><td class="r">${esc(id.fonte)}</td></tr>
        </table>
      </div>
      <div>
        <div class="sec-label">Perfil IBGE</div>
        <div class="grid-2" style="gap:.1in">
          ${kpi("População", populacao > 0 ? int(populacao) : "—", `estimativa ${ou(demo?.populacao_ano_referencia, "—")}`)}
          ${kpi("PIB per capita", num(fiscal?.pib_per_capita) > 0 ? `R$ ${int(fiscal?.pib_per_capita)}` : "—", `IBGE Cidades${anoPib ? ` &middot; ${esc(anoPib)}` : ""}`)}
          ${kpi("Receita corrente líquida", rclAjustada > 0 ? brlCompact(rclAjustada) : "—", "SICONFI &middot; RGF")}
          ${kpi("Matrículas municipais", matriculasMunicipais > 0 ? int(matriculasMunicipais) : "—", "Censo Escolar INEP &middot; rede municipal")}
        </div>
        ${kpi(
          "FUNDEB per capita",
          populacao > 0 ? `R$ ${brl(total / populacao)}` : "—",
          `receita ${id.exercicio} &divide; população${perfil ? ` &middot; score de potencial ${perfil.score.toFixed(2)}` : ""}`,
          "mt-1",
        )}
      </div>
    </div>

    ${blocoExecucao(i)}
  </div>
  ${rodape(pagina)}
</section>`;
}

function paginaProjecao(i: LevantamentoTemplateInput, pagina: number): string {
  if (ehDf(i)) return paginaProjecaoDoDistritoFederal(i, pagina);
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const p = r.projecao;
  // A redistribuição é a parcela que sobra do total depois das complementações.
  // Sem a linha dela a tabela somava R$ 2,7 mi nas três parcelas e fechava em
  // R$ 136 mi no total — conta que qualquer secretário de finanças refaz.
  const redistribuicaoAtual = Math.max(0, p.totalAtual - p.vaafAtual - p.vaatAtual - p.vaarAtual);
  const redistribuicaoProjetada = Math.max(0, p.totalProjetado - p.vaafProjetado - p.vaatProjetado - p.vaarProjetado);

  // A página já teve um "cronograma mensal projetado": doze linhas com o ganho
  // repartido por percentuais fixos, os mesmos para todo município. Saiu para
  // dar lugar ao cenário otimista, que é calculado na estrutura de cada um — uma
  // rampa igual para todos não diz nada sobre este.

  // As parcelas do potencial — `fundeb-ganho-composto.ts`. JSON arquivado antes
  // da composição não as traz; a página cai então para a leitura por componente.
  const parcelas = p.parcelas ?? [];
  const rotuloNatureza: Record<string, string> = { apurado: "apurado", referencia: "referência", cenario: "cenário", habilitado: "habilitado · já conquistado" };
  // O cenário otimista usa as mesmas alavancas, com as matrículas no ritmo de
  // uma em cada dez redes. Sai ao lado do potencial, parcela por parcela, para
  // ficar à vista de onde vem a diferença — e que ela é deste município.
  const otimista = p.otimista ?? null;
  const global = otimista?.base === "global";
  const anoPotencial = p.exercicioDoGanho ?? id.exercicio + 1;
  const ano1 = otimista?.exercicioPrimeiro ?? id.exercicio + 1;
  const ano3 = otimista?.exercicioTerceiro ?? id.exercicio + 3;
  const nomeOtimista = rotuloDoOtimista(otimista);
  const porAnoGlobal = num(i.payload?.relatorio_dirigido_base?.cenarioEstruturacao?.padraoGlobal?.porAno);
  const valorEm = (lista: typeof parcelas | undefined, chave: string) => lista?.find((x) => x.chave === chave)?.valor ?? 0;
  const celula = (v: number) => (v > 0 ? `+${brl(v)}` : "&mdash;");
  // A evolução do fundo só entra ao lado do otimista — o relatório sem ele lê o
  // potencial por participação, e a linha quebraria a soma de 100%.
  const evolucao = otimista ? evolucaoDoMunicipio(i) : null;
  const evol = (ano: number) => evolucaoEm(evolucao, ano - id.exercicio);
  const tabelaParcelas = parcelas.length
    ? `<div class="sec-label" style="margin-top:.16in">De onde vem o potencial${otimista ? " &mdash; e até onde este município pode ir" : ""}</div>
    <table class="tb">
      <tr><th>Parcela</th><th class="r" style="width:1.02in">${global ? "Conservador" : "Potencial"}<br><span style="font-weight:400;letter-spacing:0;text-transform:none">${anoPotencial}</span></th>${
        otimista
          ? `<th class="r" style="width:1.02in">${nomeOtimista}<br><span style="font-weight:400;letter-spacing:0;text-transform:none">${ano1}</span></th><th class="r" style="width:1.02in">${nomeOtimista}<br><span style="font-weight:400;letter-spacing:0;text-transform:none">até ${ano3}</span></th>`
          : `<th class="r" style="width:.5in">Part.</th>`
      }<th style="width:${otimista ? "2.05in" : "2.75in"}">Como foi calculada</th><th class="r" style="width:.5in">Página</th></tr>
      ${parcelas
        .map(
          (x) => `<tr><td><b>${esc(x.titulo)}</b><div class="micro" style="margin-top:.02in;text-transform:uppercase;letter-spacing:.06em">${rotuloNatureza[x.natureza] ?? ""}</div></td>
        <td class="r"><b>+${brl(x.valor)}</b></td>${
          otimista
            ? `<td class="r">${celula(valorEm(otimista.umAno.parcelas, x.chave))}</td><td class="r">${celula(valorEm(otimista.tresAnos.parcelas, x.chave))}</td>`
            : `<td class="r">${pct(share(x.valor, p.totalGanho), 0)}</td>`
        }
        <td class="micro" style="font-size:7.3pt;line-height:1.3">${esc(x.regra)}</td><td class="r">${x.pagina}</td></tr>`,
        )
        .join("")}
      ${
        evolucao && otimista
          ? `<tr><td><b>Evolução do fundo</b><div class="micro" style="margin-top:.02in;text-transform:uppercase;letter-spacing:.06em">média do município</div></td>
        <td class="r"><b>+${brl(evol(anoPotencial))}</b></td><td class="r">+${brl(evol(ano1))}</td><td class="r">+${brl(evol(ano3))}</td>
        <td class="micro" style="font-size:7.3pt;line-height:1.3">redistribuição do fundo estadual: +${pct(evolucao.taxa * 100)} ao ano, média de ${evolucao.de} a ${evolucao.ate}, sobre a contribuição de ${evolucao.ate}</td><td class="r">6</td></tr>`
          : ""
      }
      <tr class="total"><td>Total</td><td class="r">+${brl(p.totalGanho + evol(anoPotencial))}</td>${
        otimista
          ? `<td class="r">+${brl(otimista.umAno.total + evol(ano1))}</td><td class="r">+${brl(otimista.tresAnos.total + evol(ano3))}</td>`
          : `<td class="r">100%</td>`
      }<td></td><td></td></tr>
      ${
        otimista
          ? `<tr><td class="micro">receita projetada</td><td class="r micro">${brl(p.totalAtual + p.totalGanho + evol(anoPotencial))}</td><td class="r micro">${brl(p.totalAtual + otimista.umAno.total + evol(ano1))}</td><td class="r micro">${brl(p.totalAtual + otimista.tresAnos.total + evol(ano3))}</td><td></td><td></td></tr>`
          : ""
      }
    </table>
    ${
      otimista
        ? `<p class="micro mt-1">${
            global
              ? `<b>O Padrão Global não é um multiplicador:</b> são as mesmas parcelas, com a matrícula ponderada
    crescendo no ritmo que a mediana dos municípios atendidos pela Global alcançou &mdash; +${pct(porAnoGlobal * 100)} da
    rede ao ano, contra cerca de 1% da rede mediana do país. O primeiro ciclo é proporcional ao tempo até o Censo; os
    dois seguintes são anos cheios. O VAAR e a lacuna de declaração não esticam.`
              : `<b>O otimista não é um multiplicador:</b> são as mesmas parcelas, com as matrículas no
    ritmo que uma em cada dez redes do país alcançou (o potencial usa o de uma em cada quatro), por um e por três
    anos. O VAAR e a lacuna de declaração não esticam.`
          }${
      otimista.entraNoVaat
        ? ` <b>Em três anos nesse ritmo a rede cruza o VAAT-MIN e passa a receber complementação da União</b> &mdash; é
    de onde vem a maior parte do salto entre as duas colunas.`
        : ""
    }</p>`
        : ""
    }`
    : "";

  const notaNatureza = parcelas.length
    ? `<div class="note mt-1">
      <p style="font-size:7.9pt;line-height:1.4"><b>As parcelas não têm a mesma natureza</b>, e por isso saem
      separadas. <b>Apurado</b> é conta fechada sobre a matrícula que o próprio município declarou &mdash; e
      <b>não é valor perdido comprovado</b>. <b>Referência</b> é o que os habilitados do estado receberam por
      matrícula; o rateio depende da evolução de cada rede. <b>Cenário</b> é meta, com o critério impresso na Parte V.${
        parcelas.some((x) => x.natureza === "habilitado")
          ? ` <b>Habilitado</b> é o VAAR que a rede já conquistou para o exercício seguinte: a habilitação está publicada, o
      valor não &mdash; e não é ganho do trabalho.`
          : ""
      }
      Nenhuma é receita garantida; todas têm conta que se refaz.</p>
    </div>`
    : `<div class="note mt-1">
      <p style="font-size:7.9pt;line-height:1.4">${
        p.totalGanho > 0
          ? "A projeção desta emissão não veio decomposta em parcelas; a leitura abaixo é por componente da receita."
          : `A projeção do próximo ciclo não foi apurada nesta emissão: sem as bases que sustentam cada parcela, o
      relatório <b>prefere omitir o número a estimá-lo</b>.`
      }</p>
    </div>`;

  return `<section class="page content-page">
  ${cabecalho(municipio, `Parte I · Projeção ${anoPotencial}`)}
  <div class="page-body">
    <div class="kicker">Parte I &middot; Estimativa para o próximo ciclo</div>

    <div class="${otimista ? "grid-3" : "grid-2"}">
      <div class="kpi${global ? "" : " hero"}"><em>${global ? "Conservador" : "Potencial identificado"} &middot; ${anoPotencial}</em><b>${
        p.totalGanho > 0 ? `+${brlCompact(p.totalGanho)}` : "—"
      }</b><span>${p.totalGanho > 0 ? `+${pct(p.ganhoPercentual)} sobre a receita de ${id.exercicio}` : "sem incremento apurado sobre o exercício atual"}</span></div>
      ${
        otimista
          ? `${
        global
          ? `<div class="kpi hero"><em>${nomeOtimista} &middot; ${ano1}</em><b>+${brlCompact(otimista.umAno.total)}</b><span>+${pct(otimista.umAno.percentual)} &middot; próximo Censo</span></div>`
          : kpi(`${nomeOtimista} · ${ano1}`, `+${brlCompact(otimista.umAno.total)}`, `+${pct(otimista.umAno.percentual)} &middot; um ano no ritmo acelerado`)
      }
      ${kpi(`${global ? "Otimista" : nomeOtimista} · até ${ano3}`, `+${brlCompact(otimista.tresAnos.total)}`, `+${pct(otimista.tresAnos.percentual)} &middot; ${global ? "três ciclos no mesmo ritmo" : "teto deste município"}`, global ? undefined : "up")}`
          : kpi(`Receita ${id.exercicio + 1} com o potencial`, brlCompact(p.totalProjetado), `sobre ${brlCompact(p.totalAtual)} em ${id.exercicio}`)
      }
    </div>

    ${
      fraseDoCalendario(i)
        ? `<div class="status mt-1" style="background:#fdf9ee;border:1px solid #eddfb8;color:#584416;font-weight:400;font-size:8pt;line-height:1.4;align-items:flex-start"><span class="dot" style="background:var(--gold);margin-top:.03in"></span><span>${fraseDoCalendario(i)}</span></div>`
        : ""
    }

    ${tabelaParcelas}

    ${notaNatureza}

    <div class="sec-label" style="margin-top:.16in">Receita por componente &mdash; atual vs. projetado</div>
    <div>
      <table class="tb">
        <tr><th>Componente</th><th class="r">Cenário atual</th><th class="r">Projetado</th><th class="r">Variação</th></tr>
        <tr><td>Redistribuição do fundo estadual</td><td class="r">${brl(redistribuicaoAtual)}</td><td class="r">${brl(redistribuicaoProjetada + evol(anoPotencial))}</td><td class="r">+${brl(redistribuicaoProjetada + evol(anoPotencial) - redistribuicaoAtual)}</td></tr>
        <tr><td>VAAF (Valor Aluno Fundo)</td><td class="r">${brl(p.vaafAtual)}</td><td class="r">${brl(p.vaafProjetado)}</td><td class="r">+${brl(p.vaafGanho)}</td></tr>
        <tr><td>VAAT (Valor Aluno Total)</td><td class="r">${brl(p.vaatAtual)}</td><td class="r">${brl(p.vaatProjetado)}</td><td class="r">+${brl(p.vaatGanho)}</td></tr>
        <tr><td>VAAR (Vinculado a Resultados)</td><td class="r">${brl(p.vaarAtual)}</td><td class="r">${brl(p.vaarProjetado)}</td><td class="r">+${brl(p.vaarGanho)}</td></tr>
        <tr class="total"><td>Receita total</td><td class="r">${brl(p.totalAtual)}</td><td class="r">${brl(p.totalProjetado + evol(anoPotencial))}</td><td class="r">+${brl(p.totalGanho + evol(anoPotencial))}</td></tr>
      </table>
      ${
        parcelas.some((x) => x.chave !== "vaar")
          ? `<p class="micro mt-1">Lacunas e cenário de matrículas mexem na matrícula ponderada, que é o denominador da
      redistribuição, do VAAF e do VAAT ao mesmo tempo: o ganho entra em cada componente na proporção do que o
      município já recebe por ele.</p>`
          : ""
      }
    </div>

  </div>
  ${rodape(pagina)}
</section>`;
}

interface AnoSerie {
  ano: number;
  total: number;
  contribuicao: number;
  complementacao: number;
}

function serieHistorica(i: LevantamentoTemplateInput): AnoSerie[] {
  const bruto = i.payload?.fiscal?.historico_repasses ?? [];
  return bruto
    .map((linha) => {
      // Nomes conforme `payload.fiscal.historico_repasses` (govia-compat):
      // `receita_total_prevista` / `contribuicao_estados_municipios`.
      const contribuicao = num(
        linha.contribuicao_estados_municipios ?? linha.contribuicaoEstadosMunicipios ?? linha.contribuicao_municipal,
      );
      const vaaf = num(linha.complementacao_vaaf ?? linha.complementacaoVAAF);
      const vaat = num(linha.complementacao_vaat ?? linha.complementacaoVAAT);
      const vaar = num(linha.complementacao_vaar ?? linha.complementacaoVAAR);
      const complementacao = vaaf + vaat + vaar;
      // Exercício antigo às vezes vem sem o agregado; somar as partes evita
      // descartar o ano inteiro por causa de um campo ausente.
      const total = num(linha.receita_total_prevista ?? linha.receitaTotalPrevista) || contribuicao + complementacao;
      return { ano: num(linha.ano), total, contribuicao, complementacao };
    })
    .filter((a) => a.ano > 0 && a.total > 0)
    .sort((a, b) => a.ano - b.ano);
}

/**
 * O que fazer diante de cada condicionalidade reprovada. É a parte do
 * relatório que vira plano de trabalho — sem ela o bloco diagnostica sem
 * dizer por onde começar.
 */
const AGENDA_CONDICIONALIDADE: Record<Condicionalidade, string> = {
  I: "Instituir em lei o provimento do cargo de diretor por mérito e desempenho e comprovar que mais da metade da rede foi provida por esse critério.",
  II: "Mobilizar a participação no Saeb: o corte de 80% é aferido por ano escolar avaliado, não pela média da rede — uma única série abaixo reprova.",
  III: "Atacar a desigualdade de aprendizagem entre estudantes pretos, pardos e indígenas e de menor nível socioeconômico. É a condicionalidade que mais reprova no país.",
  IV: "Articular com o governo do estado: a condicionalidade é avaliada na esfera estadual e o resultado é aplicado a todos os municípios da UF.",
  V: "Aprovar o referencial curricular alinhado à BNCC no conselho municipal de educação e registrar a homologação.",
};

/**
 * Página dedicada ao VAAR.
 *
 * Ganhou página própria porque é a única parcela do FUNDEB que se perde
 * inteira — e porque a informação que importa não é o valor, é *qual* das
 * cinco condicionalidades reprovou e o que se faz a respeito. Espremer isso
 * num canto da página de receita reduziria de novo o assunto a um número.
 */
function paginaVaar(i: LevantamentoTemplateInput, pagina: number): string {
  const id = i.relatorio.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const v = i.payload?.relatorio_dirigido_base?.vaar;
  const ref = v?.referencia;
  const habilitado = v?.habilitado === true;
  const reprovadas = reprovadasVigentes(v) as Condicionalidade[];
  const conquistado = vaarConquistado(v);
  const emRisco = vaarEmRisco(v);
  const seguinte = v?.seguinte ?? null;
  const antes = (v?.reprovadas ?? []) as string[];

  const semListaDf = !v && ehDf(i);
  const faixaStatus = semListaDf
    ? `<div class="status"><span class="dot"></span> VAAR do Distrito Federal: R$ 0 em ${id.exercicio}; condicionalidades a conferir na portaria do FNDE</div>`
    : !v
    ? `<div class="status"><span class="dot"></span> Situação no VAAR não disponível nas bases consultadas</div>`
    : conquistado
      ? `<div class="status good"><span class="dot"></span> Habilitado ao VAAR ${conquistado.exercicio} &middot; ${atoVaar(conquistado.fonte)}${
          antes.length ? ` &middot; em ${ou(v.exercicio, "")}, reprovado ${antes.length === 1 ? "na condicionalidade" : "nas condicionalidades"} ${antes.join(" e ")}` : ""
        }</div>`
      : emRisco
        ? `<div class="status bad"><span class="dot"></span> Fora da lista de habilitados ao VAAR ${emRisco.exercicio} &middot; ${
            reprovadas.length ? `reprovado ${reprovadas.length === 1 ? "na condicionalidade" : "nas condicionalidades"} ${reprovadas.join(" e ")}` : "sem evolução nos indicadores"
          } &middot; recebeu em ${ou(v.exercicio, "")}</div>`
        : seguinte && !seguinte.habilitado
          ? `<div class="status bad"><span class="dot"></span> Não habilitado ao VAAR ${ou(seguinte.exercicio, "")} &middot; ${
              reprovadas.length === 0
                ? "sem evolução nos indicadores"
                : reprovadas.length === 1
                  ? `reprovado na condicionalidade ${reprovadas[0]}`
                  : `reprovado em ${reprovadas.length} condicionalidades`
            }</div>`
    : habilitado
      ? `<div class="status good"><span class="dot"></span> Habilitado ao VAAR ${ou(v.exercicio, "")}${
          v.beneficiario ? ` &middot; beneficiário do rateio` : " &middot; sem repasse por ausência de evolução"
        }${seguinte?.habilitado ? ` &middot; segue habilitado para ${seguinte.exercicio}` : ""}</div>`
      : `<div class="status bad"><span class="dot"></span> Não habilitado ao VAAR ${ou(v.exercicio, "")} &middot; ${
          reprovadas.length === 1
            ? `reprovado na condicionalidade ${reprovadas[0]}`
            : `reprovado em ${reprovadas.length} condicionalidades`
        }</div>`;

  const agenda = reprovadas.length && !conquistado
    ? `<div class="sec-label" style="margin-top:.16in">Agenda para recuperar a parcela</div>
       <table class="tb">
         <tr><th>Condicionalidade</th><th>Providência</th></tr>
         ${reprovadas
           .map(
             (n) =>
               `<tr><td style="white-space:nowrap"><b>${n}</b> &middot; ${esc(
                 DESCRICAO_CONDICIONALIDADE[n].split("—")[0].trim(),
               )}</td><td>${esc(AGENDA_CONDICIONALIDADE[n])}${n === "III" ? detalheCondicionalidadeIII(i) : ""}</td></tr>`,
           )
           .join("")}
       </table>`
    : `<div class="sec-label" style="margin-top:.16in">Manutenção da habilitação</div>
       <p class="small">A habilitação é aferida a cada exercício e <b>não se acumula</b>: o município recomeça
       a avaliação todo ano nas cinco condicionalidades. A prioridade deixa de ser conquistar a parcela e passa
       a ser não perdê-la &mdash; com atenção à Condicionalidade III, que sozinha responde pela maioria das
       reprovações no país, e à IV, que depende do estado e independe de esforço municipal.</p>`;

  // O VAAT tem condição única e fiscal (art. 13, §4º): publicar os dados
  // contábeis no Siconfi e no Siope. Não se confunde com as condicionalidades
  // do VAAR, e é a outra parcela que o município perde por inteiro.
  const perfil = i.relatorio.perfilComercial;
  const t = i.payload?.relatorio_dirigido_base?.vaat;
  const habilitacaoVaat = (t?.habilitacao ?? perfil?.habilitacaoVaat ?? "").trim();
  const vaatConhecida = habilitacaoVaat && !/^n[aã]o informado$/i.test(habilitacaoVaat);
  const inabilitadoVaat = vaatInabilitado(habilitacaoVaat);
  const pendenciaVaat = t?.pendencia ?? perfil?.pendenciaVaat ?? null;

  // Quem já encostou no VAAT-MIN perde a complementação assim que a
  // arrecadação subir — e como o cálculo usa o penúltimo exercício, isso é
  // visível dois anos antes de acontecer.
  const distancia = num(t?.distanciaPercentual);
  const recebeVaat = num(t?.complementacao) > 0;
  const proximoDoTeto = recebeVaat && distancia > 0 && distancia < 10;
  // Quem não recebe também tem distância — para o outro lado. Rede a poucos
  // pontos acima do mínimo entra na faixa assim que o patamar subir mais que a
  // sua arrecadação por aluno.
  const folga = num(t?.folgaPercentual);
  const prestesAEntrar = !recebeVaat && folga > 0 && folga < 10;

  const blocoVaat = vaatConhecida
    ? `<div class="sec-label" style="margin-top:.16in">A outra parcela condicionada &middot; VAAT</div>
       <div class="status ${inabilitadoVaat ? "bad" : "good"}"><span class="dot"></span>
       Habilitação VAAT ${ou(t?.exercicio ?? id.exercicio, "")}: ${esc(habilitacaoVaat)}</div>
       ${
         t && num(t.minimo) > 0 && num(t.proprio) <= 0
           ? `<p class="small mt-1">O VAAT próprio desta rede não consta da tabela do FNDE usada nesta emissão${
               ehDf(i) ? " &mdash; ela traz as redes municipais, e o DF calcula o seu na esfera estadual" : ""
             }. Sem ele não há distância até o mínimo a mostrar; a receita de ${id.exercicio} não traz complementação VAAT.</p>`
           : t && num(t.minimo) > 0
           ? `<div class="grid-3 mt-1">
                ${kpi("VAAT próprio", `R$ ${brl(t.proprio)}`, "por aluno, antes da complementação")}
                ${kpi("VAAT-MIN", `R$ ${brl(t.minimo)}`, `patamar garantido em ${ou(t.exercicio, "—")}`)}
                ${
                  recebeVaat || folga <= 0
                    ? kpi(
                        "Distância até o mínimo",
                        distancia > 0 ? pct(distancia) : "—",
                        recebeVaat ? "quanto a arrecadação pode subir antes de zerar" : "não recebe complementação",
                        proximoDoTeto ? "" : "up",
                      )
                    : kpi("Acima do mínimo", pct(folga), "fora da faixa &middot; não recebe complementação")
                }
              </div>`
           : ""
       }
       <p class="small mt-1">A condição do VAAT é <b>uma só, e é fiscal</b> (art. 13, §4º da Lei nº
       14.113/2020): disponibilizar os dados contábeis, orçamentários e fiscais no <b>Siconfi</b> e no
       <b>Siope</b> até <b>31 de agosto</b> do exercício seguinte ao dos dados. Não se confunde com as
       condicionalidades do VAAR acima &mdash; plano de carreira, Saeb e gestão democrática pertencem ao
       art. 14, não ao 13. A habilitação é <b>anual e não se acumula</b>, e o inabilitado não tem o VAAT
       apurado: perde 100% da complementação no exercício.${
         pendenciaVaat ? ` Pendência registrada: <i>${esc(pendenciaVaat)}</i>.` : ""
       }</p>
       ${
         t && prestesAEntrar
           ? `<p class="small">Este município está <b>fora da faixa por ${pct(folga)}</b>: o VAAT próprio supera o
              mínimo nacional por essa margem. O patamar é recalculado a cada exercício &mdash; se subir mais que a
              arrecadação por aluno da rede, o município passa a ter direito à complementação, e <b>só recebe quem
              estiver habilitado</b> na data de corte. Com margem dessa ordem, a habilitação deixa de ser formalidade.</p>`
           : ""
       }
       ${
         t && recebeVaat
           ? `<p class="small">A complementação é <b>equalização por insuficiência</b>: a União completa a
              rede até o VAAT-MIN, então arrecadar mais reduz o repasse, por construção. E o art. 15, II
              manda calcular sobre as receitas do <b>penúltimo exercício</b> &mdash; a base deste cálculo é
              a arrecadação de <b>${ou(t.exercicioBaseReceita, "—")}</b>. Por isso a saída da faixa é
              previsível com dois anos de antecedência${
                proximoDoTeto
                  ? `, e este município está a <b>${pct(distancia)}</b> do mínimo: uma alta de arrecadação
                     nessa ordem zera a complementação.`
                  : "."
              }</p>`
           : ""
       }`
    : "";

  return `<section class="page content-page">
  ${cabecalho(municipio, "Parte I · Complementações condicionadas")}
  <div class="page-body">
    <div class="kicker">Parte I &middot; As parcelas do FUNDEB que se perdem inteiras</div>

    ${faixaStatus}

    ${semListaDf ? `<p class="small mt-1">O VAAR alcança as redes públicas que cumprem as cinco condicionalidades &mdash;
    estaduais e a distrital também, não só as municipais. A portaria de ${id.exercicio} não destina VAAR ao Distrito Federal.
    As listas de habilitação e de rateio gravadas no sistema são as das redes municipais, e por isso esta página não
    compara o DF com mediana nem coeficiente: a situação do DF em cada condicionalidade se confere na portaria do FNDE.</p>` : ""}

    <div class="grid-4 mt-1"${semListaDf ? ' style="display:none"' : ""}>
      ${kpi(
        "VAAR recebido",
        num(v?.complementacao) > 0 ? brlCompact(v?.complementacao) : "R$ 0",
        `exercício ${ou(v?.exercicio, "—")}`,
        habilitado ? "up" : "",
      )}
      ${kpi(
        "Mediana no estado",
        num(ref?.medianaUf) > 0 ? brlCompact(ref?.medianaUf) : "—",
        `${int(ref?.ufBeneficiadas)} de ${int(ref?.ufAvaliadas)} municípios habilitados`,
      )}
      ${
        parcelaDoVaar(i)
          ? conquistado
            ? kpi(`VAAR estimado ${conquistado.exercicio}`, brlCompact(parcelaDoVaar(i)?.valor), "rateio dividido entre os habilitados do ano", "up")
            : kpi("Referência para esta rede", brlCompact(parcelaDoVaar(i)?.valor), seguinte ? `mediana por matrícula, diluída para ${ou(seguinte.exercicio, "")}` : "mediana por matrícula dos habilitados do estado", "up")
          : kpi("Mediana nacional", num(ref?.medianaNacional) > 0 ? brlCompact(ref?.medianaNacional) : "—", "entre os beneficiados do país")
      }
      ${kpi(
        "Coeficiente de rateio",
        num(v?.coeficiente) > 0 ? v!.coeficiente!.toFixed(8).replace(".", ",") : "—",
        "participação no bolo nacional",
      )}
    </div>

    ${blocoVaar(i)}

    ${agenda}

    ${blocoVaat}

    <div class="note mt-2">
      <p style="font-size:7.9pt;line-height:1.4">Base legal: art. 14 da Lei nº 14.113/2020 e Decreto nº
      10.656/2021. As condicionalidades e os indicadores são fixados por resolução da Comissão
      Intergovernamental de Financiamento (CIF) &mdash; não por portaria do MEC. A habilitação abre o direito;
      o valor recebido é rateado entre os habilitados <b>proporcionalmente à evolução</b> dos indicadores de
      atendimento e aprendizagem, e por isso habilitar-se não garante, por si só, um valor determinado.</p>
    </div>
  </div>
  ${rodape(pagina)}
</section>`;
}

function paginaSerie(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const rede = redeMunicipal(i);
  const serie = serieHistorica(i);

  if (!serie.length) {
    return `<section class="page content-page">
  ${cabecalho(municipio, "Parte II · Série histórica")}
  <div class="page-body">
    <div class="kicker">Parte II &middot; Comparativo por ano</div>
    <h2>Série histórica<br>indisponível</h2>
    <p class="lede">As bases oficiais não retornaram série de repasses para este município no momento da
    emissão. A leitura por exercício será incorporada assim que o histórico do FNDE estiver acessível.</p>
  </div>
  ${rodape(pagina)}
</section>`;
  }

  const primeiro = serie[0];
  const ultimo = serie[serie.length - 1];
  const variacaoTotal = primeiro.total > 0 ? ((ultimo.total - primeiro.total) / primeiro.total) * 100 : 0;
  const maiorTotal = Math.max(...serie.map((a) => a.total));
  const subiu = ultimo.total >= primeiro.total;

  return `<section class="page content-page">
  ${cabecalho(municipio, `Parte II · Série ${primeiro.ano}–${ultimo.ano}`)}
  <div class="page-body">
    <div class="kicker">Parte II &middot; Comparativo por ano</div>

    <div class="grid-3">
      ${kpi(
        `Receita ${primeiro.ano} → ${ultimo.ano}`,
        // O sinal era fixo em "+". Numa série que cai, saía "+-R$ 2,1 mi".
        `${subiu ? "+" : ""}${brlCompact(ultimo.total - primeiro.total)}`,
        `de ${brlCompact(primeiro.total)} para ${brlCompact(ultimo.total)} (${subiu ? "+" : ""}${pct(variacaoTotal)})`,
        subiu ? "up" : "",
      )}
      ${kpi("Matrículas municipais", rede.matriculas > 0 ? int(rede.matriculas) : "—", `Censo ${ou(rede.anoCenso, "—")} &middot; rede municipal`)}
      ${kpi("Unidades escolares", rede.escolas > 0 ? int(rede.escolas) : "—", "rede municipal")}
    </div>

    <div class="card mt-2">
      <h3>Receita FUNDEB por exercício (R$ milhões)</h3>
      <div class="vchart">
        ${serie
          .map(
            (a, idx) => `<div class="vbar"><span class="vbar-val">${(a.total / 1_000_000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</span><div class="vbar-fill${
              idx === serie.length - 1 ? " now" : ""
            }" style="height:${((a.total / maiorTotal) * 92).toFixed(0)}%"></div></div>`,
          )
          .join("")}
      </div>
      <div class="vxlab">${serie.map((a, idx) => `<span>${a.ano}${idx === serie.length - 1 ? " &middot; atual" : ""}</span>`).join("")}</div>
    </div>

    <div class="sec-label">Série oficial da receita</div>
    <table class="tb">
      <tr><th>Ano</th><th class="r">Receita total</th><th class="r">Redistribuição</th><th class="r">Compl. União</th><th class="r">Variação</th></tr>
      ${serie
        .map((a, idx) => {
          const anterior = idx > 0 ? serie[idx - 1].total : 0;
          const variacao = idx === 0 || anterior <= 0 ? "base" : `${a.total >= anterior ? "+" : ""}${pct(((a.total - anterior) / anterior) * 100)}`;
          return `<tr><td><b>${a.ano}</b></td><td class="r">${brl(a.total)}</td><td class="r">${brl(a.contribuicao)}</td><td class="r">${brl(a.complementacao)}</td><td class="r">${variacao}</td></tr>`;
        })
        .join("")}
    </table>

    <div class="insight mt-1">
      <p style="font-size:8.2pt;line-height:1.4"><span class="strong">O que a série mostra:</span> a receita
      ${subiu ? "cresceu" : "caiu"} ${pct(Math.abs(variacaoTotal))} entre ${primeiro.ano} e ${ultimo.ano}.
      A série não separa, sozinha, o que veio de correção do valor por aluno do que veio de matrícula &mdash;
      e a distinção importa: reajuste do valor aluno/ano é conjuntural, matrícula recomposta permanece na base
      do exercício seguinte. A Parte III mostra a rede que sustenta este número.</p>
    </div>

    ${blocoVariacaoReceita(i)}
  </div>
  ${rodape(pagina)}
</section>`;
}

function paginaRede(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const censo = r.censoEscolar;
  const etapa = censo?.matriculasEtapa;
  const edu = (i.payload?.educacao ?? {}) as Record<string, unknown>;
  const rede = redeMunicipal(i);
  const matriculas = rede.matriculas;
  const recursoAluno = rede.recursoAluno;

  const porEtapa = barras([
    { nome: "Ensino Fundamental", valor: num(etapa?.ensinoFundamental), rotulo: int(etapa?.ensinoFundamental) },
    { nome: "Educação Infantil", valor: num(etapa?.educacaoInfantil), rotulo: int(etapa?.educacaoInfantil) },
    { nome: "Educação Especial", valor: num(etapa?.educacaoEspecial), rotulo: int(etapa?.educacaoEspecial) },
    { nome: "EJA", valor: num(etapa?.eja), rotulo: int(etapa?.eja) },
    ...(ehDf(i) ? [{ nome: "Ensino Médio", valor: num(etapa?.ensinoMedio), rotulo: int(etapa?.ensinoMedio) }] : []),
  ]);

  const integralTotal = num(edu.matriculas_tempo_integral);
  const coberturaIntegral = barras([
    { nome: "Creche", valor: num(edu.matriculas_creche), rotulo: int(edu.matriculas_creche), tom2: true },
    { nome: "Pré-escola", valor: num(edu.matriculas_pre_escola), rotulo: int(edu.matriculas_pre_escola), tom2: true },
    { nome: "Fund. anos iniciais", valor: num(edu.matriculas_fundamental_ai), rotulo: int(edu.matriculas_fundamental_ai), tom2: true },
    { nome: "Fund. anos finais", valor: num(edu.matriculas_fundamental_af), rotulo: int(edu.matriculas_fundamental_af), tom2: true },
    { nome: "Tempo integral", valor: integralTotal, rotulo: int(integralTotal), tom2: true },
  ]);

  return `<section class="page content-page">
  ${cabecalho(municipio, "Parte III · Rede e Censo")}
  <div class="page-body">
    <div class="kicker">Parte III &middot; A rede municipal em números</div>

    <div class="grid-4">
      ${kpi("Unidades escolares", rede.escolas > 0 ? int(rede.escolas) : "—", "rede municipal")}
      ${kpi("Matrículas municipais", matriculas > 0 ? int(matriculas) : "—", `Censo ${ou(rede.anoCenso ?? edu.censo_ano, "—")} &middot; rede municipal`)}
      ${kpi("Docentes", rede.docentes > 0 ? int(rede.docentes) : "—", "rede municipal")}
      ${kpi("Recurso por aluno", recursoAluno > 0 ? `R$ ${brl(recursoAluno)}` : "—", "receita FUNDEB &divide; matrículas municipais", "up")}
    </div>

    <div class="grid-2 mt-2">
      <div class="card">
        <h3>Matrículas por etapa &middot; rede municipal</h3>
        ${porEtapa}
        <p class="micro" style="margin-top:.05in">Detalhe: creche ${int(edu.matriculas_creche)} &middot; pré-escola ${int(edu.matriculas_pre_escola)} &middot;
        anos iniciais ${int(edu.matriculas_fundamental_ai)} &middot; anos finais ${int(edu.matriculas_fundamental_af)}.
        ${ehDf(i)
          ? `No Distrito Federal o Ensino Médio é da própria rede e entra no FUNDEB. A rede pública do DF inclui a federal (IFB, Colégio Militar), que é pouca: 1,8% das matrículas públicas no Censo de 2022.
        Fundamental, Infantil, Médio e EJA somam o total da rede;`
          : `Ensino Médio (${int(edu.matriculas_ensino_medio_total)}) é rede estadual/federal e não compõe o FUNDEB municipal.
        Fundamental, Infantil e EJA somam o total da rede;`} educação especial é recorte transversal e já está
        contada nas etapas &mdash; por isso as quatro barras somam mais que ${int(matriculas)}.</p>
      </div>
      <div class="card">
        <h3>Distribuição da rede por segmento</h3>
        ${coberturaIntegral}
        <p class="micro" style="margin-top:.05in">Jornada ampliada: ${int(integralTotal)} de ${int(matriculas)} matrículas
        (${pct(share(integralTotal, matriculas))}).</p>
      </div>
    </div>

    ${blocoEquidade(i)}

    <div class="sec-label">Leitura do valor por aluno</div>
    <div class="grid-3">
      ${kpi("Recurso real por aluno", recursoAluno > 0 ? `R$ ${brl(recursoAluno)}` : "—", "receita FUNDEB &divide; matrículas municipais")}
      ${kpi("Matrículas em EJA", int(etapa?.eja), "pondera 1,00 no urbano &mdash; o piso da tabela")}
      ${kpi("Educação especial", int(etapa?.educacaoEspecial), "pondera 1,40 no urbano, mais o AEE", "up")}
    </div>
    <p class="small mt-1">Nem toda matrícula vale o mesmo no fundo: o fator vai de 1,00 (anos iniciais e EJA
    urbanos) a 2,17 (creche integral indígena ou quilombola). Migrar jornada para integral e registrar o AEE
    devido elevam o fator sem mudar o público atendido &mdash; a página seguinte quantifica os dois.</p>
  </div>
  ${rodape(pagina)}
</section>`;
}

/**
 * Página da matrícula ponderada.
 *
 * A Parte III mostra a rede em matrículas brutas porque é assim que o gestor a
 * conhece. Esta página mostra a mesma rede no denominador que o fundo usa:
 * Σ(matrícula × fator), com fatores de 1,00 a 2,17. Sem ela o relatório
 * apresenta uma receita cuja formação não explica.
 *
 * As "oportunidades" são conferências, não acusações — a creche pode ser
 * legitimamente parcial e o AEE pode não ser devido. O texto quantifica o que
 * está em jogo e manda verificar.
 */
function paginaPonderacao(i: LevantamentoTemplateInput, pagina: number): string {
  const id = i.relatorio.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const p = i.payload?.relatorio_dirigido_base?.ponderacao;

  const segmentos = (p?.segmentos ?? []).filter((s) => num(s.matriculas) > 0);
  const brutas = num(p?.matriculas);
  const ponderada = num(p?.ponderadaVaaf);
  const fatorMedio = num(p?.fatorMedio);
  const oportunidades = p?.oportunidades ?? [];
  const ganho = i.payload?.relatorio_dirigido_base?.ganho ?? null;
  const componentesGanho = ganho?.componentes ?? [];
  const valorEquivalente = ganho?.valorPorEquivalente ?? 0;

  if (!p || brutas === 0) {
    return `<section class="page content-page">
  ${cabecalho(municipio, "Parte III · Matrícula ponderada")}
  <div class="page-body">
    <div class="kicker">Parte III &middot; O denominador real da receita</div>
    <div class="status"><span class="dot"></span> Matrícula ponderada não disponível nas bases consultadas</div>
    <p class="small mt-1">A planilha de matrículas ponderadas do FNDE não trouxe este município no exercício
    consultado. A leitura de receita por aluno das páginas anteriores permanece válida, mas usa matrícula
    bruta &mdash; que não é o denominador com que o fundo calcula o repasse.</p>
  </div>
  ${rodape(pagina)}
</section>`;
  }

  const linhas = segmentos
    .slice(0, 12)
    .map(
      (s) => `<tr>
        <td>${esc(s.nome)}</td>
        <td class="r">${int(s.matriculas)}</td>
        <td class="r">${s.fatorVaaf == null ? "—" : num(s.fatorVaaf).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</td>
        <td class="r"><b>${int(s.equivalentes)}</b></td>
        <td class="r">${pct(s.participacao)}</td>
      </tr>`,
    )
    .join("");

  const restantes = segmentos.length - Math.min(12, segmentos.length);

  return `<section class="page content-page">
  ${cabecalho(municipio, "Parte III · Matrícula ponderada")}
  <div class="page-body">
    <div class="kicker">Parte III &middot; O denominador real da receita</div>

    <div class="grid-4">
      ${kpi("Matrículas", int(brutas), `filtragem FNDE ${ou(p.exercicio, "")}`)}
      ${kpi("Matrículas-equivalentes", int(ponderada), "após a ponderação do fundo", "up")}
      ${kpi(
        "Fator médio da rede",
        fatorMedio > 0 ? fatorMedio.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) : "—",
        "referência legal = 1,000",
      )}
      ${kpi("Equivalentes no VAAT", int(p.ponderadaVaat), "ponderação da complementação VAAT")}
    </div>

    <div class="sec-label" style="margin-top:.16in">Onde o peso da rede está concentrado</div>
    <table class="tb">
      <tr><th>Segmento</th><th class="r">Matrículas</th><th class="r">Fator</th><th class="r">Equivalentes</th><th class="r">Peso</th></tr>
      ${linhas}
    </table>
    ${
      restantes > 0
        ? `<p class="micro" style="margin-top:.04in">Exibidos os 12 segmentos de maior peso; outros ${int(restantes)}
           segmentos com matrícula compõem o restante.</p>`
        : ""
    }

    ${
      oportunidades.length
        ? `<div class="sec-label" style="margin-top:.16in">Pontos de conferência no Censo${ehDf(i) ? "" : " &mdash; e o que valem"}</div>
           <div class="grid-${oportunidades.length > 1 ? "2" : "1"}">
             ${oportunidades
               .map((o) => {
                 // O valor em reais vem do ganho apurado, que monetiza a
                 // distância até a mediana nacional — não o teto. O teto supõe
                 // creche 100% integral e AEE para todo aluno de educação
                 // especial: em São Paulo isso dava R$ 173,9 milhões.
                 const parcela = componentesGanho.find((c) => c.chave === o.chave);
                 const ateMediana = num(o.matriculasAteMediana);
                 return `<div class="card">
                   <h3>${esc(o.titulo)}</h3>
                   <p class="micro">Rede em <b>${pct(num(o.indicador) * 100, 1)}</b> &middot; mediana nacional
                   <b>${pct(num(o.mediana) * 100, 1)}</b>${
                     ateMediana > 0
                       ? ` &middot; faltam <b>${int(ateMediana)}</b> matrículas para alcançá-la`
                       : " &middot; <b>já na mediana ou acima</b>"
                   }.</p>
                   ${
                     parcela && num(parcela.valor) > 0
                       ? `<p class="micro" style="margin-top:.04in">Fechar essa distância vale
                          <b>+R$ ${brl(parcela.valor)}</b> por ano no fundo. Teto teórico, se toda a condição
                          mudasse: R$ ${brl(num(o.ganhoEquivalentes) * num(valorEquivalente))}.</p>`
                       : ""
                   }
                   <p class="micro" style="margin-top:.04in">${esc(o.detalhe)}</p>
                 </div>`;
               })
               .join("")}
           </div>`
        : ""
    }

    <div class="note mt-2">
      <p style="font-size:7.9pt;line-height:1.4">${ehDf(i)
        ? `No Distrito Federal o fator de ponderação <b>não muda o total do fundo</b>, que é todo do GDF: ele define
      o valor por aluno de cada segmento, não quanto entra. A declaração correta continua obrigatória, e é a base
      do indicador de atendimento do VAAR e dos programas federais pagos por aluno.`
        : `A receita do FUNDEB é proporcional a
      <b>matrícula × fator de ponderação</b>, e o fator vai de 1,00 (anos iniciais urbano, a referência do
      art. 7º, §1º da Lei nº 14.113/2020) a 2,17 (creche integral indígena ou quilombola). Campo acrescenta
      15% e educação indígena ou quilombola acrescenta 40% sobre o fator da etapa. Os fatores desta página
      são os efetivamente aplicados pelo FNDE na planilha do exercício &mdash; que em alguns segmentos
      diverge da resolução da CIF. Jornada, localização e atendimento especializado declarados a menor no
      Censo rebaixam o fator e se repetem a cada exercício, porque a coleta de um ano define o repasse do
      seguinte.`}</p>
    </div>
  </div>
  ${rodape(pagina)}
</section>`;
}

function paginaIdeb(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const edu = (i.payload?.educacao ?? {}) as Record<string, unknown>;
  const infra = (edu.infraestrutura_rede_publica ?? {}) as Record<string, unknown>;

  /** Último ponto com IDEB verificado da série. */
  const ultimoVerificado = (serie: typeof r.idebAnosIniciais) => {
    const comDado = (serie ?? []).filter((d) => d.idebVerificado != null);
    return comDado.length ? comDado[comDado.length - 1] : null;
  };

  const cartaoIdeb = (titulo: string, dado: IDEBDado | null) => {
    if (!dado) {
      return `<div class="card" style="border-left:.045in solid var(--line)">
        <em style="font-style:normal;color:var(--muted);font-size:6.8pt;font-weight:800;letter-spacing:.09em;text-transform:uppercase">${titulo}</em>
        <div style="margin-top:.04in"><b style="color:var(--muted);font-size:21pt">—</b></div>
        <p class="micro" style="margin-top:.04in">Sem IDEB verificado nas bases consultadas.</p>
      </div>`;
    }
    const observado = num(dado.idebVerificado);
    const meta = num(dado.metaProjetada);
    const gap = observado - meta;
    const abaixo = meta > 0 && gap < 0;
    const metaNacional = dado.metaOrigem === "nacional";
    return `<div class="card" style="border-left:.045in solid var(--${abaixo ? "gold" : "teal"})">
      <em style="font-style:normal;color:var(--muted);font-size:6.8pt;font-weight:800;letter-spacing:.09em;text-transform:uppercase">${titulo}</em>
      <div style="display:flex;align-items:baseline;gap:.12in;margin-top:.04in">
        <b style="color:var(--navy);font-size:21pt;letter-spacing:-.02em">${observado.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</b>
        ${
          meta > 0
            ? `<span style="color:${abaixo ? "#8f6a1d" : "#1d6a58"};font-size:8pt;font-weight:800">${
                abaixo ? "&#9888; " : ""
              }${gap >= 0 ? "+" : "&minus;"}${Math.abs(gap).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ${
                abaixo ? "abaixo" : "acima"
              } da ${metaNacional ? "referência nacional" : "meta"} (${meta.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })})</span>`
            : ""
        }
      </div>
      <p class="micro" style="margin-top:.04in">Referência ${dado.ano} &middot; rede municipal${
        metaNacional
          ? " &middot; o INEP projetou metas por rede apenas até 2021; o parâmetro acima é a referência nacional"
          : ""
      }</p>
    </div>`;
  };

  const totalAvaliadas = num(infra.total_escolas_publicas_avaliadas);
  const infraTodos: Array<[string, unknown]> = [
    ["Água potável", infra.escolas_com_agua_potavel],
    ["Cozinha/refeitório", infra.escolas_com_cozinha],
    ["Internet", infra.escolas_com_internet],
    ["Banda larga", infra.escolas_com_banda_larga],
    ["Acessibilidade", infra.escolas_com_acessibilidade],
    ["Esgoto sanitário", infra.escolas_com_esgoto],
    ["Quadra esportiva", infra.escolas_com_quadra],
    ["Lab. informática", infra.escolas_com_lab_informatica],
    ["Lab. ciências", infra.escolas_com_lab_ciencias],
  ];
  // Item sem leitura no Censo sai da barra — 0% inventado mentiria sobre a rede.
  const infraItens = infraTodos.filter(([, v]) => v != null);

  const metade = Math.ceil(infraItens.length / 2);
  const colunaInfra = (fatia: typeof infraItens) =>
    `<div class="card">${barras(
      fatia.map(([nome, v]) => ({
        nome,
        valor: share(v, totalAvaliadas),
        rotulo: pct(share(v, totalAvaliadas)),
      })),
    )}</div>`;

  return `<section class="page content-page">
  ${cabecalho(municipio, "Parte III · IDEB e infraestrutura")}
  <div class="page-body">
    <div class="kicker">Parte III &middot; Qualidade e infraestrutura</div>

    <div class="sec-label">IDEB &mdash; rede municipal</div>
    <div class="grid-2">
      ${cartaoIdeb("Anos iniciais", ultimoVerificado(r.idebAnosIniciais))}
      ${cartaoIdeb("Anos finais", ultimoVerificado(r.idebAnosFinais))}
    </div>
    <p class="small mt-1">O IDEB pesa duas vezes: na aprendizagem e no acesso ao VAAR, cujo rateio premia a
    evolução do indicador &mdash; rede que não avança deixa de receber mesmo habilitada. ${ehDf(i)
      ? `No DF o Ensino Médio é da rede distrital e entra no FUNDEB${(() => { const em = ultimoVerificado(r.idebEnsinoMedio); return em ? `: IDEB ${num(em.idebVerificado).toFixed(1).replace(".", ",")} em ${em.ano} na rede pública` : ""; })()}.`
      : `Ensino Médio (rede estadual) é
    informativo e não compõe o FUNDEB municipal.`}</p>

    <div class="divider"></div>

    ${(() => {
      // Distorção e abandono vêm do INEP (TDI e taxas de rendimento 2023). Antes
      // caíam para zero quando a fonte não respondia, o que afirmava "nenhum
      // aluno atrasado" — o oposto do real na maioria das redes rurais.
      const dTotal = num(edu.distorcao_idade_serie_total);
      const dInic = num(edu.distorcao_idade_serie_anos_iniciais);
      const dFin = num(edu.distorcao_idade_serie_anos_finais);
      const abandono = num(edu.taxa_abandono);
      const reprovacao = num(edu.taxa_reprovacao);
      if (dTotal === 0 && dInic === 0 && dFin === 0 && abandono === 0 && reprovacao === 0) {
        return `<div class="sec-label">Fluxo escolar</div>
    <p class="small">O INEP não publicou distorção idade-série nem taxas de rendimento para esta rede.</p>`;
      }
      const chip = (rotulo: string, valor: number, alerta: number) =>
        `<div class="card" style="padding:.09in .11in"><div class="micro" style="text-transform:uppercase;letter-spacing:.08em">${rotulo}</div>
        <div style="font-size:15pt;font-weight:800;color:${valor >= alerta ? "var(--gold)" : "var(--teal)"};line-height:1.1">${valor ? pct(valor) : "N/D"}</div></div>`;
      return `<div class="sec-label">Fluxo escolar &mdash; distorção idade-série e rendimento</div>
    <div class="grid-4" style="gap:.09in">
      ${chip("Distorção total", dTotal, 20)}
      ${chip("Anos iniciais", dInic, 15)}
      ${chip("Anos finais", dFin, 25)}
      ${chip("Abandono", abandono, 3)}
    </div>
    <p class="small mt-1">Distorção idade-série é matrícula que já está na rede e não avança. Cada aluno
    retido consome vaga sem gerar progressão, e a concentração nos anos finais antecipa a evasão que
    esvazia o Censo do ano seguinte &mdash; e com ele a receita do FUNDEB.</p>`;
    })()}

    <div class="divider"></div>

    ${
      infraItens.length && totalAvaliadas > 0
        ? `<div class="sec-label">Infraestrutura da rede pública &mdash; ${int(totalAvaliadas)} escolas avaliadas</div>
    <div class="grid-2">
      ${colunaInfra(infraItens.slice(0, metade))}
      ${colunaInfra(infraItens.slice(metade))}
    </div>

    <div class="insight mt-1">
      <p style="font-size:8.2pt;line-height:1.4"><span class="strong">Por que a infraestrutura entra num relatório de receita:</span>
      jornada integral exige a escola aberta 7 horas por dia, o que puxa cozinha, água e esgoto antes de puxar
      matrícula. No FUNDEB o tempo integral pondera acima do parcial na mesma etapa &mdash; 1,50 contra 1,00 no
      fundamental, 1,55 contra 1,25 na creche. Estes percentuais dizem o que a rede tem hoje; <b>não medem</b>
      quanto cada item trava a expansão, que depende do projeto de cada unidade.</p>
    </div>`
        : `<div class="sec-label">Infraestrutura da rede pública</div>
    <p class="small">O Censo Escolar não retornou o detalhamento de infraestrutura para esta rede no momento da emissão.</p>`
    }

    ${blocoEscolas(i)}
  </div>
  ${rodape(pagina)}
</section>`;
}

function paginaFiscal(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const fiscal = i.payload?.fiscal;
  const siconfi = fiscal?.siconfi;

  /**
   * Os limites da LRF são medidos contra a **RCL ajustada**, não contra a
   * receita realizada. Recalcular a razão aqui já produziu 158,55% para um
   * município que está em 52,89%: a despesa de pessoal do RGF cobre 12 meses
   * e a receita realizada do RREO cobre só os bimestres entregues.
   *
   * O percentual e os limites vêm calculados na própria entrega RGF e são a
   * autoridade legal — este template exibe, não deriva.
   */
  const rcl = num(siconfi?.rcl_ajustada) || num(siconfi?.rcl);
  const pessoal = num(siconfi?.despesa_pessoal_total) || num(fiscal?.despesa_pessoal);
  const percentual = num(siconfi?.percentual_despesa_pessoal);
  /**
   * Guarda de plausibilidade sobre o valor do próprio RGF.
   *
   * O comentário acima diz que o percentual da entrega é a autoridade legal, e
   * é — mas só quando a entrega fecha. Ibateguara/AL 2026 devolveu RCL ajustada
   * de R$ 18,1 mi contra despesa de pessoal de R$ 46,1 mi: **253,87%**. Não
   * existe município a 253% da RCL em pessoal; existe entrega parcial ou
   * digitada errada, quase sempre RCL de um período contra folha de doze meses.
   *
   * Afirmar "acima do limite máximo" com esse número é pior que omitir: o
   * secretário de finanças reconhece o absurdo na hora e o relatório inteiro
   * perde a autoridade. Acima de 100% o dado é tratado como inconsistente e o
   * documento diz isso, em vez de acusar o ente.
   */
  const LIMITE_PLAUSIVEL = 100;
  const percentualConfiavel = percentual > 0 && percentual <= LIMITE_PLAUSIVEL;
  const temPercentual = percentualConfiavel;
  const entregaInconsistente = percentual > LIMITE_PLAUSIVEL;
  // Fallback nos valores da LRF para o Executivo municipal, usados só quando a
  // entrega não traz os limites.
  const limiteMaximo = num(siconfi?.limite_maximo_pessoal) || 54;
  const limitePrudencial = num(siconfi?.limite_prudencial_pessoal) || 51.3;
  const espacoFiscal = temPercentual ? limiteMaximo - percentual : 0;
  const receitaRealizada = num(siconfi?.receita_total_realizada) || num(fiscal?.receita_total);
  const anoFiscal = num(siconfi?.ano_referencia);
  const situacao = String(fiscal?.situacao_lrf ?? "");
  const acima = /acima/i.test(situacao);
  const pdde = r.pdde ?? [];
  const totalPdde = pdde.reduce((s, p) => s + num(p.valor), 0);

  return `<section class="page content-page">
  ${cabecalho(municipio, "Parte IV · Fiscal e sistemas")}
  <div class="page-body">
    <div class="kicker">Parte IV &middot; Saúde fiscal e situação operacional</div>

    ${
      entregaInconsistente
        ? `<div class="status"><span class="dot"></span> Status LRF: entrega do RGF inconsistente nesta emissão &mdash; razão apurada de ${pct(percentual, 2)} da RCL</div>`
        : situacao
          ? `<div class="status ${acima ? "bad" : "good"}"><span class="dot"></span> Status LRF: ${esc(situacao)}${
              temPercentual ? ` (${pct(percentual, 2)} da RCL ajustada)` : ""
            }</div>`
          : `<div class="status good"><span class="dot"></span> Status LRF: sem pendência registrada nas bases consultadas</div>`
    }

    <div class="grid-2 mt-1">
      <div>
        <table class="tb">
          <tr><th>Indicador fiscal &middot; SICONFI${anoFiscal > 0 ? ` ${anoFiscal}` : ""}</th><th class="r">Valor</th></tr>
          <tr><td>Receita Corrente Líquida ajustada</td><td class="r">${rcl > 0 ? `R$ ${brl(rcl)}` : "—"}</td></tr>
          <tr><td>Despesa com pessoal <span class="micro">(12 meses)</span></td><td class="r">${pessoal > 0 ? `R$ ${brl(pessoal)}` : "—"}</td></tr>
          <tr><td>% pessoal / RCL ajustada</td><td class="r">${
            temPercentual
              ? `<b style="color:var(--${acima ? "red" : "good"})">${pct(percentual, 2)}</b>`
              : entregaInconsistente
                ? `<span class="micro">${pct(percentual, 2)} &mdash; entrega inconsistente</span>`
                : "—"
          }</td></tr>
          <tr><td>Limite máximo &middot; prudencial</td><td class="r">${pct(limiteMaximo, 2)} &middot; ${pct(limitePrudencial, 2)}</td></tr>
          <tr><td>Espaço fiscal até o limite</td><td class="r">${
            temPercentual
              ? `<b style="color:var(--${espacoFiscal < 0 ? "red" : "good"})">${espacoFiscal < 0 ? "&minus;" : "+"}${pct(Math.abs(espacoFiscal), 2)}</b>`
              : "—"
          }</td></tr>
          <tr><td>Receita realizada <span class="micro">(execução parcial)</span></td><td class="r">${receitaRealizada > 0 ? `R$ ${brl(receitaRealizada)}` : "—"}</td></tr>
          <tr><td>PIB per capita</td><td class="r">${num(fiscal?.pib_per_capita) > 0 ? `R$ ${brl(fiscal?.pib_per_capita)}` : "—"}</td></tr>
        </table>
      </div>
      <div>
        <div class="card">
          <h3>Por que isso importa para o FUNDEB</h3>
          <p style="font-size:8.2pt;line-height:1.42;color:#33454f">Acima do limite da LRF, o município perde
          liberdade para expandir folha &mdash; e o art. 26 exige que <b>no mínimo</b> 70% do fundo vá para
          remuneração dos profissionais da educação básica.
          ${ehDf(i) ? `Aumentar a <span class="strong">receita do fundo</span> &mdash; no DF, pela complementação
          da União por resultado (VAAR), já que a matrícula não muda o total &mdash; é o caminho` : `Aumentar a <span class="strong">receita do fundo</span> (Censo íntegro, VAAR, matrículas de maior
          ponderação) é o caminho`} que amplia a capacidade de pagamento da educação sem
          pressionar a RCL: receita nova do FUNDEB financia a folha da rede dentro da própria vinculação.</p>
        </div>
        ${
          totalPdde > 0
            ? kpi("Repasses PDDE", `R$ ${brl(totalPdde)}`, `${pdde.length} registro(s) no PDDE Info`, "mt-1")
            : ""
        }
      </div>
    </div>

    <div class="sec-label">Sistemas MEC/FNDE &mdash; situação cadastral</div>
    <table class="tb">
      <tr><th>Sistema</th><th>Situação observada</th></tr>
      ${(r.sistemas ?? [])
        .map((s) => `<tr><td><b>${esc(s.sistema)}</b>${s.instituicao ? ` (${esc(s.instituicao)})` : ""}</td><td>${esc(s.situacao)}</td></tr>`)
        .join("")}
    </table>
    <p class="small mt-1">Situação do PAR: ${ou(r.situacaoPAR)}. O acesso credenciado a SIMEC e Habilita é o
    primeiro passo operacional do plano de trabalho.</p>

    ${blocoAplicacaoNoAno(i)}
  </div>
  ${rodape(pagina)}
</section>`;
}

/**
 * Piso salarial e a folha do magistério.
 *
 * O piso é o que mais pressiona os 70% do fundo, e 2026 mudou duas coisas que
 * quase ninguém absorveu: a fórmula de reajuste deixou de acompanhar o VAAF e
 * o art. 4º da Lei 11.738/2008 — que dava direito a complementação da União a
 * quem não tivesse caixa — foi revogado.
 *
 * A adimplência vem do SIOPE, proporcionalizada à jornada de 40h. Não existe
 * painel federal disso, então é o único lugar em que o gestor vê o próprio
 * número.
 */
function blocoPiso(i: LevantamentoTemplateInput): string {
  const r = i.payload?.relatorio_dirigido_base?.remuneracao;
  if (!r || num(r.magisterio) === 0) return "";

  const mediana = num(r.medianaMagisterio);
  const piso = num(r.piso);
  const abaixoPct = num(r.abaixoDoPisoPct);
  const razao = num(r.razaoMedianaPiso);
  // Cobertura baixa significa que o ente declara a jornada em outra unidade.
  // Exibir a mediana com ressalva não resolve: número errado com asterisco
  // continua sendo lido como número.
  const confiavel = r.confiavel !== false;

  return `
    <div class="sec-label" style="margin-top:.16in">Piso do magistério &middot; declaração de ${ou(r.ano, "—")}</div>
    <div class="grid-4">
      ${kpi("Piso nacional", `R$ ${brl(piso)}`, `jornada de ${int(r.jornadaReferencia)}h`)}
      ${kpi(
        "Mediana do magistério",
        confiavel && mediana > 0 ? `R$ ${brl(mediana)}` : "—",
        confiavel && razao > 0
          ? `${razao.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}× o piso`
          : "jornada declarada em unidade não comparável",
        confiavel && razao >= 1 ? "up" : "",
      )}
      ${kpi(
        "Abaixo do piso",
        !confiavel ? "—" : abaixoPct > 0 ? pct(abaixoPct) : "nenhum",
        confiavel
          ? `${int(r.abaixoDoPiso)} de ${int(r.magisterio)} profissionais`
          : "não apurável nesta declaração",
        confiavel && abaixoPct === 0 ? "up" : "",
      )}
      ${kpi(
        "Magistério declarado",
        int(r.magisterioDeclarado),
        r.temporariosPct == null ? "profissionais" : `${pct(r.temporariosPct)} em vínculo temporário`,
      )}
    </div>
    ${
      !confiavel
        ? `<p class="micro" style="margin-top:.04in"><b>Por que a mediana não é exibida:</b> apenas
           ${int(r.magisterio)} dos ${int(r.magisterioDeclarado)} registros do magistério
           (${pct(r.cobertura)}) trazem jornada semanal em faixa comparável ao piso. O ente declara a carga
           horária em outra unidade, e proporcionalizar esses registros produziria uma cifra sem sentido.
           A conferência precisa ser feita na folha.</p>`
        : ""
    }
    <p class="micro" style="margin-top:.05in">Salários proporcionalizados à jornada de referência do piso, como
    admite o art. 2º, §3º da Lei nº 11.738/2008 &mdash; comparar um contrato de 20h com o piso cheio produziria
    descumprimento onde não há. <b>A fórmula do piso mudou em 2026:</b> a Lei nº 15.437/2026 substituiu o
    reajuste vinculado ao VAAF por INPC mais metade da média quinquenal da variação da receita do fundo, e
    <b>revogou o art. 4º</b> da Lei nº 11.738/2008 &mdash; o dispositivo que previa complementação da União ao
    ente sem disponibilidade orçamentária. Esse direito deixou de existir: o custo do piso é integralmente do
    município. Há ainda tese pendente no STF (Tema 1.218) sobre o piso ser vencimento inicial ou base de toda a
    carreira, sem decisão definitiva até esta emissão.</p>
`;
}

/**
 * Vinculações da educação, como o SIOPE as apura.
 *
 * O relatório cobria 25% de MDE e 70% de remuneração por estimativa e não
 * cobria nada das outras: 15% de capital do VAAT, o percentual da educação
 * infantil, o teto de 10% não aplicado e o piso de 20% de destinação ao fundo.
 *
 * A distinção que a página precisa fazer com clareza: **nenhuma delas bloqueia
 * o FUNDEB** — o repasse é automático (art. 21) e a busca textual da lei não
 * encontra hipótese de suspensão nem de devolução. O que elas travam é
 * convênio (via CAUC) e aprovação de contas no tribunal. Dizer "você perde o
 * FUNDEB" seria falso e é o erro mais comum do material de mercado.
 */
function paginaConformidade(i: LevantamentoTemplateInput, pagina: number): string {
  const id = i.relatorio.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const c = i.payload?.relatorio_dirigido_base?.conformidade;
  const indicadores = c?.indicadores ?? [];

  if (!c || indicadores.length === 0) {
    return `<section class="page content-page">
  ${cabecalho(municipio, "Parte IV · Vinculações da educação")}
  <div class="page-body">
    <div class="kicker">Parte IV &middot; O que precisa ser cumprido para usar o recurso</div>
    ${ehDf(i)
      ? `<div class="status"><span class="dot"></span> Vinculações do DF não lidas nesta emissão</div>
    <p class="small mt-1">A base do SIOPE usada pelo sistema é a das declarações municipais. O Distrito Federal declara
    ao SIOPE na esfera estadual, e essa declaração não entrou nesta emissão &mdash; a falta aqui é da base consultada,
    não da declaração do DF. Os 25% de MDE e os 70% do fundo em remuneração devem ser conferidos no SIOPE estadual
    e no RREO do Governo do Distrito Federal.</p>`
      : `<div class="status"><span class="dot"></span> Declaração do município ao SIOPE não localizada</div>
    <p class="small mt-1">O SIOPE não devolveu indicadores para este município nos dois últimos exercícios.
    A ausência de declaração é, em si, um achado: o art. 38, §1º da Lei nº 14.113/2020 condiciona
    transferências voluntárias e operações de crédito ao registro no sistema em até 30 dias do encerramento
    de cada bimestre.</p>`}
  </div>
  ${rodape(pagina)}
</section>`;
  }

  const comParametro = indicadores.filter((ind) => ind.limite != null && ind.sentido);
  const descumpridas = comParametro.filter((ind) => ind.conforme === false);

  const linha = (ind: NonNullable<typeof indicadores>[number]) => {
    const temParametro = ind.limite != null && ind.sentido;
    const marca =
      ind.conforme === true ? "✓" : ind.conforme === false ? "✕" : "—";
    const cor = ind.conforme === false ? ' style="color:var(--red)"' : ind.conforme === true ? ' style="color:var(--good)"' : "";

    // Nem todo indicador do SIOPE é percentual: investimento por aluno e saldo
    // não aplicado vêm em reais, e formatá-los com "%" produzia linhas como
    // "investimento por aluno: 13.466,12%".
    const emReais = ind.unidade === "reais";
    const formatar = (valor: unknown, casas = 2) =>
      emReais ? `R$ ${brl(valor)}` : pct(valor, casas);

    return `<tr>
      <td class="r"${cor}><b>${marca}</b></td>
      <td>${esc(ind.rotulo)}${ind.base ? ` <span class="micro">${esc(ind.base)}</span>` : ""}</td>
      <td class="r"><b>${formatar(ind.valor)}</b></td>
      <td class="r">${
        temParametro
          ? `${ind.sentido === "min" ? "mín." : "máx."} ${formatar(ind.limite, emReais ? 2 : 2)}`
          : "—"
      }</td>
      <td class="r"${cor}>${
        ind.folga == null
          ? "—"
          : `${num(ind.folga) < 0 ? "&minus;" : "+"}${formatar(Math.abs(num(ind.folga)))}`
      }</td>
    </tr>`;
  };

  return `<section class="page content-page">
  ${cabecalho(municipio, "Parte IV · Vinculações da educação")}
  <div class="page-body">
    <div class="kicker">Parte IV &middot; O que precisa ser cumprido para usar o recurso</div>

    ${
      descumpridas.length === 0
        ? `<div class="status good"><span class="dot"></span> As ${int(comParametro.length)} vinculações com
           parâmetro legal estão cumpridas na declaração de ${ou(c.ano, "—")}</div>`
        : `<div class="status bad"><span class="dot"></span> ${int(descumpridas.length)} de
           ${int(comParametro.length)} vinculações descumpridas na declaração de ${ou(c.ano, "—")}</div>`
    }
    ${
      c.defasado
        ? `<p class="micro" style="margin-top:.04in"><b>Atenção:</b> o município não consta com declaração no
           exercício de referência; os percentuais acima são de ${ou(c.ano, "—")}.</p>`
        : ""
    }

    <div class="sec-label" style="margin-top:.14in">Percentuais apurados pelo SIOPE</div>
    <table class="tb">
      <tr><th></th><th>Vinculação</th><th class="r">Apurado</th><th class="r">Parâmetro</th><th class="r">Folga</th></tr>
      ${indicadores.map(linha).join("")}
    </table>

    <div class="grid-2 mt-2">
      <div class="card">
        <h3>O que o descumprimento trava &mdash; e o que não trava</h3>
        <p class="micro"><b>Não trava o FUNDEB.</b> O art. 21 da Lei nº 14.113/2020 manda repassar o fundo
        automaticamente, nos mesmos prazos das demais transferências constitucionais. A lei não prevê
        hipótese de suspensão do repasse nem de devolução por descumprimento das vinculações.</p>
        <p class="micro" style="margin-top:.05in"><b>Trava convênio e contas.</b> As quatro vinculações da
        educação entraram no extrato do <b>CAUC</b> em 2025 (IN STN/MF nº 8/2025, art. 12, XIX a XXII), o que
        alcança convênios e contratos de repasse. E a repressão real acontece no <b>julgamento das contas</b>
        pelo tribunal, com imputação de débito e multa &mdash; fora da Lei do FUNDEB.</p>
      </div>
      <div class="card">
        <h3>Leituras que costumam sair erradas</h3>
        <p class="micro">&bull; Os <b>70%</b> são para <b>profissionais da educação básica em efetivo
        exercício</b>, não apenas para o magistério: incluem apoio técnico, administrativo e operacional.
        É piso de destinação, não teto.</p>
        <p class="micro" style="margin-top:.04in">&bull; O uso no exercício seguinte tem prazo de
        <b>quadrimestre</b>, não de trimestre, e exige abertura de crédito adicional &mdash; não é
        automático (art. 25, §3º).</p>
        <p class="micro" style="margin-top:.04in">&bull; Os <b>15%</b> de capital incidem sobre a
        complementação VAAT de cada rede (art. 27). O percentual da educação infantil é
        <b>individualizado</b> pelo IEI &mdash; os 50% do art. 28 são meta agregada nacional, não obrigação
        igual para todo município.</p>
      </div>
    </div>

    ${blocoPiso(i)}

    <p class="small mt-1">Declaração de ${ou(c.ano, "—")} ao SIOPE, 6º bimestre. O registro é obrigatório em
    até 30 dias do encerramento de cada bimestre; a omissão suspende transferências voluntárias e operações
    de crédito (art. 38, §1º) e, desde 2021, a ausência de dados no Siconfi e no SIOPE em 31 de agosto
    inabilita o município à complementação VAAT do exercício seguinte.</p>
  </div>
  ${rodape(pagina)}
</section>`;
}

/**
 * O Censo Escolar como fonte comum de dois fluxos.
 *
 * A tese da página: o Censo não define só o FUNDEB. A alimentação escolar é
 * rateada pelas mesmas matrículas, e a quota do salário-educação também. Um
 * erro de declaração custa três vezes, e a janela para corrigi-lo é curta e
 * anual — 30 dias após a publicação dos dados preliminares.
 */
function paginaProgramas(i: LevantamentoTemplateInput, pagina: number): string {
  const id = i.relatorio.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const p = i.payload?.relatorio_dirigido_base?.pnae;
  const faixas = (p?.faixas ?? []).filter((f) => num(f.matriculas) > 0);
  const anoCenso = id.exercicio - 1;

  const tabelaPnae = faixas.length
    ? `<table class="tb">
        <tr><th>Faixa do Anexo V</th><th class="r">Matrículas</th><th class="r">Por aluno/dia</th><th class="r">Estimativa anual</th></tr>
        ${faixas
          .map(
            (f) => `<tr>
              <td>${esc(f.rotulo)}</td>
              <td class="r">${int(f.matriculas)}</td>
              <td class="r">R$ ${num(f.perCapita).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              <td class="r"><b>R$ ${brl(f.valorAnual)}</b></td>
            </tr>`,
          )
          .join("")}
        <tr class="total"><td>Total estimado</td><td class="r">${int(
          // A soma da coluna, não o total de estudantes: o AEE é contraturno e
          // aparece como linha própria, então quem somasse a coluna e comparasse
          // com o número de alunos encontraria uma diferença sem explicação.
          faixas.reduce((total, f) => total + num(f.matriculas), 0),
        )}</td><td class="r">&mdash;</td><td class="r">R$ ${brl(p?.valorAnual)}</td></tr>
      </table>
      <p class="micro" style="margin-top:.04in">A coluna soma
      ${int(faixas.reduce((total, f) => total + num(f.matriculas), 0))} linhas para
      ${int(p?.matriculasConsideradas)} estudantes: o atendimento educacional especializado é contraturno e
      soma ao repasse sem ser matrícula adicional de escolarização.</p>`
    : `<p class="small">Matrículas insuficientes para estimar o repasse do PNAE.</p>`;

  return `<section class="page content-page">
  ${cabecalho(municipio, "Parte IV · O Censo como fonte comum")}
  <div class="page-body">
    <div class="kicker">Parte IV &middot; Um erro de declaração custa três vezes</div>

    <p class="small">O Censo Escolar não define apenas o FUNDEB. A <b>alimentação escolar</b> é rateada pelas
    mesmas matrículas, pela fórmula <b>VT = A &times; D &times; C</b> (Resolução CD/FNDE nº 4/2026, art. 47),
    com 200 dias letivos. A <b>quota do salário-educação</b> é redistribuída "proporcionalmente ao número de
    alunos matriculados na educação básica &hellip; conforme o censo escolar" (Decreto nº 6.003/2006, art. 9º,
    §1º), em crédito mensal e automático. Corrigir o cadastro melhora os três fluxos de uma vez.</p>

    ${
      p
        ? `<div class="grid-3 mt-1">
             ${kpi("PNAE estimado", brlCompact(p.valorAnual), `${int(p.matriculasConsideradas)} estudantes &middot; 200 dias`, "up")}
             ${kpi(
               "Por aluno/ano",
               num(p.matriculasConsideradas) > 0 ? `R$ ${brl(num(p.valorAnual) / num(p.matriculasConsideradas))}` : "—",
               "média ponderada das faixas",
             )}
             ${kpi("Faixas aplicadas", int(faixas.length), "modalidades do Anexo V presentes na rede")}
           </div>

           <div class="sec-label" style="margin-top:.14in">Alimentação escolar por faixa &middot; estimativa</div>
           ${tabelaPnae}
           <p class="micro" style="margin-top:.04in">Estimativa sobre as matrículas da filtragem do FUNDEB, não o
           valor empenhado: o FNDE reparte por entidade executora, admite delegação de rede entre entes e usa o
           Censo do ano anterior. Serve para comparar com o que foi de fato recebido.</p>`
        : `<div class="status mt-1"><span class="dot"></span> Estimativa do PNAE indisponível para este município</div>`
    }

    <div class="sec-label" style="margin-top:.16in">O calendário que decide o FUNDEB de ${id.exercicio + 1}</div>
    <table class="tb">
      <tr><th>Etapa</th><th>Prazo</th><th>Responsável</th></tr>
      <tr><td>Data de referência do Censo</td><td>última quarta-feira de maio</td><td>&mdash;</td></tr>
      <tr><td>Coleta e digitação no Educacenso</td><td>de maio a 31 de julho</td><td>Diretor e gestores</td></tr>
      <tr><td>Publicação dos dados preliminares no DOU</td><td>agosto</td><td>INEP</td></tr>
      <tr><td><b>Conferência, ratificação e retificação</b></td><td><b>${janelaRetificacao(i).prazo}</b></td><td>Diretor e gestor municipal</td></tr>
      <tr><td>Verificação dos dados processados</td><td>5 dias após</td><td>Gestor municipal</td></tr>
      <tr><td><b>Confirmação de matrículas duplicadas</b></td><td>10 dias, janela própria</td><td>Diretor e gestores</td></tr>
      <tr><td>Envio ao FNDE para cálculo dos coeficientes</td><td>dezembro</td><td>INEP</td></tr>
    </table>

    <div class="grid-2 mt-2">
      <div class="card">
        <h3>Por que o prazo é o produto</h3>
        <p class="micro">O art. 8º, §5º da Lei nº 14.113/2020, na redação da Lei nº 14.276/2021, deixou de
        dizer que os entes <i>poderão</i> apresentar recursos: agora é <b>dever</b>, "sob pena de
        responsabilização administrativa". E o §7º fecha a porta: <b>"fica vedada a alteração nos dados após
        realizada a publicação final"</b>.</p>
        <p class="micro" style="margin-top:.04in">A janela de <b>confirmação de matrículas duplicadas</b> é a
        etapa em que o município disputa o aluno contado em outra rede. É posterior aos 30 dias de retificação
        e costuma passar em branco.</p>
      </div>
      <div class="card">
        <h3>Quem deveria estar olhando</h3>
        <p class="micro">O art. 33, §2º, II atribui ao <b>CACS</b> o dever de "supervisionar o censo escolar
        anual &hellip; com o objetivo de concorrer para o regular e tempestivo tratamento e encaminhamento dos
        dados estatísticos e financeiros que alicerçam a operacionalização dos Fundos".</p>
        <p class="micro" style="margin-top:.04in">Conselho parado significa ninguém supervisionando o Censo &mdash;
        e erro cadastral que passa vira coeficiente do exercício seguinte, com o repasse já calculado sobre ele.</p>
      </div>
    </div>

    <p class="small mt-1">O Censo de ${anoCenso} define o FUNDEB de ${id.exercicio}; o de ${id.exercicio}
    definirá o de ${id.exercicio + 1}. A preclusão do §7º é, na prática, superável por portaria específica do
    MEC com recálculo pelo FNDE, mas os casos documentados são pontuais e vários exigiram via judicial &mdash;
    é recuperação excepcional, não rotina de gestão.</p>
  </div>
  ${rodape(pagina)}
</section>`;
}

/**
 * O que trava o quê.
 *
 * O achado estrutural da auditoria: **nenhuma pendência administrativa
 * suspende o FUNDEB**. A palavra "suspens" aparece duas vezes em toda a Lei
 * 14.113/2020 — no art. 14 (VAAR) e no art. 38, §1º — e nenhuma delas alcança
 * o repasse do fundo. O que trava são os programas complementares e os
 * convênios. Confundir os dois é o erro mais caro do material de mercado,
 * porque destrói a credibilidade do resto do diagnóstico.
 */
function paginaGovernanca(i: LevantamentoTemplateInput, pagina: number): string {
  const id = i.relatorio.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const ponderacao = i.payload?.relatorio_dirigido_base?.ponderacao;
  const equidade = i.payload?.relatorio_dirigido_base?.equidade;

  const conveniadas = (ponderacao?.segmentos ?? [])
    .filter((s) => /Conveniada/i.test(s.nome ?? ""))
    .reduce((total, s) => total + num(s.matriculas), 0);

  const escolasCampo = num(equidade?.escolas?.municipaisRurais);

  return `<section class="page content-page">
  ${cabecalho(municipio, "Parte IV · Governança e bloqueios")}
  <div class="page-body">
    <div class="kicker">Parte IV &middot; O que trava o quê</div>

    <div class="insight">
      <h3>O FUNDEB não é bloqueado por pendência administrativa</h3>
      <p style="font-size:8.2pt;line-height:1.42">O art. 21 da Lei nº 14.113/2020 manda repassar o fundo
      automaticamente, "observados os mesmos prazos, procedimentos e forma de divulgação adotados para o
      repasse do restante dessas <b>transferências constitucionais</b>". A LRF exclui expressamente as
      transferências de educação, saúde e assistência do conceito de transferência voluntária (art. 25, §3º),
      e por isso o <b>CAUC não alcança o FUNDEB</b>. A exposição real é outra: a habilitação ao VAAT, que não
      bloqueia repasse &mdash; impede que a complementação seja apurada.</p>
    </div>

    <div class="sec-label" style="margin-top:.14in">O que cada pendência efetivamente trava</div>
    <table class="tb">
      <tr><th>Pendência</th><th>Base</th><th>Recurso travado</th><th class="r">FUNDEB?</th></tr>
      <tr><td>SIOPE sem registro após 30 dias do bimestre</td><td>art. 38, §1º</td><td>Transferências voluntárias e operações de crédito</td><td class="r">não</td></tr>
      <tr><td>Dados ausentes no Siconfi/SIOPE em 31 de agosto</td><td>art. 13, §§4º e 5º</td><td><b>Inabilita à complementação VAAT</b></td><td class="r">&mdash;</td></tr>
      <tr><td>DCA fora do prazo</td><td>LRF art. 51, §2º</td><td>Voluntárias e operações de crédito</td><td class="r">não</td></tr>
      <tr><td>CACS não cadastrado no SisCACS</td><td>Port. FNDE 808/2022</td><td>PNATE, PEJA e PAR</td><td class="r">não</td></tr>
      <tr><td>CAE não constituído ou mandato vencido</td><td>Res. CD/FNDE 4/2026, art. 56</td><td>PNAE</td><td class="r">não</td></tr>
      <tr><td>Prestação de contas do PDDE omissa ou rejeitada</td><td>Res. CD/FNDE 15/2021, art. 39</td><td>PDDE e ações integradas</td><td class="r">não</td></tr>
      <tr><td>Salário-educação</td><td>&mdash;</td><td>Nenhuma condicionalidade localizada</td><td class="r">não</td></tr>
    </table>
    <p class="micro" style="margin-top:.04in">PNATE e PDDE têm janela de recuperação: parcelas retidas no
    exercício voltam a ser liberadas se a regularização ocorrer até 31 de outubro.</p>

    <div class="grid-2 mt-2">
      <div class="card">
        <h3>Conselhos: prazo e composição</h3>
        <p class="micro">O <b>SisCACS</b> é cadastro do conselho; o <b>SIGECON</b> é onde o presidente emite o
        parecer conclusivo sobre a prestação de contas. São sistemas distintos e confundi-los é comum.</p>
        <p class="micro" style="margin-top:.04in">A Lei nº 14.113/2020, art. 34, §5º, II <b>veda a
        participação no CACS de funcionário de empresa de assessoria ou consultoria</b> que preste serviços
        relacionados ao controle interno dos recursos do Fundo, e de cônjuges e parentes até 3º grau dos
        demais membros. É restrição a observar no desenho de qualquer contrato de assessoria.</p>
      </div>
      <div class="card">
        <h3>Educação do campo &mdash; a regra dos 50%</h3>
        <p class="micro">${
          escolasCampo > 0
            ? `A rede declara <b>${int(escolasCampo)}</b> escolas municipais no campo, que ponderam 15% acima da
               matrícula urbana comum.`
            : "A rede não declara escolas municipais em localização rural no Censo."
        }</p>
        <p class="micro" style="margin-top:.04in">A planilha oficial do FNDE acrescenta uma captura pouco
        usada: também é considerada educação no campo a oferta por <b>escolas de localização urbana que
        atendam 50% ou mais de alunos de residência rural</b> &mdash; incluídos assentamentos e territórios de
        povos e comunidades tradicionais. Vale conferir escola a escola: a condição existe no dado de
        residência do aluno, não na classificação da escola.</p>
      </div>
    </div>

    ${
      conveniadas > 0
        ? `<div class="note mt-2">
             <p style="font-size:7.9pt;line-height:1.4"><b>Conveniadas:</b> a rede computa
             <b>${int(conveniadas)}</b> matrículas em instituições conveniadas. O art. 7º, §4º exige cinco
             requisitos cumulativos (gratuidade e igualdade de acesso, finalidade não lucrativa comprovada,
             destinação do patrimônio, padrões mínimos com projeto pedagógico aprovado e CEBAS) e o §7º é o
             ponto decisivo: eles "deverão ser comprovados pelas instituições convenentes e <b>conferidos e
             validados pelo Poder Executivo do respectivo ente</b>, em momento <b>anterior</b> à formalização
             do convênio e ao repasse". O FNDE não audita isso na filtragem &mdash; computa o que o Censo
             declara. Convênio irregular vira passivo do município no tribunal, com o recurso já gasto.</p>
           </div>`
        : ""
    }

    <p class="small mt-1">A repressão ao descumprimento não está na Lei do FUNDEB: a palavra "glosa" não
    aparece no texto e não há dispositivo de devolução ao FNDE. Ela opera no <b>julgamento das contas</b>
    pelo tribunal, com imputação de débito e multa pelas leis orgânicas, e pelas vias de improbidade e
    Ministério Público.</p>
  </div>
  ${rodape(pagina)}
</section>`;
}

function paginaCenario(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const rede = redeMunicipal(i);
  const recursoAluno = rede.recursoAluno;

  /**
   * O cenário vem do motor (`cenarioEstruturacao`), não deste template.
   *
   * A versão anterior multiplicava a base por fatores fixos — EJA × 7,4,
   * tempo integral × 5,1 — aplicados a qualquer município. Em Canindé de São
   * Francisco isso projetava 6.237 matrículas em jornada integral, 90% de toda
   * a rede municipal em um ano, e uma faixa de receita 3,4× maior que a
   * calculada pelo backend. Número irreal em proposta comercial custa a
   * credibilidade do documento inteiro.
   */
  const cenario = i.payload?.relatorio_dirigido_base?.cenarioEstruturacao;
  const baseAtual = cenario?.baseAtual ?? {};
  const metas = cenario?.metas ?? {};
  const ganhos = cenario?.ganhosMatriculas ?? {};
  const aceleradas = cenario?.metasAceleradas ?? {};
  const tresAnos = cenario?.metasTresAnos ?? {};

  const frentes = [
    { nome: "EJA", chave: "eja" },
    { nome: "Tempo integral", chave: "integral" },
    { nome: "Educação especial", chave: "educacaoEspecial" },
  ].map((f) => {
    const base = num(baseAtual[f.chave]);
    const meta = num(metas[f.chave]);
    return {
      ...f,
      base,
      meta,
      ganho: num(ganhos[f.chave]) || Math.max(0, meta - base),
      acelerada: num(aceleradas[f.chave]) || meta,
      emTresAnos: num(tresAnos[f.chave]) || meta,
      criterio: cenario?.criterios?.[f.chave] ?? "",
    };
  });

  const temCenario = frentes.some((f) => f.meta > 0);
  const totalGanho = num(ganhos.total) || frentes.reduce((s, f) => s + f.ganho, 0);
  const totalAcelerado = num(cenario?.ganhosAcelerados?.total);
  const totalTresAnos = num(cenario?.ganhosTresAnos?.total);
  // "+19%" ao lado da meta diz o tamanho do salto sem o leitor dividir de cabeça.
  const salto = (base: number, meta: number) =>
    meta <= base ? "mantém" : base > 0 ? `+${pct(((meta - base) / base) * 100, 0)}` : "nova";
  const celulaMeta = (base: number, meta: number) =>
    `<td class="r">${int(meta)}<div class="micro">${salto(base, meta)}</div></td>`;

  const impacto = cenario?.impactoFinanceiroIndicativo;
  // JSON arquivado antes da calibração traz só `minimo`/`maximo`.
  const valorPadrao = num(impacto?.padrao) || num(impacto?.minimo);
  const valorAcelerado = num(impacto?.acelerado) || num(impacto?.maximo);
  const valorTresAnos = num(impacto?.tresAnos);
  const valorAceleradoTresAnos = num(impacto?.aceleradoTresAnos);
  const totalAceleradoTresAnos = num(cenario?.ganhosAceleradosTresAnos?.total);
  const paraEntrar = num(impacto?.equivalentesParaEntrarNoVaat);
  const basePorMatricula = num(impacto?.basePorMatricula) || recursoAluno;

  return `<section class="page content-page">
  ${cabecalho(municipio, `Parte V · Cenário ${id.exercicio + 1}`)}
  <div class="page-body">
    <div class="kicker">Parte V &middot; Cenário de estruturação ${id.exercicio + 1}</div>
    <h2>Onde a rede pode crescer<br>&mdash; ${ehDf(i) ? "e o que isso muda no DF" : "e quanto isso vale"}</h2>

    <p class="lede">As metas abaixo não são desejo: são o que as redes municipais do país <b>de fato fizeram</b>
    de um Censo para o seguinte, medido por porte. O ritmo padrão é o de uma em cada quatro redes; o acelerado,
    o de uma em cada dez.</p>

    <div class="mt-2">
      <table class="tb">
        <tr><th>Modalidade</th><th class="r">Base atual</th><th class="r">Meta ${id.exercicio + 1}<br><span style="font-weight:400;letter-spacing:0;text-transform:none">ritmo padrão</span></th><th class="r">${id.exercicio + 1}<br><span style="font-weight:400;letter-spacing:0;text-transform:none">acelerado</span></th><th class="r">${id.exercicio + 3}<br><span style="font-weight:400;letter-spacing:0;text-transform:none">três anos</span></th><th style="width:2.35in">Como a meta foi fixada</th></tr>
        ${frentes
          .map(
            (f) => `<tr><td><b>${f.nome}</b></td><td class="r">${int(f.base)}</td>${celulaMeta(f.base, f.meta)}${celulaMeta(f.base, f.acelerada)}${celulaMeta(f.base, f.emTresAnos)}<td class="micro" style="font-size:7.3pt;line-height:1.3">${esc(f.criterio)}</td></tr>`,
          )
          .join("")}
        <tr class="total"><td>Matrículas a mais</td><td class="r">&mdash;</td><td class="r">+${int(totalGanho)}</td><td class="r">${totalAcelerado > 0 ? `+${int(totalAcelerado)}` : "&mdash;"}</td><td class="r">${totalTresAnos > 0 ? `+${int(totalTresAnos)}` : "&mdash;"}</td><td></td></tr>
      </table>
      <p class="micro mt-1">As três modalidades se sobrepõem &mdash; um aluno de EJA pode estar em jornada integral &mdash;,
      então base e meta não se somam entre linhas. Ritmos medidos nos Censos de 2022 a 2025. A coluna de três anos
      repete o ritmo padrão por três coletas seguidas.</p>
    </div>

    ${
      ehDf(i)
        ? `<div class="insight mt-2">
      <p style="font-size:8.2pt;line-height:1.45"><span class="strong">No Distrito Federal estas metas não viram receita do
      FUNDEB.</span> O fundo do DF tem um beneficiário só: o GDF já recebe o fundo inteiro, e matrícula a mais muda o valor
      por aluno, não o total. Por isso esta página não traz ganho em reais e a Parte I não tem parcela de matrícula.</p>
    </div>
    <p class="micro mt-1">As metas continuam sendo política educacional: ampliam o atendimento &mdash; um dos dois
    indicadores do rateio do VAAR &mdash; e os programas federais pagos por aluno, como a alimentação escolar. Cada
    turma nova precisa de diário, frequência e ato de criação para resistir à conferência do Censo.</p>`
        : `<div class="sec-label" style="margin-top:.18in">Receita anual a mais &middot; a valores de ${id.exercicio}</div>
    <div class="${valorAceleradoTresAnos > 0 ? "grid-4" : "grid-3"}">
      <div class="kpi hero"><em>Ritmo padrão &middot; um ano</em><b>${temCenario && valorPadrao > 0 ? `+${brlCompact(valorPadrao)}` : "—"}</b><span>${
        temCenario && valorPadrao > 0 ? `${int(totalGanho)} matrículas a mais &middot; é a parcela que entra no potencial da Parte I` : "sem ganho de matrícula no ritmo padrão"
      }</span></div>
      ${kpi("Ritmo acelerado · um ano", valorAcelerado > 0 ? `+${brlCompact(valorAcelerado)}` : "—", totalAcelerado > 0 ? `${int(totalAcelerado)} matrículas a mais &middot; o que uma em cada dez redes fez` : "não calculado")}
      ${kpi(`Ritmo padrão · até ${id.exercicio + 3}`, valorTresAnos > 0 ? `+${brlCompact(valorTresAnos)}` : "—", totalTresAnos > 0 ? `${int(totalTresAnos)} matrículas a mais ao fim de três anos` : "não calculado")}
      ${
        valorAceleradoTresAnos > 0
          ? kpi(`Acelerado · até ${id.exercicio + 3}`, `+${brlCompact(valorAceleradoTresAnos)}`, `${int(totalAceleradoTresAnos)} matrículas a mais &middot; é o que entra no cenário otimista`, "up")
          : ""
      }
    </div>
    ${
      paraEntrar > 0
        ? `<div class="note mt-1"><p style="font-size:7.9pt;line-height:1.4"><b>Faltam ${int(paraEntrar)} matrículas-equivalentes
      para esta rede entrar na faixa do VAAT.</b> Hoje ela está acima do mínimo nacional e não recebe a complementação.
      Cruzado esse ponto, cada matrícula-equivalente a mais deixa de valer o fundo estadual e passa a valer o VAAT-MIN
      inteiro${
        impacto?.viaAceleradoTresAnos === "entra"
          ? ` &mdash; e três anos no ritmo acelerado somam ${int(impacto?.equivalentesAceleradoTresAnos)}, o bastante para cruzar`
          : impacto?.equivalentesAceleradoTresAnos
            ? `. Três anos no ritmo acelerado somam ${int(impacto.equivalentesAceleradoTresAnos)}: ainda não cruza`
            : ""
      }.</p></div>`
        : ""
    }

    <div class="insight mt-1">
      <p style="font-size:8pt;line-height:1.42"><span class="strong">Como cada matrícula vira receita:</span>
      ${
        impacto?.mecanismo
          ? `${esc(impacto.mecanismo)}.`
          : `R$ ${brl(basePorMatricula)} de receita por matrícula da rede, hoje.`
      } A matrícula entra pelo acréscimo de fator da sua frente: EJA soma 1,00; jornada integral soma 0,40 sobre a
      parcial; educação especial soma 0,40 sobre a etapa. Ficam de fora os acréscimos de campo e de quilombola e a
      dupla matrícula do AEE &mdash; a conta erra para baixo.</p>
    </div>

    <p class="micro mt-1">O valor do ritmo padrão é uma das parcelas do potencial da Parte I, ao lado do VAAR a
    recuperar e das lacunas de declaração. Matrícula só vira receita se resistir à conferência do Censo: cada
    turma nova precisa de diário, frequência e ato de criação &mdash; é isso que sustenta a meta diante do Inep e
    do tribunal de contas.</p>`
    }

    <div class="sec-label">Frentes de atuação</div>
    <div class="grid-2">
      <div class="card">
        <p style="font-size:8.2pt;line-height:1.45;color:#33454f">
        <span class="strong">1. EJA:</span> busca ativa e reorganização da oferta com apoio territorial.<br>
        <span class="strong">2. Jornada ampliada:</span> expansão de tempo integral e oficinas nas escolas com capacidade de absorção.</p>
      </div>
      <div class="card">
        <p style="font-size:8.2pt;line-height:1.45;color:#33454f">
        <span class="strong">3. Educação especial:</span> qualificação cadastral e pedagógica para permanência.<br>
        <span class="strong">4. Consultoria Global Company:</span> monitoramento do Censo, sistemas FNDE e consistência da base.</p>
      </div>
    </div>
  </div>
  ${rodape(pagina)}
</section>`;
}

/**
 * Como a Global Company atua — o método, amarrado ao calendário legal.
 *
 * ## Por que esta página existe
 *
 * O relatório inteiro era diagnóstico. A única menção à consultoria era o
 * quarto item de uma lista na penúltima folha, e o gestor terminava a leitura
 * sem saber o que a empresa faz, quando faz, nem por que o prazo importa.
 *
 * ## O que ela pode e o que não pode afirmar
 *
 * A Global Company é empresa nova e **ainda não executou contrato**. Então
 * aqui não há caso, não há "já recuperamos", não há número de cliente — e não
 * pode haver, em nenhuma revisão futura, enquanto isso não mudar. Toda a
 * credibilidade desta página vem de duas coisas que são verdadeiras hoje: o
 * domínio da norma (cada frente cita o artigo e a janela que a governa) e o
 * próprio relatório, cujo mapa de fontes no caderno técnico mostra de onde
 * saiu cada número.
 *
 * Prometer resultado que não se tem é o mesmo defeito do antigo KPI "já
 * evidenciado" que foi retirado da página 2 — em prosa, e mais caro, porque
 * aqui vira expectativa contratual.
 */
function paginaMetodo(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const responsavel = r.parametros?.responsavelTecnico ?? "Adriel Tavares";
  const rec = r.receitas;
  const vaarZerado = rec.complementacaoVAAR <= 0;
  const rede = redeMunicipal(i);
  const v = i.payload?.relatorio_dirigido_base?.vaar ?? null;
  const reprovadas = reprovadasVigentes(v);
  const janela = janelaRetificacao(i);

  // As quatro frentes não são catálogo de serviço: são as quatro portas por
  // onde a receita deste fundo entra ou deixa de entrar, cada uma com a janela
  // que a lei fixa. A coluna "neste município" é o que muda de um relatório
  // para outro — sem ela a página seria um folheto.
  const frentes: Array<[string, string, string, string]> = [
    [
      "Conferência cadastral do Censo",
      janela.encerrada
        ? `retificação de ${id.exercicio} ${janela.prazo} · próxima coleta de maio a 31/07`
        : `coleta de maio a 31/07 · retificação ${janela.prazo === "30 dias da publicação" ? "em 30 dias após a publicação preliminar" : janela.prazo}`,
      "Escola a escola: classificação de localização (campo, indígena, quilombola), jornada declarada (integral × parcial), AEE registrado como turma e matrícula em duplicidade com outra rede.",
      `${ehDf(i) ? "No DF a coleta não muda o total do fundo: define o valor por aluno e o indicador de atendimento do VAAR." : "O fator vai de 1,00 a 2,17 e a coleta de um ano define o repasse do seguinte."} A rede municipal tem ${int(rede.escolas)} escolas e fator médio ${(i.payload?.relatorio_dirigido_base?.ponderacao?.fatorMedio ?? 0).toFixed(3).replace(".", ",")}.`,
    ],
    [
      "Habilitação ao VAAT",
      "dados no Siconfi e no SIOPE até 31/08 (art. 13, §4º)",
      "Acompanhamento da DCA no Siconfi, do Anexo 8 no SIOPE e dos cinco itens de educação do extrato do CAUC, antes do corte — não depois da recusa.",
      `Condição única e fiscal: inabilitado não tem o VAAT apurado e perde 100% da parcela. A situação atual é "${esc(ou(r.perfilComercial?.habilitacaoVaat, "não informada"))}".`,
    ],
    [
      "Condicionalidades do VAAR",
      "aferição anual, recomeça do zero a cada exercício",
      "Diagnóstico item a item das cinco condicionalidades do art. 14, §1º e plano de correção para cada uma que reprova, com a evidência que o FNDE exige.",
      vaarConquistado(v)
        ? `Reprovar em uma zera a parcela inteira. Aqui a rede corrigiu o que reprovava e está habilitada para ${vaarConquistado(v)?.exercicio}: manter é rotina anual, não conquista definitiva.`
        : vaarEmRisco(v)
          ? `Reprovar em uma zera a parcela inteira, e foi o que aconteceu na lista de ${vaarEmRisco(v)?.exercicio}${reprovadas.length ? `: <b>${reprovadas.join(", ")}</b>` : ""}. A parcela recebida em ${id.exercicio} não se repete sem nova habilitação.`
      : vaarZerado && reprovadas.length
        ? `Reprovar em uma zera a parcela inteira. Aqui a reprovação é ${reprovadas.length === 1 ? "na condicionalidade" : "nas condicionalidades"} <b>${reprovadas.join(", ")}</b>, e a habilitação depende de corrigir só isso.`
        : vaarZerado
          ? "Reprovar em uma zera a parcela inteira, e o município não captura a complementação de resultado neste exercício."
          : "A habilitação não se acumula: é reavaliada todo ano, e manter é rotina anual, não conquista definitiva.",
    ],
    [
      "Vinculações, piso e prestação de contas",
      "SIOPE bimestral, até 30 dias do fechamento do bimestre",
      "Acompanhamento dos 70% do fundo em remuneração, dos 25% de MDE, do piso do magistério e da tempestividade que sustenta a habilitação do ciclo seguinte.",
      "Descumprimento aqui não bloqueia o FUNDEB — bloqueia convênio e reprova conta no tribunal, com imputação de débito.",
    ],
  ];

  const linhas = frentes
    .map(
      ([titulo, prazo, oque, porque], n) => `<tr>
      <td style="width:.3in"><b style="color:var(--teal);font-size:11pt">${n + 1}</b></td>
      <td><b style="color:var(--navy)">${titulo}</b><div class="micro" style="margin-top:.03in">${prazo}</div></td>
      <td style="font-size:7.6pt;line-height:1.36">${oque}</td>
      <td style="font-size:7.6pt;line-height:1.36">${porque}</td>
    </tr>`,
    )
    .join("");

  return `<section class="page content-page">
  ${cabecalho(municipio, "Como a Global Company atua")}
  <div class="page-body">
    <div class="kicker">Método</div>
    <h2>Quatro frentes, quatro janelas &mdash;<br>e nenhuma delas espera</h2>

    <p class="lede">A receita do FUNDEB não se corrige em reunião: ela se corrige dentro de prazos que a lei fixa e
    que passam em silêncio. Cada frente abaixo tem a janela em que ainda tem efeito, o que é feito nela e por que
    ela vale dinheiro <b>neste município</b>.</p>

    <table class="tb mt-2">
      <tr><th style="width:.3in"></th><th style="width:1.75in">Frente e janela legal</th><th>O que é feito</th><th style="width:2.15in">Por que vale, aqui</th></tr>
      ${linhas}
    </table>

    <div class="grid-2 mt-2">
      <div class="card">
        <h3>Por que este relatório já é a amostra do trabalho</h3>
        <p style="font-size:8pt;line-height:1.45;color:#33454f">Cada número deste documento tem fonte, ano e órgão
        nomeados, e o caderno técnico ao final lista todas as bases consultadas na emissão &mdash; FNDE, INEP,
        SICONFI, IBGE e os sistemas MEC/FNDE. Nada aqui foi digitado à mão nem estimado onde a fonte não respondeu:
        onde falta dado, o relatório diz que falta.</p>
        <p style="font-size:8pt;line-height:1.45;color:#33454f;margin-top:.06in">É o mesmo rigor que a conferência
        cadastral exige. A diferença é que, na conferência, o erro encontrado ${ehDf(i) ? "corrige o retrato da rede que o FNDE e o Inep usam" : "vira receita no exercício seguinte"}.</p>
      </div>
      <div class="card">
        <h3>O que a prefeitura precisa disponibilizar</h3>
        <p style="font-size:8pt;line-height:1.45;color:#33454f">
        &bull; Acesso credenciado ao <b>SIMEC</b> e ao <b>Habilita</b> &mdash; sem credencial do ente, o acompanhamento
        operacional detalhado não existe para ninguém.<br>
        &bull; Base do <b>Educacenso</b> do exercício e o espelho da coleta anterior.<br>
        &bull; Atos normativos locais de EJA, tempo integral e parcerias que impactam o Censo.<br>
        &bull; Um interlocutor único na secretaria, com o diretor de cada escola alcançável na janela de retificação.</p>
        <p class="micro" style="margin-top:.06in">A lista completa vai no ofício de solicitação de documentos que
        acompanha este levantamento.</p>
      </div>
    </div>

    <div class="insight mt-2">
      <h3>Responsável técnico</h3>
      <p style="font-size:8.4pt;line-height:1.42"><b>${esc(responsavel)}</b> responde tecnicamente por este
      levantamento e pelo acompanhamento das quatro frentes. A leitura de cada indicador desta peça &mdash; e a
      escolha do que não afirmar onde a base não sustenta &mdash; é dele.</p>
    </div>
  </div>
  ${rodape(pagina)}
</section>`;
}

/**
 * A decisão e o prazo — o fecho comercial.
 *
 * O relatório terminava no mapa de fontes: a última coisa que o gestor lia era
 * uma tabela de rastreabilidade. Ela é boa prova, mas é anexo, e anexo não
 * pede decisão nenhuma.
 *
 * O custo de não decidir é montado só com o que este município já perde ou já
 * arrisca segundo as fontes — nada de cenário. O prazo também não é retórico:
 * o Censo de um exercício define o repasse do seguinte, e a janela de
 * retificação é de 30 dias após a publicação preliminar (art. 8º, §5º da Lei
 * nº 14.113/2020, com a redação da Lei nº 14.276/2021). Passada a janela, o
 * §7º fecha a porta: fica vedada a alteração dos dados.
 */
function paginaDecisao(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const responsavel = r.parametros?.responsavelTecnico ?? "Adriel Tavares";
  const rec = r.receitas;

  const v = i.payload?.relatorio_dirigido_base?.vaar ?? null;
  const reprovadas = reprovadasVigentes(v);
  const vaarZerado = rec.complementacaoVAAR <= 0;
  const medianaUf = num(v?.referencia?.medianaUf);

  const t = i.payload?.relatorio_dirigido_base?.vaat ?? null;
  const distancia = num(t?.distanciaPercentual);
  const recebeVaat = num(t?.complementacao) > 0;

  // Mesma fonte da Parte IV: o percentual e o limite vêm calculados na própria
  // entrega RGF e são a autoridade legal — recalcular aqui já produziu 158%
  // para um município que está em 52%.
  const siconfi = i.payload?.fiscal?.siconfi;
  const pessoal = num(siconfi?.percentual_despesa_pessoal);
  const limite = num(siconfi?.limite_maximo_pessoal) || 54;
  // Mesma guarda da Parte IV: razão acima de 100% é entrega quebrada do RGF,
  // não município estourado. Não vira "custo de não decidir".
  const fiscalConfiavel = pessoal > 0 && pessoal <= 100;

  // Só entra o que a fonte já sustenta hoje. Nenhuma linha aqui projeta.
  const custos: string[] = [];
  const emRiscoVaar = vaarEmRisco(v);
  if (emRiscoVaar) {
    custos.push(
      `O <b>VAAR de ${brlCompact(v?.complementacao)} não se repete em ${emRiscoVaar.exercicio}</b>: a rede ficou fora da lista de habilitados${
        reprovadas.length ? ` na ${reprovadas.length === 1 ? "condicionalidade" : "condicionalidades"} <b>${reprovadas.join(", ")}</b>` : ""
      }. Sem nova habilitação, a parcela inteira sai da receita.`,
    );
  }
  // Quem já está habilitado para o exercício seguinte não tem custo de VAAR a declarar.
  if (vaarZerado && !vaarConquistado(v)) {
    custos.push(
      `O <b>VAAR continua em R$ 0</b> no exercício seguinte se ${
        reprovadas.length
          ? `${reprovadas.length === 1 ? "a condicionalidade" : "as condicionalidades"} <b>${reprovadas.join(", ")}</b> não ${reprovadas.length === 1 ? "for atacada" : "forem atacadas"}`
          : "as condicionalidades não forem atacadas"
      }. A aferição é anual e recomeça do zero &mdash; não decidir é decidir por mais um ciclo zerado${
        parcelaDoVaar(i)
          ? `: pela mediana por matrícula dos habilitados do estado, são <b>${brlCompact(parcelaDoVaar(i)?.valor)}</b> por ano que a rede deixa de receber`
          : medianaUf > 0
            ? `, enquanto a mediana dos habilitados do estado fica em <b>R$ ${brl(medianaUf)}</b>`
            : ""
      }.`,
    );
  }
  if (recebeVaat && distancia > 0 && distancia < 15) {
    custos.push(
      `O <b>VAAT está a ${pct(distancia)} do mínimo</b>. Como o cálculo usa a arrecadação do penúltimo exercício,
      a saída da faixa é visível com dois anos de antecedência &mdash; e chega sem aviso para quem não olha.`,
    );
  }
  if (fiscalConfiavel && limite > 0 && pessoal > limite) {
    custos.push(
      `A despesa de pessoal está em <b>${pct(pessoal)}</b> da RCL, acima do limite de ${pct(limite)}. Receita nova
      do fundo é a via que financia a folha da educação <b>dentro da própria vinculação</b>, sem pressionar a RCL.`,
    );
  }
  const janela = janelaRetificacao(i);
  custos.push(
    ehDf(i)
      ? `A coleta do Censo de ${id.exercicio} ${janela.encerrada ? `<b>já fechou</b> &mdash; retificação ${janela.prazo}` : "está aberta"}. No DF
    ela não muda o total do fundo, mas o que ficou declarado errado <b>não volta</b> (art. 8º, §7º) e é o retrato
    de atendimento que o VAAR lê. A próxima porta é a coleta de ${id.exercicio + 1}.`
      : janela.encerrada
      ? `A coleta do Censo de ${id.exercicio} <b>já fechou</b> &mdash; retificação ${janela.prazo} &mdash; e é ela que
    define o repasse de ${id.exercicio + 1}. O que ficou declarado a menor <b>não volta</b>: o art. 8º, §7º veda a
    alteração dos dados depois de publicada a coleta. A próxima porta é a coleta de ${id.exercicio + 1}, que define
    ${id.exercicio + 2} &mdash; e ela se ganha na preparação, não na retificação.`
      : `A coleta do Censo de ${id.exercicio} define o repasse de ${id.exercicio + 1}. Erro de classificação, jornada
    ou AEE não corrigido na janela de retificação <b>não volta</b>: o art. 8º, §7º veda a alteração dos dados
    depois de publicada a coleta, e recálculo posterior é exceção, não rotina de gestão.`,
  );

  const listaCustos = custos
    .map((c) => `<li style="margin-bottom:.055in">${c}</li>`)
    .join("");

  return `<section class="page content-page">
  ${cabecalho(municipio, "A decisão e o prazo")}
  <div class="page-body">
    <div class="kicker">Decisão</div>
    <h2>O que acontece se nada for feito &mdash;<br>e até quando ainda dá</h2>

    <p class="lede">Tudo o que está abaixo já é verdade nas bases oficiais consultadas nesta emissão. Nenhuma linha
    desta página projeta cenário: são consequências datadas de manter o quadro atual.</p>

    <div class="card mt-2">
      <h3>O custo de não decidir</h3>
      <ul style="font-size:8.2pt;line-height:1.45;color:#33454f;margin-top:.06in;padding-left:.16in">${listaCustos}</ul>
    </div>

    <div class="grid-2 mt-2">
      <div class="card">
        <h3>O calendário que impõe a data</h3>
        ${
          calendarioDoCenso(i)
            ? (() => {
                const c = calendarioDoCenso(i)!;
                return `<p style="font-size:8.2pt;line-height:1.4;color:#33454f;margin-top:.03in"><b>${esc(c.titulo ?? "")}.</b>
        Data de referência do Censo ${c.censoDaMatricula}: <b>${dataBrDoIso(c.dataDeReferencia)}</b> &mdash; faltam
        ${meses(c.mesesAteReferencia)}${ehDf(i) ? "." : `, e a matrícula desse Censo vira receita em ${c.receitaDaMatricula}.`}</p>
        <ul style="font-size:7.9pt;line-height:1.4;color:#33454f;margin:.05in 0 0;padding-left:.16in">${(c.acoes ?? [])
          .map((a) => `<li style="margin-bottom:.03in">${esc(a)}</li>`)
          .join("")}</ul>
        <p class="micro" style="margin-top:.05in">Siconfi e SIOPE para habilitar ao VAAT: 31 de agosto. Conferir ${int(redeMunicipal(i).escolas)}
        unidades da rede municipal não cabe nos trinta dias da retificação &mdash; o trabalho é feito antes da coleta.</p>
      </div>
`;
              })()
            : `
        <table class="tb" style="margin-top:.04in">
          <tr><td>Data de referência do Censo</td><td class="r">última quarta de maio</td></tr>
          <tr><td>Coleta e digitação no Educacenso</td><td class="r">maio a 31 de julho</td></tr>
          <tr><td>Publicação preliminar no DOU</td><td class="r">agosto</td></tr>
          <tr><td><b>Retificação &mdash; a janela que fecha</b></td><td class="r"><b>${janela.prazo}</b></td></tr>
          <tr><td>Siconfi e SIOPE para habilitar ao VAAT</td><td class="r"><b>31 de agosto</b></td></tr>
          <tr><td>Envio ao FNDE para cálculo dos coeficientes</td><td class="r">dezembro</td></tr>
        </table>
        <p class="micro" style="margin-top:.06in">${
          janela.encerrada
            ? `A janela de ${id.exercicio} fechou. A de ${id.exercicio + 1} abre em maio, e a mobilização das escolas
        precisa começar <b>antes</b>`
            : `Para agir dentro da coleta de ${id.exercicio}, a mobilização das escolas precisa começar <b>antes de maio</b>`
        } &mdash; conferir ${int(redeMunicipal(i).escolas)} unidades da rede municipal não cabe em trinta dias de retificação.</p>
      </div>
`
        }
      <div class="card">
        <h3>O próximo passo</h3>
        <p style="font-size:8.2pt;line-height:1.45;color:#33454f">
        <b style="color:var(--teal)">1.</b> Reunião técnica com a secretaria de educação e a contabilidade, sobre
        este documento &mdash; uma hora, presencial ou remota.<br>
        <b style="color:var(--teal)">2.</b> Entrega do <b>ofício de solicitação de documentos</b> que acompanha este
        levantamento, com a lista do que precisa ser disponibilizado.<br>
        <b style="color:var(--teal)">3.</b> Diagnóstico credenciado no SIMEC e no Habilita, que é o que separa a
        leitura pública desta peça do detalhe operacional do ente.<br>
        <b style="color:var(--teal)">4.</b> Plano por frente, com a janela legal de cada uma e responsável nomeado
        dos dois lados.</p>
        <div class="divider" style="margin:.08in 0"></div>
        <p class="micro">O escopo e as condições comerciais são objeto de proposta específica, que acompanha este
        levantamento quando solicitada.</p>
      </div>
    </div>

    <div class="insight mt-2">
      <p style="font-size:8.6pt;line-height:1.45">Este levantamento foi produzido com base pública, sem nenhum
      acesso ao ambiente da prefeitura. É o que dá para enxergar de fora. <b>O que ele mostra sobre
      ${esc(id.municipioNome)} já é específico o bastante para pautar uma reunião</b> &mdash; e o que ele não
      alcança está nomeado no caderno técnico, item a item, em vez de estimado.</p>
    </div>

    <div style="margin-top:.28in">
      <div style="border-top:1px solid #c9d4da;width:2.6in"></div>
      <p style="margin-top:.05in;font-size:9pt"><b>${esc(responsavel)}</b></p>
      <p class="micro">Responsável Técnico &middot; Global Company Consultorias</p>
    </div>
  </div>
  ${rodape(pagina)}
</section>`;
}

function paginaCaderno(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const responsavel = r.parametros?.responsavelTecnico ?? "Adriel Tavares";

  const fontes = (i.payload?.fontes_utilizadas ?? [])
    .map((f) => (typeof f === "string" ? f : (f as Record<string, unknown>)?.label ?? (f as Record<string, unknown>)?.nome))
    .filter((f): f is string => typeof f === "string" && f.length > 0);

  const pares: Array<[string, string | null]> = [];
  for (let k = 0; k < fontes.length; k += 2) {
    pares.push([fontes[k], fontes[k + 1] ?? null]);
  }

  const observacoes = r.observacoesOperacionais ?? [];

  return `<section class="page content-page">
  ${cabecalho(municipio, "Caderno técnico")}
  <div class="page-body">
    <div class="kicker">Caderno técnico &middot; Recomendações e rastreabilidade</div>
    ${
      i.qualidade
        ? `<p class="micro" style="margin:-.03in 0 .09in">Coleta ${esc(i.qualidade.snapshotId)} &middot; ${esc(i.qualidade.versao)} &middot;
    as fontes, com endereço e data de cada consulta, ficam no arquivo de dados desta emissão.</p>`
        : ""
    }

    <div class="grid-2">
      <div class="card">
        <h3>Recomendações técnicas</h3>
        <p style="font-size:8pt;line-height:1.45;color:#33454f">
        &bull; Conferir a quota-parte do ICMS e a aplicação do mínimo de <b>25%</b> da receita de impostos em MDE
        (CF art. 212) &mdash; lei orgânica municipal pode fixar percentual maior, e é ele que o tribunal cobra.<br>
        &bull; Conferir documentalmente as bases que determinam a captura de VAAF, VAAT e VAAR junto ao FNDE.<br>
        &bull; Verificar atos normativos locais de EJA, tempo integral e parcerias intersetoriais com impacto no Censo Escolar.</p>
      </div>
      <div class="card">
        <h3>Próximos passos</h3>
        <p style="font-size:8pt;line-height:1.45;color:#33454f">
        <span class="strong">1.</span> Validar receitas atuais do FUNDEB nas bases oficiais.<br>
        <span class="strong">2.</span> Levantar status credenciado dos sistemas MEC/FNDE (SIMEC, Habilita).<br>
        <span class="strong">3.</span> Conferir base do Censo Escolar e indicadores da rede, escola a escola.</p>
      </div>
    </div>

    ${
      observacoes.length
        ? `<div class="sec-label">Observações operacionais da coleta</div>
    <div class="card"><p style="font-size:7.9pt;line-height:1.42;color:#33454f">${observacoes
      .map((o) => `&bull; ${esc(o)}`)
      .join("<br>")}</p></div>`
        : ""
    }

    <div class="note mt-1">
      <p style="font-size:7.9pt;line-height:1.4"><span class="strong" style="color:#584416">Alerta técnico:</span>
      os valores projetados têm caráter estimativo e dependem de validação documental nas bases
      oficiais do FUNDEB e dos sistemas MEC/FNDE. Este relatório é confidencial e destinado exclusivamente
      ao destinatário.</p>
    </div>

    ${
      pares.length
        ? `<div class="sec-label">Mapa de fontes &mdash; rastreabilidade automática do Global Sync</div>
    <table class="tb">
      <tr><th>Fonte</th><th>Status</th><th>Fonte</th><th>Status</th></tr>
      ${pares
        .map(
          ([a, b]) =>
            `<tr><td>${esc(a)}</td><td>Automático</td><td>${b ? esc(b) : ""}</td><td>${b ? "Automático" : ""}</td></tr>`,
        )
        .join("")}
    </table>
    <p class="small mt-1">A camada de rastreabilidade mostra o que entrou automaticamente, o que depende de estimativa
    e o que exige confirmação manual &mdash; ela explica a confiança operacional do relatório
    antes da emissão final.</p>`
        : ""
    }

    <div style="margin-top:.34in">
      <div style="width:3.1in">
        <hr style="border:none;border-top:1px solid #94a5b0;margin:0 0 .07in">
        <div style="color:var(--navy);font-size:9.6pt;font-weight:800">${esc(responsavel)}</div>
        <div class="small">Responsável Técnico &middot; Global Company Consultorias</div>
      </div>
    </div>
  </div>
  ${rodape(pagina, ` &middot; Emitido em ${dataCurta(r.geradoEm)}`)}
</section>`;
}

// ── Montagem ────────────────────────────────────────────────────────────────

/** Brasília: o ente é o Distrito Federal, sem prefeitura nem rede municipal. */
function ehDf(i: LevantamentoTemplateInput): boolean {
  return ehDistritoFederal(i.relatorio.identificacao.codigoIBGE);
}

const GESTOR_DF = "Governo do Distrito Federal &middot; Secretaria de Estado de Educação";

/*
 * O fundo do DF tem um beneficiário só (`fundoDeBeneficiarioUnico`): o GDF
 * recebe o fundo inteiro, e matrícula a mais muda o valor por aluno, não a
 * receita. Por isso o DF não usa a manchete das redes municipais — receita +
 * evolução do fundo + ganho de matrícula no Padrão Global. Até 2026-12-16 usava,
 * e a capa prometia +R$ 1,05 bi em 2028, R$ 429 mi deles "do trabalho". A
 * receita projetada aqui é a de hoje mais a evolução da arrecadação e o que a
 * União complementar (o VAAR, quando houver parcela): nada que dependa de a
 * rede declarar mais.
 */
function anoDoProximoCicloDf(i: LevantamentoTemplateInput): number {
  return i.relatorio.projecao.exercicioDoGanho ?? i.relatorio.identificacao.exercicio + 2;
}

function receitaProjetadaDf(i: LevantamentoTemplateInput, ano: number): number {
  return receitaProjetada(i, ano, i.relatorio.projecao.totalGanho);
}

function taxaDoFundoDf(i: LevantamentoTemplateInput): string {
  const e = evolucaoDoMunicipio(i);
  if (!e) return "sem série suficiente para a média";
  return `+${pct(e.taxa * 100)} ao ano, ${e.ate - e.de === 1 ? `de ${e.de} para ${e.ate}` : `média de ${e.de} a ${e.ate}`}`;
}

function capaDoDistritoFederal(i: LevantamentoTemplateInput): string {
  const r = i.relatorio;
  const ex = r.identificacao.exercicio;
  const ano = anoDoProximoCicloDf(i);
  const projetada = receitaProjetadaDf(i, ano);
  return `<div class="cover-hero" data-capa-destaque>
      <em>Receita FUNDEB projetada &middot; ${ano}</em>
      <div class="val">
        <b>${brlCompact(projetada)}</b>
        <i>+${pct(share(projetada - r.receitas.totalReceitas, r.receitas.totalReceitas))} sobre ${ex}</i>
      </div>
      <p>Projeção pelo crescimento da arrecadação que alimenta o fundo (${taxaDoFundoDf(i)}). No Distrito Federal o fundo
      tem um beneficiário só, e a matrícula não muda a receita: o que depende de trabalho é a complementação da União
      por resultado, o VAAR (Parte I).</p>
    </div>

    <div class="cover-kpis">
      <div class="ckpi"><em>Receita FUNDEB ${ex}</em><b>${brlCompact(r.receitas.totalReceitas)}</b><span>base oficial do exercício</span></div>
      <div class="ckpi"><em>VAAR ${ex}</em><b>${brlCompact(r.receitas.complementacaoVAAR)}</b><span>complementação da União por resultado</span></div>
    </div>`;
}

function kpisDoDistritoFederal(i: LevantamentoTemplateInput): string {
  const r = i.relatorio;
  const ex = r.identificacao.exercicio;
  const ano = anoDoProximoCicloDf(i);
  const projetada = receitaProjetadaDf(i, ano);
  return `${kpi(`Receita projetada ${ano}`, brlCompact(projetada), `+${pct(share(projetada - r.receitas.totalReceitas, r.receitas.totalReceitas))} &middot; evolução do fundo`, "up")}
      ${kpi("Matrícula a mais", "R$&nbsp;0", "fundo de beneficiário único")}
      ${kpi(`VAAR ${ex}`, brlCompact(r.receitas.complementacaoVAAR), "complementação por resultado")}`;
}

function alavancaDoDistritoFederal(i: LevantamentoTemplateInput): string {
  const r = i.relatorio;
  const ex = r.identificacao.exercicio;
  return `${pct(share(r.receitas.receitaContribuicaoMunicipal, r.receitas.totalReceitas), 0)} da receita vem do fundo do
      Distrito Federal, que <b>tem um beneficiário só</b>: o GDF recebe o fundo inteiro, e a matrícula declarada muda o
      valor por aluno, não o total. A receita cresce com a arrecadação (${taxaDoFundoDf(i)}). O que depende de trabalho é a
      complementação da União por resultado &mdash; o <b>VAAR</b>, ${r.receitas.complementacaoVAAR > 0 ? `de R$ ${brl(r.receitas.complementacaoVAAR)} em ${ex}` : `zerado em ${ex}`} &mdash; e a
      conformidade das vinculações da educação, que protege a receita que já existe.`;
}

function paginaProjecaoDoDistritoFederal(i: LevantamentoTemplateInput, pagina: number): string {
  const r = i.relatorio;
  const id = r.identificacao;
  const municipio = `${id.municipioNome} — ${id.uf}`;
  const ex = id.exercicio;
  const ano = anoDoProximoCicloDf(i);
  const e = evolucaoDoMunicipio(i);
  const anos = [ex + 1, ano, ano + 2].filter((a, k, l) => l.indexOf(a) === k);
  const vaar = r.projecao.vaarGanho;
  const linhas = anos
    .map((a) => {
      const fundo = evolucaoEm(e, a - ex);
      return `<tr><td>${a}</td><td class="r">${brl(r.receitas.totalReceitas)}</td><td class="r">+${brl(fundo)}</td><td class="r">${vaar > 0 ? `+${brl(vaar)}` : "&mdash;"}</td><td class="r"><b>${brl(r.receitas.totalReceitas + fundo + vaar)}</b></td></tr>`;
    })
    .join("");
  const frentes: Array<[string, string]> = [
    ["VAAR &mdash; complementação por resultado", `Redes distritais e estaduais também recebem VAAR, cumpridas as cinco condicionalidades e com evolução em atendimento e aprendizagem. Em ${ex} o DF recebeu R$ ${brl(r.receitas.complementacaoVAAR)}. É a parcela da receita que o trabalho na rede move &mdash; ver a página seguinte.`],
    ["VAAT &mdash; complementação até o mínimo", "A União completa só as redes cujo valor por aluno fica abaixo do mínimo nacional. O DF está acima dele; a parcela só existiria se o valor por aluno caísse abaixo do piso."],
    ["Vinculações da educação", "A aplicação mínima em MDE e as subvinculações do FUNDEB não aumentam a receita, mas o descumprimento a expõe: é conformidade que protege o que já entra (Parte IV)."],
    ["Declaração ao Censo", "Continua obrigatória e continua importando: define o valor por aluno, o indicador de atendimento do VAAR e os programas federais pagos por aluno, como o PNAE. Só não muda o total do fundo."],
  ];
  return `<section class="page content-page">
  ${cabecalho(municipio, `Parte I · Projeção ${ano}`)}
  <div class="page-body">
    <div class="kicker">Parte I &middot; Estimativa para o próximo ciclo</div>

    <div class="grid-3">
      ${kpi(`Receita ${ex}`, brlCompact(r.receitas.totalReceitas), "base oficial do exercício")}
      <div class="kpi hero"><em>Receita projetada &middot; ${ano}</em><b>${brlCompact(receitaProjetadaDf(i, ano))}</b><span>evolução do fundo${vaar > 0 ? " e VAAR" : ""}</span></div>
      ${kpi("Ritmo do fundo", e ? `+${pct(e.taxa * 100)}` : "&mdash;", e ? `ao ano, sobre a redistribuição (${e.de}&ndash;${e.ate})` : "sem série suficiente")}
    </div>

    <div class="note mt-2">
      <p style="font-size:8.2pt;line-height:1.45"><b>Por que a projeção do Distrito Federal não tem parcela de matrícula.</b>
      O fundo do FUNDEB do Distrito Federal tem um beneficiário só: o GDF já recebe o fundo inteiro. Matrícula a mais muda
      o valor por aluno, não a receita &mdash; ao contrário de um estado, onde a rede que declara mais leva uma fatia maior
      do fundo dividido com as outras. Por isso este relatório não projeta ganho por crescimento de rede nem por lacuna de
      declaração, que nas redes municipais são as maiores parcelas.</p>
    </div>

    <div class="sec-label" style="margin-top:.18in">Receita projetada por exercício</div>
    <table class="tb mt-1">
      <tr><th>Exercício</th><th class="r">Receita ${ex}</th><th class="r">Evolução do fundo</th><th class="r">VAAR</th><th class="r">Receita projetada</th></tr>
      ${linhas}
    </table>
    <p class="micro" style="margin-top:.05in">Evolução do fundo: ${taxaDoFundoDf(i)}, sobre a redistribuição de ${e?.ate ?? ex}. Valores
    nominais. É o crescimento da arrecadação que alimenta o fundo, e acontece sem ação da rede.</p>

    <div class="sec-label" style="margin-top:.18in">O que mexe na receita do Distrito Federal</div>
    <div class="grid-2">
      ${frentes.map(([t, d]) => `<div class="card"><h3 style="font-size:9pt">${t}</h3><p style="font-size:8pt;line-height:1.42;color:#33454f">${d}</p></div>`).join("")}
    </div>
  </div>
  ${rodape(pagina)}
</section>`;
}

export function generateLevantamentoHtml(input: LevantamentoTemplateInput): string {
  const id = input.relatorio.identificacao;

  const paginas = [
    paginaCapa,
    paginaSumario,
    paginaReceita,
    paginaProjecao,
    paginaVaar,
    paginaSerie,
    paginaRede,
    paginaPonderacao,
    paginaIdeb,
    paginaFiscal,
    paginaConformidade,
    paginaProgramas,
    paginaGovernanca,
    paginaCenario,
    paginaMetodo,
    paginaDecisao,
    paginaCaderno,
  ].map((fn, indice) => fn(input, indice + 1));

  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<title>Levantamento FUNDEB &mdash; ${esc(id.municipioNome)}/${esc(id.uf)} | Global Sync</title>
<style>${CSS}</style></head><body>
${paginas.join("\n\n")}
</body></html>`;
  return ehDf(input) ? adaptarAoDistritoFederal(html) : html;
}

import { describe, expect, it } from "vitest";

import {
  LEVANTAMENTO_TOTAL_PAGINAS,
  generateLevantamentoHtml,
  type LevantamentoTemplateInput,
} from "@/core/lib/fundeb-levantamento-template";
import { getSituacaoVaar } from "@/core/lib/fundeb-vaar";
import { sobrasMunicipais } from "@/core/lib/relatorio-distrito-federal";

/**
 * A situação de 2026 como era antes de sair a lista de 2027. Os testes que
 * fixam o texto de "reprovado" usam municípios que entraram na lista de 2027;
 * sem isto, passariam a testar o caso "conquistado".
 */
const semSeguinte = (codigo: string) => ({ ...getSituacaoVaar(codigo, 2026)!, seguinte: null });
import { getGanhoApurado } from "@/core/lib/fundeb-ganho-apurado";
import { getPonderacaoMunicipal } from "@/core/lib/fundeb-ponderacao";
import { getConformidadeSiope } from "@/core/lib/siope-indicadores";
import { getEstimativaPnae } from "@/core/lib/fundeb-pnae";
import type { RelatorioFundeb } from "@/modules/levantamento-fundeb/types";

/**
 * `core/lib/fundeb-levantamento-pdf.ts` compara a contagem de páginas do PDF
 * com `LEVANTAMENTO_TOTAL_PAGINAS` e **lança** se divergirem. Uma página a
 * mais no template sem atualizar a constante — ou o contrário — derruba a
 * geração em produção, não no desenvolvimento.
 *
 * O relatório também é montado a partir de um payload cujos campos são quase
 * todos opcionais. Um município sem VAAR, sem Censo ou sem SICONFI tem de
 * gerar as mesmas páginas, com traço no lugar do número.
 */

/**
 * Fixture deliberadamente esquálido: só o que o tipo exige, tudo o mais
 * ausente. Se alguma página quebrar com dado faltando, é aqui que aparece.
 */
function relatorioMinimo(): RelatorioFundeb {
  const zerado = {
    vaafAtual: 0, vaafProjetado: 0, vaafGanho: 0,
    vaatAtual: 0, vaatProjetado: 0, vaatGanho: 0,
    vaarAtual: 0, vaarProjetado: 0, vaarGanho: 0,
    totalAtual: 0, totalProjetado: 0, totalGanho: 0, ganhoPercentual: 0,
  };

  return {
    geradoEm: "2026-07-28T12:00:00.000Z",
    identificacao: {
      municipioNome: "Município de Teste",
      uf: "SE",
      codigoIBGE: "2801207",
      exercicio: 2026,
      fonte: "teste",
    },
    receitas: {
      complementacaoVAAF: 0,
      complementacaoVAAT: 0,
      complementacaoVAAR: 0,
      totalReceitas: 0,
    },
    projecao: zerado,
    projecaoRecuperavel: zerado,
    projecaoComercial: null,
    upsideCondicionado: null,
    perfilComercial: null,
    cronogramaVAAF: [],
    sistemas: [],
    obrasPAC2: [],
    situacaoPAR: "",
    caminhoEscola: [],
    pdde: [],
    observacoesOperacionais: [],
    idebAnosIniciais: [],
    idebAnosFinais: [],
    idebEnsinoMedio: [],
    censoEscolar: null,
  } as unknown as RelatorioFundeb;
}

function paginas(html: string): number {
  return html.match(/<section class="page/g)?.length ?? 0;
}

function gerar(overrides: Partial<LevantamentoTemplateInput> = {}): string {
  return generateLevantamentoHtml({ relatorio: relatorioMinimo(), ...overrides });
}

describe("template do Levantamento FUNDEB — Distrito Federal", () => {
  const texto = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
  const doDf = () => {
    const r = relatorioMinimo();
    r.identificacao = { ...r.identificacao, municipioNome: "Brasília", uf: "DF", codigoIBGE: "5300108" };
    return gerar({ relatorio: r });
  };

  it("não fala em município, prefeitura nem rede municipal sobre Brasília", () => {
    expect(sobrasMunicipais(texto(doDf()))).toEqual([]);
    expect(paginas(doDf())).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
  });

  it("não acusa o DF de não declarar ao SIOPE: a base do sistema é municipal", () => {
    const t = texto(doDf());
    expect(t).not.toContain("A ausência de declaração é, em si, um achado");
    expect(t).toContain("a falta aqui é da base consultada");
  });

  it("o ensino médio é da rede distrital, e o gestor é o GDF", () => {
    const t = texto(doDf());
    expect(t).not.toContain("não compõe o FUNDEB");
    expect(t).toContain("Governo do Distrito Federal");
  });

  it("não promete receita por matrícula: o fundo do DF é todo do GDF", () => {
    // Até 2026-12-16 a capa do DF somava +R$ 429 mi de matrícula e declaração
    // ao Censo, num fundo que não se divide com ninguém.
    const t = texto(doDf());
    expect(t).toContain("tem um beneficiário só");
    expect(t).not.toMatch(/vira receita em \d{4}/);
    expect(t).not.toContain("e quanto isso vale");
    expect(t).not.toContain("proporcional a matrícula × fator");
    expect(t).not.toContain("Padrão Global ·");
  });

  it("município comum continua com o texto de município", () => {
    expect(texto(gerar())).toContain("rede municipal");
  });
});

describe("template do Levantamento FUNDEB", () => {
  it("respeita o contrato de páginas que o renderer confere", () => {
    expect(paginas(gerar())).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
  });

  it("mantém a contagem de páginas com o payload completo", () => {
    const html = gerar({
      payload: {
        relatorio_dirigido_base: { vaar: semSeguinte("3304557") },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(paginas(html)).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
  });

  it("nomeia a condicionalidade reprovada em vez de conjecturar", () => {
    // Antes do dataset do VAAR o relatório dizia que a ausência da parcela
    // "pode estar ligada às condições de habilitação". Agora ela é nomeada.
    const html = gerar({
      payload: {
        relatorio_dirigido_base: { vaar: semSeguinte("3304557") },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(html).not.toContain("pode estar ligada");
    expect(html).toContain("Não habilitado ao VAAR");
    // Rio de Janeiro reprovou nas condicionalidades III e IV em 2026.
    expect(html).toMatch(/reprovado em 2 condicionalidades/);
  });

  it("não diz reprovado sobre quem já está na lista do exercício seguinte", () => {
    // Governador Valadares/MG reprovou em I e III em 2026 e está habilitado
    // para 2027. O relatório dizia "R$ 11,34 mi por ano em jogo".
    const html = gerar({
      payload: { relatorio_dirigido_base: { vaar: getSituacaoVaar("3127701", 2026) } } as LevantamentoTemplateInput["payload"],
    });

    expect(html).toContain("Habilitado ao VAAR 2027");
    expect(html).toContain("Portaria FNDE nº 1.068/2026");
    expect(html).toContain("habilitado para 2027");
    expect(html).not.toContain("Agenda para recuperar a parcela");
    expect(html).not.toContain("Não habilitado ao VAAR");
  });

  it("avisa que o VAAR recebido não se repete quando a rede sai da lista", () => {
    // Jitaúna/BA recebeu em 2026 e ficou fora em 2027 por não evoluir.
    const html = gerar({
      payload: { relatorio_dirigido_base: { vaar: getSituacaoVaar("2918308", 2026) } } as LevantamentoTemplateInput["payload"],
    });

    expect(html).toContain("Fora da lista de habilitados ao VAAR 2027");
    expect(html).toContain("ficou fora da lista de");
  });

  it("diz que a rede beneficiária segue habilitada no exercício seguinte", () => {
    // São Domingos do Maranhão/MA recebeu em 2026 e está na lista de 2027.
    const html = gerar({
      payload: { relatorio_dirigido_base: { vaar: getSituacaoVaar("2110708", 2026) } } as LevantamentoTemplateInput["payload"],
    });

    expect(html).toContain("segue habilitado para 2027");
    expect(html).toContain("segue na lista de habilitados");
  });

  it("atribui ao estado a reprovação que cascateia, e não ao município", () => {
    const html = gerar({
      payload: {
        relatorio_dirigido_base: { vaar: semSeguinte("3300100") },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(html).toContain("A reprovação não é do município");
    expect(html).toContain("Nenhuma ação municipal reverte isso");
  });

  it("mostra o valor recebido para quem é beneficiário", () => {
    const html = gerar({
      payload: {
        relatorio_dirigido_base: { vaar: semSeguinte("5208707") },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(html).toContain("Habilitado ao VAAR");
    expect(html).toContain("beneficiário do rateio");
    expect(html).not.toContain("A reprovação não é do município");
  });

  it("gera as páginas novas mesmo sem os datasets", () => {
    const html = gerar();
    expect(paginas(html)).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
    expect(html).toContain("Situação no VAAR não disponível");
    expect(html).toContain("Matrícula ponderada não disponível");
    expect(html).toContain("Declaração do município ao SIOPE não localizada");
  });

  it("apura as vinculações e não confunde o que elas travam", () => {
    // O erro mais comum do material de mercado é dizer que descumprir uma
    // vinculação bloqueia o FUNDEB. Não bloqueia: o art. 21 manda repassar
    // automaticamente. O que trava é convênio, via CAUC, e a aprovação de
    // contas no tribunal.
    const html = gerar({
      payload: {
        relatorio_dirigido_base: { conformidade: getConformidadeSiope("2801207") },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(paginas(html)).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
    expect(html).toContain("Percentuais apurados pelo SIOPE");
    expect(html).toContain("Não trava o FUNDEB");
    expect(html).toContain("Trava convênio e contas");
    expect(html).not.toContain("Declaração do município ao SIOPE não localizada");
  });

  it("não formata valor em reais como percentual", () => {
    // Achado num PDF real de Serra do Ramalho/BA: a tabela de vinculações
    // exibia "Investimento por aluno da educação básica — 13.466,12%".
    // São R$ 13.466,12. O mesmo valia para a despesa com professores por aluno
    // e para o saldo do FUNDEB não utilizado (R$ 195.273,45).
    const html = gerar({
      payload: {
        relatorio_dirigido_base: { conformidade: getConformidadeSiope("2930154") },
      } as LevantamentoTemplateInput["payload"],
    });

    // Nenhum percentual de quatro dígitos ou mais deve sobrar na página.
    expect(html).not.toMatch(/\d{1,3}\.\d{3},\d{2}%/);
    expect(html).toContain("Investimento por aluno da educação básica");
  });

  it("liga o Censo aos três fluxos que ele define", () => {
    // A tese da página: o Censo não define só o FUNDEB. Alimentação escolar e
    // salário-educação usam as mesmas matrículas, então um erro cadastral
    // custa três vezes — e a janela de correção é de 30 dias, uma vez por ano.
    const html = gerar({
      payload: {
        relatorio_dirigido_base: { pnae: getEstimativaPnae("2801207") },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(paginas(html)).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
    expect(html).toContain("PNAE estimado");
    expect(html).toContain("salário-educação");
    expect(html).toContain("Confirmação de matrículas duplicadas");
    // A estimativa não pode ser apresentada como o valor empenhado. O texto
    // quebra linha no meio da frase, então a asserção é sobre o trecho final.
    expect(html).toContain("valor empenhado");
    expect(html).toContain("Estimativa sobre as matrículas");
  });

  it("não afirma que pendência administrativa bloqueia o FUNDEB", () => {
    // É o erro mais caro do material de mercado: destrói a credibilidade do
    // resto do diagnóstico diante de quem conhece a lei. O art. 21 manda
    // repassar automaticamente e a LRF exclui educação do conceito de
    // transferência voluntária.
    const html = gerar();

    expect(html).toContain("O FUNDEB não é bloqueado por pendência administrativa");
    expect(html).toContain("CAUC não alcança o FUNDEB");
    expect(html).toContain("transferências constitucionais");
  });

  it("registra a vedação de consultoria no CACS", () => {
    // Art. 34, §5º, II: veda no conselho funcionário de empresa de assessoria
    // que preste serviços de controle dos recursos do Fundo. É restrição que
    // afeta o desenho do nosso próprio contrato.
    const html = gerar();
    expect(html).toContain("empresa de assessoria ou consultoria");
  });

  it("avisa quem está prestes a sair da faixa do VAAT", () => {
    // A complementação é equalização por insuficiência: encostar no VAAT-MIN
    // zera o repasse. Como o art. 15, II calcula sobre o penúltimo exercício,
    // isso é visível dois anos antes — e é esse aviso que justifica o bloco.
    const proximo = gerar({
      payload: {
        relatorio_dirigido_base: {
          vaat: {
            exercicio: 2026,
            proprio: 9_700,
            minimo: 10_194.38,
            complementacao: 2_000_000,
            distanciaPercentual: 4.85,
            exercicioBaseReceita: 2024,
            habilitacao: "Habilitado",
          },
        },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(proximo).toContain("está a <b>4,9%</b> do mínimo");
    expect(proximo).toContain("arrecadação de <b>2024</b>");

    // Longe do mínimo, o aviso de proximidade não aparece — só a explicação.
    const folgado = gerar({
      payload: {
        relatorio_dirigido_base: {
          vaat: {
            exercicio: 2026,
            proprio: 4_000,
            minimo: 10_194.38,
            complementacao: 9_000_000,
            distanciaPercentual: 60.76,
            exercicioBaseReceita: 2024,
            habilitacao: "Habilitado",
          },
        },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(folgado).not.toContain("do mínimo: uma alta de arrecadação");
    expect(folgado).toContain("penúltimo exercício");
  });

  it("não chama de evidenciado um número que é premissa", () => {
    // O KPI "Já evidenciado" exibia `projecaoRecuperavel`, que é
    // `VAAF × 1,40 + VAAT × 1,30 + VAAR × 1,25` — multiplicadores fixos iguais
    // para todo município. "Evidenciado" significa comprovado, e era a única
    // afirmação do relatório que um gestor bem assessorado derrubava com uma
    // pergunta: "me mostra em qual base isso está evidenciado?".
    const html = gerar({
      payload: {
        relatorio_dirigido_base: { ganho: getGanhoApurado("2930154", "BA", 37_000_000) },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(html).not.toContain("Já evidenciado");
    expect(html).not.toContain("evidenciada");
    expect(html).not.toContain("sinalizado nas bases oficiais atuais");

    expect(html).toContain("Ganho apurado");
    expect(html).toContain("mediana nacional");
  });

  /**
   * O ganho da capa já foi `receita × multiplicador` do perfil comercial. Hoje
   * é a soma de parcelas, e a Parte I abre a conta de cada uma — com a natureza
   * dita uma vez só, em vez de uma ressalva por número.
   */
  it("abre o potencial em parcelas, cada uma com a conta e a página", () => {
    const r = relatorioMinimo();
    Object.assign(r.projecao, {
      vaarProjetado: 17_755_530, vaarGanho: 17_755_530,
      totalAtual: 200_722_290.59, totalProjetado: 221_656_660.59, totalGanho: 20_934_370, ganhoPercentual: 10.43,
      natureza: "composta",
      parcelas: [
        { chave: "vaar", titulo: "VAAR a recuperar — condicionalidades II e III", valor: 17_755_530, regra: "R$ 711,84 por matrícula × 24.943 matrículas da rede", pagina: 5, natureza: "referencia" },
        { chave: "matriculas", titulo: "Cenário de matrículas — EJA, tempo integral e educação especial", valor: 3_178_840, regra: "1.094 matrículas a mais em um ano", pagina: 14, natureza: "cenario" },
      ],
    });
    const html = generateLevantamentoHtml({ relatorio: r });

    expect(html).toContain("De onde vem o potencial");
    expect(html).toContain("VAAR a recuperar — condicionalidades II e III");
    expect(html).toContain("R$ 711,84 por matrícula × 24.943 matrículas da rede");
    expect(html).toContain("+17.755.530,00");
    expect(html).toContain("+20.934.370,00");
    // A coluna "Página" leva ao lugar onde cada parcela se abre.
    expect(html).toContain('<td class="r">14</td>');
    // A frase da capa diz de que o número é feito.
    expect(html).toContain("Soma de VAAR a recuperar e cenário de matrículas de um ano.");
    expect(html).not.toContain("Cenário otimizado");
    expect(html).not.toContain("benchmark comercial");

    expect(html).toContain("não têm a mesma natureza");
    expect(html).toContain("não é valor perdido comprovado");
    expect(html.match(/não têm a mesma natureza/g)).toHaveLength(1);
  });

  it("omite o ganho em vez de estimá-lo quando falta o dataset", () => {
    const html = gerar();
    expect(paginas(html)).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
    expect(html).toContain("prefere omitir o número a estimá-lo");
  });

  it("não repete o percentual de ICMS que é tese local", () => {
    // Os 28% são tese jurídico-tributária restrita a Goiás; o próprio
    // `fundeb-directed-report.ts` a marca com confiança 5 e "não deve ser
    // fechado automaticamente". O template a imprimia como "percentual mínimo"
    // para qualquer município do país. O mínimo de MDE é 25% (CF art. 212).
    const html = gerar();
    expect(html).not.toContain("28%");
    expect(html).toContain("CF art. 212");
  });

  it("não atribui a nenhuma etapa a maior ponderação do fundo", () => {
    // Educação especial urbano pondera 1,40 e tempo integral do fundamental
    // 1,50 — o teto é 2,17 (creche integral indígena ou quilombola). Duas
    // páginas afirmavam que cada uma delas era a maior da tabela.
    const html = gerar();
    expect(html).not.toContain("maior ponderação no fundo");
    expect(html).not.toContain("maior valor por aluno na tabela oficial");
    // EJA urbano pondera 1,00: vendê-la como alavanca de receita é enganoso.
    expect(html).not.toContain("modalidade com expansão possível");
  });

  it("mostra o denominador ponderado ao lado da matrícula bruta", () => {
    // A receita do fundo é proporcional a Σ(matrícula × fator), e os fatores
    // vão de 1,00 a 2,17. Sem esta página o relatório apresenta uma receita
    // cuja formação não explica.
    const ponderacao = getPonderacaoMunicipal("2801207")!;
    const html = gerar({
      payload: {
        relatorio_dirigido_base: { ponderacao },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(paginas(html)).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
    expect(html).toContain("Matrículas-equivalentes");
    expect(html).toContain("Fator médio da rede");
    expect(html).not.toContain("Matrícula ponderada não disponível");
  });
});

/**
 * As duas folhas comerciais que fecham o relatório. Antes dele, o documento era
 * diagnóstico do começo ao fim: a única menção à consultoria era o quarto item
 * de uma lista, e a última coisa que o gestor lia era o mapa de fontes.
 */
describe("as páginas comerciais do Levantamento", () => {
  it("descreve as quatro frentes com a janela legal de cada uma", () => {
    const html = gerar();

    expect(html).toContain("Quatro frentes, quatro janelas");
    expect(html).toContain("Conferência cadastral do Censo");
    expect(html).toContain("31/08");
    expect(html).toContain("Condicionalidades do VAAR");
    expect(html).toContain("SIOPE bimestral");
  });

  /**
   * REGRA DURA: a Global Company é empresa nova e **não executou contrato**.
   * Nenhuma revisão pode introduzir caso, histórico ou resultado de cliente
   * enquanto isso não mudar — prometer entrega que não se tem é o mesmo
   * defeito do antigo KPI "já evidenciado", só que com consequência
   * contratual.
   */
  it("não alega histórico, caso ou resultado de cliente", () => {
    const html = gerar();

    for (const proibido of [
      "já recuperamos",
      "nossos clientes",
      "case de sucesso",
      "municípios atendidos",
      "recuperou R$",
    ]) {
      expect(html.toLowerCase()).not.toContain(proibido.toLowerCase());
    }
  });

  it("fecha pedindo decisão, com o prazo que o calendário impõe", () => {
    const html = gerar();

    expect(html).toContain("O que acontece se nada for feito");
    expect(html).toContain("O custo de não decidir");
    // O fixture é emitido em 28/07/2026, com a janela de retificação aberta.
    expect(html).toContain("até 23/10/2026");
    expect(html).toContain("O próximo passo");
  });

  /**
   * "30 dias da publicação" estava certo como regra e errado como informação:
   * emitido em novembro, o documento dizia "até quando ainda dá" sobre uma
   * janela fechada em outubro.
   */
  it("não promete uma janela de retificação que já fechou", () => {
    const r = relatorioMinimo();
    r.geradoEm = "11/11/2026, 13:41";
    const html = generateLevantamentoHtml({ relatorio: r });

    expect(html).toContain("encerrada em 23/10/2026");
    expect(html).toContain("já fechou");
    expect(html).not.toContain("até 23/10/2026");
    expect(html).not.toContain("30 dias da publicação");
  });

  it("volta à regra geral quando o calendário do exercício não é conhecido", () => {
    const r = relatorioMinimo();
    r.identificacao.exercicio = 2027;
    const html = generateLevantamentoHtml({ relatorio: r });

    expect(html).toContain("30 dias da publicação");
  });

  it("não fecha condição comercial que não é deste documento", () => {
    expect(gerar()).toContain("objeto de proposta específica");
  });
});

describe("guarda de plausibilidade do RGF", () => {
  const comPessoal = (percentual: number) =>
    gerar({
      payload: {
        fiscal: {
          siconfi: {
            rcl_ajustada: 18_156_984.31,
            despesa_pessoal_total: 46_095_572.33,
            percentual_despesa_pessoal: percentual,
          },
          situacao_lrf: "Acima do limite máximo",
        },
      } as LevantamentoTemplateInput["payload"],
    });

  /**
   * Ibateguara/AL 2026 devolveu RCL ajustada de R$ 18,1 mi contra despesa de
   * pessoal de R$ 46,1 mi — 253,87%. Não existe município a 253% da RCL em
   * pessoal; existe entrega parcial. Afirmar "acima do limite máximo" com esse
   * número é pior que omitir: o secretário de finanças reconhece o absurdo na
   * hora e o relatório inteiro perde a autoridade.
   */
  it("não acusa o ente quando a entrega do RGF é impossível", () => {
    const html = comPessoal(253.87);

    expect(html).toContain("entrega do RGF inconsistente");
    expect(html).not.toContain("Status LRF: Acima do limite máximo");
    // E o número não vira custo de não decidir na folha de fechamento.
    expect(html).not.toContain("da RCL, acima do limite");
  });

  it("mantém a leitura normal quando a razão é plausível", () => {
    const html = comPessoal(55.75);

    expect(html).toContain("Status LRF: Acima do limite máximo");
    expect(html).not.toContain("entrega do RGF inconsistente");
  });
});

describe("o destaque de ganho na capa", () => {
  it("põe o potencial de incremento como bloco dominante, no teal da marca", () => {
    const r = relatorioMinimo();
    r.projecao.totalGanho = 96_387_711.91;
    r.projecao.ganhoPercentual = 75;
    const html = generateLevantamentoHtml({ relatorio: r });

    expect(html).toContain("Potencial de incremento");
    expect(html).toContain("cover-hero");
    // `brlCompact` usa espaço inquebrável — casar com espaço comum passaria
    // batido e o teste nunca veria o número mudar.
    expect(html).toContain(`+R$\u00a096,39\u00a0mi`);
  });

  /**
   * O fixture mínimo tem projeção zerada, e era exatamente o caso que fazia a
   * capa abrir com "+R$ 0,00 mi" como cereja — pior que não ter cereja. Sem
   * ganho apurado, a âncora passa a ser a receita do exercício e o texto diz
   * por que o outro número não está ali.
   */
  it("não abre com zero quando a projeção não foi apurada", () => {
    const html = gerar();

    expect(html).not.toContain(`+R$\u00a00,00`);
    expect(html).toContain("A projeção do próximo ciclo não foi apurada");
  });
});

/**
 * A camada da coleta — execução do RREO, indicadores do VAAR e triagem de
 * escolas. Já esteve no PDF como quatro páginas de tabela no lugar do sumário,
 * da receita, da projeção e do VAAR, mais três de URL e SHA-256 no fim. Hoje
 * ela preenche a folha que sobrava nas páginas que já existiam.
 */
describe("a camada da coleta dentro das 17 páginas", () => {
  function inteligencia(): NonNullable<LevantamentoTemplateInput["inteligencia"]> {
    const sinal = (indicador: string, valor: number, referencia: number) => ({ indicador, valor, referencia, ano: 2024, acao: "" });
    const escola = (codigo: string, nome: string, matriculas: number, distorcao: number) => {
      const medidas = [sinal("Abandono no fundamental (%)", 0.4, 0), sinal("Distorção idade-série (%)", distorcao, 6.6)];
      return { codigo, nome, matriculas, bases: { territorio: true, resultados: true, indicadores: true }, sinais: medidas, medidas, verificacaoCadastro: false };
    };
    return {
      versao: 1,
      financeiro: {
        atual: {
          ano: 2026, bimestre: 4, entregueEm: "2026-09-28T08:27:12Z", estado: "parcial",
          receitaFundeb: 57_700_837.74, previsaoMunicipal: 86_356_450,
          despesas: { empenhadas: null, liquidadas: null, pagas: null },
          indicadores: [
            { nome: "MDE", valor: 24.9, unidade: "%", origem: "RREO-Anexo 14", conta: "MinimoAnualDasReceitasDeImpostosNaManutencaoEDesenvolvimentoDoEnsino", coluna: "% Aplicado Até o Bimestre" },
            { nome: "70%", valor: 57.03, unidade: "%", origem: "RREO-Anexo 14", conta: "MinimoAnualDoFUNDEBNaRemuneracaoDoMagisterio", coluna: "% Aplicado Até o Bimestre" },
          ],
          fontes: [{ url: "https://apidatalake.tesouro.gov.br/x", coletadoEm: "2026-11-11T16:00:00Z", sha256: "95288e0bb6ccc0db2e6ac90e30cc8d0b2e102f6522a56f1817d19ff731bcd7ce" }],
          avisos: [],
          transferenciasMensais: [{ mes: 1, valor: 11_186_369.83 }, { mes: 2, valor: 6_493_362.32 }],
        },
        anterior: null,
        variacaoMesmoBimestre: 3.48, estimativaAnualFnde: 88_107_810.51, proporcaoDaEstimativa: 65.49,
        saldoDisponivel: null, nota: "",
      },
      vaar: {
        exercicio: 2026, pagina: "https://www.gov.br/inep",
        componentes: [{
          tipo: "condicionalidadeIII", estado: "disponivel", fonte: null, motivo: null, aviso: null,
          campos: { Prop_adeq_PPI_2019: 0.206296, Prop_adeq_PPI_2023: 0.146035, Prop_adeq_baixo_2019: 0.17551, Prop_adeq_baixo_2023: 0.091463 },
        }],
      },
      escolas: [
        escola("29000001", "ESCOLA PEQUENA E DISTANTE", 45, 19.5),
        escola("29000002", "ESCOLA GRANDE E DISTANTE", 600, 18.2),
      ],
      anosEscolas: {}, criteriosEscolas: "",
      matriculas: [], sinaisMatricula: [],
      variacaoReceita: [
        { componente: "Redistribuição do fundo", anoBase: 2025, anoAtual: 2026, antes: 44_683_875.97, depois: 44_660_900.82, diferenca: -22_975.15 },
        { componente: "Complementação VAAF", anoBase: 2025, anoAtual: 2026, antes: 14_609_901.92, depois: 17_405_251.39, diferenca: 2_795_349.47 },
        { componente: "Complementação VAAT", anoBase: 2025, anoAtual: 2026, antes: 23_610_514.02, depois: 20_000_000, diferenca: -3_610_514.02 },
      ],
      monitoramento: { consultadoEm: "2026-11-11T16:00:00Z", anteriorEm: null, mudancas: [], observacoes: [], fontes: [], nota: "" },
    };
  }

  it("não abre página nova nem devolve o anexo de hashes", () => {
    const html = gerar({ inteligencia: inteligencia() });

    expect(paginas(html)).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
    expect(html).not.toContain("SHA-256");
    expect(html).not.toContain("95288e0bb6ccc0db");
    expect(html).not.toContain("apidatalake.tesouro.gov.br");
    // As páginas que a camada tinha substituído continuam no documento.
    expect(html).toContain("Sumário executivo");
    expect(html).toContain("Estimativa para o próximo ciclo");
    expect(html).toContain("As parcelas do FUNDEB que se perdem inteiras");
  });

  it("mostra a execução do exercício contra o mesmo bimestre do ano anterior", () => {
    const html = gerar({ inteligencia: inteligencia() });

    expect(html).toContain("o que já entrou até o 4º bimestre");
    expect(html).toContain(`R$\u00a057,70\u00a0mi`);
    expect(html).toContain("65,5% da estimativa do ano já entrou");
    expect(html).toContain("+3,5%");
  });

  it("separa vinculação abaixo do mínimo no meio do ano de descumprimento", () => {
    const html = gerar({ inteligencia: inteligencia() });

    expect(html).toContain("2 vinculações ainda abaixo do mínimo anual no 4º bimestre de 2026");
    expect(html).toContain("57,03%");
    expect(html).toContain("não é descumprimento");
  });

  it("não faz conta sobre percentual impossível declarado no RREO", () => {
    // Senhor do Bonfim/BA, RREO do 5º bimestre de 2026: −19,02% em MDE.
    const intel = inteligencia();
    intel.financeiro.atual.indicadores[0] = { ...intel.financeiro.atual.indicadores[0], valor: -19.02 };
    intel.financeiro.atual.indicadores[1] = { ...intel.financeiro.atual.indicadores[1], valor: 72.5 };
    const html = gerar({ inteligencia: intel });

    expect(html).toContain("Percentual impossível no RREO");
    expect(html).toContain("−19,02%");
    expect(html).not.toMatch(/faltam 44/);
    expect(html).not.toContain("ainda abaixo do mínimo anual");
  });

  it("omite as vinculações do VAAT para quem não recebe VAAT", () => {
    const intel = inteligencia();
    intel.financeiro.atual.indicadores.push({ nome: "capital", valor: 0, unidade: "%", origem: "RREO-Anexo 14", conta: "ComplementacaoDaUniaoAoFUNDEBEmDespesasDeCapital", coluna: "% Aplicado Até o Bimestre" });

    expect(gerar({ inteligencia: intel })).not.toContain("Complementação VAAT em despesas de capital");
  });

  it("diz de quanto para quanto caiu o aprendizado que reprova na condicionalidade III", () => {
    const html = gerar({
      inteligencia: inteligencia(),
      payload: { relatorio_dirigido_base: { vaar: semSeguinte("2930154") } } as LevantamentoTemplateInput["payload"],
    });

    expect(html).toContain("de <b>20,6%</b> para <b>14,6%</b>");
    expect(html).toContain("de <b>17,6%</b> para <b>9,1%</b>");
  });

  it("só chama de queda a parcela que perdeu mais de 1%", () => {
    // O bloco mora na página da série, que só existe com série histórica.
    const html = gerar({
      inteligencia: inteligencia(),
      payload: {
        fiscal: {
          historico_repasses: [
            { ano: 2025, receita_total_prevista: 82_904_291.91 },
            { ano: 2026, receita_total_prevista: 82_066_152.21 },
          ],
        },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(html).toContain("qual parcela mudou");
    expect(html).toContain("<b>Complementação VAAT</b> caiu");
    expect(html).not.toContain("<b>Redistribuição do fundo</b> caiu");
  });

  it("põe na frente a escola distante da mediana com mais alunos dentro", () => {
    const html = gerar({ inteligencia: inteligencia() });

    expect(html.indexOf("ESCOLA GRANDE E DISTANTE")).toBeGreaterThan(-1);
    expect(html.indexOf("ESCOLA GRANDE E DISTANTE")).toBeLessThan(html.indexOf("ESCOLA PEQUENA E DISTANTE"));
  });

  it("recorre ao SIOPE quando o Anexo 14 do RREO vem sem as linhas da educação", () => {
    const intel = inteligencia();
    intel.financeiro.atual.indicadores = [
      { nome: "MDE", valor: 30.05, unidade: "%", origem: "SIOPE - indicadores do período", conta: "1.1", coluna: "VAL_INDI" },
      { nome: "70%", valor: 91.33, unidade: "%", origem: "SIOPE - indicadores do período", conta: "1.2", coluna: "VAL_INDI" },
    ];
    const html = gerar({ inteligencia: intel });

    expect(html).toContain("As 2 vinculações já estão no mínimo anual ou acima");
    expect(html).toContain("91,33%");
    expect(html).toContain("o Anexo 14 do RREO deste ente veio sem as linhas da educação");
    expect(html).not.toContain(">RREO</th>");
  });

  it("mostra a divergência entre o que o ente declarou ao Tesouro e ao FNDE", () => {
    const intel = inteligencia();
    intel.financeiro.atual.indicadores.push(
      { nome: "70%", valor: 67.42, unidade: "%", origem: "SIOPE - indicadores do período", conta: "1.2", coluna: "VAL_INDI" },
    );
    const html = gerar({ inteligencia: intel });

    expect(html).toContain("As duas declarações não batem");
    expect(html).toContain("57,03% ao Tesouro, 67,42% ao FNDE");
    // A sigla no início do nome não vira "fUNDEB" ao entrar no meio da frase.
    expect(html).toContain("em FUNDEB em remuneração dos profissionais (57,03%");
  });

  it("sai igual a antes quando a coleta não traz a camada", () => {
    const html = gerar();

    expect(html).not.toContain("o que já entrou até o");
    expect(html).not.toContain("Por onde começar");
    expect(html).not.toContain("qual parcela mudou");
  });
});

describe("números que precisam fechar", () => {
  it("fecha a tabela da projeção com a linha da redistribuição", () => {
    const r = relatorioMinimo();
    // Senador Canedo/GO: sem complementação nenhuma, benchmark de 1,68×.
    Object.assign(r.projecao, {
      vaarProjetado: 2_656_536.89, vaarGanho: 2_656_536.89,
      totalAtual: 200_722_290.59, totalProjetado: 337_213_448.19, totalGanho: 136_491_157.6, ganhoPercentual: 68,
    });
    const html = generateLevantamentoHtml({ relatorio: r });

    // 337.213.448,19 − 2.656.536,89: sem esta linha as parcelas somavam R$ 2,7 mi
    // e o total dizia R$ 136 mi.
    expect(html).toContain("Redistribuição do fundo estadual</td><td class=\"r\">200.722.290,59</td><td class=\"r\">334.556.911,30</td><td class=\"r\">+133.834.620,71</td>");
  });

  it("diz quanto falta para entrar na faixa do VAAT a quem está fora dela", () => {
    const html = gerar({
      payload: {
        relatorio_dirigido_base: {
          vaat: {
            exercicio: 2026, proprio: 10_511.38, minimo: 10_192.38, complementacao: 0,
            distanciaPercentual: 0, folgaPercentual: 3.13, exercicioBaseReceita: 2024,
            habilitacao: "Habilitado para o cálculo do VAAT", pendencia: null,
          },
        },
      } as LevantamentoTemplateInput["payload"],
    });

    expect(html).toContain("R$ 10.192,38");
    expect(html).toContain("Acima do mínimo");
    expect(html).toContain("fora da faixa por 3,1%");
  });
});

/**
 * O sumário dizia quanto o município recebe e como o documento se organiza.
 * Quem só lê a segunda página saía sem saber o que há de específico ali.
 */
describe("os achados do município no sumário", () => {
  const payload = {
    relatorio_dirigido_base: {
      vaar: semSeguinte("5220454"),
      vaat: {
        exercicio: 2026, proprio: 10_511.38, minimo: 10_192.38, complementacao: 0,
        distanciaPercentual: 0, folgaPercentual: 3.13, exercicioBaseReceita: 2024,
        habilitacao: "Habilitado para o cálculo do VAAT", pendencia: null,
      },
    },
    fiscal: { siconfi: { percentual_despesa_pessoal: 50.27, limite_maximo_pessoal: 54 } },
  } as LevantamentoTemplateInput["payload"];

  it("lista o que é específico do município, com a página de cada achado", () => {
    const html = gerar({ payload });

    expect(html).toContain("O que este levantamento encontrou em Município de Teste");
    expect(html).toContain("de VAAR em 2026");
    expect(html).toContain("Reprovado nas condicionalidades II e III");
    expect(html).toContain("acima do limite de alerta de 48,6%");
    expect(html).toContain("fora da faixa por pouco");
    expect(html).toContain("pág. 5");
    expect(html).toContain("pág. 10");
  });

  it("põe a parcela perdida antes da oportunidade", () => {
    const html = gerar({ payload });

    expect(html.indexOf("de VAAR em 2026")).toBeLessThan(html.indexOf("fora da faixa por pouco"));
  });

  it("não acusa despesa de pessoal abaixo do limite de alerta", () => {
    const tranquilo = structuredClone(payload)!;
    tranquilo.fiscal!.siconfi!.percentual_despesa_pessoal = 44;

    expect(gerar({ payload: tranquilo })).not.toContain("da receita corrente líquida em pessoal");
  });

  it("some quando não há pelo menos dois achados", () => {
    expect(gerar()).not.toContain("O que este levantamento encontrou");
  });

  it("continua em 17 páginas", () => {
    expect(paginas(gerar({ payload }))).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
  });
});

/**
 * A Parte V já teve metas tiradas do tamanho da rede pública e, depois,
 * percentuais escolhidos à mesa. Hoje mostra o que as redes do país fizeram —
 * em três horizontes — e diz por qual mecanismo a matrícula vira receita.
 */
describe("o cenário de matrículas em três horizontes", () => {
  const payload = {
    relatorio_dirigido_base: {
      cenarioEstruturacao: {
        anoAlvo: 2027,
        baseAtual: { eja: 625, integral: 3_807, educacaoEspecial: 1_294 },
        metas: { eja: 680, integral: 5_055, educacaoEspecial: 1_630 },
        metasAceleradas: { eja: 820, integral: 6_550, educacaoEspecial: 1_735 },
        metasTresAnos: { eja: 810, integral: 7_550, educacaoEspecial: 2_590 },
        ganhosMatriculas: { eja: 55, integral: 1_248, educacaoEspecial: 336, total: 1_639 },
        ganhosAcelerados: { eja: 195, integral: 2_743, educacaoEspecial: 441, total: 3_379 },
        ganhosTresAnos: { eja: 185, integral: 3_743, educacaoEspecial: 1_296, total: 5_224 },
        criterios: {
          eja: "+9% no ano: o que uma em cada quatro redes com EJA deste porte (de 200 a 1.000 matrículas) fez de um Censo para o outro",
          integral: "+5% da rede no ano: o que uma em cada quatro redes municipais ganhou em jornada integral",
          educacaoEspecial: "+26% no ano: o que uma em cada quatro redes com educação especial deste porte fez",
        },
        impactoFinanceiroIndicativo: {
          minimo: 4_391_000, maximo: 9_365_000, padrao: 4_391_000, acelerado: 9_365_000, tresAnos: 14_035_000,
          porEquivalente: 6_377.3, via: "fundo",
          mecanismo: "cada matrícula-equivalente a mais vale R$ 6.377,30 no fundo de GO",
          basePorMatricula: 8_047.24,
        },
      },
    },
  } as LevantamentoTemplateInput["payload"];

  it("mostra padrão, acelerado e três anos, com o salto de cada meta", () => {
    const html = gerar({ payload });

    expect(html).toContain("ritmo padrão");
    expect(html).toContain("acelerado");
    expect(html).toContain("três anos");
    expect(html).toContain("+9%");
    expect(html).toContain(`+R$\u00a04,39\u00a0mi`);
    expect(html).toContain(`+R$\u00a09,37\u00a0mi`);
    expect(html).toContain(`+R$\u00a014,04\u00a0mi`);
    expect(html).toContain("+1.639");
    expect(html).toContain("+5.224");
  });

  it("diz por qual mecanismo a matrícula vira receita", () => {
    const html = gerar({ payload });

    expect(html).toContain("cada matrícula-equivalente a mais vale R$ 6.377,30 no fundo de GO");
    expect(html).toContain("a conta erra para baixo");
    // E o que sustenta a meta diante de quem fiscaliza.
    expect(html).toContain("diário, frequência e ato de criação");
  });

  it("lê relatório arquivado antes da calibração, que só traz mínimo e máximo", () => {
    const antigo = structuredClone(payload)!;
    const impacto = antigo.relatorio_dirigido_base!.cenarioEstruturacao!.impactoFinanceiroIndicativo!;
    delete impacto.padrao;
    delete impacto.acelerado;
    delete impacto.tresAnos;
    delete impacto.mecanismo;

    const html = gerar({ payload: antigo });
    expect(html).toContain(`+R$\u00a04,39\u00a0mi`);
    expect(paginas(html)).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
  });
});

describe("o cenário otimista ao lado do potencial", () => {
  function relatorioComOtimista() {
    const r = relatorioMinimo();
    const vaar = { chave: "vaar", titulo: "VAAR a recuperar — condicionalidades II e III", valor: 17_755_425.12, regra: "R$ 711,84 por matrícula × 24.943 matrículas da rede", pagina: 5, natureza: "referencia" } as const;
    const mat = (valor: number, titulo = "Cenário de matrículas — EJA, tempo integral e educação especial") =>
      ({ chave: "matriculas", titulo, valor, regra: "matrículas a mais", pagina: 14, natureza: "cenario" }) as const;
    Object.assign(r.projecao, {
      vaarProjetado: 17_755_425.12, vaarGanho: 17_755_425.12,
      totalAtual: 200_722_290.59, totalProjetado: 222_869_117.6, totalGanho: 22_146_827.01, ganhoPercentual: 11.03,
      natureza: "composta",
      parcelas: [vaar, mat(4_391_401.89)],
      otimista: {
        umAno: { total: 27_248_659.01, percentual: 13.58, parcelas: [vaar, mat(9_493_233.89)] },
        tresAnos: { total: 55_383_337.51, percentual: 27.59, parcelas: [vaar, mat(37_627_912.39)] },
        entraNoVaat: true,
      },
    });
    return r;
  }

  it("mostra potencial e otimista parcela por parcela, com o total de cada coluna", () => {
    const html = generateLevantamentoHtml({ relatorio: relatorioComOtimista() });

    expect(html).toContain("até onde este município pode ir");
    expect(html).toContain("+4.391.401,89");
    expect(html).toContain("+9.493.233,89");
    expect(html).toContain("+37.627.912,39");
    expect(html).toContain("+55.383.337,51");
    expect(html).toContain("O otimista não é um multiplicador");
    expect(html).toContain("cruza o VAAT-MIN e passa a receber complementação");
  });

  it("leva o teto do município à capa e ao sumário", () => {
    const html = generateLevantamentoHtml({ relatorio: relatorioComOtimista() });

    expect(html).toContain("Cenário otimista até 2029");
    expect(html).toContain("Otimista até 2029");
    expect(html.match(/\+R\$\u00a055,38\u00a0mi/g)?.length).toBeGreaterThanOrEqual(3);
  });

  /**
   * Com o Padrão Global calculado, a capa e o sumário lideram pela **receita
   * projetada do próximo ciclo**: a de hoje, mais a evolução do fundo, mais o
   * trabalho. A prefeitura contrata por um ano e, no ano seguinte, compara a
   * receita inteira — não a fatia do trabalho. A composição fica na Parte I.
   */
  it("lidera pela receita projetada do próximo ciclo, com a evolução do fundo aberta na Parte I", () => {
    const r = relatorioComOtimista();
    Object.assign(r.projecao.otimista!, { base: "global", exercicioPrimeiro: 2028, exercicioTerceiro: 2030 });
    r.receitas.totalReceitas = 200_722_290.59;
    // Redistribuição de Senador Canedo, FNDE: +8,8% ao ano de 2023 a 2026.
    const historico_repasses = [
      [2023, 155_972_931], [2024, 167_112_993], [2025, 195_771_701], [2026, 200_722_291],
    ].map(([ano, v]) => ({ ano, receita_total_prevista: v, contribuicao_estados_municipios: v }));
    const html = generateLevantamentoHtml({ relatorio: r, payload: { fiscal: { historico_repasses } } as never });

    expect(html).toContain("Receita FUNDEB projetada &middot; 2028");
    // Capa e sumário falam só do ano do contrato (decisão de 2026-11-30).
    expect(html.slice(0, html.indexOf("Parte I"))).not.toContain("2030");
    expect(html).toContain("A mais em 2028");
    expect(html).toContain("Receita projetada 2028");
    expect(html).toContain("Conservador");
    // 200,72 + evolução de dois anos (~36,9) + 27,25 do primeiro ciclo.
    const capa = html.slice(0, html.indexOf("Sumário executivo"));
    expect(capa).toMatch(/R\$\u00a0264,\d\d\u00a0mi/);
    expect(capa).not.toContain(`+R$\u00a022,15\u00a0mi`);
    // A Parte I abre a conta: a evolução do fundo é linha própria, com a taxa.
    expect(html).toContain("Evolução do fundo");
    expect(html).toContain("+8,8% ao ano, média de 2023 a 2026");
  });

  it("sem série de receita, a projeção é a receita de hoje mais o trabalho", () => {
    const r = relatorioComOtimista();
    Object.assign(r.projecao.otimista!, { base: "global", exercicioPrimeiro: 2028, exercicioTerceiro: 2030 });
    r.receitas.totalReceitas = 200_722_290.59;
    const html = generateLevantamentoHtml({ relatorio: r });

    expect(html.slice(0, html.indexOf("Sumário executivo"))).toContain(`R$\u00a0227,97\u00a0mi`);
    expect(html).not.toContain("Evolução do fundo");
  });

  it("não mostra o quadro dos municípios atendidos", () => {
    const r = relatorioComOtimista();
    Object.assign(r.projecao.otimista!, { base: "global" });

    expect(generateLevantamentoHtml({ relatorio: r })).not.toContain("De onde vem o Padrão Global");
  });

  it("não imprime mais a rampa mensal de percentuais fixos", () => {
    const r = relatorioComOtimista();
    r.cronogramaVAAF = [{ mes: "Janeiro", valorProjetado: 1_306_662.79, percentual: 5.9 }];

    expect(generateLevantamentoHtml({ relatorio: r })).not.toContain("Cronograma mensal projetado");
  });

  it("continua lendo relatório composto sem o bloco otimista", () => {
    const r = relatorioComOtimista();
    r.projecao.otimista = null;
    const html = generateLevantamentoHtml({ relatorio: r });

    expect(html).toContain("De onde vem o potencial");
    expect(html).not.toContain("até onde este município pode ir");
    expect(paginas(html)).toBe(LEVANTAMENTO_TOTAL_PAGINAS);
  });
});

describe("datas impressas", () => {
  it("lê a data da coleta no formato brasileiro, sem trocar dia e mês", () => {
    const r = relatorioMinimo();
    r.geradoEm = "12/11/2026, 14:30";
    const html = generateLevantamentoHtml({ relatorio: r });

    expect(html).toContain("Emitido em 12/11/2026");
    expect(html).not.toContain("Emitido em 11/12/2026");
  });
});

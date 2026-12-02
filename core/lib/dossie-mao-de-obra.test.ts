import { describe, expect, it } from "vitest";

import { SALARIO_MINIMO } from "@/core/domain/salario-minimo";

import { FATOR_CUSTO_POSTO, gastoForaDoQuadro, modelarDossieMaoDeObra, type InsumosDossieMaoDeObra } from "./dossie-mao-de-obra";
import type { FolhaFiscal, FolhaRgf } from "./folha-fiscal";
import type { AchadoFolha, ResultadoPncpFolha, TipoOrgao } from "./pncp-folha";
import type { CategoriaMaoDeObra } from "./pncp-mao-de-obra";

const HOJE = new Date("2026-12-01T12:00:00Z");

function rgf(exercicio: number, periodo: number, bruta: number, dtpPct: number, rcl: number, terceirizacao: number | null = null): FolhaRgf {
  return {
    exercicio, periodo, periodicidade: "Q", simplificado: false, instituicao: "Prefeitura", rotuloPeriodo: `${periodo}º quadrimestre de ${exercicio}`,
    despesaBruta: bruta, pessoalAtivo: bruta * 0.9, inativosPensionistas: null, vencimentos: bruta * 0.8, obrigacoesPatronais: bruta * 0.1,
    terceirizacaoSubstitutiva: terceirizacao, naoComputadas: bruta * 0.08, despesaLiquida: bruta * 0.92, dtp: rcl * (dtpPct / 100),
    dtpPercentual: dtpPct, rcl, rclAjustada: rcl, limiteMaximo: rcl * 0.54, limitePrudencial: rcl * 0.513, limiteAlerta: rcl * 0.486,
    limiteMaximoPercentual: 54, limitePrudencialPercentual: 51.3, limiteAlertaPercentual: 48.6, meses: [],
  };
}

function fiscal(o: { dtpPct?: number; temporarios?: number; t34?: number | null; t37?: number | null; rgfTerceirizacao?: number | null } = {}): FolhaFiscal {
  const atual = rgf(2026, 2, 100e6, o.dtpPct ?? 45, 200e6, o.rgfTerceirizacao ?? null);
  return {
    serie: [rgf(2025, 3, 95e6, 44, 195e6), atual], atual, ultimoFechado: null,
    dca: {
      exercicio: 2025, despesaTotal: 250e6, pessoalEncargos: 100e6,
      elementosPessoal: [{ codigo: "91", rotulo: "Sentenças judiciais", valor: 200_000 }],
      terceirizacaoElemento34: o.t34 ?? null, contratacaoTemporaria: o.temporarios ?? 4e6, locacaoMaoDeObra: o.t37 ?? null,
      servicosTerceirosPF: 1e6, servicosTerceirosPJ: 30e6, consultoria: 1e6, tic: 1e6,
    },
    dcaAnterior: null, ausencias: [],
  };
}

function achado(o: { tipoOrgao?: TipoOrgao; publicadaEm?: string; vigenciaFim?: string | null; situacao?: string; categoria?: CategoriaMaoDeObra } = {}): AchadoFolha<CategoriaMaoDeObra> {
  const fim = o.vigenciaFim === undefined ? "2027-08-31" : o.vigenciaFim;
  return {
    controle: `x-${Math.random()}`, cnpj: "1", orgao: "MUNICIPIO DE X", esfera: "M", unidade: "", ano: 2026, sequencial: 1,
    modalidade: "Pregão - Eletrônico", amparo: null, objeto: "terceirização de mão de obra com dedicação exclusiva",
    situacao: o.situacao ?? "Divulgada no PNCP", publicadaEm: o.publicadaEm ?? "2026-02-10", valorEstimado: null, valorHomologado: 2_400_000,
    categoria: o.categoria ?? "dedicacao_exclusiva", tipoOrgao: o.tipoOrgao ?? "prefeitura",
    fornecedores: [{ nome: "POSTOS DO SERTAO LTDA", documento: "11222333000144", tipoPessoa: "PJ", valor: 2_400_000 }],
    vigenciaInicio: "2026-03-01", vigenciaFim: fim, vigente: fim ? fim >= "2026-12-01" : null, origem: "contratacao", link: "",
  };
}

function pncp(achados: AchadoFolha<CategoriaMaoDeObra>[], porAno = 60): ResultadoPncpFolha<CategoriaMaoDeObra> {
  return {
    achados,
    varredura: {
      anoInicial: 2023, anoFinal: 2026, modalidades: [], contratacoes: porAno * 4, contratacoesPrefeitura: porAno * 4,
      porAno: [2023, 2024, 2025, 2026].map((ano) => ({ ano, total: porAno, prefeitura: porAno })),
      porOrgao: [], paginasFalhas: 0, fatiasFalhas: [], contratosConsultados: 0, perfisConsultados: 0, duracaoMs: 0,
      prefeituraPorModalidade: [], inexigibilidadesPrefeitura: 10, prefeituraPublicaContratos: true,
    },
  };
}

function insumos(over: Partial<InsumosDossieMaoDeObra> = {}): InsumosDossieMaoDeObra {
  return {
    municipio: "Município Teste", uf: "BA", codigoIbge: "2900000", populacao: 30000, geradoEm: HOJE,
    pncp: pncp([]), fiscal: fiscal(),
    mercado: { cempre: null, censo: null, caged: [], ausencias: [] },
    rede: null, magisterio: null,
    ...over,
  };
}

describe("modelarDossieMaoDeObra — o veredito", () => {
  it("contrato vigente: nomeia o fornecedor e a data de vencimento", () => {
    const d = modelarDossieMaoDeObra(insumos({ pncp: pncp([achado()]) }));
    expect(d.situacao).toBe("vigente");
    expect(d.veredito.texto).toContain("POSTOS DO SERTAO LTDA");
    expect(d.veredito.texto).toContain("31/08/2027");
    expect(d.proximoVencimento?.mesesParaVencer).toBe(9);
  });

  it("contrato que vence em até seis meses é janela aberta", () => {
    const d = modelarDossieMaoDeObra(insumos({ pncp: pncp([achado({ vigenciaFim: "2027-03-31" })]) }));
    expect(d.situacao).toBe("janela");
    expect(d.veredito.titulo).toContain("vence em 4 meses");
  });

  it("a versão da prefeitura não fala em janela, mercado nem concorrente", () => {
    const d = modelarDossieMaoDeObra(insumos({ pncp: pncp([achado({ vigenciaFim: "2027-03-31" })]) }));
    expect(`${d.vereditoPrefeitura.titulo} ${d.vereditoPrefeitura.texto}`).not.toMatch(/janela|mercado|concorrent|Global/i);
  });

  it("câmara e licitação revogada não contam como fornecimento à prefeitura", () => {
    const d = modelarDossieMaoDeObra(
      insumos({ pncp: pncp([achado({ tipoOrgao: "camara" }), achado({ situacao: "Revogada" })]) }),
    );
    expect(d.contratos).toHaveLength(0);
    expect(d.situacao).not.toBe("vigente");
  });

  it("contratou e o contrato venceu: o modelo é conhecido, o próximo contrato é a oferta", () => {
    const d = modelarDossieMaoDeObra(insumos({ pncp: pncp([achado({ publicadaEm: "2024-02-10", vigenciaFim: "2025-02-28" })]) }));
    expect(d.situacao).toBe("sem_vigente");
  });

  it("paga terceirização no balanço sem contrato no PNCP: confirmar fora dele", () => {
    const d = modelarDossieMaoDeObra(insumos({ fiscal: fiscal({ t34: 2.9e6 }) }));
    expect(d.situacao).toBe("fora_do_pncp");
    expect(d.veredito.texto).toContain("R$ 2,9 mi");
  });

  it("sem contrato e com temporário pesado: o mercado é trocar o vínculo", () => {
    // Serra do Ramalho/BA, DCA 2025: R$ 17,3 mi em temporários.
    const d = modelarDossieMaoDeObra(insumos({ fiscal: fiscal({ temporarios: 17.3e6 }) }));
    expect(d.situacao).toBe("temporarios");
    expect(d.veredito.texto).toMatch(/nunca a de função de cargo efetivo/);
  });

  it("sem PNCP, não afirma nada sobre fornecedor", () => {
    const d = modelarDossieMaoDeObra(insumos({ pncp: null, pncpErro: "timeout" }));
    expect(d.situacao).toBe("indeterminado");
    expect(d.ausencias[0]).toContain("timeout");
  });
});

describe("modelarDossieMaoDeObra — quanto cabe", () => {
  it("o custo do posto é o salário mínimo vezes o fator da planilha", () => {
    const d = modelarDossieMaoDeObra(insumos());
    expect(d.simulacao.custoPosto.medio).toBeCloseTo(SALARIO_MINIMO.valor * FATOR_CUSTO_POSTO.medio);
  });

  it("os postos na folga são a folga até o prudencial dividida pelo custo anual do posto", () => {
    // 45% de R$ 200 mi = R$ 90 mi; prudencial 51,3% = R$ 102,6 mi; folga R$ 12,6 mi.
    const d = modelarDossieMaoDeObra(insumos());
    expect(d.lrf.folgaPrudencial).toBeCloseTo(12.6e6);
    expect(d.simulacao.postosNaFolga).toBe(Math.floor(12.6e6 / (SALARIO_MINIMO.valor * FATOR_CUSTO_POSTO.medio * 12)));
  });

  it("acima do prudencial: zero posto na folga, e o veredito diz para trocar vínculo em vez de somar", () => {
    const d = modelarDossieMaoDeObra(insumos({ fiscal: fiscal({ dtpPct: 52.5, temporarios: 17e6 }) }));
    expect(d.simulacao.postosNaFolga).toBe(0);
    expect(d.veredito.texto).toContain("não somar");
    expect(d.argumentos.some((a) => a.titulo.includes("acima do limite prudencial"))).toBe(true);
  });
});

describe("gastoForaDoQuadro", () => {
  it("soma temporários, terceirização e locação — e deixa de fora a pessoa física, que mistura aluguel", () => {
    const g = gastoForaDoQuadro(fiscal({ temporarios: 10e6, t34: 2e6, t37: 1e6 }).dca);
    expect(g?.total).toBe(13e6);
    expect(g?.participacao).toBeCloseTo(13);
  });

  it("sem DCA não há conta", () => {
    expect(gastoForaDoQuadro(null)).toBeNull();
  });
});

describe("modelarDossieMaoDeObra — argumentos", () => {
  it("professor temporário vira alerta interno, nunca argumento para a prefeitura", () => {
    const d = modelarDossieMaoDeObra(
      insumos({ magisterio: { temporariosPct: 40, temporarios: 120, ano: 2025 } as InsumosDossieMaoDeObra["magisterio"] }),
    );
    const arg = d.argumentos.find((a) => a.titulo.includes("Professor temporário"));
    expect(arg?.interno).toBe(true);
  });

  it("educação especial vira o argumento do profissional de apoio", () => {
    const d = modelarDossieMaoDeObra(
      insumos({ rede: { escolasMunicipaisTotal: 40, matriculasMunicipaisTotal: 6000, educacaoEspecialMunicipal: 209, anoReferencia: 2025 } as InsumosDossieMaoDeObra["rede"] }),
    );
    expect(d.argumentos.find((a) => a.titulo.includes("profissional de apoio"))?.destaque).toBe("209");
  });
});

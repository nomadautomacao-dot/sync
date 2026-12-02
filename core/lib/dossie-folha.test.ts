import { describe, expect, it } from "vitest";

import { modelarDossieFolha, type InsumosDossieFolha } from "./dossie-folha";
import type { FolhaFiscal, FolhaRgf } from "./folha-fiscal";
import type { AchadoFolha, CategoriaFolha, ResultadoPncpFolha, TipoOrgao } from "./pncp-folha";

const HOJE = new Date("2026-11-29T12:00:00Z");

function rgf(exercicio: number, periodo: number, bruta: number, dtpPct: number, rcl: number): FolhaRgf {
  return {
    exercicio, periodo, periodicidade: "Q", simplificado: false, instituicao: "Prefeitura", rotuloPeriodo: `${periodo}º quadrimestre de ${exercicio}`,
    despesaBruta: bruta, pessoalAtivo: bruta * 0.9, inativosPensionistas: null, vencimentos: bruta * 0.8, obrigacoesPatronais: bruta * 0.1,
    terceirizacaoSubstitutiva: bruta * 0.05, naoComputadas: bruta * 0.08, despesaLiquida: bruta * 0.92, dtp: rcl * (dtpPct / 100),
    dtpPercentual: dtpPct, rcl, rclAjustada: rcl, limiteMaximo: rcl * 0.54, limitePrudencial: rcl * 0.513, limiteAlerta: rcl * 0.486,
    limiteMaximoPercentual: 54, limitePrudencialPercentual: 51.3, limiteAlertaPercentual: 48.6, meses: [],
  };
}

function fiscal(): FolhaFiscal {
  const serie = [rgf(2024, 3, 90e6, 45, 200e6), rgf(2025, 3, 110e6, 50, 210e6), rgf(2026, 2, 120e6, 52, 220e6)];
  return {
    serie, atual: serie[2], ultimoFechado: serie[1],
    dca: {
      exercicio: 2025, despesaTotal: 250e6, pessoalEncargos: 100e6,
      elementosPessoal: [
        { codigo: "11", rotulo: "Vencimentos e vantagens fixas", valor: 70e6 },
        { codigo: "04", rotulo: "Contratação por tempo determinado", valor: 12e6 },
        { codigo: "91", rotulo: "Sentenças judiciais", valor: 1e6 },
      ],
      terceirizacaoElemento34: 3e6, contratacaoTemporaria: 12e6, locacaoMaoDeObra: null, servicosTerceirosPF: 1e6, servicosTerceirosPJ: 30e6, consultoria: 1e6, tic: 1e6,
    },
    dcaAnterior: null, ausencias: [],
  };
}

function achado(categoria: CategoriaFolha, tipoOrgao: TipoOrgao, publicadaEm: string, fornecedor = "FOLHA CERTA LTDA"): AchadoFolha {
  return {
    controle: `x-${categoria}-${tipoOrgao}-${publicadaEm}`, cnpj: "1", orgao: tipoOrgao === "camara" ? "CAMARA MUNICIPAL" : "MUNICIPIO DE X",
    esfera: "M", unidade: "", ano: 2026, sequencial: 1, modalidade: "Dispensa", amparo: "Lei 14.133/2021, Art. 75, II",
    objeto: "assessoria de folha", situacao: "", publicadaEm, valorEstimado: null, valorHomologado: 40000,
    categoria, tipoOrgao, fornecedores: [{ nome: fornecedor, documento: `doc-${fornecedor}`, tipoPessoa: "PJ", valor: 40000 }],
    vigenciaInicio: publicadaEm, vigenciaFim: "2026-12-31", vigente: true, origem: "contratacao", link: "",
  };
}

function pncp(
  achados: AchadoFolha[],
  prefeituraPorAno = 60,
  opcoes: { inexigibilidades?: number; publicaContratos?: boolean | null } = {},
): ResultadoPncpFolha {
  return {
    achados,
    varredura: {
      anoInicial: 2023, anoFinal: 2026, modalidades: [], contratacoes: prefeituraPorAno * 4, contratacoesPrefeitura: prefeituraPorAno * 4,
      porAno: [2023, 2024, 2025, 2026].map((ano) => ({ ano, total: prefeituraPorAno, prefeitura: prefeituraPorAno })),
      porOrgao: [], paginasFalhas: 0, fatiasFalhas: [], contratosConsultados: 0, perfisConsultados: 0, duracaoMs: 0,
      prefeituraPorModalidade: [], inexigibilidadesPrefeitura: opcoes.inexigibilidades ?? 10,
      prefeituraPublicaContratos: opcoes.publicaContratos ?? true,
    },
  };
}

function insumos(over: Partial<InsumosDossieFolha> = {}): InsumosDossieFolha {
  return {
    municipio: "Município Teste", uf: "BA", codigoIbge: "2900000", populacao: null, geradoEm: HOJE,
    pncp: pncp([]), fiscal: fiscal(),
    mercado: {
      cempre: {
        ano: 2024, unidades: 600, assalariados: 2000, salariosMil: 70000, secoes: [],
        administracaoPublica: { letra: "O", nome: "Administração pública", unidades: 10, assalariados: 1400, salariosMil: 52000 },
        classesDoRamo: [{ codigo: "69.20-6", nome: "Contabilidade", unidades: 0, assalariados: 0 }],
      },
      censo: null, caged: [], ausencias: [],
    },
    magisterio: null, fundeb: { exercicio: 2026, total: 80e6 },
    ...over,
  };
}

describe("modelarDossieFolha — a situação do mercado", () => {
  it("é 'ocupado' quando a prefeitura contratou assessoria de folha nos últimos 24 meses", () => {
    const d = modelarDossieFolha(insumos({ pncp: pncp([achado("terceirizacao", "prefeitura", "2026-02-01")]) }));
    expect(d.situacao).toBe("ocupado");
    expect(d.veredito.texto).toContain("FOLHA CERTA LTDA");
  });

  it("assessoria antiga, de mais de 24 meses, não ocupa o mercado", () => {
    const d = modelarDossieFolha(insumos({ pncp: pncp([achado("terceirizacao", "prefeitura", "2023-03-01")]) }));
    expect(d.situacao).toBe("aberto");
  });

  it("é 'tecnologia' quando a prefeitura só contrata sistema", () => {
    const d = modelarDossieFolha(insumos({ pncp: pncp([achado("sistema", "prefeitura", "2026-01-10", "SOFT SA")]) }));
    expect(d.situacao).toBe("tecnologia");
    expect(d.prestadores[0]).toMatchObject({ nome: "SOFT SA", papel: "tecnologia" });
  });

  it("não afirma mercado aberto quando a prefeitura publica pouco no PNCP", () => {
    const d = modelarDossieFolha(insumos({ pncp: pncp([], 5) }));
    expect(d.situacao).toBe("indeterminado");
    expect(d.coberturaPncp).toBe("baixa");
  });

  it("sem PNCP, diz que a busca não foi feita e registra a ausência", () => {
    const d = modelarDossieFolha(insumos({ pncp: null, pncpErro: "timeout" }));
    expect(d.situacao).toBe("indeterminado");
    expect(d.ausencias[0]).toContain("timeout");
  });
});

describe("modelarDossieFolha — quando o PNCP não basta (o caso de Serra do Ramalho)", () => {
  it("prefeitura sem inexigibilidade nem contrato no PNCP não vira 'folha feita em casa'", () => {
    const d = modelarDossieFolha(
      insumos({ pncp: pncp([achado("erp", "prefeitura", "2026-06-01", "SOFT SA")], 45, { inexigibilidades: 0, publicaContratos: false }) }),
    );
    expect(d.situacao).toBe("indeterminado");
    expect(d.lacunasPncp).toHaveLength(2);
    expect(d.veredito.texto).toContain("inexigibilidade");
    expect(d.comoConfirmar[0].onde).toContain("TCM-BA");
  });

  it("o prestador informado pela equipe ocupa o mercado e aparece no veredito do gestor", () => {
    const informado = { ...achado("terceirizacao", "prefeitura", "2026-11-29", "ROCHA PRIME SERVICOS ESPECIALIZADOS LTDA"), origem: "informado" as const };
    const d = modelarDossieFolha(insumos({ pncp: pncp([informado], 45, { inexigibilidades: 0, publicaContratos: false }) }));
    expect(d.situacao).toBe("ocupado");
    expect(d.vereditoPrefeitura.texto).toContain("ROCHA PRIME");
    expect(d.veredito.texto).toContain("não aparece no PNCP");
  });

  it("mão de obra terceirizada e assessoria não dizem ao prefeito que a folha tem empresa (o caso de Acari/RN)", () => {
    const d = modelarDossieFolha(
      insumos({ pncp: pncp([achado("mao_de_obra", "prefeitura", "2026-03-19"), achado("assessoria", "prefeitura", "2026-02-01")]) }),
    );
    expect(d.situacao).toBe("aberto");
    expect(d.vereditoPrefeitura.titulo).toBe("Nenhum contrato de serviço de folha publicado pela prefeitura");
  });

  it("sem nome da vencedora, o texto do gestor diz que ele não foi publicado (o caso de Jijoca/CE)", () => {
    const sem = { ...achado("terceirizacao", "prefeitura", "2025-05-12"), fornecedores: [], modalidade: "Pregão - Eletrônico" };
    const d = modelarDossieFolha(insumos({ pncp: pncp([sem]) }));
    expect(d.situacao).toBe("ocupado");
    expect(d.vereditoPrefeitura.texto).toContain("05/2025");
    expect(d.vereditoPrefeitura.texto).not.toContain("fornecedor não informado");
  });

  it("licitação revogada não diz ao prefeito que a folha tem empresa (o caso de Jijoca/CE)", () => {
    const revogada = { ...achado("terceirizacao", "prefeitura", "2026-05-12"), situacao: "Revogada", fornecedores: [], vigente: null, valorHomologado: null };
    const d = modelarDossieFolha(insumos({ pncp: pncp([revogada]) }));
    expect(d.situacao).not.toBe("ocupado");
  });

  it("edital sem resultado publicado não vira contrato no texto do gestor (o caso de Croatá/CE)", () => {
    const edital = { ...achado("terceirizacao", "prefeitura", "2026-06-25"), situacao: "Divulgada no PNCP", fornecedores: [], vigente: null, valorHomologado: null, modalidade: "Pregão - Eletrônico" };
    const d = modelarDossieFolha(insumos({ pncp: pncp([edital]) }));
    expect(d.situacao).toBe("ocupado");
    expect(d.vereditoPrefeitura.texto).toContain("abriu pregão eletrônico");
    expect(d.vereditoPrefeitura.texto).not.toContain("contratou");
    expect(d.vereditoPrefeitura.titulo).toBe("A prefeitura está contratando serviço de folha");
  });

  it("a versão para a prefeitura não leva o argumento comercial", () => {
    const d = modelarDossieFolha(insumos());
    expect(d.argumentos.filter((a) => a.interno).map((a) => a.titulo)).toContain("Não há escritório de contabilidade na cidade");
  });
});

describe("modelarDossieFolha — a folha e os argumentos", () => {
  it("lê o período mais recente e compara os dois últimos exercícios fechados", () => {
    const d = modelarDossieFolha(insumos());
    expect(d.folha.despesaAnual).toBe(120e6);
    expect(d.folha.situacaoLrf).toBe("Acima do limite prudencial");
    expect(d.folha.crescimentoFolha).toBeCloseTo(22.22, 1);
    expect(d.folha.crescimentoRcl).toBeCloseTo(5, 1);
    expect(d.folha.serie.map((s) => s.rotulo)).toEqual(["2024", "2025", "2026*"]);
  });

  it("monta os argumentos que os dados sustentam, e só eles", () => {
    const titulos = modelarDossieFolha(insumos()).argumentos.map((a) => a.titulo);
    expect(titulos).toContain("A folha passou do limite prudencial da Lei de Responsabilidade Fiscal");
    expect(titulos).toContain("A folha cresce mais rápido que a receita");
    expect(titulos).toContain("Muitos contratos temporários");
    expect(titulos).toContain("O município paga por erros de folha do passado");
    expect(titulos).toContain("Não há escritório de contabilidade na cidade");
    expect(titulos).toContain("O FUNDEB paga boa parte desta folha");
    expect(titulos).toContain("A prefeitura é a maior folha da cidade");
    expect(titulos.some((t) => t.includes("magistério"))).toBe(false);
  });

  it("estima os contracheques pelo CEMPRE e simula a proposta em 13 folhas", () => {
    const d = modelarDossieFolha(insumos());
    expect(d.vinculos.holeriteEstimado).toBe(1400);
    expect(d.simulacao?.faixas[0]).toMatchObject({ ticket: 8, mensal: 11200, anual: 145600 });
    expect(d.simulacao?.faixas[0].cabeNaDispensa).toBe(false);
  });
});

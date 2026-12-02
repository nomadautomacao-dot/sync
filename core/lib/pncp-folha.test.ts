import { describe, expect, it } from "vitest";

import { DO_EXECUTIVO, classificarObjeto, emPool, estaVigente, forcaDoSegmento, lerContratacao, lerContrato, lerPerfilBrasilApi, tipoDoOrgao } from "./pncp-folha";

/**
 * Os objetos abaixo são reais, copiados de contratações publicadas no PNCP por
 * prefeituras, câmaras e consórcios da Bahia e de Goiás. A classificação erra
 * em silêncio — um banco contado como concorrente, papel A4 contado como folha
 * —, e o teste é o único lugar onde o erro aparece antes de ir para a mesa.
 */
describe("classificarObjeto", () => {
  it("separa o banco que compra a folha de quem a processa", () => {
    expect(
      classificarObjeto("CONTRATAÇÃO DE INSTITUIÇÃO BANCÁRIA COM OBJETIVO EM CENTRALIZAÇÃO DA FOLHA DE PAGAMENTO DA PREFEITURA"),
    ).toBe("banco");
    expect(
      classificarObjeto("FOLHA DE PAGAMENTO PROCESSAMENTO DE CEM POR CENTO DOS CRÉDITOS PROVENIENTES DA FOLHA DE PAGAMENTO"),
    ).toBe("banco");
    expect(
      classificarObjeto("CONTRATAÇÃO DE INSTITUIÇÃO FINANCEIRA PARA PRESTAÇÃO DE SERVIÇOS, EM CARÁTER DE EXCLUSIVIDADE, DE PROCESSAMENTO DA FOLHA DE PAGAMENTO"),
    ).toBe("banco");
  });

  it("reconhece a assessoria de folha como concorrente direto", () => {
    expect(
      classificarObjeto(
        "Contratação de empresa especializada para prestação de serviços de assessoria e consultoria ao setor de RH, no gerenciamento e processamento de folhas de pagamento",
      ),
    ).toBe("terceirizacao");
    expect(
      classificarObjeto(
        "Prestação de serviços na execução dos serviços técnicos especializados de assessoria, consultoria e capacitação para o setor de Recursos Humanos (RH), na gestão e elaboração de folha de pagamento",
      ),
    ).toBe("terceirizacao");
  });

  it("trata locação de sistema de folha como fornecedor de tecnologia", () => {
    expect(classificarObjeto("locação de sistema web de folha de pagamento e recursos humanos.")).toBe("sistema");
    expect(
      classificarObjeto(
        "Prestação de serviços com locação e licenciamento de uso exclusivo de softwares, nos sistemas de contra cheque online, patrimônio e folha de pagamento",
      ),
    ).toBe("sistema");
    expect(
      classificarObjeto("Contratação de empresa especializada para prestação de serviços com Sistemas Web de Contabilidade Pública, Folha de Pagamento e Património"),
    ).toBe("sistema");
  });

  it("não confunde folha de papel com folha de pagamento", () => {
    expect(classificarObjeto("Aquisição de papel A4, resma com 500 folhas, para as secretarias")).toBeNull();
    expect(classificarObjeto("Aquisição de material de expediente: folhas de EVA e cartolina")).toBeNull();
  });

  it("separa consignado, previdência e sistema de gestão genérico", () => {
    expect(classificarObjeto("Credenciamento de instituições para operar empréstimos consignados aos servidores municipais")).toBe("consignado");
    expect(classificarObjeto("Contratação de empresa para recadastramento e censo previdenciário dos servidores do RPPS")).toBe("previdencia");
    expect(classificarObjeto("Locação de sistema integrado de gestão pública: contabilidade, tributos e compras")).toBe("erp");
    expect(
      classificarObjeto("Contratação de empresas para Prestação de Serviços de Licença de Uso de Software e Sistemas de Informações de Gestão Pública para o município"),
    ).toBe("erp");
    expect(
      classificarObjeto("Fornecimento de Materiais Gráficos para a gestão pública municipal – Sistema de Registro de Preços - SRP"),
    ).toBeNull();
  });

  it("não confunde obra ou perícia do instituto de previdência com serviço de folha", () => {
    expect(
      classificarObjeto("Contratação de Empresa para Prestação de Serviços de Construção do Centro Administrativo do Instituto Municipal de Previdência"),
    ).toBeNull();
    expect(
      classificarObjeto("Contratação de Empresa Especializada na Prestação de Serviços Médicos na área de Perícia Médica para o Instituto Municipal de Previdência"),
    ).toBeNull();
    expect(
      classificarObjeto("Digitalização de documentos administrativos, contábeis, recursos humanos e licitações, com fornecimento de softwares"),
    ).toBeNull();
  });

  it("reconhece a assessoria de obrigações da folha e a de eSocial", () => {
    expect(
      classificarObjeto(
        "Prestação de serviços técnicos especializados de assessoria e consultoria na execução de serviços para elaboração e transmissão das obrigações acessórias trabalhistas, tributárias e previdenciárias da folha de pagamento e assessoria em recursos humanos",
      ),
    ).toBe("terceirizacao");
    expect(
      classificarObjeto("Consultoria e assessoria na implantação, parametrização e migração dos dados relacionados a DCTFweb, EFD-Reinf e a plataforma do E-social"),
    ).toBe("previdencia");
  });

  it("deixa de fora relógio de ponto, SUAS, prestação de contas e recuperação judicial de tributos", () => {
    expect(classificarObjeto("AQUISIÇÃO DE RELÓGIO DE PONTO ELETRÔNICO BIOMÉTRICO, ACOMPANHADO DE SOFTWARE DE GESTÃO DE FREQUÊNCIA")).toBeNull();
    expect(classificarObjeto("CONTRATAÇÃO DE EMPRESA PARA ASSESSORIA TÉCNICA A GESTÃO DO SUAS E PROGRAMAS DA PROTEÇÃO SOCIAL BÁSICA")).toBeNull();
    expect(
      classificarObjeto("SERVIÇOS TÉCNICOS ESPECIALIZADOS EM ASSESSORIA E CONSULTORIA CONTÁBIL NO ACOMPANHAMENTO MENSAL DAS PRESTAÇÕES DE CONTAS JUNTO AOS CONSELHOS ESCOLARES"),
    ).toBeNull();
    expect(
      classificarObjeto("SERVIÇOS TÉCNICO-JURÍDICOS ESPECIALIZADOS PARA RECUPERAÇÃO DE CRÉDITOS TRIBUTÁRIOS E REPASSES FEDERAIS"),
    ).toBeNull();
    expect(
      classificarObjeto("ASSESSORIA E CONSULTORIA ADMINISTRATIVA NA ÁREA DE RECURSOS HUMANOS E DEPARTAMENTO DE PESSOAL, COMPREENDENDO A ELABORAÇÃO E PROCESSAMENTO DA FOLHA DE PAGAMENTO MENSAL"),
    ).toBe("terceirizacao");
  });

  it("ignora o que não toca a folha", () => {
    expect(classificarObjeto("Locação de imóvel onde funcionará a Central de Marcação de Consultas")).toBeNull();
    expect(classificarObjeto("Aquisição de gêneros alimentícios para a merenda escolar")).toBeNull();
  });
});

describe("tipoDoOrgao", () => {
  it("lê a natureza do órgão pela razão social", () => {
    expect(tipoDoOrgao("MUNICIPIO DE SENHOR DO BONFIM")).toBe("prefeitura");
    expect(tipoDoOrgao("CAMARA DE VEREADORES DE SENHOR DO BONFIM")).toBe("camara");
    expect(tipoDoOrgao("CONSORCIO PUBLICO INTERFEDERATIVO DE SAUDE DE SENHOR DO BONFIM")).toBe("consorcio");
    expect(tipoDoOrgao("FUNDO MUNICIPAL DE SAUDE DE COCOS")).toBe("fundo");
    expect(tipoDoOrgao("INSTITUTO DE PREVIDENCIA DOS SERVIDORES DE IGACI")).toBe("previdencia");
  });
});

describe("só a prefeitura é cliente", () => {
  it("câmara e consórcio ficam fora da busca; fundo e previdência da prefeitura ficam", () => {
    expect(DO_EXECUTIVO).toContain(tipoDoOrgao("FUNDO MUNICIPAL DE SAUDE DE COCOS"));
    expect(DO_EXECUTIVO).toContain(tipoDoOrgao("MUNICIPIO DE SERRA DO RAMALHO"));
    expect(DO_EXECUTIVO).not.toContain(tipoDoOrgao("SERRA DO RAMALHO CAMARA MUNICIPAL"));
    expect(DO_EXECUTIVO).not.toContain(tipoDoOrgao("CONSORCIO PUBLICO INTERFEDERATIVO DE SAUDE DE SENHOR DO BONFIM"));
  });
});

describe("lerContratacao", () => {
  it("guarda só o que o dossiê usa, com valores nulos quando a fonte não traz", () => {
    const c = lerContratacao({
      numeroControlePNCP: "13988308000139-1-000240/2024",
      orgaoEntidade: { cnpj: "13988308000139", razaoSocial: "MUNICIPIO DE SENHOR DO BONFIM", esferaId: "M" },
      unidadeOrgao: { nomeUnidade: "SECRETARIA DE SAUDE" },
      anoCompra: 2024,
      sequencialCompra: 240,
      modalidadeNome: "Inexigibilidade",
      amparoLegal: { nome: "Lei 14.133/2021, Art. 74, V" },
      objetoCompra: "Locação de imóvel",
      situacaoCompraNome: "Divulgada no PNCP",
      dataPublicacaoPncp: "2025-01-15T12:01:44",
      valorTotalEstimado: 240000,
    });
    expect(c).toMatchObject({ ano: 2024, sequencial: 240, publicadaEm: "2025-01-15", valorHomologado: null, amparo: "Lei 14.133/2021, Art. 74, V" });
  });
});

describe("emPool", () => {
  it("preserva a ordem e nunca passa do limite de tarefas em voo", async () => {
    let emVoo = 0;
    let pico = 0;
    const r = await emPool([5, 1, 4, 2, 3], 2, async (n) => {
      emVoo++;
      pico = Math.max(pico, emVoo);
      await new Promise((ok) => setTimeout(ok, n));
      emVoo--;
      return n * 10;
    });
    expect(r).toEqual([50, 10, 40, 20, 30]);
    expect(pico).toBeLessThanOrEqual(2);
  });
});

describe("contratos", () => {
  it("lê fornecedor, valor e vigência do contrato", () => {
    const k = lerContrato({
      numeroControlePncpCompra: "63179261000130-1-000019/2025",
      orgaoEntidade: { cnpj: "63179261000130", razaoSocial: "SERRA DO RAMALHO CAMARA MUNICIPAL", esferaId: "M" },
      nomeRazaoSocialFornecedor: "ROGERIO DE BRITO SAMPAIO",
      niFornecedor: "18330750000197",
      tipoPessoa: "PJ",
      objetoContrato: "Assessoria de folha",
      valorGlobal: 39600,
      dataVigenciaInicio: "2025-02-06",
      dataVigenciaFim: "2025-12-31",
      dataPublicacaoPncp: "2025-02-10T10:00:00",
    });
    expect(k).toMatchObject({ fornecedor: "ROGERIO DE BRITO SAMPAIO", valorGlobal: 39600, vigenciaFim: "2025-12-31" });
  });

  it("diz se o contrato está em vigor na data da emissão, e não afirma nada sem a data", () => {
    const hoje = new Date("2026-11-29T12:00:00Z");
    expect(estaVigente("2025-12-31", hoje)).toBe(false);
    expect(estaVigente("2026-11-29", hoje)).toBe(true);
    expect(estaVigente(null, hoje)).toBeNull();
  });
});

describe("o segmento de quem cuida da folha sem dizer folha", () => {
  it("reconhece o objeto vago de assessoria administrativa e o de mão de obra", () => {
    expect(
      classificarObjeto("Contratação de empresa para prestação de serviços técnicos especializados de assessoria administrativa e apoio à gestão pública"),
    ).toBe("assessoria");
    expect(classificarObjeto("Assessoria e consultoria contábil à Secretaria Municipal de Administração")).toBe("assessoria");
    expect(classificarObjeto("Contratação de empresa para fornecimento de mão de obra terceirizada para as secretarias municipais")).toBe("mao_de_obra");
  });

  it("não confunde obra, poço e manutenção com fornecimento de mão de obra", () => {
    expect(
      classificarObjeto("PERFURAÇÃO DE POÇO ARTESIANO TUBULAR PROFUNDO, INCLUINDO O FORNECIMENTO DE MATERIAIS, EQUIPAMENTOS E MÃO DE OBRA ESPECIALIZADA"),
    ).toBeNull();
    expect(
      classificarObjeto("MANUTENÇÃO CORRETIVA E PREVENTIVA EM VEICULO AUTOMOTOR TIPO AMBULÂNCIA, INCLUINDO O FORNECIMENTO DE PEÇAS E MÃO DE OBRA ESPECIALIZADA"),
    ).toBeNull();
    expect(
      classificarObjeto("SERVIÇOS COMPLEMENTARES E CONTINUADOS, COM DEDICAÇÃO EXCLUSIVA DE MÃO DE OBRA DOS SERVIÇOS AUXILIARES DE APOIO"),
    ).toBe("mao_de_obra");
  });

  it("não confunde assessoria jurídica, de engenharia ou pedagógica com o segmento", () => {
    expect(classificarObjeto("Serviços técnicos especializados de assessoria jurídica ao município")).toBeNull();
    expect(classificarObjeto("Assessoria técnica em engenharia para fiscalização de obras")).toBeNull();
    expect(classificarObjeto("Locação de mão de obra para construção de praça pública")).toBeNull();
  });

  // CNAE da Rocha Prime Serviços Especializados (CNPJ 29.342.691/0001-93), Receita, nov/2026.
  const rochaPrime = {
    cnpj: "29342691000193",
    razao_social: "ROCHA PRIME SERVICOS ESPECIALIZADOS LTDA",
    municipio: "BARREIRAS",
    uf: "BA",
    data_inicio_atividade: "2018-01-02",
    cnae_fiscal: 7820500,
    cnae_fiscal_descricao: "Locação de mão-de-obra temporária",
    cnaes_secundarios: [
      { codigo: 4120400, descricao: "Construção de edifícios" },
      { codigo: 6920602, descricao: "Atividades de consultoria e auditoria contábil e tributária" },
      { codigo: 7020400, descricao: "Atividades de consultoria em gestão empresarial" },
      { codigo: 7830200, descricao: "Fornecimento e gestão de recursos humanos para terceiros" },
      { codigo: 8211300, descricao: "Serviços combinados de escritório e apoio administrativo" },
    ],
  };

  it("lê o perfil da Receita e marca a Rocha Prime como do segmento", () => {
    const p = lerPerfilBrasilApi(rochaPrime);
    expect(p.segmento).toBe("forte");
    expect(p.cnaePrincipal).toBe("7820500");
    expect(p.cnaesDoSegmento.map((c) => c.codigo)).toEqual(["6920602", "7020400", "7830200", "8211300"]);
  });

  it("uma secundária do segmento não basta; duas bastam", () => {
    expect(forcaDoSegmento("4120400", ["8211300"])).toBeNull();
    expect(forcaDoSegmento("4120400", ["8211300", "7020400"])).toBe("medio");
    expect(forcaDoSegmento("69.20-6/01", [])).toBe("forte");
  });
});

import { describe, expect, it } from "vitest";

import type { PerfilFornecedor } from "./pncp-folha";
import { classificarMaoDeObra, forcaMaoDeObra } from "./pncp-mao-de-obra";

// Todos os objetos abaixo são reais, publicados no PNCP.
describe("classificarMaoDeObra", () => {
  it.each([
    ["Registro de preços para futura contratação de empresa para prestação de serviços de terceirização de mão de obra com dedicação exclusiva para atender as necessidades da Prefeitura Municipal de São Domingos do Maranhão - MA e suas Secretarias.", "dedicacao_exclusiva"],
    ["Prestação de Serviços complementares e continuados, com dedicação exclusiva de mão de obra dos serviços auxiliares de apoio em atividades, visando satisfazer as necessidades das diversas Secretarias do Município de Irauçuba/CE.", "dedicacao_exclusiva"],
    ["[Portal de Compras Públicas] - CONTRATAÇÃO DE SERVIÇOS DE  ATIVIDADES AUXILIARES, PARA ATENDER AS NECESSIDADES DA PREFEITURA MUNICIPAL DE ACARI/RN", "dedicacao_exclusiva"],
    ["[Portal de Compras Públicas] - CONTRATAÇÃO EM CARÁTER EMERGENCIAL, DE EMPRESA ESPECIALIZADA PARA PRESTAÇÃO DE SERVIÇOS DE ATIVIDADES AUXILIARES (MÃO DE OBRA TERCEIRIZADA), VISANDO ASSEGURAR A CONTINUIDADE DE SERVIÇOS ESSENCIAIS NO ÂMBITO DO MUNICÍPIO DE ACARI/RN", "dedicacao_exclusiva"],
    ["CONTRATAÇÃO DE EMPRESA PARA PRESTAÇÃO DE SERVIÇOS TERCEIRIZADOS, COM DEDICAÇÃO EXCLUSIVA DE MÃO DE OBRA, PARA ATENDER AS DEMANDAS DO MUNICÍPIO DE GUANAMBI-BA.", "dedicacao_exclusiva"],
    ['"Registro de preços para futura e eventual contratação de empresa especializada em locação, seleção e agenciamento de mão de obra, para prestação de serviços, consistindo em atividades simples, típicas, isoladas e imprevisíveis de manutenção preventiva e corretiva."', "dedicacao_exclusiva"],
    ["Contratação de empresa especializada para a prestação de serviços contínuos, executados sob regime de dedicação exclusiva de mão de obra terceirizada, visando atender às necessidades da Câmara Municipal de Barreiras-BA.", "dedicacao_exclusiva"],
    ["SERVIÇO DE LIMPEZA E CONSERVAÇÃO", "limpeza"],
    ["Eontratação de empresa especializada na prestação de serviço de vigilância patrimonial armada , conforme condições, quantidades e exigências estabelecidas neste Edital e seus anexos.", "vigilancia"],
    ["Prestação de serviços de vigilância eletrônica, com fornecimento de mão de obra a fim de garantir segurança patrimonial dos prédios públicos do município de Senhor do Bonfim-BA", "vigilancia"],
  ])("%s → %s", (objeto, esperado) => {
    expect(classificarMaoDeObra(objeto)).toBe(esperado);
  });

  // A mão de obra vem embutida num serviço com resultado próprio, ou o objeto
  // nem é mão de obra: nada disso é posto de trabalho.
  it.each([
    "Contratação de empresa especializada para a prestação de serviços contínuos de manutenção preventiva e corretiva, com fornecimento de materiais, insumos, equipamentos e mão de obra, destinados à execução de serviços de manutenção, conservação, recuperação e adaptação de logradouros públicos, visando assegurar a adequada funcionalidade, segurança, acessibilidade e preservação dos espaços públicos do Município de São Domingos do Maranhão/MA.",
    "Contratação de empresa especializada para prestação de serviços de digitalização de documentos para a prestação de contas anual, com utilização de mão de obra qualificada e própria, equipamento e software, com base na proposta mais vantajosa para atendimento da Câmara Municipal de São Domingos do Maranhão - MA.",
    "AUTORIZAÇÃO PARA CONTRATAÇÃO DIRETA “Contratação de empresa para prestação de serviços de dedetização, desratização, desinsetização, desalojamento de pombos e morcegos, com o fornecimento de mão de obra e todos os insumos necessários a execução dos serviços nas áreas internas e externas das unidades escolares da Secretaria Municipal de Educação”.",
    "CONTRATAÇÃO DE EMPRESA ESPECIALIZADA PARA PRESTAÇÃO DE SERVIÇO DE MÃO-DE-OBRA PARA REALIZAÇÃO DE MANUTENÇÃO PREDIAL NO GALPÃO INDUSTRIAL NO MUNICÍPIO DE IRAUÇUBA - CE.",
    "Contratação de empresa para Prestação de Serviços com Fornecimento de Materiais de limpeza, Higiene e Descartáveis para o município de Serra do Ramalho - Ba.",
    "Edital de DL 028-2024 - Contratação de empresa especializada para prestação de serviços de limpeza, higienização e desinfecção dos reservatórios de água das Escolas Municipais do município de Serra do Ramalho - Ba.",
    "REGISTRO DE PREÇO PARA FUTURA E EVENTUAL CONTRATAÇÃO DE EMPRESA ESPECIALIZADA EM PRESTAÇÃO DE SERVIÇO DE LIMPEZA DE PISO TIPO GRANILITE NAS UNIDADES ESCOLARES E DEPARTAMENTOS DA REDE MUNICIPAL DE EDUCAÇÃO DE GUANAMBI-BA",
    "Treinamento de Mão de Obra em Geral",
    "[LICITANET] - Registro de preços para futura e eventual prestação de serviços comuns de segurança privada desarmada, nos períodos diurno e noturno, destinados ao atendimento de eventos públicos promovidos ou oficialmente apoiados pelo Município de Barreiras/BA, a serem executados de forma eventual, variável e sob demanda, sem dedicação exclusiva de mão de obra e sem caracterização de serviço continuado, mediante disponibilização de profissionais devidamente habilitados, uniformizados, identificados e equipados, nos termos da Lei Federal nº 14.133/2021.",
    "“CONTRATAÇÃO DE SERVIÇOS DE AGENTE DE INTEGRAÇÃO DEDICADO À INTERMEDIAÇÃO DE “PROGRAMA DE ESTÁGIO DO MUNICÍPIO DE GUANAMBI-BAHIA” SUPERVISIONADO, CONFORME DISPÕE A LEI FEDERAL Nº 11.788/2008 E A LEGISLAÇÃO MUNICIPAL Nº 714 DE 2013 E O DECRETO Nº 579 DE 18 DE JUNHO DE 2019, OBSERVANDO A LEI Nº 14.133/2021.”",
  ])("fora: %s", (objeto) => {
    expect(classificarMaoDeObra(objeto)).toBeNull();
  });
});

describe("forcaMaoDeObra", () => {
  const perfil = (principal: string, secundarios: string[] = []) =>
    ({ cnaePrincipal: principal, secundarios }) as unknown as PerfilFornecedor;

  it("é forte quando a atividade principal é de mão de obra", () => {
    // Rocha Prime (Barreiras/BA): principal 78.20-5.
    expect(forcaMaoDeObra(perfil("7820500"))).toBe("forte");
    expect(forcaMaoDeObra(perfil("8121400"))).toBe("forte");
  });

  it("é médio com duas secundárias do segmento, e nada com uma", () => {
    expect(forcaMaoDeObra(perfil("6920601", ["7830200", "8121400"]))).toBe("medio");
    expect(forcaMaoDeObra(perfil("6920601", ["7830200"]))).toBeNull();
  });

  it("não afirma nada sem perfil, nem com perfil antigo sem as secundárias", () => {
    expect(forcaMaoDeObra(null)).toBeNull();
    expect(forcaMaoDeObra({ cnaePrincipal: "6920601" } as unknown as PerfilFornecedor)).toBeNull();
  });
});

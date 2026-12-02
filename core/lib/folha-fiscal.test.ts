import { describe, expect, it } from "vitest";

import { lerDcaPessoal, lerRgfAnexo1, rotuloDoPeriodo } from "./folha-fiscal";

const DOZE = "TOTAL (ÚLTIMOS 12 MESES) (a)";

/** Recorte do RGF 3º quadrimestre de 2025 de Senhor do Bonfim/BA, valores reais. */
function rgfSenhorDoBonfim() {
  const linhas = [
    { cod_conta: "DespesaComPessoalBruta", conta: "DESPESA BRUTA COM PESSOAL (I)", coluna: DOZE, valor: 179041445 },
    { cod_conta: "DespesaComPessoalAtivoBruta", conta: "Pessoal Ativo", coluna: DOZE, valor: 165342715.97 },
    { cod_conta: "ObrigacoesPatronais", conta: "Obrigações Patronais", coluna: DOZE, valor: 19087163.17 },
    {
      cod_conta: "DespesaComPessoalDecorrenteDeTerceirizacaoPorSubstituicaoBruta",
      conta: "Outras Despesas de Pessoal decorrentes de Contratos de Terceirização",
      coluna: DOZE,
      valor: 13698729.03,
    },
    { cod_conta: "DespesaComPessoalTotal", conta: "DTP", coluna: "Valor", valor: 154214238.23 },
    { cod_conta: "DespesaComPessoalTotal", conta: "DTP", coluna: "% sobre a RCL Ajustada", valor: 45.21 },
    { cod_conta: "ReceitaCorrenteLiquidaAjustada", conta: "RCL ajustada", coluna: "Valor", valor: 341071824.55 },
    { cod_conta: "LimitePrudencialDespesaComPessoalTotal", conta: "Prudencial", coluna: "Valor", valor: 174969846 },
    { cod_conta: "LimitePrudencialDespesaComPessoalTotal", conta: "Prudencial", coluna: "% sobre a RCL Ajustada", valor: 51.3 },
    { cod_conta: "DespesaComPessoalBruta", conta: "DESPESA BRUTA COM PESSOAL (I)", coluna: "<MR-11>", valor: 7094862.06 },
    { cod_conta: "DespesaComPessoalBruta", conta: "DESPESA BRUTA COM PESSOAL (I)", coluna: "<MR>", valor: 30057353.37 },
  ];
  return linhas.map((l) => ({ ...l, instituicao: "Prefeitura Municipal de Senhor do Bonfim - BA" }));
}

describe("lerRgfAnexo1", () => {
  it("lê despesa dos 12 meses, DTP, percentual e limites", () => {
    const r = lerRgfAnexo1(rgfSenhorDoBonfim(), { exercicio: 2025, periodo: 3, periodicidade: "Q", simplificado: false });
    expect(r).toMatchObject({
      despesaBruta: 179041445,
      pessoalAtivo: 165342715.97,
      terceirizacaoSubstitutiva: 13698729.03,
      dtpPercentual: 45.21,
      limitePrudencial: 174969846,
      limitePrudencialPercentual: 51.3,
      rotuloPeriodo: "3º quadrimestre de 2025",
    });
  });

  it("põe o mês certo em cada coluna: o 3º quadrimestre vai de janeiro a dezembro", () => {
    const r = lerRgfAnexo1(rgfSenhorDoBonfim(), { exercicio: 2025, periodo: 3, periodicidade: "Q", simplificado: false })!;
    expect(r.meses[0]).toMatchObject({ competencia: "2025-01", bruta: 7094862.06 });
    expect(r.meses[11]).toMatchObject({ competencia: "2025-12", bruta: 30057353.37 });
    expect(r.meses[5].bruta).toBeNull();
  });

  it("no 1º semestre a janela termina em junho e começa em julho do ano anterior", () => {
    const r = lerRgfAnexo1(rgfSenhorDoBonfim(), { exercicio: 2026, periodo: 1, periodicidade: "S", simplificado: true })!;
    expect(r.meses[0].competencia).toBe("2025-07");
    expect(r.meses[11].competencia).toBe("2026-06");
  });

  it("ignora o RGF do consórcio entregue sob o mesmo município (o caso de Croatá/CE)", () => {
    const consorcio = [
      { cod_conta: "DespesaComPessoalBrutaConsorcioContratoDeRateio", conta: "DESPESA BRUTA COM PESSOAL (I)", coluna: DOZE, valor: 8449075.14, instituicao: "CONSORCIO PUBLICO DE SAUDE DA IBIAPABA - CPSI" },
    ];
    const r = lerRgfAnexo1([...consorcio, ...rgfSenhorDoBonfim()], { exercicio: 2025, periodo: 3, periodicidade: "Q", simplificado: false });
    expect(r?.instituicao).toBe("Prefeitura Municipal de Senhor do Bonfim - BA");
    expect(r?.despesaBruta).toBe(179041445);
  });

  it("devolve null quando o demonstrativo não traz a despesa bruta", () => {
    expect(lerRgfAnexo1([], { exercicio: 2025, periodo: 3, periodicidade: "Q", simplificado: false })).toBeNull();
  });

  it("rotula o período como o gestor fala dele", () => {
    expect(rotuloDoPeriodo("S", 2, 2024)).toBe("2º semestre de 2024");
  });
});

describe("lerDcaPessoal", () => {
  const L = "Despesas Liquidadas";
  const itens = [
    { coluna: L, cod_conta: "TotalDespesas", valor: 320696438.16 },
    { coluna: L, cod_conta: "DO3.1.00.00.00.00", valor: 139514884.92 },
    { coluna: L, cod_conta: "DO3.1.90.00.00.00", valor: 138733636.06 },
    { coluna: L, cod_conta: "DO3.1.90.04.00.00", valor: 11293376.1 },
    { coluna: L, cod_conta: "DO3.1.90.11.00.00", valor: 111917020.47 },
    { coluna: L, cod_conta: "DO3.1.90.13.00.00", valor: 12628520.51 },
    { coluna: L, cod_conta: "DO3.1.90.13.99.00", valor: 12628520.51 },
    { coluna: L, cod_conta: "DO3.1.91.13.00.00", valor: 1000 },
    { coluna: L, cod_conta: "DO3.3.90.04.00.00", valor: 741617.92 },
    { coluna: L, cod_conta: "DO3.3.90.34.00.00", valor: 11493039.16 },
    { coluna: L, cod_conta: "DO3.3.90.39.00.00", valor: 49657295.65 },
    { coluna: "Despesas Pagas", cod_conta: "DO3.3.90.39.00.00", valor: 1 },
  ];

  it("soma o elemento nas duas modalidades e não conta o subelemento duas vezes", () => {
    const d = lerDcaPessoal(itens, 2024)!;
    const patronais = d.elementosPessoal.find((e) => e.codigo === "13");
    expect(patronais?.valor).toBeCloseTo(12629520.51, 2);
    expect(d.elementosPessoal[0].codigo).toBe("11");
  });

  it("acha a terceirização substitutiva mesmo lançada no grupo 3.3", () => {
    const d = lerDcaPessoal(itens, 2024)!;
    expect(d.terceirizacaoElemento34).toBeCloseTo(11493039.16, 2);
    expect(d.contratacaoTemporaria).toBeCloseTo(12034994.02, 2);
    expect(d.servicosTerceirosPJ).toBeCloseTo(49657295.65, 2);
  });

  it("devolve null sem a coluna de liquidadas", () => {
    expect(lerDcaPessoal([{ coluna: "Despesas Pagas", cod_conta: "TotalDespesas", valor: 1 }], 2024)).toBeNull();
  });
});

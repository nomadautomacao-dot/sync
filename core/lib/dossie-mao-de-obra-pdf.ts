import { imprimirDossie } from "./dossie-folha-pdf";

/**
 * Renderiza o Dossiê da Mão de Obra em PDF, com os contratos do Dossiê da
 * Folha: cada contrato achado no PNCP é uma `tr.contratacao` (completude), e o
 * sumário de altura fixa não pode transbordar (caber).
 */
export async function generateDossieMaoDeObraPdf(
  htmlContent: string,
  municipalitySlug: string,
  contratosEsperados: number,
  publico: "prefeitura" | "equipe" = "prefeitura",
): Promise<{ pdfBuffer: Buffer; filename: string; paginas: number }> {
  const { pdfBuffer, paginas } = await imprimirDossie(htmlContent, municipalitySlug, contratosEsperados);
  return {
    pdfBuffer,
    filename: publico === "equipe" ? `DOSSIE_MAO_DE_OBRA_${municipalitySlug}_EQUIPE.pdf` : `DIAGNOSTICO_MAO_DE_OBRA_${municipalitySlug}.pdf`,
    paginas,
  };
}

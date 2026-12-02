import { chromium, type Browser } from "playwright";

import { applyReportVisualTheme } from "./report-visual-theme";

/**
 * Renderiza o Dossiê da Folha em PDF.
 *
 * Dois contratos, conferidos antes de imprimir:
 *
 * - **Completude**, como nos outros dossiês: cada contratação achada no PNCP é
 *   uma `tr.contratacao`. Um inventário de concorrentes que perdesse linhas em
 *   silêncio diria "ninguém faz a folha" sobre um município que tem prestador.
 * - **Caber**, na folha fixa do sumário: ela tem `overflow:hidden`, e conteúdo
 *   que passa da altura some do PDF em vez de transbordar. Medir é o único
 *   jeito de saber.
 */
export async function generateDossieFolhaPdf(
  htmlContent: string,
  municipalitySlug: string,
  contratacoesEsperadas: number,
  publico: "prefeitura" | "equipe" = "prefeitura",
): Promise<{ pdfBuffer: Buffer; filename: string; paginas: number }> {
  const { pdfBuffer, paginas } = await imprimirDossie(htmlContent, municipalitySlug, contratacoesEsperadas);
  return {
    pdfBuffer,
    filename: publico === "equipe" ? `DOSSIE_FOLHA_${municipalitySlug}_EQUIPE.pdf` : `DIAGNOSTICO_FOLHA_${municipalitySlug}.pdf`,
    paginas,
  };
}

/** Os dois contratos — completude e caber — valem para todo dossiê com este HTML. */
export async function imprimirDossie(
  htmlContent: string,
  municipalitySlug: string,
  contratacoesEsperadas: number,
): Promise<{ pdfBuffer: Buffer; paginas: number }> {
  let browser: Browser | null = null;
  try {
    browser = await chromium.launch({ args: ["--no-sandbox", "--disable-setuid-sandbox"] });
    const page = await browser.newPage({ viewport: { width: 816, height: 1056 } });
    await page.setContent(htmlContent, { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts?.ready);
    await applyReportVisualTheme(page, municipalitySlug);

    const linhas = await page.locator("tr.contratacao").count();
    if (linhas !== contratacoesEsperadas) {
      throw new Error(`O dossiê imprimiu ${linhas} contratações; a varredura do PNCP achou ${contratacoesEsperadas}.`);
    }

    const excesso = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("section.page.content .body")]
        .map((b) => b.scrollHeight - b.clientHeight)
        .filter((px) => px > 2),
    );
    if (excesso.length > 0) {
      throw new Error(`O sumário do dossiê passa da folha em ${excesso.join(", ")} px — o conteúdo seria cortado.`);
    }

    const pdfBytes = await page.pdf({
      format: "Letter",
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: false,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    });
    const paginas = (pdfBytes.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    return { pdfBuffer: Buffer.from(pdfBytes), paginas };
  } finally {
    await browser?.close();
  }
}

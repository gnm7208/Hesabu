import { paymentsFromCsv, paymentsFromPages, type PageText, type StatementPayment } from "./statement";

export class StatementError extends Error {
  /** The file is locked, so ask for its password rather than for another file. */
  needsPassword: boolean;
  constructor(message: string, needsPassword = false) {
    super(message);
    this.needsPassword = needsPassword;
  }
}

const MAX_BYTES = 15 * 1024 * 1024;

/** Reads a statement on this device. Neither the file nor its password is sent anywhere. */
export async function readStatement(file: File, password: string): Promise<StatementPayment[]> {
  if (file.size > MAX_BYTES) throw new StatementError("That file is too large to be a statement.");
  const start = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const isPdf = new TextDecoder("latin1").decode(start).includes("%PDF-");
  const payments = isPdf
    ? paymentsFromPages(await readPdf(file, password))
    : paymentsFromCsv(await file.text());
  if (!payments) {
    throw new StatementError(
      "No statement table found in that file. Choose the PDF or CSV statement from M-PESA.",
    );
  }
  return payments;
}

async function readPdf(file: File, password: string): Promise<PageText[][]> {
  // Large, and most visits never open a statement, so it is only fetched here.
  const [pdfjs, worker] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
  ]).catch(() => {
    throw new StatementError("Could not load the PDF reader. Check your connection and try again.");
  });
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;

  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    password: password || undefined,
  });
  try {
    const pdf = await task.promise;
    const pages: PageText[][] = [];
    for (let number = 1; number <= pdf.numPages; number += 1) {
      const page = await pdf.getPage(number);
      const height = page.getViewport({ scale: 1 }).height;
      const { items } = await page.getTextContent();
      pages.push(
        items.flatMap((item) =>
          "str" in item && item.str.trim()
            ? [{ text: item.str, x: item.transform[4], width: item.width, y: height - item.transform[5] }]
            : [],
        ),
      );
    }
    return pages;
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      throw new StatementError(
        password ? "That password did not open the statement." : "This statement is locked.",
        true,
      );
    }
    throw new StatementError("That PDF could not be read. Download the statement again and retry.");
  } finally {
    void task.destroy();
  }
}

import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import mammoth from "mammoth";

const execFileAsync = promisify(execFile);

export async function extractDocumentText(
  buffer: Buffer,
  fileType: string,
): Promise<string> {
  if (fileType === "txt" || fileType === "markdown") {
    return buffer.toString("utf8");
  }
  if (fileType === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }
  if (fileType === "pdf") {
    const filePath = join(tmpdir(), `patternai-${randomUUID()}.pdf`);
    await fs.writeFile(filePath, buffer);
    try {
      const result = await execFileAsync("pdftotext", [filePath, "-"], {
        maxBuffer: 24 * 1024 * 1024,
      });
      return result.stdout;
    } finally {
      await fs.rm(filePath, { force: true });
    }
  }
  return buffer.toString("utf8");
}
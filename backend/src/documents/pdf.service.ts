import { BadRequestException, Injectable } from '@nestjs/common';
import { PageText } from './chunker';

// pdfjs-dist 3.x ships a CommonJS "legacy" build that runs on Node without a canvas.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');

@Injectable()
export class PdfService {
  /** Extract text page by page. Throws BadRequest for unreadable, encrypted or oversized PDFs. */
  async extractPages(buffer: Buffer, maxPages: number): Promise<PageText[]> {
    let doc: any;
    try {
      doc = await pdfjs.getDocument({
        data: new Uint8Array(buffer),
        useSystemFonts: true,
        disableFontFace: true,
        isEvalSupported: false,
        verbosity: 0,
      }).promise;
    } catch (e: any) {
      if (e?.name === 'PasswordException') throw new BadRequestException('This PDF is password protected. Remove the password and upload it again.');
      throw new BadRequestException('This file could not be read as a PDF.');
    }
    try {
      if (doc.numPages > maxPages) throw new BadRequestException(`This PDF has ${doc.numPages} pages. The limit is ${maxPages}.`);
      const pages: PageText[] = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        const text = content.items.map((it: any) => (it.str ?? '') + (it.hasEOL ? '\n' : ' ')).join('');
        pages.push({ page: p, text });
        page.cleanup();
      }
      return pages;
    } finally {
      await doc.destroy();
    }
  }
}

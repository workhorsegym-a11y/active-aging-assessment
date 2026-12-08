import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

/**
 * Builds a letter-size PDF of the client report (#printReport) in the browser.
 * Nothing is uploaded: the report is drawn to a canvas locally and turned into
 * a PDF Blob, which the caller shares or downloads.
 *
 * The report is cloned into an off-screen box of fixed width so the PDF looks
 * the same whether the coach is on a phone, iPad or desktop. Page breaks are
 * placed between elements and never inside a `.break-inside-avoid` card.
 */

const RENDER_WIDTH = 760; // px width the report is laid out at
const PAGE_W = 612; // US Letter in points
const PAGE_H = 792;
const MARGIN = 36; // 0.5in
const SCALE = 2; // canvas pixels per CSS pixel (sharpness)

export async function buildReportPdf(source: HTMLElement): Promise<Blob> {
  const holder = document.createElement("div");
  holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${RENDER_WIDTH}px;background:#ffffff;`;
  const clone = source.cloneNode(true) as HTMLElement;
  clone.removeAttribute("id");
  clone.style.position = "static";
  clone.style.width = `${RENDER_WIDTH}px`;
  holder.appendChild(clone);
  document.body.appendChild(holder);

  try {
    const base = clone.getBoundingClientRect().top;
    const totalHeight = clone.scrollHeight;

    // Vertical ranges that must not be split across pages.
    const keepTogether = Array.from(
      clone.querySelectorAll<HTMLElement>(".break-inside-avoid"),
    ).map((el) => {
      const r = el.getBoundingClientRect();
      return [r.top - base, r.bottom - base] as const;
    });

    // Candidate cut lines: just below the bottom of any element, unless that
    // line falls inside a keep-together card.
    const cutSet = new Set<number>();
    clone.querySelectorAll<HTMLElement>("*").forEach((el) => {
      const y = Math.ceil(el.getBoundingClientRect().bottom - base) + 1;
      if (y <= 0 || y >= totalHeight) return;
      if (keepTogether.some(([top, bottom]) => y > top && y < bottom)) return;
      cutSet.add(y);
    });
    const cuts = Array.from(cutSet).sort((a, b) => a - b);

    const canvas = await html2canvas(clone, {
      scale: SCALE,
      backgroundColor: "#ffffff",
      useCORS: true,
      logging: false,
      windowWidth: 1280,
    });

    const contentW = PAGE_W - MARGIN * 2;
    const ptPerPx = contentW / RENDER_WIDTH;
    const pageHeightPx = Math.floor((PAGE_H - MARGIN * 2) / ptPerPx);

    const pdf = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait" });
    let start = 0;
    let first = true;
    while (start < totalHeight - 1) {
      const limit = start + pageHeightPx;
      let end: number;
      if (limit >= totalHeight) {
        end = totalHeight;
      } else {
        // Latest safe cut that still leaves a reasonably full page; otherwise
        // a hard cut at the page limit (only for a card taller than a page).
        const safe = cuts.filter((c) => c > start + pageHeightPx * 0.3 && c <= limit);
        end = safe.length ? safe[safe.length - 1] : limit;
      }

      const sliceH = end - start;
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = Math.round(sliceH * SCALE);
      const ctx = slice.getContext("2d");
      if (!ctx) throw new Error("Canvas not supported");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(
        canvas,
        0,
        Math.round(start * SCALE),
        canvas.width,
        slice.height,
        0,
        0,
        slice.width,
        slice.height,
      );

      if (!first) pdf.addPage();
      first = false;
      pdf.addImage(
        slice.toDataURL("image/jpeg", 0.92),
        "JPEG",
        MARGIN,
        MARGIN,
        contentW,
        sliceH * ptPerPx,
      );
      start = end;
    }

    return pdf.output("blob");
  } finally {
    holder.remove();
  }
}

export function reportPdfFileName(clientName: string, date: string): string {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "").trim();
  const parts = ["FSF Assessment", clean(clientName), clean(date)].filter(Boolean);
  return `${parts.join(" - ")}.pdf`;
}

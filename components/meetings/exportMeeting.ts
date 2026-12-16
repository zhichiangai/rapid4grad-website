import { zipSync, strToU8 } from "fflate";
import type { MeetingIntelligenceAnalysis } from "@/lib/meeting-intelligence/meeting-intelligence-domain";
export function exportMeeting(
  text: string,
  analysis: MeetingIntelligenceAnalysis | null | undefined,
  chosen: boolean[],
) {
  const lines = [
    "Meeting 紀錄",
    ...(analysis
      ? [
          "摘要",
          analysis.summary,
          "決定",
          ...analysis.decisions,
          "已勾選的下一步",
          ...analysis.suggestedActions
            .filter((_, i) => chosen[i])
            .map((a) => a.title + " " + (a.dueDate ?? "")),
        ]
      : []),
    "逐字稿",
    text,
  ];
  const body = lines
    .join("\n")
    .split(/\r?\n/)
    .map(
      (line, i) =>
        "<w:p><w:r>" +
        (i === 0 ? '<w:rPr><w:b/><w:sz w:val="36"/></w:rPr>' : "") +
        '<w:t xml:space="preserve">' +
        line
          .replace(/\p{Cc}/gu, "")
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;") +
        "</w:t></w:r></w:p>",
    )
    .join("");
  const bytes = zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    ),
    "_rels/.rels": strToU8(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    ),
    "word/document.xml": strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
        body +
        "</w:body></w:document>",
    ),
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(bytes)], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    }),
  );
  a.download = "RAPID-Meeting.docx";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

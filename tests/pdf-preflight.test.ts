import assert from "node:assert/strict";
import test from "node:test";
import { hasReadablePdf, readable } from "../lib/documents/readable";

function pdf(content:string){
 let file="%PDF-1.4\n";
 const offsets:number[]=[];
 for(const obj of [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
  "<< /Length "+content.length+" >>\nstream\n"+content+"\nendstream",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"
 ]){
  offsets.push(file.length);
  file+=offsets.length+" 0 obj\n"+obj+"\nendobj\n";
 }
 const start=file.length;
 file+="xref\n0 6\n0000000000 65535 f \n"+offsets.map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("");
 return Buffer.from(file+"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF");
}
test("draft and PDF preflight: text, no text layer and corrupt input",async()=>{
 assert.equal(readable("學術研究需要有可以重現的具體實驗方法"),true);
 assert.equal(readable("..."),false);
 assert.equal(await hasReadablePdf(pdf("BT /F1 12 Tf 20 120 Td (Research evidence and data) Tj ET")),true);
 assert.equal(await hasReadablePdf(pdf("0 0 100 200 re f")),false);
 assert.equal(await hasReadablePdf(Buffer.from("%PDF-1.4")),false);
});

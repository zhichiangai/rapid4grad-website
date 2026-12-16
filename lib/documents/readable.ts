import { extractText } from "unpdf";

export function readable(text: string) {
  return (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 12;
}
export async function hasReadablePdf(bytes: Uint8Array) {
  try {
    const { text } = await extractText(new Uint8Array(bytes), {
      mergePages: true,
    });
    return readable(text);
  } catch {
    return false;
  }
}

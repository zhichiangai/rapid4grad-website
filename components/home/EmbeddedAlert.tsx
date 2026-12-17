"use client";
import { useEffect, useState } from "react";
export function EmbeddedAlert() {
  const [show, set] = useState(false);
  useEffect(() => {
    set(
      /Line\/|Instagram|Threads|Barcelona|FBAN|FBAV/i.test(navigator.userAgent),
    );
  }, []);
  return show ? (
    <aside className="border-b border-amber-300/30 bg-amber-950 p-4 text-center text-sm text-amber-100">
      正在使用內建瀏覽器。請用 Email
      登入，或從選單選擇「以外部瀏覽器開啟」，再使用 Google 登入。
    </aside>
  ) : null;
}

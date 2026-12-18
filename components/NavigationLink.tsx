"use client";

import Link, { useLinkStatus } from "next/link";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { createPortal } from "react-dom";

function Progress() {
  const { pending } = useLinkStatus();
  return pending ? createPortal(
    <div role="status" className="pointer-events-none fixed inset-x-0 top-0 z-[9999] h-1 bg-cyan-300 motion-safe:animate-pulse">
      <span className="sr-only">載入中…</span>
    </div>, document.body
  ) : null;
}

// Warm only likely destinations, never a lesson player or a mutation.
export default function NavigationLink({ children, ...props }: ComponentProps<typeof Link>) {
  const [intent, setIntent] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const cancel = () => clearTimeout(timer.current);
  useEffect(() => cancel, []);
  const warm = () => {
    cancel();
    if (/^\/(admin\/course(\?view=(analytics|versions))?|dashboard(\?view=projects|\/meetings|\/ai-command))$/.test(String(props.href))) {
      timer.current = setTimeout(() => setIntent(true), 120);
    }
  };
  return <Link onMouseEnter={warm} onMouseLeave={cancel} onFocus={warm} onBlur={cancel}
    prefetch={intent} {...props}>{children}<Progress /></Link>;
}

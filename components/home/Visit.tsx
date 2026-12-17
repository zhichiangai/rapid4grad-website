"use client";
import { useEffect } from "react";
export default function Visit() {
  useEffect(() => {
    void fetch("/api/quiz/event", {
      method: "POST",
      body: "visit",
      keepalive: true,
    }).catch(() => {});
  }, []);
  return null;
}

"use client";

import { useEffect } from "react";
import { toast, Toaster } from "@/components/toast";

export default function AccountDeletedToast({ text, label }: { text: string; label: string }) {
  useEffect(() => {
    toast({ kind: "done", text });
  }, [text]);
  return <Toaster label={label} />;
}

"use client";

import { useEffect } from "react";
import { toast } from "@/components/toast";

export default function AccountDeletedToast({ text }: { text: string }) {
  useEffect(() => toast({ kind: "done", text }), [text]);
  return null;
}

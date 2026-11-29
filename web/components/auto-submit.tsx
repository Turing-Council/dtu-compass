"use client";

import { useEffect } from "react";

/**
 * Progressive enhancement for a GET form: submit as soon as a checkbox or select changes, and leave
 * empty fields out of the URL. Without JS the form still works through its submit button.
 */
export function AutoSubmit({ formId }: { formId: string }) {
  useEffect(() => {
    const form = document.getElementById(formId);
    if (!(form instanceof HTMLFormElement)) return;
    const onChange = (e: Event) => {
      const t = e.target as HTMLElement;
      if (t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type === "checkbox")) form.requestSubmit();
    };
    const onFormData = (e: FormDataEvent) => {
      for (const [key, value] of [...e.formData]) if (value === "") e.formData.delete(key);
    };
    form.addEventListener("change", onChange);
    form.addEventListener("formdata", onFormData);
    return () => {
      form.removeEventListener("change", onChange);
      form.removeEventListener("formdata", onFormData);
    };
  }, [formId]);
  return null;
}

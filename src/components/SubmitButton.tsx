"use client";
import { useFormStatus } from "react-dom";

export function SubmitButton({ children, busy = "Saving…", className = "btn btn-pri", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { busy?: string }) {
  const { pending } = useFormStatus();
  return <button {...rest} className={className} disabled={pending || rest.disabled}>{pending ? busy : children}</button>;
}

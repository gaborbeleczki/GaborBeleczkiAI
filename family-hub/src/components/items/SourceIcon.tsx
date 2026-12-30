import { Mail, MessagesSquare } from "lucide-react";
import type { SourceLink } from "@/lib/source-link";

export function SourceIcon({ kind, className }: { kind: SourceLink["kind"]; className?: string }) {
  return kind === "facebook" ? <MessagesSquare className={className} /> : <Mail className={className} />;
}

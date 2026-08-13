import type { ReactNode } from "react";
import { AdminSessionProvider } from "@/lib/session";
import { AdminGate } from "@/components/admin-gate";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <AdminSessionProvider><AdminGate>{children}</AdminGate></AdminSessionProvider>;
}

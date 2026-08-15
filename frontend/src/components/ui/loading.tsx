import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

function Spinner({ className, size = 20 }: { className?: string; size?: number }) {
  return <Loader2 className={cn("animate-spin text-muted-foreground", className)} size={size} aria-hidden="true" />;
}

function FullPageLoading({ label = "Đang tải…" }: { label?: string }) {
  return (
    <div className="min-h-screen grid place-content-center justify-items-center gap-3 text-muted-foreground">
      <Spinner size={28} />
      <p className="text-xs font-semibold">{label}</p>
    </div>
  );
}

export { Spinner, FullPageLoading };

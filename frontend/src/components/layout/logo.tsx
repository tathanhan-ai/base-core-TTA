import { Globe } from "lucide-react";
import { cn } from "@/lib/utils";

const sizes = {
  sm: { box: "w-8 h-8", icon: 16, text: "text-sm" },
  md: { box: "w-10 h-10", icon: 20, text: "text-lg" },
  lg: { box: "w-11 h-11", icon: 24, text: "text-xl" },
};

function Logo({ size = "md", className }: { size?: keyof typeof sizes; className?: string }) {
  const s = sizes[size];
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div className={cn("rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 p-0.5", s.box)}>
        <div className="w-full h-full bg-slate-900 rounded-[14px] flex items-center justify-center">
          <Globe className="text-cyan-400" size={s.icon} />
        </div>
      </div>
      <span className={cn("font-black tracking-tight", s.text)}>AirLink</span>
    </div>
  );
}

export { Logo };

import { Globe2, ShieldCheck, Zap } from "lucide-react";
import { Logo } from "@/components/layout/logo";
import { Button } from "@/components/ui/button";
import { getHealth } from "@/apis/health.api";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const health = await getHealth().catch(() => null);

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="flex items-center justify-between px-6 py-5 border-b border-slate-200 bg-white">
        <Logo />
        <div className="flex items-center gap-2">
          <Button variant="ghost" asChild>
            <a href="/login">Đăng nhập</a>
          </Button>
          <Button asChild>
            <a href="/register">Tạo tài khoản</a>
          </Button>
        </div>
      </header>

      <section className="max-w-3xl mx-auto text-center px-6 py-20">
        <p className="text-xs font-extrabold tracking-widest text-indigo-600 uppercase mb-3">Kết nối toàn cầu</p>
        <h1 className="text-4xl font-bold mb-4">eSIM du lịch, kích hoạt tức thì</h1>
        <p className="text-slate-500 mb-8">Khung frontend đã kết nối backend thành công — sẵn sàng để phát triển tiếp.</p>
        <div className="flex justify-center gap-3">
          {[
            { icon: Zap, label: "Kích hoạt tức thì" },
            { icon: Globe2, label: "190+ quốc gia" },
            { icon: ShieldCheck, label: "Bảo mật" },
          ].map(({ icon: Icon, label }) => (
            <span key={label} className="flex items-center gap-2 px-3 py-2 rounded-full bg-white border border-slate-200 text-xs font-semibold">
              <Icon size={14} className="text-indigo-600" /> {label}
            </span>
          ))}
        </div>
      </section>

      <section className="max-w-md mx-auto px-6 pb-20">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-xs">
          <p className="font-bold mb-2">Trạng thái backend</p>
          {health ? (
            <pre className="text-emerald-700 bg-emerald-50 rounded-lg p-3 overflow-x-auto">{JSON.stringify(health, null, 2)}</pre>
          ) : (
            <p className="text-red-600">Không kết nối được backend ({process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000"}).</p>
          )}
        </div>
      </section>
    </main>
  );
}

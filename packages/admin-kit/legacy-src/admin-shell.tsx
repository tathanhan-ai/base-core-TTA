"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck,
  CalendarClock,
  FileText,
  Home,
  LayoutDashboard,
  LogOut,
  Newspaper,
  Package,
  ShoppingCart,
  Stethoscope,
  Tags,
  Users,
} from "lucide-react";
import {
  ADMIN_TOKEN_KEY,
  ADMIN_USER_KEY,
  AdminUser,
  adminApi,
  clearAdminSession,
} from "@/lib/api";

const navItems = [
  { href: "/dashboard", label: "Tong quan", icon: LayoutDashboard },
  { href: "/products", label: "San pham", icon: Package },
  { href: "/categories", label: "Danh muc", icon: Tags },
  { href: "/orders", label: "Don hang", icon: ShoppingCart },
  { href: "/users", label: "Khach hang", icon: Users },
  { href: "/appointments", label: "Lich tu van", icon: CalendarClock },
  { href: "/doctors", label: "Chuyen gia", icon: Stethoscope },
  { href: "/memberships", label: "Goi hoi vien", icon: BadgeCheck },
  { href: "/articles", label: "Bai viet", icon: Newspaper },
  { href: "/content", label: "Noi dung", icon: FileText },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [ready, setReady] = useState(false);
  const isLogin = pathname === "/login";

  useEffect(() => {
    if (isLogin) {
      setReady(true);
      return;
    }

    const token = localStorage.getItem(ADMIN_TOKEN_KEY);

    if (!token) {
      clearAdminSession();
      router.replace("/login");
      return;
    }

    const verifySession = async () => {
      try {
        const currentUser = await adminApi.get<AdminUser>("/auth/me");

        if (currentUser.role !== "admin") {
          clearAdminSession();
          router.replace("/login");
          return;
        }

        localStorage.setItem(ADMIN_USER_KEY, JSON.stringify(currentUser));
        setUser(currentUser);
        setReady(true);
      } catch {
        clearAdminSession();
        router.replace("/login");
      }
    };

    verifySession();
  }, [isLogin, router]);

  const pageTitle = useMemo(() => {
    return navItems.find((item) => pathname.startsWith(item.href))?.label || "Quan tri";
  }, [pathname]);

  const logout = () => {
    clearAdminSession();
    router.replace("/login");
  };

  if (isLogin) {
    return <>{children}</>;
  }

  if (!ready) {
    return (
      <main className="grid min-h-screen place-items-center bg-background">
        <div className="rounded-lg border border-border bg-card px-5 py-4 text-sm text-muted-foreground shadow-sm">
          Dang kiem tra phien quan tri...
        </div>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 hidden w-72 border-r border-border bg-card lg:block">
        <div className="flex h-20 items-center gap-3 border-b border-border px-5">
          <Image
            src="/angiagreen-logo.jpg"
            alt="An Gia Green"
            width={44}
            height={44}
            className="rounded-full border border-primary-soft object-cover"
          />
          <div>
            <p className="text-sm font-semibold text-primary">AN GIA GREEN</p>
            <p className="text-xs text-muted-foreground">Admin Operations</p>
          </div>
        </div>

        <nav className="space-y-1 px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition ${
                  active
                    ? "bg-primary text-white"
                    : "text-foreground hover:bg-primary-soft hover:text-primary"
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="lg:pl-72">
        <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
          <div className="flex min-h-16 items-center justify-between gap-4 px-4 py-3 lg:px-6">
            <div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Home className="h-3.5 w-3.5" />
                <span>angiagreen_admin</span>
              </div>
              <h1 className="mt-1 text-xl font-semibold text-foreground">{pageTitle}</h1>
            </div>

            <div className="flex items-center gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-sm font-medium">{user?.name}</p>
                <p className="text-xs text-muted-foreground">{user?.email}</p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-white px-3 text-sm font-medium text-foreground transition hover:border-primary hover:text-primary"
              >
                <LogOut className="h-4 w-4" />
                Thoat
              </button>
            </div>
          </div>

          <nav className="flex gap-2 overflow-x-auto border-t border-border px-4 py-2 lg:hidden">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-md px-3 text-sm ${
                    active ? "bg-primary text-white" : "bg-primary-soft text-primary"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </header>

        <main className="px-4 py-6 lg:px-6">{children}</main>
      </div>
    </div>
  );
}

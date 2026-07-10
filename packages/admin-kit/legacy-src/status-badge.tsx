const statusClass: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 ring-amber-200",
  confirmed: "bg-blue-50 text-blue-700 ring-blue-200",
  shipping: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  delivered: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  cancelled: "bg-red-50 text-red-700 ring-red-200",
  unpaid: "bg-zinc-50 text-zinc-700 ring-zinc-200",
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  failed: "bg-red-50 text-red-700 ring-red-200",
  refunded: "bg-purple-50 text-purple-700 ring-purple-200",
  draft: "bg-slate-50 text-slate-700 ring-slate-200",
  published: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  admin: "bg-primary-soft text-primary ring-primary/20",
  doctor: "bg-blue-50 text-blue-700 ring-blue-200",
  customer: "bg-zinc-50 text-zinc-700 ring-zinc-200",
};

const statusLabel: Record<string, string> = {
  pending: "Cho xu ly",
  confirmed: "Da xac nhan",
  shipping: "Dang giao",
  delivered: "Da giao",
  completed: "Hoan tat",
  cancelled: "Da huy",
  unpaid: "Chua thanh toan",
  paid: "Da thanh toan",
  failed: "That bai",
  refunded: "Hoan tien",
  draft: "Nhap",
  published: "Xuat ban",
  admin: "Admin",
  doctor: "Doctor",
  customer: "Khach hang",
};

export function StatusBadge({ value }: { value?: string }) {
  if (!value) {
    return null;
  }

  return (
    <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ring-1 ${statusClass[value] || "bg-zinc-50 text-zinc-700 ring-zinc-200"}`}>
      {statusLabel[value] || value}
    </span>
  );
}

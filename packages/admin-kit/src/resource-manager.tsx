import { ReactNode, useEffect, useMemo, useState } from "react";
import { Edit3, Plus, RefreshCcw, Search, Trash2, X } from "lucide-react";

export type AdminApi = {
  get: <T>(path: string) => Promise<T>;
  post: <T>(path: string, body: unknown) => Promise<T>;
  put: <T>(path: string, body: unknown) => Promise<T>;
  patch: <T>(path: string, body: unknown) => Promise<T>;
  delete: <T>(path: string) => Promise<T>;
};

export type Option = {
  label: string;
  value: string;
};

export type ResourceField = {
  name: string;
  label: string;
  type: "text" | "number" | "textarea" | "select" | "boolean" | "tags" | "json";
  required?: boolean;
  readOnly?: boolean;
  options?: Option[];
};

export type ResourceColumn<T> = {
  label: string;
  render: (item: T) => ReactNode;
};

export type ResourceManagerProps<T extends Record<string, any>> = {
  api: AdminApi;
  title: string;
  endpoint: string;
  idKey?: string;
  columns: ResourceColumn<T>[];
  fields: ResourceField[];
  defaultValues: Record<string, any>;
  canCreate?: boolean;
  canDelete?: boolean;
  updateMethod?: "put" | "patch";
};

type PaginatedResponse<T> = {
  items: T[];
  pagination?: {
    totalPages?: number;
  };
};

const fromLines = (value: unknown) =>
  String(value || "")
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);

const cloneValue = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

export function ResourceManager<T extends Record<string, any>>({
  api,
  title,
  endpoint,
  idKey = "id",
  columns,
  fields,
  defaultValues,
  canCreate = true,
  canDelete = true,
  updateMethod = "put",
}: ResourceManagerProps<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<T | null>(null);
  const [formData, setFormData] = useState<Record<string, any>>({});

  const visibleFields = useMemo(() => fields.filter((field) => !field.readOnly), [fields]);

  const loadItems = async () => {
    setLoading(true);
    setError("");

    try {
      const query = new URLSearchParams({
        page: String(page),
        limit: "12",
      });

      if (search) {
        query.set("search", search);
      }

      const data = await api.get<T[] | PaginatedResponse<T>>(`${endpoint}?${query}`);

      if (Array.isArray(data)) {
        setItems(data);
        setTotalPages(1);
      } else {
        setItems(data.items);
        setTotalPages(data.pagination?.totalPages || 1);
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Cannot load data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, [page]);

  const openCreate = () => {
    setEditing(null);
    setFormData(cloneValue(defaultValues));
    setDrawerOpen(true);
  };

  const openEdit = (item: T) => {
    setEditing(item);
    setFormData({ ...cloneValue(defaultValues), ...cloneValue(item) });
    setDrawerOpen(true);
  };

  const buildPayload = () => {
    const payload: Record<string, any> = {};

    visibleFields.forEach((field) => {
      const value = formData[field.name];

      if (field.type === "number") {
        payload[field.name] = value === "" || value === undefined ? undefined : Number(value);
        return;
      }

      if (field.type === "boolean") {
        payload[field.name] = Boolean(value);
        return;
      }

      if (field.type === "tags") {
        payload[field.name] = Array.isArray(value) ? value : fromLines(value);
        return;
      }

      if (field.type === "json") {
        payload[field.name] = typeof value === "string" && value ? JSON.parse(value) : value;
        return;
      }

      if (value !== "" && value !== undefined && value !== null) {
        payload[field.name] = value;
      }
    });

    return payload;
  };

  const save = async () => {
    setSaving(true);
    setError("");

    try {
      const payload = buildPayload();

      if (editing) {
        const id = editing[idKey];
        if (updateMethod === "patch") {
          await api.patch(`${endpoint}/${id}`, payload);
        } else {
          await api.put(`${endpoint}/${id}`, payload);
        }
      } else {
        await api.post(endpoint, payload);
      }

      setDrawerOpen(false);
      await loadItems();
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Cannot save data");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: T) => {
    const id = item[idKey];
    if (!window.confirm(`Delete ${id}?`)) {
      return;
    }

    await api.delete(`${endpoint}/${id}`);
    await loadItems();
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <h2 className="text-2xl font-semibold">{title}</h2>
        <div className="flex gap-2">
          <button type="button" onClick={loadItems} className="inline-flex h-10 items-center gap-2 rounded-md border px-3 text-sm">
            <RefreshCcw className="h-4 w-4" />
            Refresh
          </button>
          {canCreate ? (
            <button type="button" onClick={openCreate} className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-700 px-3 text-sm font-semibold text-white">
              <Plus className="h-4 w-4" />
              Create
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(event) => setSearch(event.target.value)} className="h-10 w-full rounded-md border pl-9 pr-3" />
        </div>
        <button type="button" onClick={loadItems} className="rounded-md border px-4 text-sm">
          Search
        </button>
      </div>

      {error ? <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null}

      <div className="overflow-hidden rounded-lg border bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr>
              {columns.map((column, index) => (
                <th key={index} className="px-4 py-3">{column.label}</th>
              ))}
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length + 1} className="px-4 py-10 text-center text-slate-500">Loading...</td>
              </tr>
            ) : items.length ? (
              items.map((item) => (
                <tr key={String(item[idKey])} className="border-t">
                  {columns.map((column, index) => (
                    <td key={index} className="px-4 py-3 align-top">{column.render(item)}</td>
                  ))}
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => openEdit(item)} className="grid h-8 w-8 place-items-center rounded-md border">
                        <Edit3 className="h-4 w-4" />
                      </button>
                      {canDelete ? (
                        <button type="button" onClick={() => remove(item)} className="grid h-8 w-8 place-items-center rounded-md border">
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={columns.length + 1} className="px-4 py-10 text-center text-slate-500">No data</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm">
        <span>Page {page} / {totalPages}</span>
        <div className="flex gap-2">
          <button type="button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))} className="rounded-md border px-3 py-2 disabled:opacity-50">Prev</button>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))} className="rounded-md border px-3 py-2 disabled:opacity-50">Next</button>
        </div>
      </div>

      {drawerOpen ? (
        <div className="fixed inset-0 z-50">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-black/25" onClick={() => setDrawerOpen(false)} />
          <div className="absolute right-0 top-0 flex h-full w-full max-w-xl flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <h3 className="text-lg font-semibold">{editing ? "Update" : "Create"} {title}</h3>
              <button type="button" onClick={() => setDrawerOpen(false)} className="grid h-9 w-9 place-items-center rounded-md border">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {visibleFields.map((field) => (
                <FieldInput key={field.name} field={field} value={formData[field.name]} onChange={(value) => setFormData((current) => ({ ...current, [field.name]: value }))} />
              ))}
            </div>
            <div className="flex justify-end gap-2 border-t px-5 py-4">
              <button type="button" onClick={() => setDrawerOpen(false)} className="rounded-md border px-4 py-2">Cancel</button>
              <button type="button" onClick={save} disabled={saving} className="rounded-md bg-emerald-700 px-4 py-2 font-semibold text-white disabled:opacity-60">
                {saving ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: ResourceField;
  value: any;
  onChange: (value: any) => void;
}) {
  const baseClass = "w-full rounded-md border px-3 py-2 text-sm";

  if (field.type === "boolean") {
    return (
      <label className="flex items-center justify-between rounded-md border px-3 py-2">
        <span>{field.label}</span>
        <input type="checkbox" checked={Boolean(value)} onChange={(event) => onChange(event.target.checked)} />
      </label>
    );
  }

  if (field.type === "select") {
    return (
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{field.label}</span>
        <select value={value || ""} onChange={(event) => onChange(event.target.value)} className={baseClass}>
          <option value="">Select</option>
          {(field.options || []).map((option) => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>
    );
  }

  if (field.type === "textarea" || field.type === "tags" || field.type === "json") {
    const displayValue = Array.isArray(value) ? value.join("\n") : field.type === "json" && typeof value !== "string" ? JSON.stringify(value ?? "", null, 2) : value || "";

    return (
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{field.label}</span>
        <textarea value={displayValue} onChange={(event) => onChange(event.target.value)} rows={4} className={baseClass} />
      </label>
    );
  }

  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{field.label}</span>
      <input value={value ?? ""} onChange={(event) => onChange(event.target.value)} type={field.type === "number" ? "number" : "text"} className={baseClass} />
    </label>
  );
}

"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import { Edit3, Plus, RefreshCcw, Search, Trash2, X } from "lucide-react";
import { adminApi, PaginatedResponse } from "@/lib/api";

export type Option = {
  label: string;
  value: string;
};

export type ResourceField = {
  name: string;
  label: string;
  type:
    | "text"
    | "number"
    | "textarea"
    | "select"
    | "boolean"
    | "tags"
    | "json"
    | "localized"
    | "localizedTextarea"
    | "localizedList"
    | "localizedArray"
    | "multiSelect";
  required?: boolean;
  createOnly?: boolean;
  readOnly?: boolean;
  rows?: number;
  placeholder?: string;
  options?: Option[];
};

export type ResourceColumn<T> = {
  label: string;
  render: (item: T) => ReactNode;
};

export type ResourceFilter = {
  name: string;
  label: string;
  options: Option[];
};

type ResourceManagerProps<T extends Record<string, any>> = {
  title: string;
  description: string;
  endpoint: string;
  listEndpoint?: string;
  idKey?: string;
  columns: ResourceColumn<T>[];
  fields: ResourceField[];
  defaultValues: Record<string, any>;
  filters?: ResourceFilter[];
  canCreate?: boolean;
  canDelete?: boolean;
  updateMethod?: "put" | "patch";
  createLabel?: string;
  emptyText?: string;
};

const languages = [
  { key: "vi", label: "VI" },
  { key: "en", label: "EN" },
  { key: "zh", label: "ZH" },
] as const;

const cloneValue = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

const encodeQuery = (params: Record<string, string | number | undefined>) => {
  const search = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  });

  const query = search.toString();
  return query ? `?${query}` : "";
};

const emptyLocalized = () => ({ vi: "", en: "", zh: "" });
const ensureLocalized = (value: any) => ({
  ...emptyLocalized(),
  ...(value && typeof value === "object" ? value : {}),
});

const toLines = (value: unknown) => (Array.isArray(value) ? value.join("\n") : "");
const fromLines = (value: unknown) => {
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }

  return String(value || "")
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
};

const localizedArrayToLines = (value: any, lang: "vi" | "en" | "zh") =>
  Array.isArray(value)
    ? value
        .map((item) => (item && typeof item === "object" ? item[lang] || "" : ""))
        .join("\n")
    : "";

const localizedArrayFromLines = (value: Record<"vi" | "en" | "zh", string>) => {
  const rows = {
    vi: fromLines(value.vi),
    en: fromLines(value.en),
    zh: fromLines(value.zh),
  };
  const max = Math.max(rows.vi.length, rows.en.length, rows.zh.length);

  return Array.from({ length: max }, (_, index) => ({
    vi: rows.vi[index] || rows.en[index] || rows.zh[index] || "",
    en: rows.en[index] || rows.vi[index] || rows.zh[index] || "",
    zh: rows.zh[index] || rows.vi[index] || rows.en[index] || "",
  }));
};

const localizedArrayLines = (value: any) => ({
  vi: localizedArrayToLines(value, "vi"),
  en: localizedArrayToLines(value, "en"),
  zh: localizedArrayToLines(value, "zh"),
});

export function ResourceManager<T extends Record<string, any>>({
  title,
  description,
  endpoint,
  listEndpoint,
  idKey = "id",
  columns,
  fields,
  defaultValues,
  filters = [],
  canCreate = true,
  canDelete = true,
  updateMethod = "put",
  createLabel = "Them moi",
  emptyText = "Chua co du lieu",
}: ResourceManagerProps<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [activeFilters, setActiveFilters] = useState<Record<string, string>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<T | null>(null);
  const [formData, setFormData] = useState<Record<string, any>>({});

  const visibleFields = useMemo(
    () => fields.filter((field) => !(editing && field.createOnly)),
    [editing, fields]
  );

  const loadItems = async () => {
    setLoading(true);
    setError("");

    try {
      const query = encodeQuery({
        page,
        limit: 12,
        search,
        ...activeFilters,
      });
      const data = await adminApi.get<T[] | PaginatedResponse<T>>(`${listEndpoint || endpoint}${query}`);

      if (Array.isArray(data)) {
        setItems(data);
        setTotalPages(1);
      } else {
        setItems(data.items);
        setTotalPages(data.pagination?.totalPages || 1);
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Khong tai duoc du lieu");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, activeFilters]);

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

  const setField = (name: string, value: any) => {
    setFormData((current) => ({ ...current, [name]: value }));
  };

  const buildPayload = () => {
    const payload: Record<string, any> = {};

    visibleFields.forEach((field) => {
      if (field.readOnly) {
        return;
      }

      const value = formData[field.name];

      if (field.type === "number") {
        if (value !== "" && value !== undefined && value !== null) {
          payload[field.name] = Number(value);
        }
        return;
      }

      if (field.type === "boolean") {
        payload[field.name] = Boolean(value);
        return;
      }

      if (field.type === "tags") {
        const tags = typeof value === "string" ? fromLines(value) : Array.isArray(value) ? value : [];
        if (tags.length || field.required) {
          payload[field.name] = tags;
        }
        return;
      }

      if (field.type === "localizedList") {
        const next = ensureLocalized(value);
        payload[field.name] = {
          vi: fromLines(next.vi),
          en: fromLines(next.en),
          zh: fromLines(next.zh),
        };
        return;
      }

      if (field.type === "localizedArray") {
        payload[field.name] = localizedArrayFromLines(ensureLocalized(value));
        return;
      }

      if (field.type === "json") {
        if (typeof value === "string" && value.trim()) {
          payload[field.name] = JSON.parse(value);
        } else if (value !== undefined && value !== null && value !== "") {
          payload[field.name] = value;
        }
        return;
      }

      if (field.type === "multiSelect") {
        payload[field.name] = Array.isArray(value) ? value : [];
        return;
      }

      if (field.type === "localized" || field.type === "localizedTextarea") {
        const next = ensureLocalized(value);
        if (next.vi || next.en || next.zh || field.required) {
          payload[field.name] = next;
        }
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
          await adminApi.patch(`${endpoint}/${id}`, payload);
        } else {
          await adminApi.put(`${endpoint}/${id}`, payload);
        }
      } else {
        await adminApi.post(endpoint, payload);
      }

      setDrawerOpen(false);
      await loadItems();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Khong luu duoc du lieu");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (item: T) => {
    const id = item[idKey];
    if (!window.confirm(`Xoa ${id}?`)) {
      return;
    }

    setError("");

    try {
      await adminApi.delete(`${endpoint}/${id}`);
      await loadItems();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Khong xoa duoc du lieu");
    }
  };

  const updateFilter = (name: string, value: string) => {
    setPage(1);
    setActiveFilters((current) => ({ ...current, [name]: value }));
  };

  const submitSearch = () => {
    setPage(1);
    loadItems();
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h2 className="text-2xl font-semibold">{title}</h2>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadItems}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium hover:border-primary hover:text-primary"
          >
            <RefreshCcw className="h-4 w-4" />
            Tai lai
          </button>
          {canCreate ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-3 text-sm font-semibold text-white hover:bg-primary-strong"
            >
              <Plus className="h-4 w-4" />
              {createLabel}
            </button>
          ) : null}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-card p-3 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  submitSearch();
                }
              }}
              placeholder="Tim kiem"
              className="h-10 w-full rounded-md border border-border bg-white pl-9 pr-3 outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
            />
          </div>

          {filters.map((filter) => (
            <select
              key={filter.name}
              value={activeFilters[filter.name] || ""}
              onChange={(event) => updateFilter(filter.name, event.target.value)}
              className="h-10 rounded-md border border-border bg-white px-3 text-sm outline-none focus:border-primary"
            >
              <option value="">{filter.label}</option>
              {filter.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ))}

          <button
            type="button"
            onClick={submitSearch}
            className="inline-flex h-10 items-center justify-center rounded-md bg-primary-soft px-4 text-sm font-semibold text-primary hover:bg-primary hover:text-white"
          >
            Loc
          </button>
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-lg border border-border bg-card shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                {columns.map((column, index) => (
                  <th key={index} className="px-4 py-3 font-semibold">
                    {column.label}
                  </th>
                ))}
                <th className="w-28 px-4 py-3 text-right font-semibold">Thao tac</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={columns.length + 1} className="px-4 py-12 text-center text-muted-foreground">
                    Dang tai du lieu...
                  </td>
                </tr>
              ) : items.length ? (
                items.map((item) => (
                  <tr key={String(item[idKey])} className="border-t border-border">
                    {columns.map((column, index) => (
                      <td key={index} className="px-4 py-3 align-top">
                        {column.render(item)}
                      </td>
                    ))}
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:border-primary hover:text-primary"
                          aria-label="Sua"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        {canDelete ? (
                          <button
                            type="button"
                            onClick={() => remove(item)}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground hover:border-danger hover:text-danger"
                            aria-label="Xoa"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={columns.length + 1} className="px-4 py-12 text-center text-muted-foreground">
                    {emptyText}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
          <span className="text-muted-foreground">
            Trang {page} / {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="h-9 rounded-md border border-border px-3 disabled:opacity-50"
            >
              Truoc
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              className="h-9 rounded-md border border-border px-3 disabled:opacity-50"
            >
              Sau
            </button>
          </div>
        </div>
      </div>

      {drawerOpen ? (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label="Dong"
            className="absolute inset-0 bg-black/25"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="absolute right-0 top-0 flex h-full w-full max-w-2xl flex-col bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  {editing ? "Cap nhat" : "Them moi"}
                </p>
                <h3 className="text-lg font-semibold">{title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border hover:border-primary hover:text-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {visibleFields.map((field) => (
                <FieldInput
                  key={field.name}
                  field={field}
                  value={formData[field.name]}
                  onChange={(value) => setField(field.name, value)}
                />
              ))}
            </div>

            <div className="flex justify-end gap-2 border-t border-border px-5 py-4">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="h-10 rounded-md border border-border px-4 text-sm font-medium"
              >
                Huy
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-strong disabled:opacity-60"
              >
                {saving ? "Dang luu..." : "Luu"}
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
  const baseClass =
    "w-full rounded-md border border-border bg-white px-3 py-2 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/15";

  if (field.type === "localized" || field.type === "localizedTextarea" || field.type === "localizedList" || field.type === "localizedArray") {
    const localized = field.type === "localizedArray" && Array.isArray(value) ? localizedArrayLines(value) : ensureLocalized(value);

    return (
      <div>
        <div className="mb-2 flex items-center justify-between">
          <label className="text-sm font-medium">{field.label}</label>
          {field.required ? <span className="text-xs text-danger">Bat buoc</span> : null}
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {languages.map((language) => (
            <label key={language.key} className="block">
              <span className="mb-1 block text-xs font-semibold text-muted-foreground">{language.label}</span>
              {field.type === "localized" ? (
                <input
                  value={localized[language.key] || ""}
                  onChange={(event) => onChange({ ...localized, [language.key]: event.target.value })}
                  className={baseClass}
                  required={field.required && language.key === "vi"}
                />
              ) : (
                <textarea
                  value={
                    field.type === "localizedArray"
                      ? localized[language.key] || ""
                      : field.type === "localizedList"
                        ? toLines(localized[language.key])
                        : localized[language.key] || ""
                  }
                  onChange={(event) => onChange({ ...localized, [language.key]: event.target.value })}
                  rows={field.rows || 4}
                  className={baseClass}
                  required={field.required && language.key === "vi"}
                />
              )}
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (field.type === "boolean") {
    return (
      <label className="flex items-center justify-between rounded-md border border-border bg-white px-3 py-2">
        <span className="text-sm font-medium">{field.label}</span>
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={(event) => onChange(event.target.checked)}
          className="h-4 w-4 accent-primary"
        />
      </label>
    );
  }

  if (field.type === "select") {
    return (
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">{field.label}</span>
        <select
          value={value || ""}
          onChange={(event) => onChange(event.target.value)}
          required={field.required}
          className={baseClass}
        >
          <option value="">Chon</option>
          {(field.options || []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (field.type === "multiSelect") {
    const current = Array.isArray(value) ? value : [];

    return (
      <div>
        <span className="mb-2 block text-sm font-medium">{field.label}</span>
        <div className="flex flex-wrap gap-2">
          {(field.options || []).map((option) => (
            <label key={option.value} className="inline-flex items-center gap-2 rounded-md border border-border bg-white px-3 py-2 text-sm">
              <input
                type="checkbox"
                checked={current.includes(option.value)}
                onChange={(event) => {
                  if (event.target.checked) {
                    onChange([...current, option.value]);
                  } else {
                    onChange(current.filter((item: string) => item !== option.value));
                  }
                }}
                className="accent-primary"
              />
              {option.label}
            </label>
          ))}
        </div>
      </div>
    );
  }

  if (field.type === "textarea" || field.type === "tags" || field.type === "json") {
    const displayValue =
      field.type === "tags"
        ? Array.isArray(value)
          ? value.join("\n")
          : value || ""
        : field.type === "json" && typeof value !== "string"
          ? JSON.stringify(value ?? "", null, 2)
          : value || "";

    return (
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium">{field.label}</span>
        <textarea
          value={displayValue}
          onChange={(event) => onChange(event.target.value)}
          rows={field.rows || 4}
          placeholder={field.placeholder}
          className={baseClass}
          required={field.required}
        />
      </label>
    );
  }

  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{field.label}</span>
      <input
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value)}
        type={field.type === "number" ? "number" : "text"}
        placeholder={field.placeholder}
        required={field.required}
        className={baseClass}
      />
    </label>
  );
}

export type Language = "vi" | "en" | "zh";
export type LocalizedText = Record<Language, string>;

export const languages: Array<{ key: Language; label: string }> = [
  { key: "vi", label: "VI" },
  { key: "en", label: "EN" },
  { key: "zh", label: "ZH" },
];

export const textOf = (value?: Partial<LocalizedText> | string, preferred: Language = "vi") => {
  if (!value) {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  return value[preferred] || value.vi || value.en || value.zh || "";
};

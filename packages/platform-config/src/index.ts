export type ProjectType =
  | "basic-site"
  | "admin-dashboard"
  | "anti-scam"
  | "ecommerce"
  | "booking"
  | "company-directory"
  | string;

export type ProjectFeatures = Record<string, boolean>;

export type ProjectAdapters = {
  storage?: "local" | "s3" | "cloudinary" | string;
  mail?: "none" | "smtp" | "sendgrid" | "ses" | string;
  payment?: "none" | "vnpay" | "stripe" | "momo" | "zalopay" | string;
  queue?: "none" | "redis" | "mongo" | string;
};

export type ProjectConfig = {
  schemaVersion: "1.0";
  projectId: string;
  name: string;
  type: ProjectType;
  locales?: string[];
  features: ProjectFeatures;
  domainServices?: string[];
  adapters?: ProjectAdapters;
};

export const isFeatureEnabled = (config: ProjectConfig, feature: string) =>
  Boolean(config.features?.[feature]);


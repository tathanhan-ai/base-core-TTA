export type Language = "vi" | "en" | "zh";
export type LocalizedText = Record<Language, string>;
export type LocalizedList = Record<Language, string[]>;

export type Pagination = {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type PaginatedResponse<T> = {
  items: T[];
  pagination: Pagination;
};

export type UserStatus = "active" | "locked" | "disabled";
export type UserRoleCode = "customer" | "doctor" | "admin" | "super_admin" | string;
export type MembershipLevelCode = "member" | "silver" | "gold" | "platinum" | "diamond";

export type OrderStatus =
  | "pending"
  | "confirmed"
  | "shipping"
  | "delivered"
  | "cancelled"
  | "failed"
  | "returned";

export type PaymentMethod = "cod" | "bank" | "vnpay" | string;
export type PaymentStatus = "unpaid" | "pending" | "paid" | "failed" | "refunded";

export type AppointmentStatus =
  | "pending"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "rejected"
  | "rescheduled";

export type PublishStatus = "draft" | "published" | "hidden" | "archived";

export type Address = {
  id?: string;
  label?: string;
  name: string;
  phone: string;
  address: string;
  detailAddress?: string;
  city: string;
  district: string;
  ward: string;
  isDefault?: boolean;
};

export type SafeUser = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatar?: string;
  role: UserRoleCode;
  status?: UserStatus;
  membershipLevel?: MembershipLevelCode;
  points?: number;
  projectIds?: string[];
};

export type ProductSummary = {
  id: string;
  name: LocalizedText;
  slug: string;
  sku?: string;
  categoryId: string;
  price: number;
  originalPrice?: number;
  discount?: number;
  image?: string;
  inStock?: boolean;
};

export type OrderItem = {
  productId: string;
  categoryId?: string;
  productName: string;
  quantity: number;
  price: number;
  image?: string;
};

export type ServiceHealth = {
  status: "ok";
  service: string;
  timestamp: string;
};

export type RegisterRequest = {
  name: string;
  email: string;
  phone?: string;
  password: string;
};

export type LoginRequest = {
  email: string;
  password: string;
};

export type AuthSession = {
  user: SafeUser;
  token: string;
  accessToken: string;
  accessTokenExpiresIn: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
};

export type PasswordResetRequest = {
  email: string;
  otp: string;
  password: string;
};

export type MessageResponse = {
  message: string;
};

export type SavedPaymentMethod = {
  id: string;
  type: "cod" | "bank" | "card" | "wallet" | string;
  label: string;
  provider?: string;
  last4?: string;
  isDefault: boolean;
};

export type UserProfile = {
  userId: string;
  email?: string;
  name: string;
  phone?: string;
  avatar?: string;
  locale?: string;
  timezone?: string;
  addresses: Address[];
  favoriteProductIds: string[];
  paymentMethods: SavedPaymentMethod[];
  createdAt: string;
  updatedAt: string;
};

export type RbacRole = {
  id: string;
  key: string;
  name: string;
  description?: string;
  permissionKeys: string[];
  system: boolean;
};

export type EffectivePermissions = {
  userId: string;
  roles: string[];
  permissionKeys: string[];
};

export type PermissionCheckResponse = EffectivePermissions & {
  permission: string;
  allowed: boolean;
};

export type AuditLog = {
  id: string;
  actorId?: string;
  action: string;
  resource: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  requestId?: string;
  ip?: string;
  createdAt: string;
};

export type ProjectSettings = {
  projectId: string;
  siteName: string;
  logoUrl?: string;
  faviconUrl?: string;
  locales: string[];
  defaultLocale: string;
  seo: {
    title?: string;
    description?: string;
    keywords: string[];
  };
  contact: {
    email?: string;
    phone?: string;
    address?: string;
  };
  socialLinks: Record<string, string>;
  features: Record<string, boolean>;
  updatedAt: string;
};

export type ProjectSummary = {
  projectId: string;
  name: string;
  type: string;
  locales?: string[];
  features: Record<string, boolean>;
  domainServices?: string[];
};

export type OverviewSection = {
  status: "ok" | "unavailable";
  total?: number;
  items?: AuditLog[];
  errorCode?: "UPSTREAM_TIMEOUT" | "UPSTREAM_ERROR" | "NOT_CONFIGURED";
};

export type ManagementOverview = {
  projectId: string;
  checkedAt: string;
  sections: Record<string, OverviewSection>;
};

export type ServiceStatus = {
  key: string;
  name: string;
  port?: number;
  state: "healthy" | "degraded" | "unreachable" | "not_configured";
  health?: "ok";
  readiness?: "ready" | "not_ready";
  latencyMs?: number;
  checkedAt: string;
  manifest?: { version?: string; responsibilities: string[] };
  errorCode?: "UPSTREAM_TIMEOUT" | "UPSTREAM_ERROR" | "UPSTREAM_INVALID_RESPONSE" | "NOT_CONFIGURED";
};

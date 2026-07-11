import type {
  Address,
  PaginatedResponse,
  SavedPaymentMethod,
  UserProfile,
} from "@internal/contracts";
import type { ApiClient } from "../index";

export const createUserClient = (api: ApiClient) => ({
  me: () => api.get<UserProfile>("/api/v1/users/me"),
  updateMe: (body: Partial<Pick<UserProfile, "name" | "phone" | "avatar" | "locale" | "timezone">>) =>
    api.put<UserProfile>("/api/v1/users/me", body),
  addAddress: (body: Omit<Address, "id">) =>
    api.post<UserProfile>("/api/v1/users/me/addresses", body),
  updateAddress: (addressId: string, body: Partial<Omit<Address, "id">>) =>
    api.put<UserProfile>(`/api/v1/users/me/addresses/${addressId}`, body),
  deleteAddress: (addressId: string) =>
    api.delete<UserProfile>(`/api/v1/users/me/addresses/${addressId}`),
  addFavorite: (productId: string) =>
    api.post<UserProfile>("/api/v1/users/me/favorites", { productId }),
  deleteFavorite: (productId: string) =>
    api.delete<UserProfile>(`/api/v1/users/me/favorites/${encodeURIComponent(productId)}`),
  addPaymentMethod: (body: Omit<SavedPaymentMethod, "id" | "isDefault"> & { isDefault?: boolean }) =>
    api.post<UserProfile>("/api/v1/users/me/payment-methods", body),
  deletePaymentMethod: (paymentMethodId: string) =>
    api.delete<UserProfile>(`/api/v1/users/me/payment-methods/${paymentMethodId}`),
  adminList: (page = 1, limit = 20, search = "") =>
    api.get<PaginatedResponse<UserProfile>>(
      `/api/v1/users/admin/users?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}`
    ),
  adminGet: (userId: string) => api.get<UserProfile>(`/api/v1/users/admin/users/${userId}`),
});

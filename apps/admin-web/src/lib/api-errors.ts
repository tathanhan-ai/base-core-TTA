import { ApiError } from "@internal/api-client";

export const isAuthorizationError = (reason: unknown) =>
  reason instanceof ApiError && (reason.status === 401 || reason.status === 403);

export const isInfrastructureError = (reason: unknown) =>
  reason instanceof TypeError || (reason instanceof ApiError && reason.status >= 500);

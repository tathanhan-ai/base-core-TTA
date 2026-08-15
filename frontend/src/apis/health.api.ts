import { apiFetch } from "./client";

export type HealthResponse = { status: string; service: string; db: string; timestamp: string };

export const getHealth = () => apiFetch<HealthResponse>("/api/v1/health");

// ==========================================
// BRAVE AI - Auth API
// FastAPI-backed cookie session authentication.
// ==========================================

import { AuthResponse, LoginCredentials, User } from "@/lib/types";
import { apiClient } from "@/lib/api/client";

async function authRequest<T>(endpoint: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    return await apiClient<T>(endpoint, {
      ...init,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (controller.signal.aborted || error instanceof TypeError) {
      throw new Error("Koneksi ke server terganggu. Silakan coba lagi.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Login with email and password.
 * The backend sets an HttpOnly session cookie on success.
 */
export async function login(
  credentials: LoginCredentials
): Promise<AuthResponse> {
  return authRequest<AuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  });
}

/** Logout from the current backend session. */
export async function logout(): Promise<void> {
  await authRequest<void>("/auth/logout", {
    method: "POST",
  });
}

/** Get current user session. */
export async function getUser(): Promise<User | null> {
  try {
    return await authRequest<User>("/auth/me");
  } catch {
    return null;
  }
}

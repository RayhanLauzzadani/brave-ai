// ==========================================
// BRAVE AI - API Client
// Base fetch wrapper for FastAPI communication.
// ==========================================

function getApiBaseUrl() {
  if (process.env.NEXT_PUBLIC_API_BASE_URL) {
    return process.env.NEXT_PUBLIC_API_BASE_URL;
  }

  if (typeof window !== "undefined") {
    return "/api";
  }

  return "http://127.0.0.1:8000/api";
}

function getWsBaseUrl() {
  if (process.env.NEXT_PUBLIC_WS_URL) {
    return process.env.NEXT_PUBLIC_WS_URL;
  }

  if (typeof window !== "undefined") {
    const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${wsProtocol}//${window.location.host}/ws`;
  }

  return "ws://localhost:3000/ws";
}

export const WS_URL = getWsBaseUrl();

// Responses from an earlier session must not sign out a newly logged-in user.
let sessionVersion = 0;

/** Base API client with JSON handling and FastAPI-style error messages. */
export async function apiClient<T>(
  endpoint: string,
  options?: RequestInit
): Promise<T> {
  const url = `${getApiBaseUrl()}${endpoint}`;
  const requestVersion = sessionVersion;

  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options?.headers,
    },
  });

  if (!response.ok) {
    let message = `API Error: ${response.status} ${response.statusText}`;

    try {
      const errorBody = await response.json();
      if (typeof errorBody?.detail === "string") {
        message = errorBody.detail;
      }
    } catch {
      // Keep the generic message when the server does not return JSON.
    }

    if (
      response.status === 401
      && typeof window !== "undefined"
      && !endpoint.startsWith("/auth/")
      && requestVersion === sessionVersion
    ) {
      window.dispatchEvent(new CustomEvent("brave-ai:unauthorized"));
    }

    throw new Error(message);
  }

  if (endpoint === "/auth/login" || endpoint === "/auth/logout") {
    sessionVersion += 1;
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  if (!text) {
    return undefined as T;
  }

  return JSON.parse(text) as T;
}

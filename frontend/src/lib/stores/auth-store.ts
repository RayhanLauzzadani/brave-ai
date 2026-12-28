import { create } from "zustand";
import { getUser, logout as logoutApi } from "@/lib/api/auth";
import { useAlertStore } from "@/lib/stores/alert-store";
import type { User } from "@/lib/types";

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  hasHydrated: boolean;
  logoutStatus: "idle" | "pending" | "failed" | "done";
  login: (user: User) => void;
  restoreSession: () => Promise<void>;
  logout: () => Promise<void>;
  expireSession: () => void;
  dismissLogoutError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isLoading: false,
  hasHydrated: false,
  logoutStatus: "idle",

  login: (user) =>
    set({
      user,
      isAuthenticated: true,
      isLoading: false,
      hasHydrated: true,
      logoutStatus: "idle",
    }),

  restoreSession: async () => {
    if (get().hasHydrated || get().isLoading) return;
    set({ isLoading: true });
    const user = await getUser();
    // An explicit login can finish while the initial /me is still in flight.
    if (get().hasHydrated) return;
    set({ user, isAuthenticated: Boolean(user), isLoading: false, hasHydrated: true });
  },

  logout: async () => {
    if (!get().user || get().logoutStatus === "pending") return;
    set({ logoutStatus: "pending" });
    try {
      await logoutApi();
    } catch {
      set({ logoutStatus: "failed" });
      return;
    }
    useAlertStore.getState().clearAlerts();
    set({ user: null, isAuthenticated: false, logoutStatus: "done" });
  },

  expireSession: () => {
    if (!get().user || get().logoutStatus === "pending") return;
    useAlertStore.getState().clearAlerts();
    set({ user: null, isAuthenticated: false, logoutStatus: "idle" });
  },

  dismissLogoutError: () => set({ logoutStatus: "idle" }),
}));

"use client";

import { useEffect, useMemo, useState } from "react";
import { BellRing, Volume2, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { MobileBottomNav } from "./mobile-nav";
import { getAlerts, subscribeAlerts } from "@/lib/api/alerts";
import {
  playIncidentAlarm,
  unlockNotificationSound,
} from "@/lib/notification-sound";
import { useAlertStore } from "@/lib/stores/alert-store";
import { useAuthStore } from "@/lib/stores/auth-store";
import { useNotificationPreferencesStore } from "@/lib/stores/notification-preferences-store";
import { useUiStore } from "@/lib/stores/ui-store";
import type { Alert } from "@/lib/types";
import { cn } from "@/lib/utils";

const SOUNDED_ALERTS_KEY = "brave-ai-sounded-alerts";

export function AppShell({ children }: { children: React.ReactNode }) {
  const alerts = useAlertStore((state) => state.alerts);
  const setAlerts = useAlertStore((state) => state.setAlerts);
  const addAlert = useAlertStore((state) => state.addAlert);
  const user = useAuthStore((state) => state.user);
  const hasHydrated = useAuthStore((state) => state.hasHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const restoreSession = useAuthStore((state) => state.restoreSession);
  const expireSession = useAuthStore((state) => state.expireSession);
  const logout = useAuthStore((state) => state.logout);
  const logoutStatus = useAuthStore((state) => state.logoutStatus);
  const dismissLogoutError = useAuthStore((state) => state.dismissLogoutError);
  const soundEnabled = useNotificationPreferencesStore(
    (state) => state.soundEnabled,
  );
  const soundPreferencesHydrated = useNotificationPreferencesStore(
    (state) => state.hasHydrated,
  );
  const pathname = usePathname();
  const router = useRouter();
  const isCollapsed = useUiStore((state) => state.isSidebarCollapsed);
  const [soundBlocked, setSoundBlocked] = useState(false);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  useEffect(() => {
    window.addEventListener("brave-ai:unauthorized", expireSession);
    return () => {
      window.removeEventListener("brave-ai:unauthorized", expireSession);
    };
  }, [expireSession]);

  useEffect(() => {
    if (!hasHydrated || isAuthenticated) return;
    const next = pathname + window.location.search;
    router.replace(logoutStatus === "done" ? "/login" : `/login?next=${encodeURIComponent(next)}`);
  }, [hasHydrated, isAuthenticated, logoutStatus, pathname, router]);

  useEffect(() => {
    if (!hasHydrated || !isAuthenticated || !user) return;

    let cancelled = false;
    const knownAlertIds = new Set<string>();

    const soundNewIncidents = (candidates: Alert[]) => {
      const incidents = candidates.filter(
        (alert) =>
          alert.type === "bullying_detected"
          && !alert.isRead
          && soundEnabled
          && soundPreferencesHydrated
          && !wasAlertSounded(alert.id),
      );
      if (incidents.length === 0) return;

      incidents.forEach((alert) => rememberSoundedAlert(alert.id));
      void playIncidentAlarm().then((played) => {
        if (!played) setSoundBlocked(true);
      });
    };

    const syncAlerts = async (soundNew: boolean) => {
      try {
        const result = await getAlerts();
        if (cancelled) return;

        if (soundNew) {
          soundNewIncidents(
            result.filter((alert) => !knownAlertIds.has(alert.id)),
          );
        }
        result.forEach((alert) => knownAlertIds.add(alert.id));

        const currentAlerts = useAlertStore.getState().alerts;
        const serverIds = new Set(result.map((alert) => alert.id));
        setAlerts([
          ...result,
          ...currentAlerts.filter((alert) => !serverIds.has(alert.id)),
        ]);
      } catch {
        // WebSocket tetap berjalan; sinkronisasi berikutnya akan mencoba lagi.
      }
    };

    const initialSync = syncAlerts(false);

    const unsubscribe = subscribeAlerts((alert) => {
      const isNew = !knownAlertIds.has(alert.id);
      knownAlertIds.add(alert.id);
      addAlert(alert);
      if (isNew) soundNewIncidents([alert]);
    }, undefined, () => {
      void initialSync.then(() => syncAlerts(true));
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [
    addAlert,
    hasHydrated,
    isAuthenticated,
    setAlerts,
    soundEnabled,
    soundPreferencesHydrated,
    user,
  ]);

  useEffect(() => {
    if (!user || !soundEnabled) return;
    const unlock = () => {
      void unlockNotificationSound().then((unlocked) => {
        if (unlocked) setSoundBlocked(false);
      });
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, [soundEnabled, user]);

  const unreadIncidentAlerts = useMemo(
    () =>
      alerts.filter(
        (alert) => alert.type === "bullying_detected" && !alert.isRead,
      ),
    [alerts],
  );

  if (!hasHydrated) {
    return <SessionState message="Memuat sesi..." />;
  }

  if (!isAuthenticated || !user) {
    return <SessionState message="Mengalihkan ke login..." />;
  }

  const firstIncident = unreadIncidentAlerts[0];

  return (
    <div className="min-h-screen bg-[#060a13]">
      <Sidebar />
      <div
        className={cn(
          "flex min-h-screen flex-col transition-[padding] duration-300",
          isCollapsed ? "lg:pl-20" : "lg:pl-64",
        )}
      >
        {pathname !== "/dashboard"
          && pathname !== "/live-view"
          && pathname !== "/rekaman"
          && pathname !== "/laporan"
          && pathname !== "/settings" && <Topbar />}
        <main className="flex-1 p-4 pb-20 pwa:p-6 lg:pb-6">{children}</main>
      </div>
      <MobileBottomNav />

      {logoutStatus === "failed" && (
        <div role="alert" className="fixed inset-x-3 top-4 z-[100] mx-auto flex max-w-md items-center gap-3 rounded-lg border border-red-200 bg-white px-4 py-3 text-sm text-red-800 shadow-lg">
          <span className="flex-1">Belum berhasil keluar. Periksa koneksi internet.</span>
          <button type="button" onClick={() => void logout()} className="font-bold text-blue-700">
            Coba lagi
          </button>
          <button type="button" onClick={dismissLogoutError} aria-label="Tutup pesan" className="p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {(firstIncident || soundBlocked) && (
        <div className="fixed inset-x-3 bottom-[76px] z-[70] mx-auto flex max-w-md flex-col gap-2 lg:bottom-5 lg:left-auto lg:right-5 lg:mx-0">
          {firstIncident && (
            <button
              type="button"
              onClick={() => router.push(getAlertTarget(firstIncident))}
              className="flex w-full items-center gap-3 rounded-lg border border-red-200 bg-white px-4 py-3 text-left shadow-xl transition-colors hover:bg-red-50"
            >
              <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
                <BellRing className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-bold text-slate-950">
                  {unreadIncidentAlerts.length} indikasi perlu diperiksa
                </span>
                <span className="mt-0.5 block truncate text-[10px] font-medium text-slate-500">
                  Buka kamera dan periksa tanda merah pada rekaman.
                </span>
              </span>
              <span className="text-[10px] font-bold text-blue-600">Tinjau</span>
            </button>
          )}

          {soundBlocked && soundEnabled && (
            <button
              type="button"
              onClick={() => {
                void unlockNotificationSound().then((unlocked) => {
                  setSoundBlocked(!unlocked);
                });
              }}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2.5 text-[11px] font-bold text-blue-700 shadow-lg"
            >
              <Volume2 className="h-4 w-4" />
              Aktifkan suara notifikasi
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function SessionState({ message }: { message: string }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#060a13] px-4 text-center text-sm text-slate-300">
      {message}
    </div>
  );
}

function getAlertTarget(alert: Alert) {
  const params = new URLSearchParams();
  if (alert.cameraId) params.set("cameraId", alert.cameraId);
  const logId = alert.metadata?.logId;
  if (typeof logId === "string") params.set("logId", logId);
  params.set("at", alert.timestamp);
  return `/live-view?${params.toString()}`;
}

function wasAlertSounded(alertId: string) {
  try {
    return (
      JSON.parse(sessionStorage.getItem(SOUNDED_ALERTS_KEY) ?? "[]") as string[]
    ).includes(alertId);
  } catch {
    return false;
  }
}

function rememberSoundedAlert(alertId: string) {
  try {
    const current = JSON.parse(
      sessionStorage.getItem(SOUNDED_ALERTS_KEY) ?? "[]",
    ) as string[];
    sessionStorage.setItem(
      SOUNDED_ALERTS_KEY,
      JSON.stringify(
        [alertId, ...current.filter((id) => id !== alertId)].slice(0, 100),
      ),
    );
  } catch {
    // Session storage is optional; the alert still remains visible.
  }
}

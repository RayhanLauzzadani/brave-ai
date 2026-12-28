"use client";

import { Loader2, LogOut } from "lucide-react";
import { useAuthStore } from "@/lib/stores/auth-store";
import { cn } from "@/lib/utils";

interface LogoutButtonProps {
  className?: string;
  label?: string;
  compact?: boolean;
}

export function LogoutButton({
  className,
  label = "Keluar",
  compact = false,
}: LogoutButtonProps) {
  const handleLogout = useAuthStore((state) => state.logout);
  const isLoggingOut = useAuthStore((state) => state.logoutStatus === "pending");

  return (
    <button
      type="button"
      onClick={() => void handleLogout()}
      disabled={isLoggingOut}
      aria-label={compact ? "Keluar dari akun" : undefined}
      title={compact ? "Keluar dari akun" : undefined}
      className={cn(
        "inline-flex items-center justify-center gap-2 transition-colors disabled:cursor-wait disabled:opacity-60",
        className,
      )}
    >
      {isLoggingOut ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <LogOut className="h-4 w-4" />
      )}
      {!compact && (isLoggingOut ? "Keluar..." : label)}
    </button>
  );
}

"use client";

import { ReactNode } from "react";
import { useAuthStore } from "@/stores/auth-store";

interface RequireRoleProps {
  role: string;
  children: ReactNode;
}

export default function RequireRole({ role, children }: RequireRoleProps) {
  const user = useAuthStore((s) => s.user);

  if (!user || user.role !== role) {
    return <div className="p-4 text-sm text-[var(--muted-foreground)]">Unauthorized</div>;
  }

  return <>{children}</>;
}

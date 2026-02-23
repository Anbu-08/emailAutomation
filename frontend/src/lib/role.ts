export const isChairman = (role?: string) => role === "chairman";
export const isHOD = (role?: string) => role === "hod";

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  chairman: ["dashboard", "travel", "settings", "email", "calendar", "meetings", "chat"],
  hod: ["email", "calendar", "meetings", "chat"],
};

export const hasPermission = (role: string | undefined, permission: string) =>
  !!role && (ROLE_PERMISSIONS[role] || []).includes(permission);

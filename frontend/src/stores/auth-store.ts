import { create } from "zustand";

interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  google_connected: boolean;
  microsoft_connected: boolean;
}

interface AuthState {
  user: User | null;
  role: string | null;
  token: string | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  setAuth: (user: User, accessToken: string) => void;
  clearAuth: () => void;
  updateUser: (updates: Partial<User>) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  role: null,
  token: null,
  accessToken: null,
  isAuthenticated: false,

  setAuth: (user, accessToken) =>
    set({ user, role: user.role, token: accessToken, accessToken, isAuthenticated: true }),

  clearAuth: () =>
    set({ user: null, role: null, token: null, accessToken: null, isAuthenticated: false }),

  updateUser: (updates) =>
    set((state) => ({
      user: state.user ? { ...state.user, ...updates } : null,
      role: state.user ? (updates.role ?? state.user.role) : null,
    })),
}));

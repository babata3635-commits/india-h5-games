"use client";
// Backend adapter. The app talks only to `backend`; today it is the local
// implementation (lib/store.ts + localStorage). To go live, implement
// AuthBackend with Supabase (supabase.auth.signInWithOtp / signInAnonymously)
// or Firebase (signInWithPhoneNumber / signInAnonymously) and swap the export.
// The matching HTTP contract is documented in app/api/auth/route.ts.
import { logout as localLogout, signIn as localSignIn, type AuthMethod, type User } from "./store";

export type SignInResult = { user: User; isNew: boolean; token: string };
export interface AuthBackend {
  signIn(method: AuthMethod, contact: string): Promise<SignInResult>;
  signOut(): Promise<void>;
}

export const localBackend: AuthBackend = {
  async signIn(method, contact) {
    const res = localSignIn(method, contact);
    return { ...res, token: `local-${res.user.uid}` };
  },
  async signOut() { localLogout(); },
};

export const backend: AuthBackend = localBackend;

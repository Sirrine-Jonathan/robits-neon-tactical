// src/services/authService.ts
import { API_BASE_URL } from "../game/utils";
import { createInternalNeonAuth } from '@neondatabase/neon-js/auth';

// --- Configuration ---
const AUTH_API_BASE = API_BASE_URL.replace(/\/$/, "");
const NEON_AUTH_URL = import.meta.env.VITE_NEON_AUTH_URL;

// createInternalNeonAuth gives us access to getJWTToken which we need for our backend
const neonAuth = createInternalNeonAuth(NEON_AUTH_URL || "");
const client = neonAuth.adapter; // The BetterAuth client

// --- Helper for fetch requests ---
const fetchWithJson = async (url: string, options?: RequestInit) => {
  const token = getAuthToken();
  const headers = {
    "Content-Type": "application/json",
    ...(options?.headers || {}),
  } as any;

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(url, {
    headers,
    ...options,
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("UNAUTHORIZED");
    }
    let errorData;
    try {
      const text = await response.text();
      try {
        errorData = JSON.parse(text);
      } catch {
        errorData = { message: text || response.statusText };
      }
    } catch (e) {
      errorData = { message: response.statusText };
    }
    throw new Error(
      errorData.message || `HTTP error! status: ${response.status}`
    );
  }

  return response.json();
};

// --- Authentication Service Functions ---

/**
 * Syncs the authenticated Neon user with our internal database.
 * Ensures a user record exists and returns the full profile.
 */
export const syncUserWithBackend = async (token: string) => {
  const response = await fetch(`${AUTH_API_BASE}/auth-sync`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`
    }
  });

  if (!response.ok) {
    if (response.status === 401) {
        throw new Error("UNAUTHORIZED");
    }
    const text = await response.text();
    throw new Error(`Failed to sync user: ${text}`);
  }

  return response.json();
};

/**
 * Registers a new user via Neon Auth and syncs with backend.
 */
export const registerUser = async (userData: {
  username: string;
  email: string;
  password: string;
}) => {

  // 1. Sign up with Neon (BetterAuth)
  const response = await client.signUp.email({
    email: userData.email,
    password: userData.password,
    name: userData.username
  });

  const { data, error } = response;

  if (error) {
      throw new Error(error.message || "Registration failed");
  }
  
  const validSession = (data && 'session' in data ? data.session : null) || data?.token;

  if (!validSession) {
    return {
        verificationRequired: true,
        user: data?.user || null,
        token: null
    };
  }

  // 2. Get JWT Token
  let token = await neonAuth.getJWTToken();
  if (!token && typeof data?.token === 'string') {
      token = data.token;
  }
  
  if (!token) throw new Error("Failed to retrieve JWT token.");
  
  setAuthToken(token);

  // 3. Sync with our backend
  const syncResult = await syncUserWithBackend(token);
  
  return { 
    user: syncResult.user, 
    token,
    verificationRequired: false
  };
};

/**
 * Logs in a user via Neon Auth.
 */
export const loginUser = async (credentials: {
  email: string;
  password: string;
}) => {
  // 1. Sign in with Neon (BetterAuth)
  const response = await client.signIn.email({
    email: credentials.email,
    password: credentials.password,
  });

  const { data, error } = response;

  if (error) {
      throw new Error(error.message || "Login failed");
  }
  
  const validSession = (data && 'session' in data ? data.session : null) || data?.token;

  if (!validSession) {
      if (data?.user) {
          throw new Error("Login successful, but session not created. Please verify your email address.");
      }
      throw new Error("No session created.");
  }

  // 2. Get JWT Token
  let token = await neonAuth.getJWTToken();
  if (!token && typeof data?.token === 'string') {
      token = data.token;
  }
  
  if (!token) throw new Error("Failed to retrieve JWT token.");

  setAuthToken(token);

  // 3. Sync/Fetch profile
  const syncResult = await syncUserWithBackend(token);
  return { 
    user: syncResult.user, 
    token 
  };
};

export const logoutUser = async () => {
  try {
    await client.signOut();
  } catch {
    // Local logout must complete even if the remote session cannot be closed.
  }
  removeAuthToken();
};

// --- Helper functions for JWT/Auth State Management ---

export const setAuthToken = (token: string) => {
  if (typeof window !== "undefined") {
    localStorage.setItem("authToken", token);
  }
};

export const getAuthToken = (): string | null => {
  if (typeof window !== "undefined") {
    return localStorage.getItem("authToken");
  }
  return null;
};

export const removeAuthToken = () => {
  if (typeof window !== "undefined") {
    localStorage.removeItem("authToken");
  }
};

// JWT payloads use unpadded Base64url containing UTF-8 JSON. This only
// decodes display metadata; backend authentication verifies the signature.
const decodeJwtPayload = (token: string) => {
  const encoded = token.split(".")[1];
  if (!encoded) throw new Error("Missing JWT payload");
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const bytes = Uint8Array.from(atob(padded), char => char.charCodeAt(0));
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
};

/**
 * Decodes the JWT to get basic info (expiry, sub).
 * Note: Full user profile should be fetched from backend or context.
 */
export interface AuthUserInfo {
  userId: string;
  email: string;
}

export const getUserInfo = (): AuthUserInfo | null => {
  const token = getAuthToken();
  if (!token || isTokenExpired(token)) return null;

  try {
    const payload = decodeJwtPayload(token);
    if (typeof payload.sub !== "string" || typeof payload.email !== "string") return null;
    return {
      userId: payload.sub,
      email: payload.email,
    };
  } catch {
    return null;
  }
};

export const isTokenExpired = (token: string | null): boolean => {
  if (!token) return true;
  try {
    const payload = decodeJwtPayload(token);
    if (!payload.exp) return false;
    const now = Math.floor(Date.now() / 1000);
    return payload.exp < now;
  } catch (e) {
    return true;
  }
};

// Re-export this for other services to use authenticated fetch
export const authenticatedFetch = fetchWithJson;
/**
 * Password reset via Neon Auth (Better Auth). The reset email is
 * sent by Neon Auth server-side; it requires email/password auth
 * with password reset enabled in the Neon console and this app's
 * /reset-password URL allow-listed as a redirect. Responses are
 * deliberately generic so the UI cannot leak whether an account
 * exists.
 */
export const requestPasswordReset = async (email: string) => {
  try {
    await client.requestPasswordReset({
      email,
      redirectTo: `${window.location.origin}/reset-password`,
    });
  } catch {
    // Swallow: same outward result whether or not the email exists.
  }
};

export const resetPasswordWithToken = async (token: string, newPassword: string) => {
  const { error } = await client.resetPassword({ newPassword, token });
  if (error) {
    throw new Error("This reset link is invalid or has expired. Request a new one.");
  }
};

// --- Email address: status, optional verification, change ---
// Neon Auth (managed Better Auth) owns the address and its verified
// flag; verification method is OTP. Verification is optional in
// Robits: unverified accounts keep full access. Some adapter
// methods are untyped in the beta SDK, hence the casts.

export interface EmailStatus {
  email: string | null;
  /** null = could not be determined from the session. */
  emailVerified: boolean | null;
}

export const getEmailStatus = async (): Promise<EmailStatus> => {
  try {
    const { data } = await (client as any).getSession();
    const user = data?.user;
    if (user?.email) {
      return { email: user.email, emailVerified: user.emailVerified === true };
    }
  } catch {
    // Fall through to JWT display metadata.
  }
  const info = getUserInfo();
  return { email: info?.email ?? null, emailVerified: null };
};

/** Send (or resend) the 6-digit verification code. */
export const sendEmailVerificationCode = async (email: string) => {
  const { error } = await (client as any).emailOtp.sendVerificationOtp({
    email,
    type: "email-verification",
  });
  if (error) throw new Error(error.message || "Could not send the verification code.");
};

export const verifyEmailWithCode = async (email: string, otp: string) => {
  const { error } = await (client as any).emailOtp.verifyEmail({ email, otp });
  if (error) throw new Error(error.message || "That code did not work. Check it and try again.");
};

/**
 * Robits' own email-change flow (netlify/functions/change-email.ts).
 * Neon Managed Auth does not expose Better Auth changeEmail, so the
 * server re-verifies the current password, emails a code to the new
 * address, and only applies the change after that code confirms.
 */
const postChangeEmail = async (body: Record<string, unknown>) => {
  const token = getAuthToken();
  const res = await fetch(`${AUTH_API_BASE}/change-email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || "Email change failed. Your address was not changed.");
  }
  return data;
};

export const requestEmailChange = async (opts: { newEmail: string; password: string }) =>
  postChangeEmail({ action: "request", newEmail: opts.newEmail, password: opts.password });

export const confirmEmailChange = async (code: string) =>
  postChangeEmail({ action: "confirm", code });

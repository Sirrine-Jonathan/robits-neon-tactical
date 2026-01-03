// src/services/authService.ts
import { API_BASE_URL } from "../constants"; // Assuming API_BASE_URL is defined in constants.ts

// --- API Endpoints ---
// These should match your Netlify Function paths.
// If Netlify Functions are deployed to the root, it might be '/.netlify/functions/auth/...'
// Adjust base URL and paths as per your Netlify setup.
const AUTH_API_BASE = `${API_BASE_URL}`; // Or your configured Netlify Function base path

// --- Helper for fetch requests ---
const fetchWithJson = async (url: string, options?: RequestInit) => {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      // Add Authorization header if needed for protected routes
      // 'Authorization': `Bearer ${localStorage.getItem('token')}`
    },
    ...options,
  });

  if (!response.ok) {
    let errorData;
    try {
      errorData = await response.json();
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
 * Registers a new user.
 * @param {object} userData - User registration data { username, email, password }.
 * @returns {Promise<object>} - Response from the registration API.
 */
export const registerUser = async (userData: {
  username: string;
  email: string;
  password: string;
}) => {
  return fetchWithJson(`${AUTH_API_BASE}/register`, {
    // Note: .ts/.js depends on your Netlify build output
    method: "POST",
    body: JSON.stringify(userData),
  });
};

/**
 * Logs in a user.
 * @param {object} credentials - User login credentials { email, password }.
 * @returns {Promise<object>} - Response containing token and user info.
 */
export const loginUser = async (credentials: {
  email: string;
  password: string;
}) => {
  return fetchWithJson(`${AUTH_API_BASE}/login`, {
    method: "POST",
    body: JSON.stringify(credentials),
  });
};

/**
 * Requests a password reset email.
 * @param {string} email - User's email address.
 * @returns {Promise<object>} - Response from the password reset API.
 */
export const requestPasswordReset = async (email: string) => {
  return fetchWithJson(`${AUTH_API_BASE}/forgot-password`, {
    method: "POST",
    body: JSON.stringify({ email }),
  });
};

/**
 * Resets the user's password.
 * @param {object} resetData - Password reset data { token, newPassword, confirmPassword }.
 * @returns {Promise<object>} - Response from the reset password API.
 */
export const resetUserPassword = async (resetData: {
  token: string;
  newPassword: string;
  confirmPassword: string;
}) => {
  return fetchWithJson(`${AUTH_API_BASE}/reset-password`, {
    method: "POST",
    body: JSON.stringify(resetData),
  });
};

/**
 * Verifies a user's email address.
 * @param {string} token - The verification token.
 * @returns {Promise<object>} - Response from the verify email API.
 */
export const verifyUserEmail = async (token: string) => {
  // Verify email uses a GET request with token as a query parameter
  return fetchWithJson(`${AUTH_API_BASE}/verify-email?token=${token}`);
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

export const getUserInfo = (): any | null => {
  const token = getAuthToken();
  if (!token) return null;

  try {
    // In a real app, you'd decode the JWT on the client if it contains user info
    // Or you might have a separate /me endpoint to fetch user details
    // For simplicity, assuming user info is embedded or fetched separately
    // Here's a placeholder assuming token is a JWT with payload
    const payload = JSON.parse(atob(token.split(".")[1])); // Decode JWT payload
    return {
      userId: payload.userId,
      username: payload.username,
      email: payload.email,
      isPremiumUser: payload.isPremium,
    };
  } catch (e) {
    console.error("Failed to decode JWT or retrieve user info:", e);
    return null;
  }
};

// Add a function to check token expiration if needed, or handle it in API calls.

"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendVerificationEmail = sendVerificationEmail;
exports.sendPasswordResetEmail = sendPasswordResetEmail;
// Or use a dedicated email SDK like Resend, SendGrid, etc.
// --- Configuration ---
// For Netlify's transactional email, you might use their API or a webhook.
// For other services like Resend, you'd use their SDK/API.
// We'll use placeholders and console logs for demonstration.
// Placeholder for a Netlify-compatible transactional email API endpoint
// You would configure this and potentially API keys in Netlify Environment Variables
const NETLIFY_EMAIL_API_URL = process.env.NETLIFY_EMAIL_API_URL ||
    "https://api.netlify.com/api/v1/netlify-email";
// If using Resend, you would use their API key and endpoint:
// const RESEND_API_KEY = process.env.RESEND_API_KEY;
// const RESEND_API_URL = 'https://api.resend.com/emails';
// App base URL for links (e.g., from frontend configuration)
const APP_BASE_URL = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:8888"; // Fallback for local development
// --- Functions ---
/**
 * Sends a verification email to the user.
 * @param email The recipient's email address.
 * @param token The verification token.
 * @returns Promise<boolean> - True if email sending was initiated successfully, false otherwise.
 */
async function sendVerificationEmail(email, token) {
    const verificationLink = `${APP_BASE_URL}/verify-email?token=${token}`;
    const subject = "Verify your Robits email address";
    const bodyHtml = `
    <p>Hello,</p>
    <p>Thank you for registering with Robits! Please verify your email address by clicking the link below:</p>
    <p><a href="${verificationLink}" style="padding: 10px 15px; background-color: #06b6d4; color: #020617; text-decoration: none; border-radius: 4px; font-weight: bold;">Verify Email</a></p>
    <p>This link will expire soon.</p>
    <p>If you did not register for an account, please ignore this email.</p>
    <p>Thanks,<br/>The Robits Team</p>
  `;
    console.log(`[Email Service] Initiating sending verification email to: ${email}`);
    console.log(`[Email Service] Verification Link: ${verificationLink}`);
    try {
        // --- Placeholder for actual email sending ---
        // This is where you would integrate with an email service API.
        // Example using Netlify's API (requires specific setup on Netlify):
        /*
        const response = await fetch(NETLIFY_EMAIL_API_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.NETLIFY_ACCESS_TOKEN}`, // Netlify API token
          },
          body: JSON.stringify({
            to: email,
            from: `${process.env.NETLIFY_EMAIL_FROM || 'noreply@yourdomain.com'}`, // Sender email configured in Netlify
            subject: subject,
            html: bodyHtml,
          }),
        });
        if (!response.ok) {
          const errorBody = await response.text();
          console.error(`[Email Service] Netlify email API error: ${response.status} - ${errorBody}`);
          return false;
        }
        console.log('[Email Service] Netlify email API call successful.');
        */
        // Example using Resend (requires API key and installation of resend package)
        /*
        import { Resend } from 'resend';
        const resend = new Resend(RESEND_API_KEY);
        const { data, error } = await resend.emails.send({
          from: 'onboarding@resend.dev', // Or your verified sender email
          to: [email],
          subject: subject,
          html: bodyHtml,
        });
        if (error) {
          console.error('[Email Service] Resend error:', error);
          return false;
        }
        console.log('[Email Service] Resend email sent:', data);
        */
        // For now, we simulate success via console log
        console.log(`[Email Service] Mock sending verification email to ${email}. Link: ${verificationLink}`);
        return true; // Simulate success
    }
    catch (error) {
        console.error("[Email Service] Error sending verification email:", error);
        return false;
    }
}
/**
 * Sends a password reset email to the user.
 * @param email The recipient's email address.
 * @param token The password reset token.
 * @returns Promise<boolean> - True if email sending was initiated successfully, false otherwise.
 */
async function sendPasswordResetEmail(email, token) {
    const resetLink = `${APP_BASE_URL}/reset-password?token=${token}`;
    const subject = "Robits Password Reset Request";
    const bodyHtml = `
    <p>Hello,</p>
    <p>We received a request to reset your Robits password. Please click the link below to set a new password:</p>
    <p><a href="${resetLink}" style="padding: 10px 15px; background-color: #f472b6; color: #020617; text-decoration: none; border-radius: 4px; font-weight: bold;">Reset Password</a></p>
    <p>This link will expire soon. If you did not request a password reset, please ignore this email.</p>
    <p>Thanks,<br/>The Robits Team</p>
  `;
    console.log(`[Email Service] Initiating sending password reset email to: ${email}`);
    console.log(`[Email Service] Password Reset Link: ${resetLink}`);
    try {
        // --- Placeholder for actual email sending ---
        // Similar to sendVerificationEmail, integrate with your chosen email service.
        // Example using Resend:
        /*
        import { Resend } from 'resend';
        const resend = new Resend(RESEND_API_KEY);
        const { data, error } = await resend.emails.send({
          from: 'support@yourdomain.com', // Or your verified sender email
          to: [email],
          subject: subject,
          html: bodyHtml,
        });
        if (error) {
          console.error('[Email Service] Resend error:', error);
          return false;
        }
        console.log('[Email Service] Resend email sent:', data);
        */
        // For now, we simulate success via console log
        console.log(`[Email Service] Mock sending password reset email to ${email}. Link: ${resetLink}`);
        return true; // Simulate success
    }
    catch (error) {
        console.error("[Email Service] Error sending password reset email:", error);
        return false;
    }
}

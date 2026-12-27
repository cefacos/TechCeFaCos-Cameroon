/**
 * The two Google OAuth clients the plugins use. Create both in Google Cloud Console → Credentials → OAuth client ID → Web application,
 * and add the builder's origin under "Authorized JavaScript origins". Public identifiers, not secrets.
 *
 * SIGNIN_CLIENT_ID    Admin sign-in screens (Contact inbox, Newsletter, Live Chat console). Identity only: an ID token with the user's email, no scopes,
 *                     so it never needs Google's app verification. It is also written into each plugin's Apps Script config, which checks tokens against it.
 * INSTALLER_CLIENT_ID The one-click installers (Contact, Newsletter, Live Chat, Booking). They ask for sensitive scopes (Apps Script, Firebase), so Google shows
 *                     "unverified app" until the project is verified. Keep it in its own Cloud project so that never touches admin sign-in.
 * (The Comments and Push installers are classic scripts and keep their own constant in install.js; set it to the installer client too.)
 */
export const SIGNIN_CLIENT_ID = '421079705306-gq0ngsiffevk0otsrmmk968dflv9njqt.apps.googleusercontent.com';
export const INSTALLER_CLIENT_ID = '421079705306-68hn797uj787ppr99fsfrv6vfjb6chmb.apps.googleusercontent.com';
/** Older name for the sign-in client; existing imports keep working. */
export const GOOGLE_CLIENT_ID = SIGNIN_CLIENT_ID;

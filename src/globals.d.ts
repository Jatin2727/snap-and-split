// Build-time constants set in vite.config.ts.
/** true only in the Android app build (`vite build --mode android`). */
declare const __NATIVE__: boolean;
/** "" for the website (same-origin API); the HTTPS server address for the Android app. */
declare const __API_BASE__: string;

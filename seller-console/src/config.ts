// Seller console settings that are not secret.
//
// GOOGLE_CLIENT_ID: the OAuth "Web application" client ID from Google Cloud
// (see seller-console/README.md). Set it in Vercel as VITE_CONSOLE_GOOGLE_CLIENT_ID,
// or locally in seller-console/.env.local.
export const GOOGLE_CLIENT_ID: string = (import.meta.env.VITE_CONSOLE_GOOGLE_CLIENT_ID as string | undefined) ?? "";

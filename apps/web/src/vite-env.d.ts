/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** App Check debug token — local development only, from git-ignored .env.local. */
  readonly VITE_APPCHECK_DEBUG_TOKEN?: string;
  /** reCAPTCHA Enterprise site key for App Check in production. */
  readonly VITE_RECAPTCHA_ENTERPRISE_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

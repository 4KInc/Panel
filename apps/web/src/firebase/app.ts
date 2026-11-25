/**
 * Firebase bootstrap: app → App Check → AI Logic, in that order (App Check must be initialised
 * before any other Firebase service is used).
 *
 * - localhost: App Check debug provider; the token comes from VITE_APPCHECK_DEBUG_TOKEN in the
 *   git-ignored apps/web/.env.local and is set on self.FIREBASE_APPCHECK_DEBUG_TOKEN before init.
 * - anywhere else: reCAPTCHA Enterprise with VITE_RECAPTCHA_ENTERPRISE_SITE_KEY.
 * - Missing values never crash the app: App Check is skipped and its status recorded, so on-device
 *   checks still work and cloud checks (Phase 2) degrade calmly.
 *
 * AI Logic uses limited-use App Check tokens (replay protection). Token auto-refresh is off: tokens
 * are fetched only when a cloud call needs one, so opening the app makes no App Check request.
 */
import { getAI, GoogleAIBackend, type AI } from "firebase/ai";
import { initializeApp, type FirebaseApp } from "firebase/app";
import {
  CustomProvider,
  initializeAppCheck,
  ReCaptchaEnterpriseProvider,
  type AppCheck,
} from "firebase/app-check";
import { firebaseConfig } from "./config";

declare global {
  // Read by the App Check debug provider. Must be set before initializeAppCheck.
  var FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean | undefined;
}

export type AppCheckStatus =
  | "debug" // localhost with a debug token
  | "recaptcha" // production provider
  | "missing-debug-token" // localhost, VITE_APPCHECK_DEBUG_TOKEN not set
  | "missing-site-key" // non-localhost, VITE_RECAPTCHA_ENTERPRISE_SITE_KEY not set
  | "failed"; // initializeAppCheck threw

export interface FirebaseServices {
  readonly app: FirebaseApp;
  readonly ai: AI;
  readonly appCheck: AppCheck | null;
  readonly appCheckStatus: AppCheckStatus;
}

export interface BootstrapEnv {
  readonly VITE_APPCHECK_DEBUG_TOKEN?: string | undefined;
  readonly VITE_RECAPTCHA_ENTERPRISE_SITE_KEY?: string | undefined;
}

export function isLocalhost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
}

function initAppCheck(
  app: FirebaseApp,
  env: BootstrapEnv,
  hostname: string,
): { appCheck: AppCheck | null; status: AppCheckStatus } {
  const local = isLocalhost(hostname);
  const debugToken = env.VITE_APPCHECK_DEBUG_TOKEN?.trim();
  const siteKey = env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY?.trim();

  if (local && !debugToken) return { appCheck: null, status: "missing-debug-token" };
  if (!local && !siteKey) return { appCheck: null, status: "missing-site-key" };

  try {
    if (local) {
      globalThis.FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
    }
    // On localhost the debug token above takes over. The API still requires a provider and always
    // calls provider.initialize(), so use an inert one rather than loading reCAPTCHA with no key.
    const provider = local
      ? new CustomProvider({
          getToken: () => Promise.reject(new Error("Debug mode: the debug token is used instead.")),
        })
      : new ReCaptchaEnterpriseProvider(siteKey ?? "");
    const appCheck = initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: false });
    return { appCheck, status: local ? "debug" : "recaptcha" };
  } catch (error) {
    console.warn("[second-look] App Check could not start; online checks will be skipped.", error);
    return { appCheck: null, status: "failed" };
  }
}

let services: FirebaseServices | null = null;

export function bootstrapFirebase(
  env: BootstrapEnv = import.meta.env,
  hostname: string = globalThis.location?.hostname ?? "",
): FirebaseServices {
  if (services) return services;
  const app = initializeApp(firebaseConfig);
  const { appCheck, status } = initAppCheck(app, env, hostname);
  const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
  services = { app, ai, appCheck, appCheckStatus: status };
  return services;
}

/** Test-only: forget the cached services. */
export function _resetFirebaseForTests(): void {
  services = null;
}

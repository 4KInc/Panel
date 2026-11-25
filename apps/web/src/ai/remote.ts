/**
 * Remote Config, read only: the `cloud_checks_enabled` kill switch and the `code_checks` rule
 * toggles. Fetched lazily (never on open); offline keeps the last activated values or the defaults.
 */
import { parseRuleToggles, type RuleToggles } from "@panel/core";
import type { FirebaseApp } from "firebase/app";
import { fetchAndActivate, getBoolean, getRemoteConfig, getString } from "firebase/remote-config";

export interface RemoteSettings {
  cloudEnabled(): Promise<boolean>;
  ruleToggles(): Promise<RuleToggles>;
}

export function createRemoteSettings(app: FirebaseApp): RemoteSettings {
  let rc: ReturnType<typeof getRemoteConfig> | null = null;
  async function ready() {
    if (!rc) {
      rc = getRemoteConfig(app);
      rc.defaultConfig = { cloud_checks_enabled: true, code_checks: "{}" };
      rc.settings.minimumFetchIntervalMillis = 60 * 60 * 1000;
    }
    await fetchAndActivate(rc).catch(() => false); // offline: keep the last known values
    return rc;
  }
  return {
    async cloudEnabled() {
      try {
        return getBoolean(await ready(), "cloud_checks_enabled");
      } catch {
        return true; // Remote Config unavailable: the default (on); App Check still guards calls
      }
    },
    async ruleToggles() {
      try {
        return parseRuleToggles(getString(await ready(), "code_checks"));
      } catch {
        return {}; // every rule on
      }
    },
  };
}

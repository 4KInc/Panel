/**
 * Device result and degraded (limited) result. Both are finished screens.
 * Phone numbers and websites from the message are rendered as plain text only — never <a>, never tel:.
 * Message text is never rendered as HTML.
 */
import { badgeFor, buildCloudCheckRequest, formatPhoneForDisplay, getOrg } from "@second-look/core";
import { useEffect, useRef } from "preact/hooks";
import type { DeviceCheckResult } from "../pipeline/deviceCheck";
import { DEGRADED_COPY, FOUND_IN_MESSAGE_LABEL, flagText, formatSeconds, requestText } from "./copy";
import { canSpeak, speak, stopSpeaking } from "./settings";

interface Props {
  readonly result: DeviceCheckResult;
  readonly onCheckAnother: () => void;
}

export function summarise(result: DeviceCheckResult): string {
  const { indicators } = result.gate;
  const lines: string[] = [];
  if (result.kind === "degraded" && result.degradedReason) {
    lines.push(DEGRADED_COPY[result.degradedReason].body);
  }
  if (indicators.flagKinds.length === 0) {
    lines.push("We didn't spot warning signs in this first check.");
  } else {
    lines.push("Warning signs we noticed:");
    for (const k of indicators.flagKinds) lines.push(flagText(k));
  }
  if (indicators.requestType !== "NONE") lines.push(requestText(indicators.requestType));
  const org = indicators.claimedOrganisation ? getOrg(indicators.claimedOrganisation) : undefined;
  if (org) lines.push(`It says it's from ${org.displayName}.`);
  if (indicators.phones.length > 0 || indicators.domains.length > 0) {
    lines.push("Do not use the phone numbers or websites in the message to contact anyone.");
  }
  return lines.join(" ");
}

export function ResultScreen({ result, onCheckAnother }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
    return () => stopSpeaking();
  }, [result]);

  const { indicators } = result.gate;
  const degraded = result.kind === "degraded" && result.degradedReason !== null;
  const copy = degraded && result.degradedReason ? DEGRADED_COPY[result.degradedReason] : null;
  const org = indicators.claimedOrganisation ? getOrg(indicators.claimedOrganisation) : undefined;
  const latencyMs = result.records.reduce((sum, r) => sum + r.latencyMs, 0);
  const deviceBadge = result.records[0] ? badgeFor(result.records[0]) : "Checked on this device";
  const sent = buildCloudCheckRequest(indicators).sentJson;
  const hasIndicators = indicators.phones.length > 0 || indicators.domains.length > 0;

  return (
    <section class="result" aria-labelledby="result-heading">
      <h2 id="result-heading" ref={headingRef} tabIndex={-1}>
        {copy ? copy.title : "What we noticed"}
      </h2>

      {copy && <p class="calm">{copy.body}</p>}

      <p class="badge badge--device">
        <span aria-hidden="true">🔒 </span>
        {degraded
          ? "Checked on this device with simple pattern-matching"
          : `${deviceBadge} · ${formatSeconds(latencyMs)}`}
      </p>

      <div class="result__block">
        <h3>{degraded ? "Warning signs spotted by simple checks" : "Warning signs"}</h3>
        {indicators.flagKinds.length > 0 ? (
          <ul class="flags">
            {indicators.flagKinds.map((k) => (
              <li key={k}>{flagText(k)}</li>
            ))}
          </ul>
        ) : (
          <p>We didn't spot warning signs in this first check.</p>
        )}
      </div>

      {(org || indicators.requestType !== "NONE") && (
        <div class="result__block">
          <h3>About the message</h3>
          <ul class="facts">
            {org && <li>It says it's from {org.displayName}.</li>}
            {indicators.requestType !== "NONE" && <li>{requestText(indicators.requestType)}</li>}
          </ul>
        </div>
      )}

      <div class="result__block">
        <h3>{FOUND_IN_MESSAGE_LABEL}</h3>
        {hasIndicators ? (
          <ul class="found" data-testid="found-in-message">
            {indicators.phones.map((p) => (
              <li key={p}>
                <span class="found__kind">Phone number: </span>
                <span class="found__value">{formatPhoneForDisplay(p)}</span>
              </li>
            ))}
            {indicators.domains.map((d) => (
              <li key={d}>
                <span class="found__kind">Website: </span>
                <span class="found__value">{d}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p>No phone numbers or websites found in the message.</p>
        )}
      </div>

      <details class="sent">
        <summary>What will be checked online (nothing has been sent yet)</summary>
        <p>
          Only these details — never your message. This is exactly what the online check will
          receive:
        </p>
        <pre class="sent__json">{sent}</pre>
      </details>

      <div class="actions">
        <button
          type="button"
          class="button button--primary"
          disabled
          aria-describedby="coming-next"
        >
          Check these online
        </button>
        <span id="coming-next" class="hint">
          Coming next
        </span>
      </div>

      <div class="actions">
        {canSpeak() && (
          <button type="button" class="button button--secondary" onClick={() => speak(summarise(result))}>
            Read aloud
          </button>
        )}
        <button type="button" class="button button--secondary" onClick={onCheckAnother}>
          Check another message
        </button>
      </div>
    </section>
  );
}

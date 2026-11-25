import { SOFT_LIMIT_CHARS } from "../ai/deviceOptions";
import { SAMPLES, type Sample } from "../samples/samples";

interface Props {
  readonly text: string;
  readonly onTextChange: (text: string) => void;
  readonly onPickSample: (sample: Sample) => void;
  readonly onCheck: () => void;
  readonly busy: boolean;
}

export function PasteScreen({ text, onTextChange, onPickSample, onCheck, busy }: Props) {
  const tooLong = text.length > SOFT_LIMIT_CHARS;
  const empty = text.trim().length === 0;
  return (
    <form
      class="paste"
      onSubmit={(e) => {
        e.preventDefault();
        if (!empty && !busy) onCheck();
      }}
    >
      <label class="paste__label" for="message">
        Paste the message you're not sure about
      </label>
      <p class="hint" id="message-hint">
        It's read privately on this device. The message itself is never sent anywhere.
      </p>
      <textarea
        id="message"
        class="paste__box"
        rows={9}
        value={text}
        aria-describedby={`message-hint${tooLong ? " message-length" : ""}`}
        onInput={(e) => onTextChange(e.currentTarget.value)}
        spellcheck={false}
        autoComplete="off"
      />
      {tooLong && (
        <p class="notice" id="message-length" role="status">
          That's a long message. We'll check the first {SOFT_LIMIT_CHARS.toLocaleString("en-US")}{" "}
          characters on this device — usually the part that asks you to do something. Phone numbers
          and websites are found in the whole message.
        </p>
      )}
      <button type="submit" class="button button--primary" disabled={empty || busy}>
        {busy ? "Checking…" : "Check this message"}
      </button>

      <fieldset class="samples">
        <legend>Try an example (made up)</legend>
        <p class="hint">
          These messages are invented for practice. The names, numbers and websites aren't real.
        </p>
        <ul class="samples__list">
          {SAMPLES.map((s) => (
            <li key={s.id}>
              <button type="button" class="button button--secondary" onClick={() => onPickSample(s)}>
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      </fieldset>
    </form>
  );
}

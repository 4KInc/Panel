# nano-check (throwaway)

Can a third-party app on this phone use Gemini Nano through the ML Kit GenAI Prompt API
(`com.google.mlkit:genai-prompt`)? One screen: **Check status**, **Download** (only when
DOWNLOADABLE), **Test prompt** (only when AVAILABLE: the microwave prompt with timings, then a
~3,500-token input against the <4,000-token limit). Every result is logged under `NANOCHECK`.

No Firebase, no analytics, no INTERNET permission (AICore does the model download itself).

```sh
./gradlew :app:installDebug
adb shell am start -n com.heartlinmachado.nanocheck/.MainActivity --es run check   # or download / test
adb logcat -s NANOCHECK
```

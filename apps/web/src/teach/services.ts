/**
 * The real Teach services: Remote Config kill switch, Teach 1 (photo → map) and Teach 3 (map →
 * recipes), both ONLY_IN_CLOUD through Firebase AI Logic with App Check. Every call is recorded and
 * checked against the routing table.
 */
import {
  fromRawMap,
  MAP_PROMPT,
  MAP_SCHEMA,
  missingPrompt,
  UPRIGHT_PICK_PROMPT,
  UPRIGHT_PICK_SCHEMA,
  writeRecipes as coreWriteRecipes,
  SEMANTICS_SCHEMA,
  SEMANTICS_SYSTEM,
  semanticsPrompt,
  type PanelMap,
} from "@panel/core";
import { createRemoteSettings } from "../ai/remote";
import { createRecipesModel, DEFAULT_MODELS, createMapModel } from "../ai/hybrid";
import { recordedCall } from "../ai/record";
import { modeFor } from "../ai/routing";
import type { FirebaseServices } from "../firebase/app";
import type { TeachServices } from "./learn";

const strip = (t: string) => t.replace(/^```(?:json)?\s*|\s*```$/g, "");

export function createTeachServices(fb: FirebaseServices): TeachServices {
  const remote = createRemoteSettings(fb.app);
  return {
    cloudEnabled: () => remote.cloudEnabled(),
    appCheckReady() {
      return fb.appCheck !== null;
    },
    async mapPhoto(photo, { signal, timeoutMs }) {
      const model = createMapModel(fb.ai, MAP_SCHEMA);
      const { value } = await recordedCall(
        { step: "map", mode: modeFor("map"), modelName: DEFAULT_MODELS.map },
        async () => {
          const r = await model.generateContent(
            [
              { type: "text", text: MAP_PROMPT },
              { type: "inlineData", inlineData: { mimeType: "image/jpeg", data: photo.base64 } },
            ],
            { signal, timeout: timeoutMs },
          );
          return { value: r.response.text(), inferenceSource: r.response.inferenceSource };
        },
      );
      return fromRawMap(JSON.parse(strip(value)));
    },
    async pickUpright(a, b, { signal, timeoutMs }) {
      const model = createMapModel(fb.ai, UPRIGHT_PICK_SCHEMA);
      const { value } = await recordedCall(
        { step: "map", mode: modeFor("map"), modelName: DEFAULT_MODELS.map },
        async () => {
          const r = await model.generateContent(
            [
              { type: "text", text: UPRIGHT_PICK_PROMPT },
              { type: "text", text: "A:" },
              { type: "inlineData", inlineData: { mimeType: "image/jpeg", data: a.base64 } },
              { type: "text", text: "B:" },
              { type: "inlineData", inlineData: { mimeType: "image/jpeg", data: b.base64 } },
            ],
            { signal, timeout: timeoutMs },
          );
          return { value: r.response.text(), inferenceSource: r.response.inferenceSource };
        },
      );
      return value;
    },
    async findMissing(photo, map, { signal, timeoutMs }) {
      const model = createMapModel(fb.ai, MAP_SCHEMA);
      const { value } = await recordedCall(
        { step: "map", mode: modeFor("map"), modelName: DEFAULT_MODELS.map },
        async () => {
          const r = await model.generateContent(
            [
              { type: "text", text: missingPrompt(map) },
              { type: "inlineData", inlineData: { mimeType: "image/jpeg", data: photo.base64 } },
            ],
            { signal, timeout: timeoutMs },
          );
          return { value: r.response.text(), inferenceSource: r.response.inferenceSource };
        },
      );
      return fromRawMap(JSON.parse(strip(value)));
    },
    async lookAtSpot(crop, prompt, { signal, timeoutMs }) {
      const model = createMapModel(fb.ai, MAP_SCHEMA);
      const { value } = await recordedCall(
        { step: "map", mode: modeFor("map"), modelName: DEFAULT_MODELS.map },
        async () => {
          const r = await model.generateContent(
            [
              { type: "text", text: prompt },
              { type: "inlineData", inlineData: { mimeType: "image/jpeg", data: crop.base64 } },
            ],
            { signal, timeout: timeoutMs },
          );
          return { value: r.response.text(), inferenceSource: r.response.inferenceSource };
        },
      );
      return fromRawMap(JSON.parse(strip(value)));
    },
    async writeRecipes(map, tasks, opts = {}) {
      const r = await coreWriteRecipes(
        map,
        async (system, prompt, schema) => {
          const model = createRecipesModel(fb.ai, schema);
          const { value } = await recordedCall(
            { step: "recipes", mode: modeFor("recipes"), modelName: DEFAULT_MODELS.recipes },
            async () => {
              const res = await model.generateContent(
                `${system}\n\n${prompt}`,
                opts.signal ? { signal: opts.signal } : undefined,
              );
              return { value: res.response.text(), inferenceSource: res.response.inferenceSource };
            },
          );
          return value;
        },
        tasks,
        opts.part,
      );
      return r.map;
    },
    // Text only (the saved map, never the photo), routed like recipe writing (ONLY_IN_CLOUD).
    async writeSemantics(map, { signal }) {
      const model = createRecipesModel(fb.ai, SEMANTICS_SCHEMA);
      const { value } = await recordedCall(
        { step: "recipes", mode: modeFor("recipes"), modelName: DEFAULT_MODELS.recipes },
        async () => {
          const res = await model.generateContent(
            `${SEMANTICS_SYSTEM}\n\n${semanticsPrompt(map)}`,
            { signal },
          );
          return { value: res.response.text(), inferenceSource: res.response.inferenceSource };
        },
      );
      return JSON.parse(strip(value)) as unknown;
    },
  };
}

export type { PanelMap };

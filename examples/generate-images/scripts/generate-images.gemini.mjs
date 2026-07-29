#!/usr/bin/env node
// Generate one or more images from a text prompt using the Gemini API's
// image-output models (generateContent, not the Imagen predict API).
//
// Usage:
//   node generate-images.gemini.mjs "<prompt>" [outDir] [--model=gemini-3-pro-image]
//     [--count=1] [--filename=<stem>] [--aspect-ratio=1:1] [--image=<path>]...
//
// --image may be repeated to send several reference images alongside the
// prompt in one call (e.g. a subject logo plus one or more style-example
// images) — the API accepts multiple inlineData parts per request.
//
// outDir defaults to ./generated-images. --model defaults to
// gemini-3-pro-image (highest fidelity; other options are the GA
// gemini-2.5-flash-image, gemini-3.1-flash-image, and their -preview
// variants — see SKILL.md).
// --count issues that many independent generation calls (each a separate
// request, since a single call returns one image). --filename sets the
// output stem (kebab-cased); defaults to a slug of the prompt. With
// --count > 1, files are suffixed -1, -2, ...
//
// --aspect-ratio sets generationConfig.imageConfig.aspectRatio (e.g. "16:9",
// "4:3", "9:16"). Without it, the model defaults to a 1024x1024 square
// regardless of what the prompt text asks for — verified: asking for "16:9"
// in prose alone had no effect on output dimensions, only this config field
// does.
//
// Already-exported env vars win; if unset, the nearest .env walking up from the
// cwd (then from this script) is loaded automatically — no `set -a && source
// .env` prefix needed.

import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

function findEnvFile() {
  const starts = [process.cwd(), path.dirname(fileURLToPath(import.meta.url))];
  for (const start of starts) {
    let dir = start;
    while (true) {
      const candidate = path.join(dir, ".env");
      if (existsSync(candidate)) return candidate;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return undefined;
}

// Loads the nearest .env only when the var is still missing, so an explicitly
// exported value (CI secret, one-off override) always takes precedence.
function loadEnvFileIfMissing(name) {
  if (process.env[name]) return;
  const envFile = findEnvFile();
  if (!envFile) return;
  try {
    process.loadEnvFile(envFile);
  } catch (err) {
    console.error(`Warning: could not load ${envFile} — ${err.message}`);
  }
}

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_MODEL = "gemini-3-pro-image";

const MIME_TYPES_BY_EXT = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

function mimeTypeForImagePath(imagePath) {
  const ext = path.extname(imagePath).toLowerCase();
  const mimeType = MIME_TYPES_BY_EXT[ext];
  if (!mimeType) {
    throw new Error(
      `Unsupported --image extension "${ext}" — use .png, .jpg/.jpeg, or .webp`,
    );
  }
  return mimeType;
}

function requireEnv(name) {
  loadEnvFileIfMissing(name);
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required env var ${name} — export it, or add it to a .env file at the repo root (the nearest .env walking up from the cwd is loaded automatically)`,
    );
  }
  return value;
}

function toKebabCase(name) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function slugFromPrompt(prompt) {
  const words = toKebabCase(prompt).split("-").filter(Boolean).slice(0, 8);
  return words.join("-") || "image";
}

// 429 (quota) on this API includes a suggested retryDelay that can run to
// 20-30s even on a billed project — a short fixed backoff isn't enough, so
// this waits longer and retries fewer times than the Slides export script.
async function fetchWithRetry(url, options, retries = 3) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url, options);
    if (res.status !== 429 || attempt === retries) return res;
    const delayMs = 5000 * 2 ** attempt;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  throw new Error("unreachable");
}

async function generateOne(
  apiKey,
  model,
  prompt,
  aspectRatio,
  referenceImages,
) {
  const url = `${API_BASE}/${model}:generateContent?key=${apiKey}`;
  const requestParts = [
    ...referenceImages.map((referenceImage) => ({
      inlineData: referenceImage,
    })),
    { text: prompt },
  ];
  const requestBody = { contents: [{ parts: requestParts }] };
  if (aspectRatio) {
    requestBody.generationConfig = { imageConfig: { aspectRatio } };
  }
  const res = await fetchWithRetry(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(requestBody),
  });
  if (!res.ok) {
    throw new Error(
      `generateContent failed: ${res.status} ${await res.text()}`,
    );
  }
  const responseBody = await res.json();
  const parts = responseBody.candidates?.[0]?.content?.parts ?? [];
  const imagePart = parts.find((part) => part.inlineData);
  if (!imagePart) {
    const textPart = parts.find((part) => part.text);
    throw new Error(
      `No image in response — model returned text instead: ${textPart?.text ?? JSON.stringify(responseBody)}`,
    );
  }
  return {
    buffer: Buffer.from(imagePart.inlineData.data, "base64"),
    mimeType: imagePart.inlineData.mimeType,
  };
}

function extForMimeType(mimeType) {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/jpeg") return "jpg";
  if (mimeType === "image/webp") return "webp";
  throw new Error(`Unrecognized image mimeType from API: ${mimeType}`);
}

async function main() {
  const rawArgs = process.argv.slice(2);
  const isFlag = (arg) =>
    arg.startsWith("--model=") ||
    arg.startsWith("--count=") ||
    arg.startsWith("--filename=") ||
    arg.startsWith("--aspect-ratio=") ||
    arg.startsWith("--image=");
  const modelFlag = rawArgs
    .find((arg) => arg.startsWith("--model="))
    ?.slice("--model=".length);
  const countFlag = rawArgs
    .find((arg) => arg.startsWith("--count="))
    ?.slice("--count=".length);
  const filenameFlag = rawArgs
    .find((arg) => arg.startsWith("--filename="))
    ?.slice("--filename=".length);
  const aspectRatioFlag = rawArgs
    .find((arg) => arg.startsWith("--aspect-ratio="))
    ?.slice("--aspect-ratio=".length);
  const imageFlags = rawArgs
    .filter((arg) => arg.startsWith("--image="))
    .map((arg) => arg.slice("--image=".length));
  const [prompt, outDirArg] = rawArgs.filter((arg) => !isFlag(arg));

  const count = countFlag !== undefined ? Number(countFlag) : 1;
  if (!Number.isInteger(count) || count < 1) {
    console.error(
      `Invalid --count="${countFlag}" — must be a positive integer`,
    );
    process.exit(1);
  }
  const model = modelFlag ?? DEFAULT_MODEL;

  if (!prompt) {
    console.error(
      'Usage: node generate-images.gemini.mjs "<prompt>" [outDir] [--model=gemini-3-pro-image] [--count=1] [--filename=<stem>] [--aspect-ratio=1:1] [--image=<path>]...',
    );
    process.exit(1);
  }
  const stem = filenameFlag
    ? toKebabCase(filenameFlag)
    : slugFromPrompt(prompt);
  const outDir = path.resolve(outDirArg ?? "./generated-images");
  await mkdir(outDir, { recursive: true });

  const apiKey = requireEnv("GEMINI_API_KEY");

  const referenceImages = await Promise.all(
    imageFlags.map(async (imagePath) => ({
      mimeType: mimeTypeForImagePath(imagePath),
      data: (await readFile(imagePath)).toString("base64"),
    })),
  );

  for (let i = 1; i <= count; i++) {
    const { buffer, mimeType } = await generateOne(
      apiKey,
      model,
      prompt,
      aspectRatioFlag,
      referenceImages,
    );
    const ext = extForMimeType(mimeType);
    const fileName = count > 1 ? `${stem}-${i}.${ext}` : `${stem}.${ext}`;
    const destPath = path.join(outDir, fileName);
    await writeFile(destPath, buffer);
    console.log(
      `${i}/${count} -> ${destPath} (${buffer.length} bytes, ${mimeType})`,
    );
  }

  console.log(`Done. ${count} image(s) written to ${outDir}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

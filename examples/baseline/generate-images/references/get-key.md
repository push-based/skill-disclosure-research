# Getting a Gemini API key

`generate-images.gemini.mjs` needs `GEMINI_API_KEY` in the environment. Unlike the Slides export skill,
this is a plain API key — no OAuth client, no consent screen, no refresh token.

## 1. Create the key

1. Open [Google AI Studio → API keys](https://aistudio.google.com/apikey).
2. Sign in with the Google account you want billed/quota-tracked against.
3. **Create API key** → pick an existing Google Cloud project (or let it create one).
4. Copy the key into `.env` as `GEMINI_API_KEY`.

Image generation is a paid-tier feature — the free tier's default quota does not include image
models, so the underlying Cloud project needs billing enabled (**Google Cloud Console → Billing**
→ link a billing account to the project the key belongs to).

## 2. Verify it works

```bash
set -a && source .env && set +a && \
curl -s "https://generativelanguage.googleapis.com/v1beta/models?key=$GEMINI_API_KEY" \
  -o /dev/null -w "HTTP %{http_code}\n"
```

`HTTP 200` means the key is valid and enabled. A more specific check for image-generation access
specifically is just running the script itself (see the skill's `SKILL.md`) — the key can be
valid for text models while still lacking image quota, which only shows up as a 429/403 on the
actual image-generation call.

## Troubleshooting

| Symptom                                                       | Fix                                                                                                                                                                                     |
| ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `HTTP 400 API_KEY_INVALID`                                    | Key was mistyped, or revoked — recreate it at [aistudio.google.com/apikey](https://aistudio.google.com/apikey).                                                                         |
| `HTTP 403` / `PERMISSION_DENIED` on the image-generation call | Billing isn't enabled on the key's Cloud project — link a billing account, then retry.                                                                                                  |
| `HTTP 429` / `RESOURCE_EXHAUSTED`                             | Quota exceeded for the image model — check quota in [Cloud Console → APIs & Services → Quotas](https://console.cloud.google.com/apis/dashboard), or wait for the quota window to reset. |
| No key visible after project creation                         | Reload [aistudio.google.com/apikey](https://aistudio.google.com/apikey) — the key list is scoped to the currently selected Cloud project (top of page).                                 |

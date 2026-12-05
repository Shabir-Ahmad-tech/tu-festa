# CYBERGUARD

An English and Korean booth app with four tools: Message check, Link check, Ask for help, and the offline Scam Simulator. The findings show what to do next, what the scanner observed, and whether an AI model responded.

## Run the booth app on Windows

Double-click **Start CYBERGUARD.cmd**. The launcher opens http://127.0.0.1:8765/?kiosk on the booth laptop and prints a **Booth QR** address for phones on the same Wi-Fi. Leave the launcher window open during the booth. Press Ctrl+C to stop the server, and use **New session** between visitors.

## How checks work

- The message classifier trains when the server starts using the included 88 labeled English and Korean examples in `training.tsv`. It weights observed words, word pairs and Korean character pairs by their frequencies in each class. Its output is an educational signal. This small, authored dataset has no representative field-accuracy benchmark.
- Message checks combine the classifier, explicit indicators, and inspection of up to three embedded HTTP(S) addresses. Adding labeled rows and restarting retrains the classifier.
- The link checker parses the actual host, tests address characteristics, and compares the exact normalized host with a bundled Polkadot community phishing snapshot. The snapshot contains 54,047 unique entries after normalization. Coverage is strongest for cryptocurrency-related scams. An unlisted host may still be unsafe.
- `python reputation.py` refreshes the snapshot from the fixed upstream address on an internet-connected machine. The app loads the replacement on restart. Visitor submissions are never sent to the feed provider. Source data is distributed under Apache 2.0, originally from the [Polkadot phishing repository](https://github.com/polkadot-js/phishing), blob `8fcd618cd1d515dbf4c0d563f106478e5d2fd915`. The bundled JSON was compacted. See LICENSE-polkadot.txt. The QR renderer is [QRCode.js](https://github.com/davidshimjs/qrcodejs) under LICENSE-qrcodejs.txt.
- Ask for help offers recovery steps for different situations, including a clicked link, an exposed password, and money already sent. Visitors can open it from a check to ask about that result.
- Scam Simulator contains twelve fictional English and Korean conversations. Each scenario has two branching decisions with immediate explanations, warning-sign recognition, bounded scoring, achievements, a performance report, and replay. Choices stay in the current browser session; the simulator does not collect free-form text, open links, or send scenario data to the backend. **New session** and the kiosk idle reset clear its state.
- The static reader does bounded GET requests, checks every redirect against public DNS, pins the connection to the checked address, and verifies TLS. It parses the response as data. It runs without a browser, cookies, page scripts, or form submissions. An address without readable content is shown as unverified.

## Verification

Run the automated suites from PowerShell in this folder:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -v
node --test
```

The Node test runner discovers `simulator.test.js`; a valid run reports six simulator tests, not zero. To run the desktop, phone, and kiosk browser smoke checks, start `.\.venv\Scripts\python.exe server.py` in one terminal and run `node tools/browser-smoke.mjs 8765` in another. Node 22+ and an installed Chromium-family browser are required; set `CHROME_PATH` if the browser is not found automatically. The browser checks intercept API requests and fail on unexpected external requests or console errors.

## AI and rendered page setup

Set options in the server's .env file or environment and restart it. Keep credentials out of client files and source control.

| Setting | What it enables |
| --- | --- |
| `CYBERGUARD_LLM=openrouter` | Hosted AI using `OPENROUTER_API_KEY`. |
| `CYBERGUARD_OPENROUTER_MODEL=google/gemma-4-26b-a4b-it:free` | The default is Gemma 4 26B. OpenRouter can fall back to Gemma 4 31B Free if the primary fails. An explicit free model override or `openrouter/free` is also supported. |
| `FIRECRAWL_API_KEY` | Remote rendering of eligible public HTTPS pages if the static reader cannot get usable content. Excludes credential-bearing addresses, query links and likely private paths. |
| `CYBERGUARD_FETCH=0` | Use address checks only. Live page and reputation requests stay off. |

The visitor form shows the online setting before submission. A direct API caller must send `"online": true` to request AI and live link checks. The AI receives a redacted version of the input and compact scanner observations. Partial redaction cannot remove every secret. For the booth, start with the built-in examples and ask visitors to remove personal details. Hosted AI and Firecrawl need outbound HTTPS. The findings show if a service could not respond.

The Firecrawl request uses its single-page [scrape API](https://docs.firecrawl.dev/api-reference/endpoint/scrape). The app receives only HTML evidence and does not provide Firecrawl with a logged-in browser profile or actions. It can still miss pages that restrict access, redirect differently, or change over time.

## FastAPI deployment

Use Python 3.11 or newer for the FastAPI entry point. Run these commands from this folder:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8765 --no-access-log
```

For remote phones, put an HTTPS reverse proxy in front of the ASGI service. The included Dockerfile also runs FastAPI on port 8765. The frontend and API share one origin. Configure request timeouts and body limits at the proxy. Keep proxy logs free of submitted content. Use a single worker for the built-in per-client rate limit, or use a shared edge limit when running multiple workers. Configure trusted forwarding only for your proxy. Both entry points provide an OpenAPI schema at /openapi.json.

## API

| Method | Route | Result |
| --- | --- | --- |
| GET | /api/v1/health | Service status |
| POST | /api/v1/checks/url | Assessment, indicators, action and limitation |
| POST | /api/v1/checks/message | Assessment, indicators, action and limitation |
| POST | /api/v1/assistant | Text answer in the selected language |

Send JSON with text (1–4,000 characters) and optional language (en or ko). Findings are educational guidance and cannot certify a URL or sender. Invalid JSON and invalid inputs return 422, unsupported media types 415, oversized bodies 413, and throttled requests 429. The server accepts at most 20,000 bytes and limits each client to 90 requests per minute.

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8765/api/v1/checks/message -ContentType application/json -Body '{"text":"Urgent redelivery fee","language":"en"}'
```

Rehearse with the delivery scam, public test page, and recovery examples. Check the AI and link coverage labels on the network the booth will use. Select **New session** between visitors.

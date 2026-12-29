# SignBridge Live

Real-time, browser-based sign language interpreter and clinical SOAP documentation tool for healthcare settings.

SignBridge Live captures hand landmarks locally with MediaPipe, matches custom gesture sequences on-device with k-nearest neighbors (k-NN), translates recognized transcripts into regional languages via Groq, reads translations aloud using the Web Speech API, and extracts structured clinical intake notes (symptoms, location, duration, severity, aggravators, red flags, and follow-up questions).

## Features

- **On-device hand tracking:** Uses `@mediapipe/tasks-vision` (`HandLandmarker`) in the browser to extract 21 3D hand landmarks per frame. Raw video stays on the user's device.
- **Custom gesture recorder & k-NN matcher:** Record 20-frame samples for any sign label directly in `localStorage`. Landmarks are normalized relative to the wrist for position invariance.
- **Built-in evaluation:** Run Leave-One-Out Cross-Validation (LOOCV) against stored samples with a live confusion matrix, held-out accuracy, and frame latency readout.
- **Multilingual translation & voice output:** Supports English, Telugu, Hindi, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi, and Urdu with BCP 47 Web Speech synthesis.
- **Clinical SOAP extraction & PDF export:** Calls the `/api/extract` route (Groq `llama-3.1-8b-instant`) to return structured JSON, calculates a completeness score, flags red flags and missing clinical info, and formats print-ready output via CSS print styles.
- **Offline fallback:** When `GROQ_API_KEY` is not set, `/api/extract` returns sample translations and mock clinical extraction data so the UI can still be demoed.

## Architecture

1. **Vision pipeline (client):** Webcam stream feeds MediaPipe `HandLandmarker` in `VIDEO` mode (GPU delegate). Live FPS and per-frame inference latency are displayed on the feed.
2. **Gesture classification (client):** Rolling 20-frame normalized buffers are compared against recorded `localStorage` samples by mean Euclidean sequence distance. Matches above the confidence threshold append to the transcript.
3. **Translation & clinical extraction (server):** Next.js App Router endpoint `app/api/extract/route.ts` forwards requests to Groq's OpenAI-compatible chat completions endpoint using `llama-3.1-8b-instant`. An optional FastAPI equivalent is provided in `backend.py`.
4. **Speech synthesis (client):** Maps the active target language to its BCP 47 locale (for example, `te-IN`, `hi-IN`) and selects a matching browser voice when available.

## Tech Stack

- **Framework:** Next.js 16, React 19, TypeScript
- **Styling:** Tailwind CSS 4
- **Computer Vision:** MediaPipe Tasks Vision (`@mediapipe/tasks-vision`)
- **LLM API:** Groq Cloud (`llama-3.1-8b-instant`)
- **Speech:** Web Speech API (`SpeechSynthesis`)
- **Storage:** Browser `localStorage` (custom sign samples)
- **Optional Python backend:** FastAPI, Uvicorn, Pydantic, Requests (`backend.py`)

## Project Structure

```text
SignBridgeLive/
├── app/
│   ├── api/extract/route.ts         # Translation & clinical SOAP extraction API
│   ├── globals.css                  # Global Tailwind styles
│   ├── layout.tsx                   # Root layout, metadata, and Figtree / Geist Mono fonts
│   └── page.tsx                     # Application entry page
├── components/
│   └── signbridge/
│       └── app-shell.tsx            # Camera feed, MediaPipe loop, k-NN matcher, SOAP & LOOCV UI
├── public/                          # Static assets
├── backend.py                       # Optional FastAPI SOAP extraction service
├── requirements.txt                 # Python dependencies for backend.py
├── next.config.ts                   # Next.js configuration
├── tsconfig.json                    # TypeScript configuration
├── eslint.config.mjs                # ESLint configuration
└── package.json                     # Node dependencies and scripts
```

## Getting Started

### Prerequisites

- Node.js 20 or later
- A modern browser with webcam access (Chrome or Edge recommended for GPU MediaPipe delegate and regional speech voices)
- Optional: a [Groq API key](https://console.groq.com/) for live LLM translation and clinical extraction

### Installation

```bash
git clone https://github.com/LokeshBalaji-11/signbridge-live-.git
cd signbridge-live-
npm install
```

### Environment Variables

Create `.env.local` in the project root:

```env
GROQ_API_KEY=your_groq_api_key_here
```

If omitted, `/api/extract` falls back to demo responses so you can test the interface without a key.

### Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000), allow webcam access, record at least one sample in the **Training Recorder** panel, and switch between **Live Translation**, **Medical Analysis**, and **Evaluation** tabs.

### Production Build

```bash
npm run lint
npm run build
npm start
```

### Optional FastAPI Service

```bash
pip install -r requirements.txt
python backend.py
```

Starts the standalone FastAPI endpoint at `POST http://localhost:8000/api/process-clinical` (requires `GROQ_API_KEY` in the environment or `.env`).

## Deployment

This project is a standard Next.js App Router application ready for Vercel:

1. Import the repository into Vercel with the root directory set to `.`.
2. Add `GROQ_API_KEY` under **Project Settings > Environment Variables** (optional; fallback mode runs without it).
3. Deploy.

> **Note:** Webcam access (`navigator.mediaDevices.getUserMedia`) requires HTTPS in production. Vercel serves deployments over HTTPS by default.

## Privacy & Limitations

- Video frames are processed entirely in the browser and are never uploaded.
- Only recognized/entered text transcripts are sent to `/api/extract` (and on to Groq when `GROQ_API_KEY` is configured).
- Custom sign samples are stored per browser in `localStorage` and are not synced across devices.
- This project is a prototype and is **not** a certified medical device. Do not use it as a substitute for a qualified medical interpreter or clinical judgment.

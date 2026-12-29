"use client";

import { useState, useEffect, useRef } from "react";
import { FilesetResolver, HandLandmarker, DrawingUtils, type NormalizedLandmark } from "@mediapipe/tasks-vision";

const SIGN_LANGUAGES = [
  "Indian Sign Language (ISL)",
  "American Sign Language (ASL)",
  "British Sign Language (BSL)",
  "Australian Sign Language (Auslan)",
  "French Sign Language (LSF)",
  "Japanese Sign Language (JSL)",
  "Chinese Sign Language (CSL)",
  "Korean Sign Language (KSL)",
  "Russian Sign Language (RSL)",
  "German Sign Language (DGS)",
  "Italian Sign Language (LIS)",
  "Spanish Sign Language (LSE)",
];

const SPOKEN_LANGUAGES = [
  "English",
  "Telugu",
  "Hindi",
  "Tamil",
  "Kannada",
  "Malayalam",
  "Marathi",
  "Bengali",
  "Gujarati",
  "Punjabi",
  "Urdu",
];

// Exact BCP 47 language codes for native voice pronunciation
const SPEECH_LANG_MAP: Record<string, string> = {
  English: "en-IN",
  Telugu: "te-IN",
  Hindi: "hi-IN",
  Tamil: "ta-IN",
  Kannada: "kn-IN",
  Malayalam: "ml-IN",
  Marathi: "mr-IN",
  Bengali: "bn-IN",
  Gujarati: "gu-IN",
  Punjabi: "pa-IN",
  Urdu: "ur-IN",
};

const TARGET_FRAMES = 20;

interface StoredSample {
  label: string;
  frames: NormalizedLandmark[][];
}

interface ClinicalAnalysis {
  symptoms: string[];
  location: string;
  duration: string;
  severity: string;
  aggravators: string[];
  red_flags: string[];
  missing_info: string[];
}

interface EvalResults {
  accuracy: number;
  matrix: Record<string, Record<string, number>>;
  labels: string[];
  totalSamples: number;
}

type VisionStatus = "awaiting-camera" | "loading-model" | "active" | "error";

interface StatusNotice {
  tone: "info" | "success" | "warning" | "error";
  text: string;
}

function loadSamples(): StoredSample[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem("sign_samples");
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredSample[]) : [];
  } catch {
    return [];
  }
}

function normalizeFrame(landmarks: NormalizedLandmark[]): NormalizedLandmark[] {
  const wrist = landmarks[0];
  return landmarks.map((lm) => ({
    x: lm.x - wrist.x,
    y: lm.y - wrist.y,
    z: lm.z - wrist.z,
    visibility: lm.visibility ?? 1.0,
  }));
}

function frameDistance(f1: NormalizedLandmark[], f2: NormalizedLandmark[]) {
  let sum = 0;
  for (let i = 0; i < f1.length; i++) {
    sum +=
      Math.pow(f1[i].x - f2[i].x, 2) +
      Math.pow(f1[i].y - f2[i].y, 2) +
      Math.pow(f1[i].z - f2[i].z, 2);
  }
  return Math.sqrt(sum);
}

function sequenceDistance(seq1: NormalizedLandmark[][], seq2: NormalizedLandmark[][]) {
  const len = Math.min(seq1.length, seq2.length);
  if (len === 0) return Infinity;
  let dist = 0;
  for (let i = 0; i < len; i++) dist += frameDistance(seq1[i], seq2[i]);
  return dist / len;
}

function calculateCompleteness(data: ClinicalAnalysis) {
  let score = 0;
  if (data.symptoms.length > 0) score += 25;
  if (data.location.length > 3) score += 25;
  if (data.duration.length > 3) score += 25;
  if (data.severity.length > 3) score += 25;
  return score;
}

function IconBrand({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M18 11V6a2 2 0 0 0-4 0v5" />
      <path d="M14 10V4a2 2 0 0 0-4 0v6" />
      <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.9-5.9-2.3L3.3 16.9a2 2 0 0 1 2.8-2.8L8 16" />
    </svg>
  );
}

function IconChevronDown({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function IconCamera({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" />
      <rect x="2" y="6" width="14" height="12" rx="2" />
    </svg>
  );
}

function IconVolume({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" />
      <path d="M16 9a5 5 0 0 1 0 6" />
      <path d="M19.364 18.364a9 9 0 0 0 0-12.728" />
    </svg>
  );
}

function IconSparkle({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
    </svg>
  );
}

function IconPrinter({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6" />
      <rect x="6" y="14" width="12" height="8" rx="1" />
    </svg>
  );
}

function IconAlert({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.85} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

function IconSpinner({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className={className}>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-25" />
      <path fill="currentColor" d="M4 12a8 8 0 0 1 8-8v3a5 5 0 0 0-5 5H4z" className="opacity-85" />
    </svg>
  );
}

function IconShield({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

const STATUS_META: Record<VisionStatus, { label: string; dotClass: string; pillClass: string }> = {
  "awaiting-camera": {
    label: "Waiting for camera",
    dotClass: "bg-amber-500",
    pillClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
  "loading-model": {
    label: "Loading tracker",
    dotClass: "bg-teal-600 animate-pulse motion-reduce:animate-none",
    pillClass: "border-teal-200 bg-teal-50 text-teal-800",
  },
  active: {
    label: "Tracking active",
    dotClass: "bg-emerald-600",
    pillClass: "border-emerald-200 bg-emerald-50 text-emerald-800",
  },
  error: {
    label: "Camera unavailable",
    dotClass: "bg-rose-600",
    pillClass: "border-rose-200 bg-rose-50 text-rose-800",
  },
};

export function AppShell() {
  const [signSearch, setSignSearch] = useState("");
  const [activeSignLang, setActiveSignLang] = useState(SIGN_LANGUAGES[0]);
  const [activeSpokenLang, setActiveSpokenLang] = useState(SPOKEN_LANGUAGES[0]);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<"translation" | "analysis" | "evaluation">("translation");

  const [transcript, setTranscript] = useState("");
  const [translatedTranscript, setTranslatedTranscript] = useState("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [visionStatus, setVisionStatus] = useState<VisionStatus>("awaiting-camera");
  const [visionError, setVisionError] = useState<string | null>(null);
  const [recorderNotice, setRecorderNotice] = useState<StatusNotice | null>(null);
  const [evalNotice, setEvalNotice] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const [analysisData, setAnalysisData] = useState<ClinicalAnalysis | null>(null);
  const [completenessScore, setCompletenessScore] = useState(0);
  const [evalResults, setEvalResults] = useState<EvalResults | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [fps, setFps] = useState(0);
  const [latency, setLatency] = useState(0);
  const requestRef = useRef<number>(0);
  const lastVideoTimeRef = useRef<number>(-1);

  const [recordingLabel, setRecordingLabel] = useState("");
  const [isRecordingUI, setIsRecordingUI] = useState(false);
  const [recordingProgress, setRecordingProgress] = useState(0);
  const [samplesCount, setSamplesCount] = useState(0);

  const isRecordingRef = useRef(false);
  const currentLabelRef = useRef("");
  const framesBuffer = useRef<NormalizedLandmark[][]>([]);
  const latestLandmarksRef = useRef<NormalizedLandmark[] | null>(null);

  const liveBufferRef = useRef<NormalizedLandmark[][]>([]);
  const [detection, setDetection] = useState<{ label: string; confidence: number; top3: string[] } | null>(null);

  const displayTranscript = activeSpokenLang === "English" ? transcript : translatedTranscript || transcript;
  const statusInfo = STATUS_META[visionStatus];

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setSamplesCount(loadSamples().length);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsDropdownOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Automatically translate transcript into active language using the API
  useEffect(() => {
    if (!transcript || activeSpokenLang === "English") return;

    let cancelled = false;
    async function translateText() {
      setIsTranslating(true);
      setApiError(null);
      try {
        const res = await fetch("/api/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ transcript, targetLanguage: activeSpokenLang, action: "translate" }),
        });
        if (!res.ok) {
          if (!cancelled) {
            setApiError(`Translation into ${activeSpokenLang} failed. Showing original text.`);
            setTranslatedTranscript(transcript);
          }
          return;
        }
        const data: { translatedText?: string } = await res.json();
        if (!cancelled) {
          setTranslatedTranscript(data.translatedText || transcript);
        }
      } catch {
        if (!cancelled) {
          setApiError("Network error while translating transcript.");
          setTranslatedTranscript(transcript);
        }
      } finally {
        if (!cancelled) setIsTranslating(false);
      }
    }
    translateText();
    return () => {
      cancelled = true;
    };
  }, [transcript, activeSpokenLang]);

  useEffect(() => {
    let handLandmarker: HandLandmarker | undefined;
    let stream: MediaStream | undefined;
    let frameCount = 0;
    let lastFpsTime = performance.now();
    let isActive = true;

    async function initializeVision() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          if (isActive) {
            setVisionStatus("error");
            setVisionError("Camera access is not supported in this browser. Use a recent version of Chrome or Edge.");
          }
          return;
        }

        if (isActive) setVisionStatus("awaiting-camera");
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
        if (videoRef.current && isActive) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        if (isActive) setVisionStatus("loading-model");
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2/wasm"
        );
        handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numHands: 1,
        });

        if (isActive) setVisionStatus("active");

        const renderLoop = () => {
          if (!isActive) return;

          if (videoRef.current && videoRef.current.readyState >= 2 && canvasRef.current && handLandmarker) {
            const video = videoRef.current;
            const canvas = canvasRef.current;
            const ctx = canvas.getContext("2d");

            if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
              canvas.width = video.videoWidth || 1280;
              canvas.height = video.videoHeight || 720;
            }

            const startTimeMs = performance.now();

            if (video.currentTime !== lastVideoTimeRef.current) {
              lastVideoTimeRef.current = video.currentTime;
              const results = handLandmarker.detectForVideo(video, startTimeMs);
              setLatency(Math.round(performance.now() - startTimeMs));

              if (ctx) {
                ctx.save();
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                ctx.translate(canvas.width, 0);
                ctx.scale(-1, 1);

                if (results.landmarks && results.landmarks.length > 0) {
                  const currentLandmarks = results.landmarks[0];
                  latestLandmarksRef.current = currentLandmarks;
                  const drawingUtils = new DrawingUtils(ctx);
                  drawingUtils.drawConnectors(currentLandmarks, HandLandmarker.HAND_CONNECTIONS, {
                    color: "#14b8a6",
                    lineWidth: 3,
                  });
                  drawingUtils.drawLandmarks(currentLandmarks, {
                    color: "#f8fafc",
                    fillColor: "#0f766e",
                    lineWidth: 1.5,
                    radius: 4,
                  });

                  if (isRecordingRef.current) {
                    framesBuffer.current.push(currentLandmarks);
                    setRecordingProgress(framesBuffer.current.length);
                    if (framesBuffer.current.length >= TARGET_FRAMES) {
                      isRecordingRef.current = false;
                      const samples = loadSamples();
                      const label = currentLabelRef.current;
                      samples.push({ label, frames: framesBuffer.current });
                      localStorage.setItem("sign_samples", JSON.stringify(samples));
                      setIsRecordingUI(false);
                      setRecordingProgress(0);
                      setSamplesCount(samples.length);
                      setRecorderNotice({
                        tone: "success",
                        text: `Saved 20-frame sample for "${label}".`,
                      });
                    }
                  } else {
                    liveBufferRef.current.push(currentLandmarks);
                    if (liveBufferRef.current.length > TARGET_FRAMES) liveBufferRef.current.shift();

                    if (liveBufferRef.current.length === TARGET_FRAMES && frameCount % 5 === 0) {
                      const samples = loadSamples();
                      if (samples.length > 0) {
                        const normLive = liveBufferRef.current.map(normalizeFrame);
                        const distances = samples.map((sample) => {
                          const normSample = sample.frames.map(normalizeFrame);
                          return { label: sample.label, dist: sequenceDistance(normLive, normSample) };
                        });

                        distances.sort((a, b) => a.dist - b.dist);
                        const bestDist = distances[0].dist;
                        const confidence = Math.max(0, 1 - bestDist * 2.0);

                        if (confidence > 0.2) {
                          const top3 = Array.from(new Set(distances.slice(0, 3).map((d) => d.label)));

                          setDetection({ label: distances[0].label, confidence, top3 });

                          if (confidence >= 0.45) {
                            setTranscript((prev) => (prev + " " + distances[0].label).trim());
                            liveBufferRef.current = [];
                          }
                        } else {
                          setDetection(null);
                        }
                      }
                    }
                  }
                } else {
                  latestLandmarksRef.current = null;
                  liveBufferRef.current = [];
                  if (frameCount % 30 === 0) setDetection(null);
                }
                ctx.restore();
              }
            }

            frameCount++;
            const now = performance.now();
            if (now - lastFpsTime >= 1000) {
              setFps(Math.round((frameCount * 1000) / (now - lastFpsTime)));
              frameCount = 0;
              lastFpsTime = now;
            }
          }
          requestRef.current = requestAnimationFrame(renderLoop);
        };

        requestRef.current = requestAnimationFrame(renderLoop);
      } catch (err) {
        console.error("Vision Engine failed to load:", err);
        if (isActive) {
          setVisionStatus("error");
          setVisionError("Unable to access the camera or load the hand tracker. Check browser camera permissions and reload.");
        }
      }
    }

    initializeVision();

    return () => {
      isActive = false;
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (handLandmarker) handLandmarker.close();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const startRecording = () => {
    const label = recordingLabel.trim();
    if (!label) {
      setRecorderNotice({ tone: "warning", text: "Enter a sign label before recording." });
      return;
    }
    if (!latestLandmarksRef.current) {
      setRecorderNotice({ tone: "warning", text: "Place one hand clearly in view of the camera first." });
      return;
    }
    setRecorderNotice({ tone: "info", text: `Recording "${label}" — hold or perform the gesture steadily.` });
    currentLabelRef.current = label;
    framesBuffer.current = [];
    setRecordingProgress(0);
    isRecordingRef.current = true;
    setIsRecordingUI(true);
  };

  const handleClearSamples = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    localStorage.removeItem("sign_samples");
    setSamplesCount(0);
    setTranscript("");
    setTranslatedTranscript("");
    setDetection(null);
    setEvalResults(null);
    setConfirmClear(false);
    setRecorderNotice({ tone: "info", text: "Cleared all saved sign samples." });
  };

  const handleSpeak = () => {
    const textToSpeak = displayTranscript;
    if (!textToSpeak || typeof window === "undefined" || !("speechSynthesis" in window)) return;

    setIsSpeaking(true);
    window.speechSynthesis.cancel();

    const utterance = new SpeechSynthesisUtterance(textToSpeak);
    utterance.lang = SPEECH_LANG_MAP[activeSpokenLang] || "en-IN";

    const voices = window.speechSynthesis.getVoices();
    const langCode = utterance.lang.toLowerCase();
    const baseLang = langCode.split("-")[0];

    const nativeVoice = voices.find(
      (v) => v.lang.toLowerCase() === langCode || v.lang.toLowerCase().startsWith(baseLang)
    );
    if (nativeVoice) {
      utterance.voice = nativeVoice;
    }

    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    window.speechSynthesis.speak(utterance);
  };

  const extractMedicalData = async () => {
    const textToAnalyze = displayTranscript.trim();
    if (!textToAnalyze) {
      setApiError("Enter or sign a patient transcript before extracting clinical data.");
      return;
    }
    setIsAnalyzing(true);
    setApiError(null);
    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: textToAnalyze, action: "extract" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setApiError(typeof data?.error === "string" ? data.error : "Clinical extraction failed.");
        setIsAnalyzing(false);
        return;
      }
      const normalized: ClinicalAnalysis = {
        symptoms: Array.isArray(data.symptoms) ? data.symptoms : [],
        location: typeof data.location === "string" ? data.location : "",
        duration: typeof data.duration === "string" ? data.duration : "",
        severity: typeof data.severity === "string" ? data.severity : "",
        aggravators: Array.isArray(data.aggravators) ? data.aggravators : [],
        red_flags: Array.isArray(data.red_flags) ? data.red_flags : [],
        missing_info: Array.isArray(data.missing_info) ? data.missing_info : [],
      };
      setAnalysisData(normalized);
      setCompletenessScore(calculateCompleteness(normalized));
      setActiveTab("analysis");
    } catch (err) {
      console.error("Failed to extract", err);
      setApiError("Network error while extracting clinical data.");
    }
    setIsAnalyzing(false);
  };

  const runEvaluation = () => {
    const samples = loadSamples();
    if (samples.length < 2) {
      setEvalNotice("Record at least 2 gesture samples in the Training Recorder to run cross-validation.");
      return;
    }
    setEvalNotice(null);

    let correct = 0;
    const matrix: Record<string, Record<string, number>> = {};
    const labels = Array.from(new Set(samples.map((s) => s.label)));

    labels.forEach((l1) => {
      matrix[l1] = {};
      labels.forEach((l2) => {
        matrix[l1][l2] = 0;
      });
    });

    samples.forEach((testSample, testIdx) => {
      const trainSamples = samples.filter((_, idx) => idx !== testIdx);
      const normTest = testSample.frames.map(normalizeFrame);

      let bestDist = Infinity;
      let predictedLabel = labels[0];

      trainSamples.forEach((train) => {
        const normTrain = train.frames.map(normalizeFrame);
        const dist = sequenceDistance(normTest, normTrain);
        if (dist < bestDist) {
          bestDist = dist;
          predictedLabel = train.label;
        }
      });

      matrix[testSample.label][predictedLabel] = (matrix[testSample.label][predictedLabel] || 0) + 1;
      if (testSample.label === predictedLabel) correct++;
    });

    setEvalResults({
      accuracy: Math.round((correct / samples.length) * 100),
      matrix,
      labels,
      totalSamples: samples.length,
    });
  };

  const handlePrint = () => window.print();

  const filteredSigns = SIGN_LANGUAGES.filter((lang) =>
    lang.toLowerCase().includes(signSearch.toLowerCase())
  );

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#f8fafc] text-[#0f172a] print:min-h-0 print:bg-white print:text-black">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm print:hidden">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
              <IconBrand className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-[17px] font-semibold tracking-[-0.02em] text-slate-900">
                SignBridge Live
              </h1>
              <p className="hidden truncate text-xs text-slate-500 sm:block">
                Clinical Sign Language Interpreter
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Searchable Sign Language Combobox */}
            <div className="relative" ref={dropdownRef}>
              <input
                type="text"
                role="combobox"
                aria-controls="sign-language-listbox"
                placeholder={activeSignLang}
                aria-label="Search sign language"
                aria-expanded={isDropdownOpen}
                value={signSearch}
                onFocus={() => setIsDropdownOpen(true)}
                onChange={(e) => {
                  setSignSearch(e.target.value);
                  setIsDropdownOpen(true);
                }}
                className="h-10 w-44 rounded-lg border border-slate-200 bg-slate-50 pl-3 pr-8 text-sm text-slate-900 placeholder:text-slate-600 transition-colors hover:border-slate-300 focus:border-teal-700 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/20 sm:w-64"
              />
              <IconChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              {isDropdownOpen && (
                <div className="absolute right-0 top-12 z-50 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg shadow-slate-900/5">
                  <ul id="sign-language-listbox" className="max-h-64 overflow-y-auto py-0.5" role="listbox">
                    {filteredSigns.length > 0 ? (
                      filteredSigns.map((lang) => {
                        const selected = lang === activeSignLang;
                        return (
                          <li
                            key={lang}
                            role="option"
                            aria-selected={selected}
                            onClick={() => {
                              setActiveSignLang(lang);
                              setIsDropdownOpen(false);
                              setSignSearch("");
                            }}
                            className={`cursor-pointer rounded-lg px-3 py-2 text-sm transition-colors ${
                              selected
                                ? "bg-teal-50 font-medium text-teal-800"
                                : "text-slate-700 hover:bg-slate-50 hover:text-slate-900"
                            }`}
                          >
                            {lang}
                          </li>
                        );
                      })
                    ) : (
                      <li className="px-3 py-2 text-sm text-slate-500">No matching sign language</li>
                    )}
                  </ul>
                </div>
              )}
            </div>

            {/* Target Spoken Language */}
            <div className="relative">
              <select
                value={activeSpokenLang}
                onChange={(e) => {
                  setActiveSpokenLang(e.target.value);
                  setApiError(null);
                  if (e.target.value === "English") setTranslatedTranscript("");
                }}
                aria-label="Target spoken language"
                className="h-10 appearance-none rounded-lg border border-slate-200 bg-slate-50 pl-3 pr-8 text-sm font-medium text-slate-800 transition-colors hover:border-slate-300 focus:border-teal-700 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/20"
              >
                {SPOKEN_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
              <IconChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Clinical Workspace */}
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 gap-5 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_430px] print:block print:max-w-none print:p-0">
        {/* Left: Live Camera & Training Recorder */}
        <section className="flex min-w-0 flex-col gap-4 print:hidden">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {/* Feed Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <h2 className="text-balance text-[15px] font-semibold tracking-[-0.01em] text-slate-900">
                  Live Clinical Feed
                </h2>
                <span className="truncate rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  {activeSignLang}
                </span>
              </div>
              <span
                className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium ${statusInfo.pillClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dotClass}`} />
                {statusInfo.label}
              </span>
            </div>

            {/* Unobstructed Video Viewport */}
            <div className="p-3">
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl bg-slate-950 outline outline-1 -outline-offset-1 outline-black/10 lg:aspect-auto lg:h-[calc(100vh-295px)] lg:min-h-[380px]">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="absolute inset-0 h-full w-full scale-x-[-1] object-cover"
                />
                <canvas
                  ref={canvasRef}
                  className="absolute inset-0 z-10 h-full w-full object-cover"
                />

                {/* Awaiting camera permission overlay */}
                {visionStatus === "awaiting-camera" && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/85 px-6 text-center text-white">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-teal-300">
                      <IconCamera className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-medium">Allow camera access to begin tracking</p>
                    <p className="mt-1 max-w-sm text-xs text-slate-300">
                      Video is processed locally in your browser with MediaPipe and is never uploaded.
                    </p>
                  </div>
                )}

                {/* Loading model overlay */}
                {visionStatus === "loading-model" && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/45 px-6 text-center text-white backdrop-blur-[2px]">
                    <IconSpinner className="mb-2.5 h-6 w-6 animate-spin text-teal-300 motion-reduce:animate-none" />
                    <p className="text-sm font-medium">Initializing MediaPipe hand tracker...</p>
                  </div>
                )}

                {/* Camera / Vision Error overlay */}
                {visionError && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/90 px-6 text-center text-white">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-300">
                      <IconAlert className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-semibold">Camera unavailable</p>
                    <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-300">{visionError}</p>
                  </div>
                )}

                {/* Live Detected Sign Toast (only visible when a gesture matches) */}
                {detection && (
                  <div className="absolute right-3 top-3 z-20 min-w-[180px] rounded-xl border border-white/15 bg-slate-950/85 px-3.5 py-2.5 text-white backdrop-blur-md">
                    <div className="flex items-baseline justify-between gap-4">
                      <div>
                        <p className="text-[11px] font-medium text-teal-300">Detected sign</p>
                        <p className="mt-0.5 text-lg font-semibold leading-tight tracking-[-0.01em]">
                          {detection.label}
                        </p>
                      </div>
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          detection.confidence > 0.75 ? "text-emerald-300" : "text-amber-300"
                        }`}
                      >
                        {(detection.confidence * 100).toFixed(0)}%
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                      <div
                        className={`h-full rounded-full transition-[width] duration-150 ${
                          detection.confidence > 0.75 ? "bg-emerald-400" : "bg-amber-400"
                        }`}
                        style={{ width: `${Math.min(100, Math.round(detection.confidence * 100))}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Live Recording Indicator */}
                {isRecordingUI && (
                  <div className="absolute left-3 top-3 z-20 flex items-center gap-2 rounded-full border border-rose-400/40 bg-rose-950/85 px-3 py-1.5 text-xs font-medium text-rose-100 backdrop-blur-md">
                    <span className="h-2 w-2 rounded-full bg-rose-400 animate-pulse motion-reduce:animate-none" />
                    <span className="font-mono tabular-nums">
                      Recording {recordingProgress}/{TARGET_FRAMES}
                    </span>
                  </div>
                )}

                {/* Subtle Bottom Telemetry Strip (only when tracking is active) */}
                {visionStatus === "active" && (
                  <div className="absolute bottom-3 left-3 z-20 flex items-center gap-2.5 rounded-lg border border-white/10 bg-slate-950/75 px-3 py-1.5 font-mono text-xs text-slate-200 tabular-nums backdrop-blur-md">
                    <span>
                      <span className="font-medium text-white">{fps}</span> FPS
                    </span>
                    <span className="h-3 w-px bg-white/20" aria-hidden="true" />
                    <span>
                      Latency{" "}
                      <span className={latency > 100 ? "font-medium text-amber-300" : "font-medium text-emerald-300"}>
                        {latency}ms
                      </span>
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Training Recorder Bar (below video so hands and face stay unobstructed) */}
            <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3.5 sm:px-5">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
                <div className="flex w-full min-w-0 flex-col gap-1.5 sm:w-auto sm:flex-1 sm:flex-row sm:items-center sm:gap-2.5 sm:max-w-sm">
                  <label htmlFor="sign-label-input" className="shrink-0 text-xs font-semibold text-slate-700">
                    Training Recorder
                  </label>
                  <input
                    id="sign-label-input"
                    type="text"
                    placeholder="Sign label (e.g. Pain)"
                    value={recordingLabel}
                    onChange={(e) => {
                      setRecordingLabel(e.target.value);
                      if (recorderNotice?.tone === "warning") setRecorderNotice(null);
                    }}
                    className="h-10 w-full min-w-[140px] rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:border-teal-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/20 sm:flex-1"
                  />
                </div>

                <div className="flex items-center gap-2.5 sm:contents">
                  <button
                    type="button"
                    onClick={startRecording}
                    disabled={isRecordingUI}
                    className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-colors transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed ${
                      isRecordingUI
                        ? "bg-rose-600 text-white"
                        : "bg-teal-700 text-white hover:bg-teal-800"
                    }`}
                  >
                    {isRecordingUI ? (
                      <>
                        <span className="h-2 w-2 rounded-full bg-white animate-pulse motion-reduce:animate-none" />
                        <span className="font-mono tabular-nums">
                          {recordingProgress}/{TARGET_FRAMES} frames
                        </span>
                      </>
                    ) : (
                      "Record sample"
                    )}
                  </button>

                  <div className="ml-auto flex items-center gap-2.5">
                    <span className="inline-flex h-8 items-center rounded-full border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600">
                      <span className="mr-1 font-mono font-semibold text-slate-900 tabular-nums">
                        {samplesCount}
                      </span>
                      {samplesCount === 1 ? "sample" : "samples"}
                    </span>
                    {samplesCount > 0 && (
                      <button
                        type="button"
                        onClick={handleClearSamples}
                        onBlur={() => setConfirmClear(false)}
                        className={`h-8 cursor-pointer rounded-lg px-2.5 text-xs font-medium transition-colors ${
                          confirmClear
                            ? "bg-rose-600 text-white hover:bg-rose-700"
                            : "text-rose-700 hover:bg-rose-50"
                        }`}
                      >
                        {confirmClear ? "Confirm clear" : "Clear all"}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {recorderNotice && (
                <p
                  role="status"
                  className={`mt-2.5 rounded-lg border px-3 py-2 text-xs font-medium ${
                    recorderNotice.tone === "success"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : recorderNotice.tone === "warning"
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-slate-200 bg-white text-slate-700"
                  }`}
                >
                  {recorderNotice.text}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Right: Clinical Translation, SOAP Analysis, and Model Evaluation */}
        <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white lg:h-[calc(100vh-112px)] print:h-auto print:overflow-visible print:rounded-none print:border-0">
          {/* Tabs */}
          <div className="flex border-b border-slate-200 px-2 print:hidden" role="tablist" aria-label="Clinical workspace tabs">
            {(
              [
                { id: "translation", label: "Translation" },
                { id: "analysis", label: "SOAP Note", hasDot: Boolean(analysisData) },
                { id: "evaluation", label: "Evaluation" },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex h-12 flex-1 cursor-pointer items-center justify-center gap-1.5 px-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-700 ${
                    active ? "text-teal-800" : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {tab.label}
                  {"hasDot" in tab && tab.hasDot && (
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" aria-label="Ready" />
                  )}
                  {active && (
                    <span className="absolute bottom-0 left-3 right-3 h-0.5 rounded-full bg-teal-700" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Tab Panel Content */}
          <div className="flex flex-1 flex-col overflow-y-auto p-5 print:overflow-visible print:p-0">
            {activeTab === "translation" && (
              <div className="flex flex-1 flex-col gap-4 print:hidden">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Transcript <span className="font-normal text-slate-500">({activeSpokenLang})</span>
                    </h3>
                    {isTranslating && (
                      <p className="mt-0.5 text-xs text-teal-700">Translating...</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleSpeak}
                    disabled={isSpeaking || !displayTranscript}
                    className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors transition-transform duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
                      isSpeaking
                        ? "border-teal-700 bg-teal-700 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <IconVolume className="h-3.5 w-3.5" />
                    {isSpeaking ? "Speaking" : "Read aloud"}
                  </button>
                </div>

                <textarea
                  value={displayTranscript}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (activeSpokenLang === "English") {
                      setTranscript(value);
                    } else {
                      setTranslatedTranscript(value);
                    }
                    if (apiError) setApiError(null);
                  }}
                  aria-label="Live patient transcript"
                  placeholder="Recognized signs appear here automatically. You can also type or edit a patient statement directly before generating the SOAP note."
                  className="min-h-[220px] w-full flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 transition-colors focus:border-teal-700 focus:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/20"
                />

                {apiError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800"
                  >
                    <IconAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    <span>{apiError}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={extractMedicalData}
                  disabled={isAnalyzing || !displayTranscript.trim()}
                  className="inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 text-sm font-semibold text-white transition-colors transition-transform duration-150 hover:bg-teal-800 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                >
                  {isAnalyzing ? (
                    <>
                      <IconSpinner className="h-4 w-4 animate-spin motion-reduce:animate-none" />
                      Generating SOAP note...
                    </>
                  ) : (
                    <>
                      <IconSparkle className="h-4 w-4" />
                      Extract clinical SOAP note
                    </>
                  )}
                </button>

                <div className="flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs leading-relaxed text-slate-500">
                  <IconShield className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" />
                  <p>
                    Camera frames remain on this device. Only transcript text is sent to{" "}
                    <code className="font-mono text-[11px] text-slate-700">/api/extract</code> for translation and SOAP extraction.
                  </p>
                </div>
              </div>
            )}

            {activeTab === "analysis" && (
              <div className="space-y-4">
                {analysisData ? (
                  <>
                    <div className="hidden border-b-2 border-black pb-4 mb-6 print:block">
                      <h1 className="text-2xl font-bold">SignBridge Live — Clinical SOAP Note</h1>
                      <p className="text-sm mt-1">
                        Generated: {new Date().toLocaleDateString()} · Sign language: {activeSignLang}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 print:hidden">
                      <h3 className="text-sm font-semibold text-slate-900">Structured SOAP Summary</h3>
                      <button
                        type="button"
                        onClick={handlePrint}
                        className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 active:scale-[0.98]"
                      >
                        <IconPrinter className="h-3.5 w-3.5" />
                        Save / Print PDF
                      </button>
                    </div>

                    {/* Completeness Score */}
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 print:border-black print:bg-white">
                      <div className="flex items-baseline justify-between mb-2">
                        <span className="text-xs font-semibold text-slate-600 print:text-black">
                          Intake completeness
                        </span>
                        <span
                          className={`font-mono text-base font-semibold tabular-nums ${
                            completenessScore >= 75
                              ? "text-emerald-700"
                              : completenessScore >= 50
                              ? "text-amber-700"
                              : "text-rose-700"
                          } print:text-black`}
                        >
                          {completenessScore}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 print:bg-gray-200">
                        <div
                          className={`h-full rounded-full transition-[width] duration-300 ${
                            completenessScore >= 75
                              ? "bg-emerald-600"
                              : completenessScore >= 50
                              ? "bg-amber-500"
                              : "bg-rose-600"
                          } print:bg-black`}
                          style={{ width: `${completenessScore}%` }}
                        />
                      </div>
                    </div>

                    {/* Red Flags */}
                    {analysisData.red_flags.length > 0 && (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 print:border-black print:bg-white">
                        <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-rose-800 print:text-black">
                          <IconAlert className="h-4 w-4 text-rose-600 print:hidden" />
                          Critical red flags
                        </p>
                        <ul className="list-inside list-disc space-y-1 text-sm text-rose-900 print:text-black">
                          {analysisData.red_flags.map((flag, i) => (
                            <li key={i}>{flag}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Subjective & Objective */}
                    <div className="space-y-2.5">
                      <p className="text-xs font-semibold text-slate-500 print:font-bold print:text-black">
                        Subjective &amp; Objective
                      </p>

                      <div className="rounded-xl border border-slate-200 bg-white p-3.5 print:border-black">
                        <p className="mb-2 text-xs font-medium text-slate-500 print:text-black">Symptoms</p>
                        {analysisData.symptoms.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {analysisData.symptoms.map((sym, i) => (
                              <span
                                key={i}
                                className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 print:border-black print:bg-white"
                              >
                                {sym}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-sm text-slate-500">None recorded</p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="rounded-xl border border-slate-200 bg-white p-3.5 print:border-black">
                          <p className="text-xs font-medium text-slate-500 print:text-black">Location</p>
                          <p className="mt-1 text-sm font-medium text-slate-900 print:text-black">
                            {analysisData.location || "Unknown"}
                          </p>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-white p-3.5 print:border-black">
                          <p className="text-xs font-medium text-slate-500 print:text-black">Duration</p>
                          <p className="mt-1 text-sm font-medium text-slate-900 print:text-black">
                            {analysisData.duration || "Unknown"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 print:border-black">
                        <span className="text-xs font-medium text-slate-500 print:text-black">Severity</span>
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800 print:border-black print:bg-white print:text-black">
                          {analysisData.severity || "Unknown"}
                        </span>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3.5 print:border-black">
                        <p className="mb-1 text-xs font-medium text-slate-500 print:text-black">Aggravators</p>
                        <p className="text-sm text-slate-900 print:text-black">
                          {analysisData.aggravators.join(", ") || "None recorded"}
                        </p>
                      </div>
                    </div>

                    {/* Assessment & Plan */}
                    {analysisData.missing_info.length > 0 && (
                      <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-4 print:border-black print:bg-white">
                        <p className="mb-2 text-xs font-semibold text-teal-900 print:text-black">
                          Recommended follow-up questions
                        </p>
                        <ul className="list-inside list-disc space-y-1 text-sm text-teal-900 print:text-black">
                          {analysisData.missing_info.map((info, i) => (
                            <li key={i}>Ask about {info}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="hidden border-t border-black pt-4 mt-8 print:block">
                      <p className="mb-1 text-xs font-bold">Original Patient Transcript</p>
                      <p className="text-sm italic">&ldquo;{displayTranscript}&rdquo;</p>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-12 text-center">
                    <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-white text-slate-400 border border-slate-200">
                      <IconSparkle className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800">No SOAP note yet</p>
                    <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-slate-500">
                      Sign or type a patient statement in the Translation tab, then select Extract clinical SOAP note.
                    </p>
                  </div>
                )}
              </div>
            )}

            {activeTab === "evaluation" && (
              <div className="space-y-4 print:hidden">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">k-NN Model Validation</h3>
                    <p className="text-xs text-slate-500">Leave-One-Out Cross-Validation (LOOCV)</p>
                  </div>
                  <button
                    type="button"
                    onClick={runEvaluation}
                    className="inline-flex h-9 shrink-0 cursor-pointer items-center rounded-lg bg-teal-700 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-teal-800 active:scale-[0.98]"
                  >
                    Run LOOCV eval
                  </button>
                </div>

                {evalNotice && (
                  <p
                    role="status"
                    className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800"
                  >
                    {evalNotice}
                  </p>
                )}

                {evalResults ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                        <p className="text-xs font-medium text-slate-500">Held-out accuracy</p>
                        <p
                          className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
                            evalResults.accuracy >= 80 ? "text-emerald-700" : "text-amber-700"
                          }`}
                        >
                          {evalResults.accuracy}%
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Across {evalResults.totalSamples} samples
                        </p>
                      </div>
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
                        <p className="text-xs font-medium text-slate-500">Frame latency</p>
                        <p className="mt-1 font-mono text-2xl font-semibold text-slate-900 tabular-nums">
                          {latency}ms
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500">Current MediaPipe step</p>
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-semibold text-slate-600">Confusion matrix</p>
                      <div className="overflow-x-auto rounded-xl border border-slate-200">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-600">
                            <tr>
                              <th className="border-b border-r border-slate-200 px-3 py-2 font-semibold">
                                Actual \ Pred
                              </th>
                              {evalResults.labels.map((l) => (
                                <th
                                  key={l}
                                  className="max-w-[84px] truncate border-b border-slate-200 px-3 py-2 text-center font-semibold"
                                  title={l}
                                >
                                  {l}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 bg-white">
                            {evalResults.labels.map((actualLabel) => (
                              <tr key={actualLabel}>
                                <td
                                  className="max-w-[84px] truncate border-r border-slate-200 px-3 py-2 font-semibold text-slate-800"
                                  title={actualLabel}
                                >
                                  {actualLabel}
                                </td>
                                {evalResults.labels.map((predictedLabel) => {
                                  const count = evalResults.matrix[actualLabel][predictedLabel];
                                  const isCorrect = actualLabel === predictedLabel;
                                  return (
                                    <td
                                      key={predictedLabel}
                                      className={`px-3 py-2 text-center font-mono tabular-nums ${
                                        count > 0
                                          ? isCorrect
                                            ? "bg-emerald-50 font-semibold text-emerald-800"
                                            : "bg-rose-50 font-semibold text-rose-800"
                                          : "text-slate-300"
                                      }`}
                                    >
                                      {count}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-12 text-center">
                    <p className="text-sm font-semibold text-slate-800">No evaluation run yet</p>
                    <p className="mt-1 max-w-[260px] text-xs leading-relaxed text-slate-500">
                      Record at least two samples in the Training Recorder, then run LOOCV to measure accuracy and inspect confusions.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

import { useState, useRef, useEffect } from "react";

const LANGUAGES = [
  { code: "hi-IN", label: "हिन्दी" },
  { code: "mr-IN", label: "मराठी" },
  { code: "en-IN", label: "English" },
];

const ERRORS = {
  "not-allowed": "Microphone access is blocked. Allow it in your browser settings.",
  "no-speech": "No speech heard. Tap the mic and try again.",
  "audio-capture": "No microphone found.",
  network: "Voice input needs an internet connection.",
  "language-not-supported": "This browser does not support the selected language.",
};

export default function VoiceInput({ onText, disabled }) {
  const [lang, setLang] = useState("hi-IN");
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const recognitionRef = useRef(null);

  const Recognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;

  // Drop any pending speech when the chat is busy or the component closes.
  useEffect(() => {
    if (disabled) recognitionRef.current?.abort();
  }, [disabled]);

  useEffect(() => () => recognitionRef.current?.abort(), []);

  const toggle = () => {
    if (listening) {
      recognitionRef.current?.stop();
      return;
    }

    const recognition = new Recognition();
    recognition.lang = lang;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      const text = Array.from(event.results)
        .map((result) => result[0].transcript)
        .join(" ")
        .trim();
      if (text) onText(text);
    };

    recognition.onerror = (event) => {
      if (event.error !== "aborted") {
        setError(ERRORS[event.error] || "Voice input failed. Try again.");
      }
    };

    recognition.onend = () => setListening(false);

    recognitionRef.current = recognition;
    setError("");
    setListening(true);
    recognition.start();
  };

  if (!Recognition) {
    return (
      <span className="self-center text-xs text-slate-500">
        Voice input is not supported in this browser
      </span>
    );
  }

  return (
    <div className="relative flex gap-2">
      <select
        value={lang}
        onChange={(e) => setLang(e.target.value)}
        disabled={disabled || listening}
        aria-label="Voice input language"
        className="border border-slate-300 rounded-xl px-2 text-sm bg-white disabled:opacity-50"
      >
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.label}
          </option>
        ))}
      </select>

      <button
        type="button"
        onClick={toggle}
        disabled={disabled}
        aria-label={listening ? "Stop listening" : "Speak your complaint"}
        aria-pressed={listening}
        className={`px-4 rounded-xl border transition disabled:opacity-50 ${
          listening
            ? "bg-red-600 border-red-600 text-white animate-pulse"
            : "border-slate-300 hover:bg-slate-100"
        }`}
      >
        {listening ? "⏹" : "🎤"}
      </button>

      {error && (
        <p
          role="alert"
          className="absolute bottom-full right-0 mb-2 w-64 rounded-lg bg-red-50 border border-red-200 p-2 text-xs text-red-700"
        >
          {error}
        </p>
      )}
    </div>
  );
}

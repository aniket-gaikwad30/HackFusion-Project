import { useState, useRef, useEffect } from "react";
import API from "../api/axios";
import VoiceInput from "../components/VoiceInput.jsx";

// Works on HTTP too (crypto.randomUUID needs HTTPS or localhost).
const makeId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2);

const WELCOME = {
  role: "bot",
  text: "Hello! 👋 Welcome to the Grievance AI Assistant. Describe your problem, and I'll help you register your grievance.",
};

const getHeaders = () => {
  const token =
    localStorage.getItem("token") || localStorage.getItem("authToken");
  return token ? { Authorization: `Bearer ${token}` } : {};
};

// Shows the real reason a request failed.
const errorText = (error, fallback) => {
  const status = error.response?.status;
  const message = error.response?.data?.message || error.message || fallback;
  return status ? `${message} (error ${status})` : message;
};

export default function Chatbot() {
  const [messages, setMessages] = useState([WELCOME]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [draft, setDraft] = useState(null);
  const [draftId, setDraftId] = useState(null);
  const [policyApplied, setPolicyApplied] = useState(null);
  const [autoTasks, setAutoTasks] = useState([]);
  const [threadId, setThreadId] = useState(makeId);
  const [confirmed, setConfirmed] = useState(false);
  const bottomRef = useRef(null);

  const locked = loading || !!draftId || confirmed;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const addMessage = (role, text) =>
    setMessages((prev) => [...prev, { role, text }]);

  const sendMessage = async () => {
    if (!input.trim() || locked) return;

    const userMessage = input.trim();
    addMessage("user", userMessage);
    setInput("");
    setLoading(true);

    try {
      const { data } = await API.post(
        "/grievances/analyze",
        { message: userMessage, threadId },
        { headers: getHeaders() }
      );
      console.log("analyze response:", data);

      setDraft(data.draft || null);
      setPolicyApplied(data.policyApplied || null);
      setAutoTasks(Array.isArray(data.tasks) ? data.tasks : []);

      if (data.completed && data.draftId) {
        setDraftId(data.draftId);
        addMessage("bot", data.reply || "Your grievance draft is ready!");
        addMessage(
          "bot",
          "Please review your grievance details below. If everything is correct, click Confirm & Submit."
        );
      } else {
        addMessage(
          "bot",
          data.reply || "Please provide some additional information."
        );
      }
    } catch (error) {
      console.error("analyze failed:", error.response?.data || error);
      addMessage("bot", errorText(error, "Something went wrong."));
      setInput(userMessage); // keep the text so you can retry
    } finally {
      setLoading(false);
    }
  };

  const confirmGrievance = async () => {
    if (!draftId || loading) return;
    setLoading(true);

    try {
      const { data } = await API.post(
        `/grievances/${draftId}/confirm`,
        {},
        { headers: getHeaders() }
      );
      console.log("confirm response:", data);

      setConfirmed(true);
      addMessage(
        "bot",
        `🎉 Your grievance has been registered successfully.

Reference Number: ${data.referenceNumber}

Status: ${data.status}

Please save your reference number to track your grievance.`
      );
    } catch (error) {
      console.error("confirm failed:", error.response?.data || error);
      addMessage("bot", errorText(error, "Unable to submit your grievance."));
    } finally {
      setLoading(false);
    }
  };

  const newConversation = () => {
    setMessages([WELCOME]);
    setInput("");
    setDraft(null);
    setDraftId(null);
    setPolicyApplied(null);
    setAutoTasks([]);
    setConfirmed(false);
    setThreadId(makeId());
  };

  return (
    <div className="min-h-screen bg-slate-100 flex justify-center items-center p-4">
      <div className="w-full max-w-5xl h-[90vh] bg-white rounded-2xl shadow-xl flex flex-col overflow-hidden">
        {/* HEADER */}
        <div className="bg-slate-950 text-white px-6 py-5 flex justify-between items-center">
          <h1 className="text-lg font-bold">Grievance AI Assistant</h1>
          <button
            onClick={newConversation}
            disabled={loading}
            className="border border-slate-600 px-4 py-2 rounded-lg text-sm hover:bg-slate-800 transition disabled:opacity-50"
          >
            + New Chat
          </button>
        </div>

        {/* CHAT AREA */}
        <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-6">
          {messages.map((message, index) => (
            <div
              key={index}
              className={`flex gap-3 ${
                message.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              {message.role === "bot" && (
                <div className="w-9 h-9 shrink-0 rounded-full bg-blue-100 flex items-center justify-center">
                  👤
                </div>
              )}
              <div
                className={`max-w-[80%] px-5 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap break-words ${
                  message.role === "user"
                    ? "bg-blue-600 text-white rounded-br-none"
                    : "bg-slate-100 text-slate-800 rounded-bl-none"
                }`}
              >
                {message.text}
              </div>
              {message.role === "user" && (
                <div className="w-9 h-9 shrink-0 rounded-full bg-blue-100 flex items-center justify-center">
                  👤
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="bg-slate-100 w-fit px-5 py-3 rounded-xl text-sm text-slate-500 animate-pulse">
              AI is thinking...
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* PREVIEW */}
        {draft && draftId && !confirmed && (
          <div className="mx-5 mb-4 p-5 max-h-[45%] overflow-y-auto rounded-xl border border-blue-200 bg-blue-50">
            <h2 className="font-bold text-blue-950 mb-4">
              📋 Grievance Preview (Draft)
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              {[
                ["Category", draft.category || draft.categoryId || "Unclassified"],
                ["Subcategory", draft.subcategory || "—"],
                ["Department", policyApplied?.department || "Pending Assignment"],
                ["Assigned Officer", policyApplied?.assignedOfficerName || "Auto-assigned"],
                ["Urgency", policyApplied?.priority || "MEDIUM"],
                ["SLA", policyApplied?.slaDays ? `${policyApplied.slaDays} days` : "5 days"],
                ["Language", draft.language],
                ["Location", draft.location || "Not provided"],
                [
                  "AI Confidence",
                  typeof draft.confidence === "number"
                    ? `${(draft.confidence * 100).toFixed(0)}%`
                    : "N/A",
                ],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="text-slate-500 font-medium">{label}</p>
                  <p className="font-semibold text-slate-800">{value}</p>
                </div>
              ))}
            </div>
            {autoTasks.length > 0 && (
              <div className="mt-4 p-3 rounded-lg bg-white border border-blue-200 text-xs space-y-1">
                <p className="font-bold text-blue-900">
                  Auto-Split Linked Tasks ({autoTasks.length}):
                </p>
                {autoTasks.map((t) => (
                  <p key={t.taskId} className="text-slate-700">
                    • <strong>{t.taskId}</strong>: {t.title} — {t.departmentName} ({t.status}
                    {t.dependsOn?.length ? `, waits on ${t.dependsOn.join(", ")}` : ""})
                  </p>
                ))}
              </div>
            )}
            <p className="mt-4 text-slate-500 font-medium text-sm">Description</p>
            <p className="text-slate-800 text-sm mt-1">{draft.description}</p>
            <button
              onClick={confirmGrievance}
              disabled={loading}
              className="w-full mt-5 bg-green-600 hover:bg-green-700 text-white py-3 rounded-xl font-semibold transition disabled:opacity-50"
            >
              {loading ? "Submitting..." : "✓ Confirm & Submit Grievance"}
            </button>
          </div>
        )}

        {confirmed && (
          <div className="mx-5 mb-4 p-4 rounded-xl bg-green-50 border border-green-200 text-green-800 text-center">
            ✓ Grievance successfully submitted!
          </div>
        )}

        {/* INPUT */}
        <div className="border-t border-slate-200 p-5 flex gap-3">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                sendMessage();
              }
            }}
            disabled={locked}
            placeholder={
              confirmed
                ? "Grievance submitted successfully"
                : draftId
                  ? "Review your grievance above"
                  : "Type your complaint or additional details..."
            }
            className="flex-1 min-w-0 border border-slate-300 rounded-xl px-5 py-3 outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-100"
          />
          <VoiceInput
            disabled={locked}
            onText={(text) =>
              setInput((prev) => (prev ? `${prev} ${text}` : text))
            }
          />
          <button
            onClick={sendMessage}
            disabled={!input.trim() || locked}
            className="bg-blue-600 hover:bg-blue-700 text-white px-7 rounded-xl font-semibold transition disabled:opacity-50"
          >
            Send ➤
          </button>
        </div>
      </div>
    </div>
  );
}
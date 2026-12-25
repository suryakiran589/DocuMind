"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";

type Message = { role: string; content: string };
type IngestionStatus = "queued" | "processing" | "ready" | "failed";

export default function ChatWindow({
  chatId,
  fileName,
  initialStatus = "ready",
  initialError = null,
  initialMessages,
}: {
  chatId: string;
  fileName: string;
  initialStatus?: IngestionStatus;
  initialError?: string | null;
  initialMessages: Message[];
}) {
  const [question, setQuestion] = useState("");
  const [ingestionStatus, setIngestionStatus] =
    useState<IngestionStatus>(initialStatus);
  const [ingestionError, setIngestionError] = useState<string | null>(
    initialError
  );
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setIngestionStatus(initialStatus);
    setIngestionError(initialError);
  }, [chatId, initialStatus, initialError]);

  useEffect(() => {
    if (ingestionStatus === "ready" || ingestionStatus === "failed") return;

    let cancelled = false;

    const pollStatus = async () => {
      try {
        const res = await fetch(`/api/chat/${chatId}/status`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        setIngestionStatus(data.status);
        setIngestionError(data.error_message ?? null);
      } catch {
        // Ignore transient network errors; next poll will retry
      }
    };

    pollStatus();
    const interval = setInterval(pollStatus, 2000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [chatId, ingestionStatus]);

  const formattedInitialMessages = useMemo<UIMessage[]>(
    () =>
      initialMessages.map((msg, i) => ({
        id: `init-${i}`,
        role: msg.role === "user" ? "user" : "assistant",
        parts: [{ type: "text", text: msg.content }],
      })),
    [initialMessages]
  );

  const { messages, sendMessage, status, stop } = useChat({
    id: chatId,
    messages: formattedInitialMessages,
    transport: new DefaultChatTransport({
      api: "/api/chat",
      body: { chatId },
    }),
  });

  const loading = status === "submitted" || status === "streaming";
  const isIndexing =
    ingestionStatus === "queued" || ingestionStatus === "processing";
  const isFailed = ingestionStatus === "failed";
  const inputDisabled = isIndexing || isFailed;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    const trimmed = question.trim();
    if (!trimmed || loading || inputDisabled) return;

    sendMessage({ text: trimmed });
    setQuestion("");
  };

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Header */}
      <div className="px-4 md:px-6 py-4 border-b border-gray-100 flex items-center gap-3">
        <div className="w-7 h-7 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <path
              d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
              stroke="#6b7280"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M14 2v6h6"
              stroke="#6b7280"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <span className="text-sm font-medium text-gray-700 truncate">
          {fileName || "Chat"}
        </span>
      </div>

      {/* Ingestion status banner */}
      {isIndexing && (
        <div className="px-4 md:px-6 py-2.5 bg-amber-50 border-b border-amber-100 text-xs text-amber-800 flex items-center gap-2">
          <span className="h-3.5 w-3.5 rounded-full border-2 border-amber-300 border-t-amber-800 animate-spin flex-shrink-0" />
          <span>
            {ingestionStatus === "queued"
              ? `Queued "${fileName}" for background processing...`
              : `Indexing "${fileName}" (parsing & embeddings)...`}
          </span>
        </div>
      )}

      {isFailed && (
        <div className="px-4 md:px-6 py-2.5 bg-red-50 border-b border-red-100 text-xs text-red-700">
          Ingestion failed: {ingestionError || "Could not process this PDF."}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 md:px-6 py-6 flex flex-col gap-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-2 text-center">
            <p className="text-gray-400 text-sm">
              {isIndexing
                ? "Indexing your PDF in the background..."
                : isFailed
                  ? "This PDF could not be indexed."
                  : "Ask anything about this PDF"}
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] md:max-w-[70%] px-4 py-3 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                msg.role === "user"
                  ? "bg-black text-white rounded-br-sm"
                  : "bg-gray-100 text-gray-800 rounded-bl-sm"
              }`}
            >
              {msg.parts.map((part, idx) =>
                part.type === "text" ? <span key={idx}>{part.text}</span> : null
              )}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="px-4 md:px-6 py-4 border-t border-gray-100">
        <div className="flex gap-2 items-center bg-gray-50 border border-gray-200 rounded-xl px-3 md:px-4 py-2">
          <input
            value={question}
            disabled={inputDisabled || loading}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSend()}
            placeholder={
              isIndexing
                ? "Waiting for PDF indexing to finish..."
                : isFailed
                  ? "Upload a new PDF to chat"
                  : "Ask a question..."
            }
            className="flex-1 bg-transparent text-sm text-gray-800 outline-none py-1 disabled:cursor-not-allowed disabled:text-gray-400"
          />
          {loading ? (
            <button
              type="button"
              onClick={stop}
              title="Stop generating"
              className="px-2.5 py-1.5 rounded-lg bg-gray-200 text-gray-700 text-xs font-medium"
            >
              Stop
            </button>
          ) : (
            <button
              type="button"
              disabled={inputDisabled || !question.trim()}
              onClick={handleSend}
              className="p-1.5 cursor-pointer rounded-lg bg-black text-white disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path
                  d="M22 2L11 13"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M22 2L15 22L11 13L2 9L22 2z"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
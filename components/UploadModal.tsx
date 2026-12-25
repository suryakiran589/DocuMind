"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";

type UploadStatus = { text: string; error?: boolean } | null;

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function FileIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14 2v6h6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function UploadModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [status, setStatus] = useState<UploadStatus>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !uploading) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, uploading]);

  const selectFile = (nextFile: File | null) => {
    if (!nextFile) return;

    const isPdf =
      nextFile.type === "application/pdf" ||
      nextFile.name.toLowerCase().endsWith(".pdf");

    if (!isPdf) {
      setFile(null);
      setStatus({ text: "Please choose a PDF file.", error: true });
      return;
    }

    setStatus(null);
    setFile(nextFile);
  };

  const handleUpload = async () => {
    if (!file || uploading) return;

    setUploading(true);
    setStatus({ text: "Uploading PDF..." });

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();

      if (!res.ok) {
        setStatus({ text: data?.error || "Upload failed. Try again.", error: true });
        setUploading(false);
        return;
      }

      setStatus({ text: "Queued for indexing..." });
      onClose();
      router.push(`/dashboard/chat/${data.chatId}`);
      router.refresh();
    } catch {
      setStatus({ text: "Network error. Try again.", error: true });
      setUploading(false);
    }
  };

  const dropzoneStyle = uploading
    ? "border-gray-200 bg-gray-50/70 cursor-not-allowed"
    : isDragging
      ? "border-gray-900 bg-gray-50 cursor-pointer"
      : "border-gray-200 hover:border-gray-300 hover:bg-gray-50 cursor-pointer";

  return (
    <div
      onClick={() => !uploading && onClose()}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 px-4 backdrop-blur-[1px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-sm flex-col gap-5 rounded-2xl border border-gray-100 bg-white p-5 shadow-xl md:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 id="upload-modal-title" className="text-base font-semibold text-gray-900">
              Upload a PDF
            </h2>
            <p className="text-xs text-gray-500">Ready to chat with your document</p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            disabled={uploading}
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CloseIcon />
          </button>
        </div>

        <div
          role="button"
          tabIndex={uploading ? -1 : 0}
          onClick={() => !uploading && inputRef.current?.click()}
          onKeyDown={(e) => {
            if (!uploading && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!uploading) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (!uploading) selectFile(e.dataTransfer.files?.[0] || null);
          }}
          className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors md:p-7 ${dropzoneStyle}`}
        >
          <div className="flex flex-col items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-100 text-gray-500">
              <FileIcon />
            </div>
            <p className="max-w-full truncate px-2 text-xs font-medium text-gray-700">
              {file ? file.name : "Select a PDF or drag & drop"}
            </p>
            <p className="text-[11px] text-gray-400">
              {file ? `${(file.size / (1024 * 1024)).toFixed(2)} MB` : "PDF files only"}
            </p>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            className="hidden"
            onChange={(e) => selectFile(e.target.files?.[0] || null)}
          />
        </div>

        {status && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
              status.error
                ? "border-red-100 bg-red-50 text-red-700"
                : "border-gray-100 bg-gray-50 text-gray-600"
            }`}
          >
            {uploading && !status.error && (
              <span className="h-3.5 w-3.5 flex-shrink-0 animate-spin rounded-full border-2 border-gray-300 border-t-gray-900" />
            )}
            <span className="truncate">{status.text}</span>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="cursor-pointer rounded-lg border border-gray-200 bg-white px-4 py-2 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!file || uploading}
            onClick={handleUpload}
            className="cursor-pointer rounded-lg bg-black px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {uploading ? "Uploading..." : "Upload"}
          </button>
        </div>
      </div>
    </div>
  );
}
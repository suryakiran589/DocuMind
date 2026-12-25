"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";

export default function UploadModal({ onClose }: { onClose: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState("");
  const [isError, setIsError] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !uploading) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, uploading]);

  const selectFile = (nextFile: File | null) => {
    setIsError(false);
    setProgress("");
    if (!nextFile) return;

    const isPdf =
      nextFile.type === "application/pdf" ||
      nextFile.name.toLowerCase().endsWith(".pdf");

    if (!isPdf) {
      setFile(null);
      setIsError(true);
      setProgress("Please choose a PDF file.");
      return;
    }

    setFile(nextFile);
  };

  const handleUpload = async () => {
    if (!file || uploading) return;

    setUploading(true);
    setIsError(false);
    setProgress("Uploading PDF...");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok) {
        setIsError(true);
        setProgress(data?.error || "Upload failed. Try again.");
        setUploading(false);
        return;
      }

      setProgress("Processing chunks...");
      await new Promise((r) => setTimeout(r, 800));

      onClose();
      router.push(`/dashboard/chat/${data.chatId}`);
      router.refresh();
    } catch {
      setIsError(true);
      setProgress("Network error. Try again.");
      setUploading(false);
    }
  };

  return (
    <div
      onClick={() => !uploading && onClose()}
      className="fixed inset-0 bg-black/40 backdrop-blur-[1px] flex items-center justify-center z-[60] px-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-gray-100 rounded-2xl p-5 md:p-6 w-full max-w-sm flex flex-col gap-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2
              id="upload-modal-title"
              className="text-base font-semibold text-gray-900"
            >
              Upload a PDF
            </h2>
            <p className="text-xs text-gray-500">
              Ready to chat with your document
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            disabled={uploading}
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
              <path
                d="M18 6L6 18M6 6l12 12"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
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
            if (!uploading) {
              selectFile(e.dataTransfer.files?.[0] || null);
            }
          }}
          className={`border-2 border-dashed rounded-xl p-6 md:p-7 text-center transition-colors ${
            uploading
              ? "border-gray-200 bg-gray-50/70 cursor-not-allowed"
              : isDragging
                ? "border-gray-900 bg-gray-50 cursor-pointer"
                : "border-gray-200 hover:border-gray-300 hover:bg-gray-50 cursor-pointer"
          }`}
        >
          <div className="flex flex-col items-center gap-2.5">
            <div className="w-10 h-10 bg-gray-100 rounded-xl flex items-center justify-center text-gray-500">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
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
            </div>
            <p className="text-xs font-medium text-gray-700 truncate max-w-full px-2">
              {file ? file.name : "Select a PDF or drag & drop"}
            </p>
            <p className="text-[11px] text-gray-400">
              {file
                ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
                : "PDF files only"}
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

        {progress && (
          <div
            role="status"
            className={`flex items-center gap-2 text-xs px-3 py-2 rounded-lg border ${
              isError
                ? "text-red-700 bg-red-50 border-red-100"
                : "text-gray-600 bg-gray-50 border-gray-100"
            }`}
          >
            {uploading && !isError && (
              <span className="w-3.5 h-3.5 border-2 border-gray-300 border-t-gray-900 rounded-full animate-spin flex-shrink-0" />
            )}
            <span className="truncate">{progress}</span>
          </div>
        )}

        <div className="flex gap-2 justify-end">
          <button
            type="button"
            disabled={uploading}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!file || uploading}
            onClick={handleUpload}
            className="px-4 py-2 text-xs font-medium text-white bg-black rounded-lg hover:bg-gray-800 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {uploading ? "Uploading..." : "Upload"}
          </button>
        </div>
      </div>
    </div>
  );
}
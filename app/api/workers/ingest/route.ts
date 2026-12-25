import { embedText } from "@/utils/embedding";
import { createClient } from "@supabase/supabase-js";
import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import pdf from "pdf-parse";
import { NextRequest } from "next/server";

type IngestPayload = {
  chatId: string;
  userId: string;
  storagePath: string;
  fileName: string;
};

const splitter = new RecursiveCharacterTextSplitter({
  chunkSize: 1000,
  chunkOverlap: 200,
  separators: ["\n\n", "\n", ". ", " ", ""],
});

function getServiceSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

async function handler(req: NextRequest) {
  const payload = (await req.json()) as IngestPayload;
  const { chatId, userId, storagePath, fileName } = payload;

  if (!chatId || !userId || !storagePath) {
    return Response.json({ error: "Invalid payload" }, { status: 400 });
  }

  const supabase = getServiceSupabase();

  // 1. Idempotency guard: skip if already completed
  const { data: chat } = await supabase
    .from("chats")
    .select("status")
    .eq("id", chatId)
    .single();

  if (!chat) {
    return Response.json({ skipped: true, reason: "Chat not found" }, { status: 200 });
  }

  if (chat.status === "ready") {
    return Response.json({ skipped: true, reason: "Already ready" }, { status: 200 });
  }

  await supabase
    .from("chats")
    .update({ status: "processing", error_message: null })
    .eq("id", chatId);

  try {
    // Download PDF from Supabase Storage
    const { data: fileData, error: dlError } = await supabase.storage
      .from("pdfs")
      .download(storagePath);

    if (dlError || !fileData) {
      throw new Error(`Storage download failed: ${dlError?.message}`);
    }

    const buffer = Buffer.from(await fileData.arrayBuffer());
    const parsed = await pdf(buffer);
    const text = (parsed.text || "").trim();

    if (!text) {
      // Permanent error: don't burn QStash retries on empty/scanned PDFs
      await supabase
        .from("chats")
        .update({
          status: "failed",
          error_message: "No extractable text found in PDF.",
        })
        .eq("id", chatId);
      return Response.json({ ok: false, reason: "Empty PDF" }, { status: 200 });
    }

    const chunks = await splitter.splitText(text);

    // 3. Safe retry: clear any partial chunks before inserting fresh ones
    await supabase.from("documents").delete().eq("chat_id", chatId);

    for (const chunk of chunks) {
      const vector = await embedText(chunk);

      const { error: insertError } = await supabase.from("documents").insert({
        content: chunk,
        embedding: vector,
        file_name: fileName,
        chat_id: chatId,
        user_id: userId,
      });

      if (insertError) {
        throw new Error(`Chunk insert failed: ${insertError.message}`);
      }
    }

    await supabase
      .from("chats")
      .update({ status: "ready", error_message: null })
      .eq("id", chatId);

    return Response.json({ ok: true, chunks: chunks.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ingestion failed";

    // Mark failed on last attempt or let QStash retry transient failures
    const retryCount = Number(req.headers.get("upstash-retried") || "0");
    if (retryCount >= 3) {
      await supabase
        .from("chats")
        .update({ status: "failed", error_message: message })
        .eq("id", chatId);
      return Response.json({ ok: false, error: message }, { status: 200 });
    }

    return Response.json({ error: message }, { status: 500 });
  }
}

export const POST = verifySignatureAppRouter(handler);
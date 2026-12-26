import { embedBatch } from "@/utils/embedding";
import { createClient } from "@supabase/supabase-js";
import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";
import pdf from "pdf-parse";
import { NextRequest } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 300;

type IngestPayload = {
  chatId: string;
  userId: string;
  storagePath: string;
  fileName: string;
};

type DocumentRow = {
  content: string;
  embedding: number[];
  file_name: string;
  chat_id: string;
  user_id: string;
};

const INSERT_BATCH_SIZE = 50;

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
  const { data: chat, error: chatError } = await supabase
    .from("chats")
    .select("status")
    .eq("id", chatId)
    .single();

  if (chatError || !chat) {
    return Response.json(
      { skipped: true, reason: "Chat not found" },
      { status: 200 }
    );
  }

  if (chat.status === "ready") {
    return Response.json(
      { skipped: true, reason: "Already ready" },
      { status: 200 }
    );
  }

  await supabase
    .from("chats")
    .update({ status: "processing", error_message: null })
    .eq("id", chatId);

  try {
    console.time("total");
    console.time("download");
    // Download PDF from Supabase Storage
    const { data: fileData, error: dlError } = await supabase.storage
      .from("pdfs")
      .download(storagePath);

    if (dlError || !fileData) {
      throw new Error(`Storage download failed: ${dlError?.message}`);
    }
  console.timeEnd("download");
  console.time("parse");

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
    console.timeEnd("parse");
console.log("chunks:", chunks.length);

    // Clear any partial chunks before inserting fresh ones
    const { error: delError } = await supabase
      .from("documents")
      .delete()
      .eq("chat_id", chatId);

    if (delError) {
      throw new Error(`Failed to clear previous chunks: ${delError.message}`);
    }

    const rows: DocumentRow[] = [];
console.time("embed");
    for (let i = 0; i < chunks.length; i += 20) {
  const batch = chunks.slice(i, i + 20);
  const vectors = await embedBatch(batch);
  batch.forEach((content, j) => {
    rows.push({
      content,
      embedding: vectors[j],
      file_name: fileName,
      chat_id: chatId,
      user_id: userId,
    });
  });
}
console.timeEnd("embed");
console.time("save");
    for (let i = 0; i < rows.length; i += INSERT_BATCH_SIZE) {
      const batch = rows.slice(i, i + INSERT_BATCH_SIZE);
      const { error: insertError } = await supabase
        .from("documents")
        .insert(batch);

      if (insertError) {
        throw new Error(`Chunk insert failed: ${insertError.message}`);
      }
    }
    console.timeEnd("save");

    await supabase
      .from("chats")
      .update({ status: "ready", error_message: null })
      .eq("id", chatId);
    console.timeEnd("total");
    return Response.json({ ok: true, chunks: chunks.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ingestion failed";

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
import { getSupabaseServer } from "@/utils/supabaseServer";
import { NextRequest } from "next/server";
import { Client } from "@upstash/qstash";

const qstash = new Client({ token: process.env.QSTASH_TOKEN! });

export async function POST(req: NextRequest) {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;

  if (!file) {
    return Response.json({ error: "No file uploaded" }, { status: 400 });
  }

  const isPdf =
    file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!isPdf) {
    return Response.json({ error: "Only PDF files are supported" }, { status: 400 });
  }

  const { data: chatData, error: chatError } = await supabase
    .from("chats")
    .insert({
      file_name: file.name,
      user_id: user.id,
      status: "queued",
    })
    .select()
    .single();

  if (chatError || !chatData) {
    return Response.json({ error: "Chat creation failed" }, { status: 500 });
  }

  const chatId = chatData.id;
  const storagePath = `${user.id}/${chatId}.pdf`;

  const buffer = Buffer.from(await file.arrayBuffer());
  const { error: uploadError } = await supabase.storage
    .from("pdfs")
    .upload(storagePath, buffer, {
      contentType: "application/pdf",
      upsert: true,
    });

  if (uploadError) {
    await supabase
      .from("chats")
      .update({ status: "failed", error_message: "Storage upload failed" })
      .eq("id", chatId);
    return Response.json({ uploadError }, { status: 500 });
  }

  await supabase
    .from("chats")
    .update({ storage_path: storagePath })
    .eq("id", chatId);

 const rawUrl =
  process.env.APP_URL ||
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

const baseUrl = rawUrl.trim().replace(/^["']|["']$/g, "").replace(/\/$/, "");
const workerUrl = `${baseUrl}/api/workers/ingest`;


  await qstash.publishJSON({
    url: workerUrl,
    body: {
      chatId,
      userId: user.id,
      storagePath,
      fileName: file.name,
    },
    retries: 3,
  });

  return Response.json(
    { message: "Upload queued", chatId, status: "queued" },
    { status: 202 }
  );
}
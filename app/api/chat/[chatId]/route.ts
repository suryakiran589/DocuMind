import { getSupabaseServer } from "@/utils/supabaseServer";
import { NextRequest, NextResponse } from "next/server";


export async function DELETE(
  req:NextRequest,
  context: { params: Promise<{ chatId: string }> }
) {
  const { chatId } = await context.params;
  const supabase = await getSupabaseServer();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: deletedChat, error: chatError } = await supabase
    .from("chats")
    .delete()
    .eq("id", chatId)
    .eq("user_id", user.id)
    .select("id")
    .maybeSingle();

  if (chatError) {
    console.error("Failed to delete chat:", chatError);
    return NextResponse.json(
      { error: "Failed to delete chat" },
      { status: 500 }
    );
  }

  if (!deletedChat) {
    return NextResponse.json({ error: "Chat not found" }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, chatId: deletedChat.id });
}
# DocuMind

A RAG-based document analysis app that lets you chat with your PDFs using AI. Each uploaded PDF becomes its own isolated chat session. Answers come strictly from your document — no hallucinations.

**Live:** [documind-by-suryakiran.vercel.app](https://documind-by-suryakiran.vercel.app)

---

## What it does

- Upload any PDF and instantly start chatting with it
- Each PDF gets its own persistent chat session
- AI answers only from your document content
- All your previous chats are saved and accessible from the sidebar
- Secure — every user can only access their own documents

---

## How it works

### The RAG Pipeline

```
PDF uploaded
      ↓
Text extracted and split into 50-word chunks
      ↓
Each chunk converted into a vector embedding
      ↓
Embeddings stored in Supabase with pgvector
      ↓
User asks a question
      ↓
Question embedded into a vector
      ↓
Top 3 most semantically similar chunks retrieved
      ↓
Chunks + question sent to Llama 3.3 70B via Groq
      ↓
Answer returned strictly from document context
```

### Auth Flow

```
User clicks Login with Google
      ↓
Supabase redirects to Google
      ↓
Google authenticates user and returns a one-time code
      ↓
Supabase exchanges code for session server-side
      ↓
Session stored in HttpOnly cookie
      ↓
User lands on dashboard
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 15, TypeScript, Tailwind CSS |
| Auth | Supabase Auth, Google OAuth 2.0 |
| Database | Supabase (PostgreSQL) |
| Vector Search | pgvector on Supabase |
| LLM | Llama 3.3 70B via Groq API |
| Embeddings | Supabase embeddings |
| Deployment | Vercel |

---

## Project Structure

```
app/
├── page.tsx                        # Login page
├── dashboard/
│   ├── layout.tsx                  # Sidebar + auth check
│   ├── page.tsx                    # Empty state
│   └── chat/[chatId]/
│       └── page.tsx                # Chat page
├── api/
│   ├── chat/route.ts               # Chat API — RAG + LLM
│   └── upload/route.ts             # Upload API — PDF processing
└── auth/
    └── callback/route.ts           # OAuth callback handler
components/
├── LoginButton.tsx                 # Google OAuth trigger
├── Sidebar.tsx                     # Chat list + upload button
├── UploadModal.tsx                 # PDF upload with progress
└── ChatWindow.tsx                  # Messages + input
utils/
├── supabase.ts                     # Browser client
├── supabaseServer.ts               # Server client
└── embedding.ts                    # Text embedding utility
```

---

## Database Schema

```sql
-- Managed by Supabase Auth
users (id, email, ...)

-- One row per uploaded PDF
chats (
  id          uuid primary key,
  user_id     uuid references auth.users,
  file_name   text,
  created_at  timestamp
)

-- One row per message in a chat
messages (
  id          uuid primary key,
  chat_id     uuid references chats,
  role        text,  -- 'user' or 'assistant'
  content     text,
  created_at  timestamp
)

-- One row per text chunk from a PDF
documents (
  id          uuid primary key,
  chat_id     uuid references chats,
  file_name   text,
  content     text,
  embedding   vector(1536)
)
```

---

## Getting Started

### Prerequisites

- Node.js 18+
- Supabase project with pgvector enabled
- Groq API key
- Google OAuth credentials

### Environment Variables

Create a `.env.local` file in the root:

```bash
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
GROQ_API_KEY=your_groq_api_key
```

### Supabase Setup

1. Enable the pgvector extension in your Supabase project
2. Run the schema above to create the tables
3. Enable Row Level Security on all tables
4. Add RLS policies so users can only access their own rows
5. Create the `match_documents` RPC function for vector search:

```sql
create or replace function match_documents(
  query_embedding vector(1536),
  match_count int,
  chat_id_input uuid
)
returns table (content text, similarity float)
language sql stable
as $$
  select content, 1 - (embedding <=> query_embedding) as similarity
  from documents
  where chat_id = chat_id_input
  order by embedding <=> query_embedding
  limit match_count;
$$;
```

### Google OAuth Setup

1. Go to Google Cloud Console → APIs & Services → Credentials
2. Create an OAuth 2.0 Client ID
3. Add `https://your-project.supabase.co/auth/v1/callback` to Authorized redirect URIs
4. In Supabase Dashboard → Authentication → URL Configuration, add your app URL to Redirect URLs

### Installation

```bash
git clone https://github.com/suryakiran589/DocuMind
cd DocuMind
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

---

## Key Design Decisions

**Why RAG over fine-tuning?** Fine-tuning is expensive and static. RAG retrieves relevant context at query time — meaning the same model works across any document without retraining.

**Why Groq?** Groq's LPU inference hardware gives extremely low latency responses with Llama 70B — fast enough for a chat interface.

**Why HttpOnly cookies over localStorage?** HttpOnly cookies are invisible to JavaScript. Even if an XSS attack injects malicious scripts into the page, the session token cannot be stolen. localStorage has no such protection.

**Why per-chat document isolation?** Each document's chunks are stored with a `chat_id` foreign key. The `match_documents` RPC filters by `chat_id`, so vector search only runs against the relevant PDF — not all documents across all users.

---

## Author

**Surya Kiran Kommoju**
[suryakirankommoju.me](https://suryakirankommoju.me) • [GitHub](https://github.com/suryakiran589) • [LinkedIn](https://linkedin.com/in/surya-kiran-kommoju)

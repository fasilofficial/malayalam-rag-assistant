# Kerala Government Service Assistant (കേരള സർക്കാർ സേവന സഹായി)

Research prototype for **"Design and Evaluation of a Retrieval-Augmented Generation (RAG)-Based Malayalam Assistant for Kerala Government Public Services"**.

Built with a unified **Next.js + TypeScript + Tailwind CSS** stack for simple local execution and easy hosting.

## Features

- **Chat Assistant (`/`)**:
  - Supports **Malayalam**, **English**, and **Manglish** questions with automatic language detection and manual language selection (`Auto`, `Malayalam`, `English`).
  - Three experimental modes: **LLM-only**, **Basic RAG** (vector similarity), and **Hybrid RAG** (vector + BM25 with Reciprocal Rank Fusion).
  - Real source citations (document name, department, page number for PDFs, clickable official URLs).
  - Simple explanations of schemes/services, step-by-step application guidance, and contextual follow-up actions.
  - Browser-native **Voice Input** (Web Speech API `ml-IN` / `en-IN` with editable transcription) and **Voice Output** (SpeechSynthesis with Malayalam voice availability check and graceful fallback).
- **Knowledge Base (`/knowledge-base`)**:
  - Upload official **PDF** (with page number preservation via `unpdf`) and **TXT** documents, or ingest official webpage URLs (via `cheerio`).
  - Local multilingual embeddings (`Xenova/multilingual-e5-base` via `@huggingface/transformers`) with no paid embedding APIs.
  - Document listing, deletion, and re-indexing.
- **Experiments & Evaluation (`/experiments`)**:
  - Import JSON/CSV test datasets (includes a clearly marked sample template with Malayalam, Manglish, and English variants).
  - Run reproducible experiments across `LLM-only`, `Basic RAG`, and `Hybrid RAG`.
  - Human evaluation interface (1–5 ratings for Correctness, Faithfulness, Malayalam Quality, Citation Accuracy, plus hallucination flag, failure categories, and comments).
- **Evaluation Results Dashboard (`/results`)**:
  - Side-by-side comparison table and charts across all three modes.
  - Retrieval metrics (`Precision@K`, `Recall@K`, `MRR`) when reference documents are provided.
  - Failure analysis and CSV export (`/api/experiments/export`).

## Setup & Local Development

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   ```bash
   cp .env.example .env
   ```
   Edit `.env` and set your `GROQ_API_KEY` (and optionally `GROQ_MODEL`, default `llama-3.3-70b-versatile`).

3. **Run the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

4. **Production build**:
   ```bash
   npm run build
   npm start
   ```

## API Endpoints

- `GET /api/health` — Configuration & knowledge base status
- `POST /api/chat` — Chat endpoint (`question`, `mode`, `top_k`, `language_preference`, `history`)
- `GET /api/documents` — List indexed documents
- `POST /api/documents/upload` — Upload & index PDF/TXT document
- `POST /api/documents/ingest-url` — Fetch & index webpage URL
- `DELETE /api/documents/[id]` — Delete document and its chunks/vectors
- `POST /api/documents/[id]/reindex` — Re-index document
- `GET /api/datasets` — List test datasets
- `POST /api/datasets/upload` — Import JSON/CSV dataset
- `POST /api/experiments/run` — Run experiment on dataset
- `GET /api/experiments` — List runs and results
- `GET /api/experiments/export` — Export results & evaluations as CSV
- `GET /api/evaluations` & `POST /api/evaluations` — Summary metrics & human evaluation storage

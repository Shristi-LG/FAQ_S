AI-Powered FAQ and Query Management System

A help desk for student programmes. It finds existing answers by meaning, answers questions from its own sources with citations, and sends anything it is unsure about to a person.

What it does
Hybrid search: combines MongoDB keyword search with local sentence embeddings (all-MiniLM-L6-v2), merged using reciprocal rank fusion. If the embedding model is unavailable, search falls back to keywords.
Ask AI: a retrieval-augmented assistant that is told to answer only from the retrieved FAQs, community answers and documents. It cites its sources and says when they do not contain the answer.
Confidence-based routing: automatic answers are posted, sent for admin review or escalated, depending on the model's confidence score.
Duplicate detection: checks new questions using keyword overlap, edit distance and embeddings.
Community and escalation: threaded answers, votes, reputation points and a points-based queue for urgent queries.
Admin tools: audit log, search analytics, FAQ freshness checks, and optional two-factor login.
Tech stack
Part	Tools
Backend	Node.js, Express 5, MongoDB (Mongoose), Socket.IO
Frontend	React 19, Vite, Tailwind CSS
Search	MongoDB text search, all-MiniLM-L6-v2 through transformers.js
AI	Claude by default; OpenAI, xAI and MiniMax can be selected
Tests	Node test runner, Supertest, in-memory MongoDB, GitHub Actions
Run it locally

You need Node.js 22 and a MongoDB database.

bash
git clone https://github.com/Shristi-LG/FAQ_S.git
cd FAQ_S/Backend
npm ci
cp .env.example .env     # set MONGODB_URI, CLIENT_URL and the two JWT secrets
npm run seed             # deletes existing FAQs, then loads the samples
npm run embed            # create embeddings for semantic search
npm run dev

In a second terminal:

bash
cd FAQ_S/Frontend
npm ci
npm run dev

The Ask AI features need an API key, such as ANTHROPIC_API_KEY, in Backend/.env.

Tests
bash
cd Backend
npm test

The AI tests use a fake model reply. They check the application logic, not the quality of the answers.

Project structure
text
Backend/
  routes/        API endpoints
  services/      search, embeddings, similarity, notifications
  services/ai/   RAG answers, automatic answers, FAQ audit
  models/        MongoDB schemas
  tests/         integration tests
Frontend/
  src/           React app
Limits
Answer quality has not been measured on a labelled question set yet.
The confidence score comes from the model itself and has not been calibrated.


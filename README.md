# Visual Data (DataForge AI)

**Turn PDFs, images, Word files and spreadsheets into clean fields and tables.**

Upload an invoice, form, report or sheet, or paste text, and get structured data back in seconds: key-value fields with a confidence level, tables rebuilt row by row, and a JSON view. Copy any value, or export everything to Excel, CSV or JSON.

**Live app:** https://visual-data-frontend-260065454054.asia-south1.run.app

![Visual Data sign-in screen: “Welcome”, a Continue with Google button, and white silk folding into ocean blue](docs/screenshot.png)

---

## Features

- **Any common file.** PDF, PNG, JPG, WebP, BMP, GIF, DOCX, XLSX, XLS, TXT, MD and XML, up to 30 MB, or pasted text. Paste a screenshot straight from the clipboard with Ctrl+V.
- **Three extraction modes.** *Smart* (fields and tables), *Fields* (forms and labelled values) and *Tables* (rows and columns exactly as laid out).
- **Text or vision, chosen per file.** Digital PDFs and documents are read as text. Images and scanned PDFs are read by a vision model (first 3 pages).
- **Review before you use it.** Summary tiles, searchable fields, confidence per field, sticky-header tables and a JSON tab. Copy a single value or a whole table.
- **Export.** Excel (one sheet per table), CSV (protected against formula injection) and JSON.
- **Google sign-in.** Any Google account. Sessions are signed HttpOnly cookies.
- **Built to be safe and fair.** The API is private, keys live in Google Secret Manager, and each user gets 30 extractions an hour.
- **Polished experience.** Animated silk sign-in, a branded loading screen, top-of-screen toasts, keyboard shortcut (Ctrl+Enter), and layouts for phone and desktop.

---

## How it works

```text
Browser ──► Next.js frontend (Cloud Run, public)
              │  Google sign-in → signed session cookie
              │  checks session, CSRF header and hourly limit
              ▼
            FastAPI backend (Cloud Run, private: only the frontend's service account can call it)
              │  reads the file: text layer, Word, Excel (pandas) or page images (PyMuPDF, Pillow)
              ▼
            Groq API (open-weight models)
              ├─ text   → openai/gpt-oss-120b
              └─ images → qwen/qwen3.8-27b
              ▼
            Validated JSON: fields, tables, warnings
```

---

## Tech stack

| Area | Built with |
| --- | --- |
| Frontend | Next.js 16, React 19, Tailwind CSS 4, Motion |
| Sign-in | Google Identity Services, `jose` signed sessions |
| Backend | Python 3.12, FastAPI, pandas, openpyxl, python-docx, PyMuPDF, Pillow |
| AI | Groq API with open-weight models (gpt-oss-120b for text, Qwen 3.8 for vision) |
| Export | SheetJS (xlsx), CSV, JSON |
| Hosting | Google Cloud Run, Secret Manager |
| Tests | pytest (backend), Playwright (end to end) |

---

## Project structure

```text
backend/
  main.py           API: /extract, /extract-text, /health
  llm.py            Groq client (text and vision, JSON mode)
  test_main.py      pytest suite (runs with a fake model, no API key needed)
  fake_model.py     canned model replies for tests
frontend/
  app/              pages and server routes (sign-in, session, extraction proxy)
  components/       Login, Loader, Workspace, Toaster, Silk background
  lib/              session, backend client, rate limit, exporters
  tests/            Playwright end-to-end tests
docs/               screenshot
```

---

## Run it locally

**Backend**

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
set GROQ_API_KEY=your_groq_key    # macOS/Linux: export GROQ_API_KEY=...
uvicorn main:app --port 8000
```

**Frontend**

Create `frontend/.env.local`:

```env
BACKEND_URL=http://127.0.0.1:8000
SESSION_SECRET=any-random-string-of-at-least-32-characters
GOOGLE_CLIENT_ID=your-web-client-id.apps.googleusercontent.com
```

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:3000.

---

## Tests

```bash
# Backend (no API key needed)
cd backend
set VDA_FAKE_MODEL=1
python -m pytest -q

# End to end: backend with VDA_FAKE_MODEL=1 on :8000, frontend production build on :3100
cd frontend
npm run build && npx next start -p 3100
npx playwright test
```

---

## Author

**Midha Nehal Pathan**, Software Engineer

- Portfolio: https://nehal-portfolio-981329695517.asia-south1.run.app
- LinkedIn: https://www.linkedin.com/in/midha-nehal-pathan-815b7a264
- GitHub: https://github.com/nehakhan9724

## License

MIT

# Contributing to Linux Journal

## Development Setup

### Prerequisites

- **Node.js** v18 or higher
- **PostgreSQL** v12 or higher
- **LM Studio** (for AI analysis features)
- **Git**

### 1. Clone and Install

```bash
git clone <repository-url>
cd linux-journal
npm install
```

### 2. Environment Configuration

```bash
cp .env.example .env
```

Edit `.env` with your settings:

```env
# Database
DB_HOST=localhost
DB_PORT=5432
DB_NAME=linux_journal
DB_USER=postgres
DB_PASSWORD=your_password

# Server
PORT=3001

# LM Studio (for AI analysis)
LM_STUDIO_URL=http://localhost:1234
```

### 3. Database Setup

Create the PostgreSQL database:

```bash
createdb linux_journal
```

Initialize the schema:

```bash
npm run db:init
```

Or let the server auto-initialize on startup.

### 4. LM Studio Setup (Optional)

For AI-powered emotion and habit analysis:

1. Download [LM Studio](https://lmstudio.ai/)
2. Download a model (e.g., `liquid/lfm2.5-1.2b`)
3. Start the local server in LM Studio
4. Ensure `LM_STUDIO_URL` in `.env` points to your local instance

## Running the Application

```bash
# Development with auto-reload
npm run dev

# Production
npm start
```

## Project Architecture

```
src/
├── index.js           # Entry point, Express app setup
├── db/
│   ├── index.js       # PostgreSQL connection pool
│   └── schema.sql     # Database schema
├── routes/
│   └── entries.js     # Entry CRUD + analysis endpoints
├── services/
│   ├── analyzer.js    # LLM-powered analysis orchestration
│   └── llm.js         # LM Studio API client
├── middleware/
│   └── validate.js    # Request validation
```

### Database Schema

The application uses PostgreSQL with these tables:

- **entries** - Journal entries (id, title, timestamps, soft-delete)
- **paragraphs** - Entry content, normalized and position-ordered
- **emotions** - Extracted emotions with confidence scores
- **habits** - Extracted habits with frequency indicators

See `src/db/schema.sql` for the complete schema.

### Analysis Flow

1. User calls `POST /api/entries/:id/analyze`
2. Entry content is retrieved and combined
3. `analyzer.js` sends content to LM Studio
4. LLM extracts emotions and habits (with validation)
5. Results are stored in `emotions` and `habits` tables
6. Analysis is returned to the client

## Available Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start server with nodemon (auto-reload) |
| `npm start` | Start production server |
| `npm run db:init` | Initialize database schema |

## API Routes

All entry routes are prefixed with `/api/entries`:

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/` | List all entries |
| GET | `/:id` | Get single entry |
| POST | `/` | Create entry |
| PUT | `/:id` | Update entry |
| DELETE | `/:id` | Soft delete entry |
| POST | `/:id/analyze` | Analyze entry with AI |
| GET | `/:id/analysis` | Get entry analysis |
| GET | `/insights/all` | Get all insights |

## Testing

Test the server:

```bash
# Health check
curl http://localhost:3001/health

# Create entry
curl -X POST http://localhost:3001/api/entries \
  -H "Content-Type: application/json" \
  -d '{"title": "Test Entry", "paragraphs": ["My first journal entry."]}'

# Analyze entry (requires LM Studio)
curl -X POST http://localhost:3001/api/entries/{id}/analyze
```

## Code Style

- Use ES6+ JavaScript (CommonJS modules)
- Consistent JSON logging format
- Async/await for database operations
- Request validation middleware

## Troubleshooting

### Database Connection Failed

```
Make sure PostgreSQL is running.
You may need to create the database: createdb linux_journal
```

### LM Studio Not Connected

```
Error: LM Studio API error
```

- Ensure LM Studio is running
- Check `LM_STUDIO_URL` in `.env`
- Verify the model is loaded in LM Studio

### Port Already in Use

```
Error: listen EADDRINUSE :::3001
```

Change the port in `.env` or stop the conflicting process.

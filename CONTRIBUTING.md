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

# CORS (comma-separated allowed origins)
CORS_ORIGINS=http://localhost:3000,http://localhost:5173

# LM Studio (for AI analysis)
LM_STUDIO_URL=http://localhost:1234
```

### 3. Database Setup

Create the PostgreSQL database:

```bash
createdb linux_journal
```

Initialize the schema using Knex migrations:

```bash
npm run db:migrate
```

Rollback if needed:

```bash
npm run db:migrate:rollback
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
├── index.js              # Entry point, Express app setup
├── db/
│   ├── index.js          # PostgreSQL connection pool
│   ├── schema.sql        # Database schema (legacy)
│   └── migrations/       # Knex migrations
│       └── 001_initial_schema.js
├── routes/
│   └── entries.js        # Entry CRUD + analysis endpoints
├── services/
│   ├── analyzer.js       # LLM-powered analysis orchestration
│   └── llm.js            # LM Studio API client
├── middleware/
│   └── validate.js       # Request validation
```

### Database Migrations

Migrations are managed with Knex. All schema changes should be done via migrations:

```bash
# Create a new migration
npm run db:migrate:make migration_name

# Run pending migrations
npm run db:migrate

# Rollback last migration
npm run db:migrate:rollback
```

Migrations are in `src/db/migrations/`.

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
| `npm run db:init` | Initialize database schema (legacy) |
| `npm run db:migrate` | Run Knex migrations |
| `npm run db:migrate:rollback` | Rollback last Knex migration |
| `npm run db:migrate:make` | Create a new migration |
| `npm run db:seed` | Run seed files |
| `npm run db:seed:make` | Create a new seed file |
| `npm test` | Run tests with Jest |
| `npm run test:watch` | Run tests in watch mode |

## API Routes

All entry routes are prefixed with `/api/entries`:

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/` | List entries (paginated) |
| GET | `/:id` | Get single entry |
| POST | `/` | Create entry |
| PUT | `/:id` | Update entry |
| DELETE | `/:id` | Soft delete entry |
| POST | `/:id/analyze` | Analyze entry with AI |
| GET | `/:id/analysis` | Get entry analysis |
| GET | `/insights/all` | Get all insights |

### Pagination

The `GET /api/entries` endpoint supports pagination:

```
GET /api/entries?page=1&limit=20
```

Query parameters:
- `page` - Page number (default: 1, min: 1)
- `limit` - Items per page (default: 20, min: 1, max: 100)

Response includes pagination metadata:

```json
{
  "data": [...],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 100,
    "totalPages": 5
  }
}
```

## Testing

Tests use Jest. Place tests in the `tests/` directory:

```
tests/
├── setup.js           # Jest setup hooks
├── unit/              # Unit tests
├── integration/       # Integration tests
└── fixtures/          # Test data fixtures
```

Run tests:

```bash
npm test              # Run all tests
npm run test:watch    # Watch mode
```

Add new tests:

```bash
# Manual: create file in tests/unit or tests/integration
tests/unit/example.test.js
```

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

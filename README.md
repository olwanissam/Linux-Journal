# Linux Journal API

A REST API backend for a journaling application with AI-powered emotion and habit analysis.

## Features

- Create, read, update, and delete journal entries
- AI-powered analysis to extract emotions and habits from entries
- Emotion detection with intensity (temperature) and confidence scores
- Habit tracking with frequency indicators
- Soft delete with restoration capability
- Duplicate entry detection

## Quick Start

### Prerequisites

- Node.js (v18+)
- PostgreSQL
- LM Studio (optional, for AI analysis)

### Installation

```bash
# Clone the repository
git clone <repository-url>
cd linux-journal

# Install dependencies
npm install

# Create environment file
cp .env.example .env
# Edit .env with your database credentials and settings
```

### Database Setup

```bash
# Create the database (run in PostgreSQL)
createdb linux_journal

# Initialize the database schema
npm run db:migrate
```

### Running the Server

```bash
# Development mode (with auto-reload)
npm run dev

# Production mode
npm start
```

The server runs on `http://localhost:3001` by default.

## API Reference

### Health Check

```
GET /health
```

Returns server status.

**Response:**
```json
{
  "status": "ok"
}
```

### Journal Entries

#### List All Entries (Paginated)

```
GET /api/entries?page=1&limit=20
```

**Query Parameters:**
| Parameter | Default | Description |
|-----------|---------|-------------|
| `page` | 1 | Page number |
| `limit` | 20 | Items per page (max: 100) |

**Response:**
```json
{
  "data": [
    {
      "id": "uuid",
      "title": "Entry Title",
      "paragraphs": ["Paragraph 1", "Paragraph 2"],
      "createdAt": 1234567890,
      "updatedAt": 1234567890
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 50,
    "totalPages": 3
  }
}
```

#### Get Entry by ID

```
GET /api/entries/:id
```

#### Create Entry

```
POST /api/entries
Content-Type: application/json

{
  "title": "My Journal Entry",
  "paragraphs": [
    "First paragraph of my entry.",
    "Second paragraph with more thoughts."
  ]
}
```

**Response:**
```json
{
  "id": "uuid",
  "title": "My Journal Entry",
  "paragraphs": ["First paragraph...", "Second paragraph..."],
  "createdAt": 1234567890,
  "updatedAt": 1234567890
}
```

#### Update Entry

```
PUT /api/entries/:id
Content-Type: application/json

{
  "title": "Updated Title",
  "paragraphs": ["Updated paragraph content."]
}
```

#### Delete Entry (Soft Delete)

```
DELETE /api/entries/:id
```

### Analysis

#### Analyze Entry

Analyzes a journal entry to extract emotions and habits using AI.

```
POST /api/entries/:id/analyze
```

**Response:**
```json
{
  "entryId": "uuid",
  "emotions": [
    {
      "emotion": "anxiety",
      "temperature": 0.75,
      "confidence": 0.85,
      "evidence": "I felt very nervous about the meeting"
    }
  ],
  "habits": [
    {
      "habit": "morning meditation",
      "frequency": "daily",
      "confidence": 0.92,
      "evidence": "I meditate every morning before work"
    }
  ]
}
```

#### Get Entry Analysis

```
GET /api/entries/:id/analysis
```

#### Get All Insights

```
GET /api/entries/insights/all
```

Returns all emotions and habits extracted from all entries.

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DB_HOST` | localhost | PostgreSQL host |
| `DB_PORT` | 5432 | PostgreSQL port |
| `DB_NAME` | linux_journal | Database name |
| `DB_USER` | postgres | Database user |
| `DB_PASSWORD` | - | Database password (required) |
| `PORT` | 3001 | Server port |
| `CORS_ORIGINS` | http://localhost:3000 | Allowed CORS origins (comma-separated) |
| `LM_STUDIO_URL` | http://localhost:1234 | LM Studio API URL |

## Error Responses

All endpoints may return these error responses:

**400 Bad Request** - Invalid input data
```json
{
  "error": "Validation failed",
  "details": [{ "field": "title", "message": "Title is required" }]
}
```

**404 Not Found** - Resource not found
```json
{
  "error": "Entry not found"
}
```

**409 Conflict** - Duplicate entry
```json
{
  "error": "Entry already exists",
  "existingId": "uuid",
  "message": "An entry with this title and content already exists"
}
```

**500 Internal Server Error** - Server error
```json
{
  "error": "Internal server error"
}
```

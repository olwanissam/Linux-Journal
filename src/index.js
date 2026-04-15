require('dotenv').config();
const express = require('express');
const cors = require('cors');
const db = require('./db');
const entriesRouter = require('./routes/entries');
const fs = require('fs');
const path = require('path');

const CORS_ORIGINS = (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',').map(o => o.trim());

const app = express();
const PORT = process.env.PORT || 3001;

function log(level, message, meta = {}) {
  const timestamp = new Date().toISOString();
  console.log(JSON.stringify({
    timestamp,
    level,
    message,
    ...meta
  }));
}

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    log('info', 'Request', {
      method: req.method,
      path: req.path,
      status: res.statusCode,
      duration: `${duration}ms`
    });
  });
  next();
});

app.use(cors({
  origin: CORS_ORIGINS,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
  maxAge: 86400,
}));
app.use(express.json());

app.use('/api/entries', entriesRouter);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.use((err, req, res, next) => {
  log('error', 'Unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal server error' });
});

async function initializeDatabase() {
  const schemaPath = path.join(__dirname, 'db', 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');

  const statements = schema.split(';').filter(s => s.trim());

  for (const statement of statements) {
    if (statement.trim()) {
      await db.query(statement);
    }
  }
  log('info', 'Database schema initialized');
}

async function startServer() {
  try {
    await db.query('SELECT 1');
    log('info', 'Database connection established');

    try {
      await initializeDatabase();
    } catch (schemaErr) {
      if (schemaErr.code === '42P01') {
        log('info', 'Creating database tables');
        await initializeDatabase();
      } else {
        throw schemaErr;
      }
    }

    app.listen(PORT, () => {
      log('info', 'Server started', { port: PORT, url: `http://localhost:${PORT}` });
    });
  } catch (err) {
    log('error', 'Failed to start server', { error: err.message });
    console.error('Make sure PostgreSQL is running.');
    console.error('You may need to create the database: createdb linux_journal');
    process.exit(1);
  }
}

startServer();

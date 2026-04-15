const express = require('express');
const { v4: uuidv4 } = require('uuid');
const db = require('../db');
const { validateEntry } = require('../middleware/validate');
const analyzer = require('../services/analyzer');

const router = express.Router();

function log(level, message, meta = {}) {
  const timestamp = new Date().toISOString();
  console.log(JSON.stringify({
    timestamp,
    level,
    message,
    ...meta
  }));
}

router.get('/', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 20));
    const offset = (page - 1) * limit;

    log('info', 'Fetching entries', { page, limit });

    const countResult = await db.query(`
      SELECT COUNT(*) as total 
      FROM entries 
      WHERE deleted_at IS NULL
    `);
    const total = parseInt(countResult.rows[0].total);

    const entriesResult = await db.query(`
      SELECT id, title, created_at, updated_at 
      FROM entries 
      WHERE deleted_at IS NULL
      ORDER BY updated_at DESC
      LIMIT $1 OFFSET $2
    `, [limit, offset]);

    const entries = entriesResult.rows;

    if (entries.length === 0) {
      log('info', 'No entries found');
      return res.json({
        data: [],
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      });
    }

    const paragraphsResult = await db.query(`
      SELECT entry_id, content, position 
      FROM paragraphs 
      WHERE entry_id = ANY($1::uuid[])
      ORDER BY entry_id, position
    `, [entries.map(e => e.id)]);

    const paragraphsMap = {};
    paragraphsResult.rows.forEach(p => {
      if (!paragraphsMap[p.entry_id]) {
        paragraphsMap[p.entry_id] = [];
      }
      paragraphsMap[p.entry_id].push(p.content);
    });

    const result = entries.map(entry => ({
      id: entry.id,
      title: entry.title,
      paragraphs: paragraphsMap[entry.id] || [],
      createdAt: entry.created_at.getTime(),
      updatedAt: entry.updated_at.getTime(),
    }));

    log('info', `Fetched ${result.length} entries`);
    res.json({
      data: result,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    log('error', 'Error fetching entries', { error: err.message });
    res.status(500).json({ error: 'Failed to fetch entries' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    log('info', 'Fetching entry', { entryId: id });

    const entryResult = await db.query(`
      SELECT id, title, created_at, updated_at 
      FROM entries 
      WHERE id = $1 AND deleted_at IS NULL
    `, [id]);

    if (entryResult.rows.length === 0) {
      log('warn', 'Entry not found', { entryId: id });
      return res.status(404).json({ error: 'Entry not found' });
    }

    const entry = entryResult.rows[0];

    const paragraphsResult = await db.query(`
      SELECT content, position 
      FROM paragraphs 
      WHERE entry_id = $1
      ORDER BY position
    `, [id]);

    res.json({
      id: entry.id,
      title: entry.title,
      paragraphs: paragraphsResult.rows.map(p => p.content),
      createdAt: entry.created_at.getTime(),
      updatedAt: entry.updated_at.getTime(),
    });
  } catch (err) {
    log('error', 'Error fetching entry', { error: err.message });
    res.status(500).json({ error: 'Failed to fetch entry' });
  }
});

router.post('/', validateEntry, async (req, res) => {
  const client = await db.pool.connect();
  
  try {
    const { title, paragraphs } = req.validatedData;
    log('info', 'Attempting to create entry', { title, paragraphCount: paragraphs.length });

    const existingEntry = await client.query(`
      SELECT e.id, e.title, array_agg(p.content ORDER BY p.position) as paragraphs
      FROM entries e
      LEFT JOIN paragraphs p ON p.entry_id = e.id
      WHERE e.title = $1 AND e.deleted_at IS NULL
      GROUP BY e.id
      HAVING array_agg(p.content ORDER BY p.position) = $2
    `, [title, paragraphs]);

    if (existingEntry.rows.length > 0) {
      const existing = existingEntry.rows[0];
      log('warn', 'Duplicate entry found', { existingId: existing.id, title });
      return res.status(409).json({ 
        error: 'Entry already exists',
        existingId: existing.id,
        message: 'An entry with this title and content already exists'
      });
    }

    const deletedEntry = await client.query(`
      SELECT id FROM entries 
      WHERE title = $1 AND deleted_at IS NOT NULL
      ORDER BY deleted_at DESC
      LIMIT 1
    `, [title]);

    let entryId;

    if (deletedEntry.rows.length > 0) {
      entryId = deletedEntry.rows[0].id;
      log('info', 'Restoring soft-deleted entry', { entryId });
      
      await client.query(`
        UPDATE entries 
        SET deleted_at = NULL, updated_at = NOW()
        WHERE id = $1
      `, [entryId]);

      await client.query('DELETE FROM paragraphs WHERE entry_id = $1', [entryId]);
    } else {
      entryId = uuidv4();
    }

    await client.query('BEGIN');

    let entryResult;
    if (deletedEntry.rows.length > 0) {
      entryResult = await client.query(`
        UPDATE entries 
        SET title = $1, updated_at = NOW()
        WHERE id = $2
        RETURNING id, title, created_at, updated_at
      `, [title, entryId]);
    } else {
      entryResult = await client.query(`
        INSERT INTO entries (id, title)
        VALUES ($1, $2)
        RETURNING id, title, created_at, updated_at
      `, [entryId, title]);
    }

    const paragraphValues = paragraphs.map((content, index) => ({
      id: uuidv4(),
      entryId,
      content,
      position: index,
    }));

    for (const para of paragraphValues) {
      await client.query(`
        INSERT INTO paragraphs (id, entry_id, content, position)
        VALUES ($1, $2, $3, $4)
      `, [para.id, para.entryId, para.content, para.position]);
    }

    await client.query('COMMIT');

    const entry = entryResult.rows[0];
    log('info', 'Entry created successfully', { entryId: entry.id, title });

    res.status(201).json({
      id: entry.id,
      title: entry.title,
      paragraphs,
      createdAt: entry.created_at.getTime(),
      updatedAt: entry.updated_at.getTime(),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    log('error', 'Error creating entry', { error: err.message });
    res.status(500).json({ error: 'Failed to create entry' });
  } finally {
    client.release();
  }
});

router.put('/:id', validateEntry, async (req, res) => {
  const client = await db.pool.connect();

  try {
    const { id } = req.params;
    const { title, paragraphs } = req.validatedData;
    log('info', 'Updating entry', { entryId: id, title });

    const checkResult = await client.query('SELECT id FROM entries WHERE id = $1 AND deleted_at IS NULL', [id]);
    if (checkResult.rows.length === 0) {
      log('warn', 'Entry not found for update', { entryId: id });
      return res.status(404).json({ error: 'Entry not found' });
    }

    await client.query('BEGIN');

    await client.query(`
      UPDATE entries 
      SET title = $1, updated_at = NOW()
      WHERE id = $2
    `, [title, id]);

    await client.query('DELETE FROM paragraphs WHERE entry_id = $1', [id]);

    for (let i = 0; i < paragraphs.length; i++) {
      await client.query(`
        INSERT INTO paragraphs (id, entry_id, content, position)
        VALUES ($1, $2, $3, $4)
      `, [uuidv4(), id, paragraphs[i], i]);
    }

    await client.query('COMMIT');

    const updatedResult = await db.query(`
      SELECT id, title, created_at, updated_at 
      FROM entries WHERE id = $1
    `, [id]);

    const entry = updatedResult.rows[0];
    log('info', 'Entry updated successfully', { entryId: id });

    res.json({
      id: entry.id,
      title: entry.title,
      paragraphs,
      createdAt: entry.created_at.getTime(),
      updatedAt: entry.updated_at.getTime(),
    });
  } catch (err) {
    await client.query('ROLLBACK');
    log('error', 'Error updating entry', { error: err.message });
    res.status(500).json({ error: 'Failed to update entry' });
  } finally {
    client.release();
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const { id } = req.params;
    log('info', 'Soft deleting entry', { entryId: id });

    const result = await db.query(`
      UPDATE entries 
      SET deleted_at = NOW() 
      WHERE id = $1 AND deleted_at IS NULL 
      RETURNING id
    `, [id]);

    if (result.rows.length === 0) {
      log('warn', 'Entry not found for deletion', { entryId: id });
      return res.status(404).json({ error: 'Entry not found' });
    }

    log('info', 'Entry soft deleted successfully', { entryId: id });
    res.json({ message: 'Entry deleted successfully' });
  } catch (err) {
    log('error', 'Error deleting entry', { error: err.message });
    res.status(500).json({ error: 'Failed to delete entry' });
  }
});

router.post('/:id/analyze', async (req, res) => {
  const { id } = req.params;
  const client = await db.pool.connect();
  
  try {
    log('info', 'Analyzing entry', { entryId: id });

    const entryResult = await client.query(`
      SELECT id, title 
      FROM entries 
      WHERE id = $1 AND deleted_at IS NULL
    `, [id]);

    if (entryResult.rows.length === 0) {
      log('warn', 'Entry not found for analysis', { entryId: id });
      return res.status(404).json({ error: 'Entry not found' });
    }

    const paragraphsResult = await client.query(`
      SELECT content 
      FROM paragraphs 
      WHERE entry_id = $1
      ORDER BY position
    `, [id]);

    const entry = {
      id: entryResult.rows[0].id,
      title: entryResult.rows[0].title,
      paragraphs: paragraphsResult.rows.map(p => p.content),
    };

    await client.query('DELETE FROM emotions WHERE entry_id = $1', [id]);
    await client.query('DELETE FROM habits WHERE entry_id = $1', [id]);

    const { emotions, habits } = await analyzer.analyzeEntry(entry);

    for (const emotion of emotions) {
      await client.query(`
        INSERT INTO emotions (id, entry_id, emotion, temperature, confidence, evidence)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [uuidv4(), id, emotion.emotion, emotion.temperature, emotion.confidence, emotion.evidence]);
    }

    for (const habit of habits) {
      await client.query(`
        INSERT INTO habits (id, entry_id, habit, frequency, confidence, evidence)
        VALUES ($1, $2, $3, $4, $5, $6)
      `, [uuidv4(), id, habit.habit, habit.frequency, habit.confidence, habit.evidence]);
    }

    log('info', 'Entry analyzed successfully', { 
      entryId: id, 
      emotionsCount: emotions.length, 
      habitsCount: habits.length 
    });

    res.json({
      entryId: id,
      emotions,
      habits,
    });
  } catch (err) {
    log('error', 'Error analyzing entry', { error: err.message, entryId: id });
    res.status(500).json({ error: 'Failed to analyze entry', details: err.message });
  } finally {
    client.release();
  }
});

router.get('/:id/analysis', async (req, res) => {
  try {
    const { id } = req.params;
    log('info', 'Fetching entry analysis', { entryId: id });

    const entryResult = await db.query(`
      SELECT id, title 
      FROM entries 
      WHERE id = $1 AND deleted_at IS NULL
    `, [id]);

    if (entryResult.rows.length === 0) {
      return res.status(404).json({ error: 'Entry not found' });
    }

    const emotionsResult = await db.query(`
      SELECT emotion, temperature, confidence, evidence
      FROM emotions 
      WHERE entry_id = $1
    `, [id]);

    const habitsResult = await db.query(`
      SELECT habit, frequency, confidence, evidence
      FROM habits 
      WHERE entry_id = $1
    `, [id]);

    res.json({
      entryId: id,
      emotions: emotionsResult.rows,
      habits: habitsResult.rows,
    });
  } catch (err) {
    log('error', 'Error fetching entry analysis', { error: err.message });
    res.status(500).json({ error: 'Failed to fetch analysis' });
  }
});

router.get('/insights/all', async (req, res) => {
  try {
    log('info', 'Fetching all insights');

    const emotionsResult = await db.query(`
      SELECT e.id as entry_id, e.title, emo.emotion, emo.temperature, emo.confidence, emo.evidence, emo.created_at
      FROM emotions emo
      JOIN entries e ON e.id = emo.entry_id
      WHERE e.deleted_at IS NULL
      ORDER BY emo.created_at DESC
    `);

    const habitsResult = await db.query(`
      SELECT e.id as entry_id, e.title, hab.habit, hab.frequency, hab.confidence, hab.evidence, hab.created_at
      FROM habits hab
      JOIN entries e ON e.id = hab.entry_id
      WHERE e.deleted_at IS NULL
      ORDER BY hab.created_at DESC
    `);

    res.json({
      emotions: emotionsResult.rows,
      habits: habitsResult.rows,
    });
  } catch (err) {
    log('error', 'Error fetching all insights', { error: err.message });
    res.status(500).json({ error: 'Failed to fetch insights' });
  }
});

module.exports = router;

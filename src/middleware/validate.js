function validateEntry(req, res, next) {
  const { title, paragraphs } = req.body;
  const errors = [];

  if (title === undefined || title === null || typeof title !== 'string') {
    errors.push({ field: 'title', message: 'Title is required' });
  } else {
    const trimmedTitle = title.trim();
    if (trimmedTitle.length === 0) {
      errors.push({ field: 'title', message: 'Title cannot be empty' });
    }
  }

  if (paragraphs === undefined || paragraphs === null) {
    errors.push({ field: 'paragraphs', message: 'Paragraphs array is required' });
  } else if (!Array.isArray(paragraphs)) {
    errors.push({ field: 'paragraphs', message: 'Paragraphs must be an array' });
  } else if (paragraphs.length === 0) {
    errors.push({ field: 'paragraphs', message: 'At least one paragraph is required' });
  } else {
    paragraphs.forEach((para, index) => {
      if (typeof para !== 'string') {
        errors.push({ field: `paragraphs[${index}]`, message: 'Paragraph must be a string' });
      } else if (para.trim().length === 0) {
        errors.push({ field: `paragraphs[${index}]`, message: 'Paragraph cannot be empty' });
      }
    });
  }

  if (errors.length > 0) {
    return res.status(400).json({ error: 'Validation failed', details: errors });
  }

  req.validatedData = {
    title: title.trim(),
    paragraphs: paragraphs.map(p => p.trim()),
  };

  next();
}

module.exports = { validateEntry };

const llm = require('./llm');

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

const SYSTEM_PROMPT = `You are an expert emotional and behavioral analyst. Your task is to analyze journal entries and extract emotions and habits.

CRITICAL RULES:
1. ONLY extract information that is EXPLICITLY present in the journal entry text provided
2. NEVER add habits or emotions that are not directly mentioned in the text
3. The evidence field must contain words actually found in the entry
4. Return empty arrays if nothing qualifies
5. Output ONLY valid JSON - no explanations, no markdown

DO NOT EXTRACT AS HABITS:
- Emotions or feelings
- One-time past events
- States of being (tired, sick, happy)`;

const EMOTION_EXTRACTION_PROMPT = `Read the journal entry below and extract any emotions the writer explicitly expresses or clearly describes feeling.

For each emotion, provide:
- emotion: lowercase emotion name (e.g. anxiety, relief, pride, frustration)
- temperature: intensity from 0.0 (mild) to 1.0 (intense)
- confidence: your confidence from 0.0 to 1.0
- evidence: the exact words from the entry that show this emotion

Only include emotions that have clear evidence in the text. If there are no clear emotions, return an empty array.

Respond with only this JSON format:
{"emotions": [{"emotion": "string", "temperature": 0.0, "confidence": 0.0, "evidence": "words from the text"}]}`;

const HABIT_EXTRACTION_PROMPT = `Read the journal entry below and extract any recurring habits or behaviors the writer mentions doing regularly.

For each habit, provide:
- habit: lowercase habit name describing what the writer does
- frequency: how often based on words in the text — daily | weekly | monthly | rarely | unknown
- confidence: your confidence from 0.0 to 1.0
- evidence: the exact words from the entry that show this habit

Frequency guide based on words in the text:
- "every day" / "daily" / "always" → daily
- "often" / "several times a week" → weekly  
- "sometimes" / "occasionally" → monthly
- "rarely" / "once in a while" → rarely
- no clear indicator → unknown

Only extract habits that are clearly described in the text. Do not extract emotions, one-time events, or states of being. If there are no habits, return an empty array.

Respond with only this JSON format:
{"habits": [{"habit": "string", "frequency": "daily|weekly|monthly|rarely|unknown", "confidence": 0.0, "evidence": "words from the text"}]}`;




function log(level, message, meta = {}) {
  const timestamp = new Date().toISOString();
  console.log(JSON.stringify({
    timestamp,
    level,
    message,
    ...meta
  }));
}

function validateEvidence(evidence, entryText) {
  if (!evidence || !entryText) {
    return false;
  }

  const normalizedEvidence = evidence.toLowerCase().trim();
  const normalizedText = entryText.toLowerCase();

  if (normalizedEvidence.length < 3) {
    return false;
  }

  if (normalizedText.includes(normalizedEvidence)) {
    return true;
  }

  const evidenceWords = normalizedEvidence.split(/\s+/).filter(w => w.length > 2);
  const textWords = normalizedText.split(/\s+/);

  if (evidenceWords.length === 0) return false;

  const matchingWords = evidenceWords.filter(word =>
    textWords.some(tw => {
      if (tw.includes(word) || word.includes(tw)) return true;
      if (word.length >= 5 && tw.length >= 5) {
        const shorter = word.length < tw.length ? word : tw;
        const longer = word.length < tw.length ? tw : word;
        return longer.includes(shorter.slice(0, shorter.length - 1));
      }
      return false;
    })
  );

  const matchRatio = matchingWords.length / evidenceWords.length;

  return matchRatio >= 0.5;
}

function validateEmotionEvidence(evidence, entryText) {
  return validateEvidence(evidence, entryText);
}

function validateHabitEvidence(evidence, entryText) {
  return validateEvidence(evidence, entryText);
}


function validateEmotionResponse(data) {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'Response is not an object' };
  }

  if (!Array.isArray(data.emotions)) {
    return { valid: false, error: 'Missing or invalid emotions array' };
  }

  for (const emotion of data.emotions) {
    if (!emotion.emotion || typeof emotion.emotion !== 'string') {
      return { valid: false, error: 'Invalid emotion name' };
    }
    if (typeof emotion.temperature !== 'number' || emotion.temperature < 0 || emotion.temperature > 1) {
      return { valid: false, error: 'Invalid temperature value' };
    }
    if (typeof emotion.confidence !== 'number' || emotion.confidence < 0 || emotion.confidence > 1) {
      return { valid: false, error: 'Invalid confidence value' };
    }
    if (!emotion.evidence || typeof emotion.evidence !== 'string') {
      return { valid: false, error: 'Missing evidence for emotion' };
    }
  }

  return { valid: true };
}

function validateHabitResponse(data) {
  if (!data || typeof data !== 'object') {
    return { valid: false, error: 'Response is not an object' };
  }

  if (!Array.isArray(data.habits)) {
    return { valid: false, error: 'Missing or invalid habits array' };
  }

  const validFrequencies = ['daily', 'weekly', 'monthly', 'rarely', 'unknown'];

  for (const habit of data.habits) {
    if (!habit.habit || typeof habit.habit !== 'string') {
      return { valid: false, error: 'Invalid habit name' };
    }
    if (!validFrequencies.includes(habit.frequency)) {
      return { valid: false, error: 'Invalid frequency value' };
    }
    if (typeof habit.confidence !== 'number' || habit.confidence < 0 || habit.confidence > 1) {
      return { valid: false, error: 'Invalid confidence value' };
    }
    if (!habit.evidence || typeof habit.evidence !== 'string') {
      return { valid: false, error: 'Missing evidence for habit' };
    }
  }

  return { valid: true };
}

function parseJsonResponse(responseText) {
  let cleaned = responseText.trim();

  cleaned = cleaned.replace(/^```json\s*/g, '');
  cleaned = cleaned.replace(/^```\s*/g, '');
  cleaned = cleaned.replace(/```$/g, '');
  cleaned = cleaned.trim();

  try {
    return JSON.parse(cleaned);
  } catch (err) {
    const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        return JSON.parse(jsonMatch[0]);
      } catch {
        throw new Error('Failed to parse JSON from response');
      }
    }
    throw new Error('No valid JSON found in response');
  }
}

async function extractWithRetry(prompt, entryText, validator, retryCount = 0) {
  try {
    const messages = [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `${prompt}\n\nJOURNAL ENTRY:\n${entryText}` },
    ];

    log('info', 'Calling LLM for extraction', {
      attempt: retryCount + 1,
      maxRetries: MAX_RETRIES
    });

    const response = await llm.chat(messages);
    const parsed = parseJsonResponse(response);
    const validation = validator(parsed);

    if (!validation.valid) {
      throw new Error(validation.error);
    }

    return parsed;
  } catch (err) {
    if (retryCount < MAX_RETRIES - 1) {
      log('warn', 'Extraction failed, retrying', {
        error: err.message,
        attempt: retryCount + 1
      });
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS * (retryCount + 1)));
      return extractWithRetry(prompt, entryText, validator, retryCount + 1);
    }
    throw err;
  }
}


async function analyzeEntry(entry) {
  const entryText = `Title: ${entry.title}\n\n${entry.paragraphs.join('\n\n')}`;

  log('info', 'Starting entry analysis', {
    entryId: entry.id,
    title: entry.title
  });

  let emotions = [];
  let habits = [];

  try {
    const emotionResult = await extractWithRetry(
      EMOTION_EXTRACTION_PROMPT,
      entryText,
      validateEmotionResponse
    );
    emotions = emotionResult.emotions || [];

    const validEmotions = emotions.filter(emo => {
      const isValid = validateEmotionEvidence(emo.evidence, entryText);
      if (!isValid) {
        log('warn', 'Filtering out emotion - evidence not in text', {
          emotion: emo.emotion,
          evidence: emo.evidence
        });
      }
      return isValid;
    });

    const filteredCount = emotions.length - validEmotions.length;
    if (filteredCount > 0) {
      log('warn', 'Filtered out hallucinated emotions', { count: filteredCount });
    }
    emotions = validEmotions;

    log('info', 'Emotions extracted', { count: emotions.length });
  } catch (err) {
    log('error', 'Emotion extraction failed', { error: err.message, entryId: entry.id });
  }

  try {
    const habitResult = await extractWithRetry(
      HABIT_EXTRACTION_PROMPT,
      entryText,
      validateHabitResponse
    );
    const rawHabits = habitResult.habits || [];

    const validRawHabits = rawHabits.filter(habit => {
      const isValid = validateHabitEvidence(habit.evidence, entryText);
      if (!isValid) {
        log('warn', 'Filtering out habit - evidence not in text', {
          habit: habit.habit,
          evidence: habit.evidence
        });
      }
      return isValid;
    });

    const filteredCount = rawHabits.length - validRawHabits.length;
    if (filteredCount > 0) {
      log('warn', 'Filtered out hallucinated habits', { count: filteredCount });
    }

    habits = validRawHabits;
    log('info', 'Habits extracted', { count: habits.length });
  } catch (err) {
    log('error', 'Habit extraction failed', { error: err.message, entryId: entry.id });
  }

  return { emotions, habits };
}

async function checkLLMHealth() {
  return llm.checkHealth();
}

module.exports = {
  analyzeEntry,
  checkLLMHealth,
  validateEmotionResponse,
  validateHabitResponse
};
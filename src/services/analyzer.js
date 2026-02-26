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

HABIT NORMALIZATION (apply these mappings to habit names):
- smoking, smoke, cigarette → "smoking"
- cook, cooking, bake, baking → "cooking"
- read, reading, books → "reading"
- journal, journaling, diary → "journaling"  
- gym, workout, exercise, run, jog → "exercise"
- walk, walking → "walking"
- game, gaming, video games → "gaming"
- watch, tv, movies, netflix → "watching tv/movies"
- study, studying, homework → "studying"
- meditat → "meditation"
- music, guitar, piano, instrument → "playing music"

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
- habit: lowercase habit name (generalize: e.g. "smoking cigarettes" → "smoking", "going to the gym" → "exercise")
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

const HABIT_MAPPINGS = {
  'smoking': 'smoking',
  'smoke': 'smoking',
  'smoking cigarettes': 'smoking',
  'smoking cigars': 'smoking',
  'coding': 'coding',
  'coding interviews': 'coding practice',
  'live coding': 'coding practice',
  'practicing coding': 'coding practice',
  'interview practice': 'interview preparation',
  'practicing interviews': 'interview preparation',
  'learning to cook': 'cooking',
  'practicing cooking': 'cooking',
  'practicing cooking skills': 'cooking',
  'learned to cook': 'cooking',
  'cooking meals': 'cooking',
  'learning cooking': 'cooking',
  'reading books': 'reading',
  'reading novels': 'reading',
  'reading for pleasure': 'reading',
  'writing journal': 'journaling',
  'writing entries': 'journaling',
  'writing in my journal': 'journaling',
  'journal writing': 'journaling',
  'going to gym': 'exercise',
  'working out': 'exercise',
  'going to the gym': 'exercise',
  'running': 'exercise',
  'jogging': 'exercise',
  'playing sports': 'exercise',
  'watching movies': 'watching tv/movies',
  'watching tv': 'watching tv/movies',
  'binge watching': 'watching tv/movies',
  'watching youtube': 'watching tv/movies',
  'playing video games': 'gaming',
  'gaming': 'gaming',
  'taking walks': 'walking',
  'walking for exercise': 'walking',
  'meditating': 'meditation',
  'daily meditation': 'meditation',
  'yoga': 'yoga',
  'studying': 'studying',
  'homework': 'studying',
  'learning': 'learning',
  'practicing music': 'playing music',
  'playing guitar': 'playing music',
  'playing piano': 'playing music',
  'listening to music': 'listening to music',
};

const EXCLUDED_HABITS = [
  'missing brother',
  'missing someone',
  'missing him',
  'missing her',
  'miss him',
  'miss her',
  'feeling',
  'being',
  'had',
  'went',
  'bought',
  'visited',
  'was',
  'is',
  'are',
];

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

  // Direct substring match (handles exact quotes)
  if (normalizedText.includes(normalizedEvidence)) {
    return true;
  }

  const evidenceWords = normalizedEvidence.split(/\s+/).filter(w => w.length > 2);
  const textWords = normalizedText.split(/\s+/);

  if (evidenceWords.length === 0) return false;

  // Use fuzzy prefix matching to handle minor spelling differences and paraphrasing
  const matchingWords = evidenceWords.filter(word =>
    textWords.some(tw => {
      if (tw.includes(word) || word.includes(tw)) return true;
      // Allow 1-char difference for longer words (handles typos like "cigarrettes")
      if (word.length >= 5 && tw.length >= 5) {
        const shorter = word.length < tw.length ? word : tw;
        const longer = word.length < tw.length ? tw : word;
        return longer.includes(shorter.slice(0, shorter.length - 1));
      }
      return false;
    })
  );

  // Lowered threshold: 50% of content words must match (was 70%)
  // Small models often slightly paraphrase evidence quotes
  const matchRatio = matchingWords.length / evidenceWords.length;

  return matchRatio >= 0.5;
}

function validateEmotionEvidence(evidence, entryText) {
  return validateEvidence(evidence, entryText);
}

function validateHabitEvidence(evidence, entryText) {
  return validateEvidence(evidence, entryText);
}

function normalizeHabit(habitName) {
  const normalized = habitName.toLowerCase().trim().replace(/\s+/g, ' ');

  if (HABIT_MAPPINGS[normalized]) {
    return HABIT_MAPPINGS[normalized];
  }

  for (const [key, value] of Object.entries(HABIT_MAPPINGS)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return value;
    }

    const words = normalized.split(' ');
    const keyWords = key.split(' ');
    const commonWords = words.filter(w => keyWords.includes(w));
    if (commonWords.length >= 2 && commonWords.length >= keyWords.length * 0.5) {
      return value;
    }
  }

  const cookingMatch = normalized.match(/cook/i);
  if (cookingMatch) return 'cooking';

  const exerciseMatch = normalized.match(/(gym|work.?out|run|jog|sport|exercise)/i);
  if (exerciseMatch) return 'exercise';

  const readingMatch = normalized.match(/read/i);
  if (readingMatch) return 'reading';

  const writingMatch = normalized.match(/(writ|journal)/i);
  if (writingMatch) return 'journaling';

  const meditationMatch = normalized.match(/meditat/i);
  if (meditationMatch) return 'meditation';

  const musicMatch = normalized.match(/(music|guitar|piano|play.*instrument)/i);
  if (musicMatch) return 'playing music';

  const tvMatch = normalized.match(/(watch|tv|movie|youtube)/i);
  if (tvMatch) return 'watching tv/movies';

  const walkingMatch = normalized.match(/walk/i);
  if (walkingMatch) return 'walking';

  const gamingMatch = normalized.match(/(game|gaming|video game)/i);
  if (gamingMatch) return 'gaming';

  const studyingMatch = normalized.match(/(study|homework|learn)/i);
  if (studyingMatch) return 'studying';

  return normalized;
}

function isExcludedHabit(habitName) {
  const normalized = habitName.toLowerCase().trim();

  // Exact match or starts-with check (more precise than includes)
  if (EXCLUDED_HABITS.some(excluded => normalized === excluded || normalized.startsWith(excluded + ' '))) {
    return true;
  }

  const emotionalPatterns = [
    /^(miss|missing)\s/,
    /^(feel|feeling)\s/,
    /^(love|hate|fear|worry)\s/,
    /^(be|being|was|were)\s/,
  ];

  return emotionalPatterns.some(pattern => pattern.test(normalized));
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

function normalizeHabits(habits) {
  const normalizedMap = new Map();

  for (const habit of habits) {
    const normalizedName = normalizeHabit(habit.habit);
    const trimmedName = normalizedName.trim();

    if (isExcludedHabit(trimmedName)) {
      log('info', 'Excluding habit (emotional/state)', { original: habit.habit, normalized: trimmedName });
      continue;
    }

    if (normalizedMap.has(trimmedName)) {
      const existing = normalizedMap.get(trimmedName);
      if (habit.confidence > existing.confidence) {
        normalizedMap.set(trimmedName, { ...habit, habit: trimmedName });
        log('info', 'Replacing habit with higher confidence', {
          name: trimmedName,
          oldConf: existing.confidence,
          newConf: habit.confidence
        });
      }
    } else {
      normalizedMap.set(trimmedName, { ...habit, habit: trimmedName });
    }
  }

  const result = Array.from(normalizedMap.values());
  log('info', 'Habits normalized', { inputCount: habits.length, outputCount: result.length });
  return result;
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

    habits = normalizeHabits(validRawHabits);
    log('info', 'Habits extracted and normalized', { rawCount: rawHabits.length, normalizedCount: habits.length });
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
  validateHabitResponse,
  normalizeHabits,
  normalizeHabit,
};
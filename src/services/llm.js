const LM_STUDIO_URL = process.env.LM_STUDIO_URL || 'http://localhost:1234';

const DEFAULT_MODEL = 'liquid/lfm2.5-1.2b';

const GENERATION_PARAMS = {
  temperature: 0.1,
  repetition_penalty: 1.05,
  top_k: 50,
  top_p: 0.1,
  max_tokens: 2048,
};

async function chat(messages, options = {}) {
  const params = {
    model: options.model || DEFAULT_MODEL,
    messages,
    ...GENERATION_PARAMS,
    ...options,
  };

  delete params.model;

  const response = await fetch(`${LM_STUDIO_URL}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: options.model || DEFAULT_MODEL,
      messages,
      ...GENERATION_PARAMS,
      ...options,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`LM Studio API error: ${response.status} - ${error}`);
  }

  const data = await response.json();

  if (!data.choices || !data.choices[0]) {
    throw new Error('Invalid response from LM Studio');
  }

  return data.choices[0].message.content;
}

async function checkHealth() {
  try {
    const response = await fetch(`${LM_STUDIO_URL}/v1/models`);
    if (!response.ok) {
      return { healthy: false, error: `HTTP ${response.status}` };
    }
    const data = await response.json();
    return {
      healthy: true,
      models: data.data?.map(m => m.id) || []
    };
  } catch (err) {
    return { healthy: false, error: err.message };
  }
}

module.exports = {
  chat,
  checkHealth,
  DEFAULT_MODEL,
  GENERATION_PARAMS,
};

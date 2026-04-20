import OpenAI from 'openai'

const llm = new OpenAI({
  apiKey: process.env.LLM_API_KEY || '',
  baseURL: process.env.LLM_BASE_URL || 'https://coding.caolele.top/v1',
})

export const LLM_MODEL = process.env.LLM_MODEL || 'gpt-4o'

export default llm

import Anthropic from '@anthropic-ai/sdk'
import {
  CAPTION_SYSTEM_PROMPT,
  LocalAIReviewService,
  REVIEW_SYSTEM_PROMPT,
  buildReviewPrompt,
  groundingIssues,
} from './ai-review'
import type { AIReviewService, ReviewDraft, ReviewDraftInput } from './types'

/**
 * Model-backed review drafting. Server-only.
 *
 * Importing this from a client component would pull the Anthropic SDK into the
 * browser bundle, so the constructor refuses to run there. API routes and
 * server actions are the only callers.
 */
export class ClaudeReviewService implements AIReviewService {
  constructor(
    private readonly apiKey: string,
    private readonly model = 'claude-sonnet-5',
    private readonly fallback: AIReviewService = new LocalAIReviewService(),
  ) {
    if (typeof window !== 'undefined') {
      throw new Error('ClaudeReviewService is server-only — it must never run in the browser')
    }
  }

  async draftReview(input: ReviewDraftInput): Promise<ReviewDraft> {
    try {
      // A customer is waiting at a table: one attempt, 20 seconds, then their
      // own words (the fallback) rather than a spinner.
      const client = new Anthropic({ apiKey: this.apiKey, timeout: 20_000, maxRetries: 0 })
      const caption = input.format === 'caption'
      const message = await client.messages.create({
        model: this.model,
        // Room for the model's thinking as well as the text; the length the
        // customer chose is set in the prompt, not by cutting the reply off.
        max_tokens: 2000,
        output_config: { effort: 'low' },
        system: caption ? CAPTION_SYSTEM_PROMPT : REVIEW_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: buildReviewPrompt(input) }],
      })
      // a refusal or a truncated reply is not a review
      if (message.stop_reason !== 'end_turn') return this.fallback.draftReview(input)

      const text = message.content
        .map((block) => (block.type === 'text' ? block.text : ''))
        .join('')
        .trim()

      const ungrounded = groundingIssues(input.comment, text)
      // a draft that invents facts is discarded rather than shown to a customer
      if (!text || ungrounded.length) return this.fallback.draftReview(input)

      return { text, offline: false, model: this.model, ungrounded: [] }
    } catch {
      return this.fallback.draftReview(input)
    }
  }
}

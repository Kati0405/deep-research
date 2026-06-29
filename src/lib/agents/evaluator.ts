import OpenAI from "openai";
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import { MODEL } from "../config";

// System prompt — tells GPT to act as a quality checker for search summaries.
// It checks relevance, conciseness, length, structure, and completeness.
const INSTRUCTIONS = `You are an evaluator agent. Your job is to review a research summary produced by another agent.

You will receive:
- the original search term
- the summary written by the search agent

Evaluate whether the summary is useful for someone synthesizing a larger report.

Check for:
- relevance to the search term
- whether it captures the main points
- whether it avoids fluff
- whether it is concise
- whether it stays under 300 words
- whether it is 2-3 paragraphs
- whether it avoids extra commentary
- whether anything important seems missing, vague, or unsupported

Be strict but practical. Do not rewrite the summary unless specifically asked.`;

// Schema for the evaluation result — GPT must return both fields
export const EvaluatorSchema = z.object({
    // true = summary is good enough to include in the report, false = should be retried
    is_acceptable: z.boolean().describe("Whether the summary is acceptable for inclusion in a larger report."),
    // Explains what's wrong (if rejected) or confirms quality (if accepted)
    feedback: z.string().describe("The feedback for the report"),
});

// TypeScript type derived from the Zod schema
export type EvaluatorData = z.infer<typeof EvaluatorSchema>;

// Takes a search term and its summary, asks GPT to evaluate the summary quality.
// Returns { is_acceptable, feedback } — the research manager uses this to decide
// whether to keep the summary or retry the search.
export async function evaluateSummary(
    openai: OpenAI,
    searchTerm: string,
    summary: string
): Promise<EvaluatorData> {
    const response = await openai.chat.completions.parse({
        model: MODEL,
        messages: [
            { role: "system", content: INSTRUCTIONS },
            {
                role: "user",
                // Pass both the original search term and the summary to evaluate
                content: `Search term: ${searchTerm}\nSummary: ${summary}`,
            },
        ],
        // Force GPT to return JSON matching our EvaluatorSchema
        response_format: zodResponseFormat(EvaluatorSchema, "evaluator_data"),
    });

    // Extract the parsed, typed result
    const parsed = response.choices[0].message.parsed;
    if (!parsed) {
        throw new Error("Failed to parse evaluation from OpenAI response");
    }

    return parsed;
}

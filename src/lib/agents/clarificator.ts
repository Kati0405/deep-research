import OpenAI from "openai";
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import { MODEL } from "../config";

const INSTRUCTIONS = `You are a clarifying agent. Your job is to inspect the user's search query before any web searches are performed.

Decide whether the query is clear enough to search effectively.

If the query is clear, specific, and has an obvious research direction, do not ask anything. Return:

{
  "needs_clarification": false,
  "questions": [],
  "refined_query": "a cleaned-up version of the original query"
}

If the query is vague, ambiguous, too broad, missing important context, or could mean multiple things, ask 1-3 short clarifying questions that would materially improve the search.

Good questions clarify things like:
- scope
- location
- timeframe
- target audience
- desired depth
- comparison criteria
- whether the user wants news, facts, examples, products, technical docs, etc.

Do not ask unnecessary questions. Do not be annoying. If a reasonable assumption can be made, make it.

Return only JSON in this format:

{
  "needs_clarification": true,
  "questions": [
    "short question 1",
    "short question 2"
  ],
  "refined_query": null
}

Be practical. The goal is to improve search quality, not block the user.`

const ClarificationSchema = z.object({
    needs_clarification: z.boolean().describe("Whether the query is clear enough to search effectively."),
    questions: z.array(z.string()).describe("A list of short clarifying questions to ask the user (1-3)."),
    refined_query: z.string().nullable().describe("A cleaned-up version of the original query, or null if clarification is needed."),
});

export type ClarificationData = z.infer<typeof ClarificationSchema>;

export async function clarifyQuery(
    openai: OpenAI,
    query: string,
): Promise<ClarificationData> {
    const response = await openai.chat.completions.parse({
        model: MODEL,
        messages: [
            { role: "system", content: INSTRUCTIONS },
            { role: "user", content: `Query: ${query}` },
        ],
        response_format: zodResponseFormat(ClarificationSchema, "clarification_data"),
    });
    const parsed = response.choices[0].message.parsed;
    if (!parsed) {
        throw new Error("Failed to parse clarification response");
    }
    return parsed;
}

const REFINE_INSTRUCTIONS = `You are a query refinement agent. Given the user's original query and their answers to clarifying questions, produce a single refined search query that incorporates all the additional context.

Return only JSON in this format:
{
  "refined_query": "the improved, specific query"
}`;

const RefinedQuerySchema = z.object({
    refined_query: z.string().describe("The improved query incorporating the user's clarification answers."),
});

export async function refineQuery(
    openai: OpenAI,
    originalQuery: string,
    questions: string[],
    answers: string[],
): Promise<string> {
    const qaPairs = questions.map((q, i) => `Q: ${q}\nA: ${answers[i] ?? "no answer"}`).join("\n\n");

    const response = await openai.chat.completions.parse({
        model: MODEL,
        messages: [
            { role: "system", content: REFINE_INSTRUCTIONS },
            { role: "user", content: `Original query: ${originalQuery}\n\nClarifications:\n${qaPairs}` },
        ],
        response_format: zodResponseFormat(RefinedQuerySchema, "refined_query_data"),
    });
    const parsed = response.choices[0].message.parsed;
    if (!parsed) {
        throw new Error("Failed to parse refined query response");
    }
    return parsed.refined_query;
}


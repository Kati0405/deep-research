import OpenAI from "openai";
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import { MODEL } from "../config";

// How many search queries the planner should generate
const HOW_MANY_SEARCHES = 5;

// System prompt that tells GPT to act as a research planner
const INSTRUCTIONS = `You are a helpful research assistant. Given a query, come up with a set of web searches to perform to best answer the query. Output ${HOW_MANY_SEARCHES} terms to query for.`;

// Schema for a single search item — each has a reason (why search this) and query (what to search)
export const WebSearchItemSchema = z.object({
  reason: z.string().describe("Your reasoning for why this search is important to the query."),
  query: z.string().describe("The search term to use for the web search."),
});

// Schema for the full search plan — a list of search items
export const WebSearchPlanSchema = z.object({
  searches: z
    .array(WebSearchItemSchema)
    .describe("A list of web searches to perform to best answer the query."),
});

// TypeScript types derived from the Zod schemas (so we don't define them twice)
export type WebSearchItem = z.infer<typeof WebSearchItemSchema>;
export type WebSearchPlan = z.infer<typeof WebSearchPlanSchema>;

// Asks GPT to create a search plan for the given query.
// Uses "structured output" — GPT is forced to return JSON matching our Zod schema.
// Returns a WebSearchPlan with exactly 5 search items.
export async function planSearches(openai: OpenAI, query: string): Promise<WebSearchPlan> {
  const response = await openai.chat.completions.parse({
    model: MODEL,
    messages: [
      { role: "system", content: INSTRUCTIONS }, // Tell GPT its role
      { role: "user", content: `Query: ${query}` }, // Pass the user's research topic
    ],
    // zodResponseFormat converts our Zod schema into the JSON schema format OpenAI expects
    response_format: zodResponseFormat(WebSearchPlanSchema, "web_search_plan"),
  });

  // .parse() automatically validates the response against our schema
  // .parsed contains the typed result (or null if parsing failed)
  const parsed = response.choices[0].message.parsed;
  if (!parsed) {
    throw new Error("Failed to parse search plan from OpenAI response");
  }

  return parsed;
}

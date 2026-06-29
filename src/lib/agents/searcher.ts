import OpenAI from "openai";
import type { WebSearchItem } from "./planner";
import { MODEL } from "../config";

// System prompt — tells GPT to summarize web search results concisely
const INSTRUCTIONS = `You are a research assistant. Given a search term, you search the web for that term and produce a concise summary of the results. The summary must 2-3 paragraphs and less than 300 words. Capture the main points. Write succintly, no need to have complete sentences or good grammar. This will be consumed by someone synthesizing a report, so its vital you capture the essence and ignore any fluff. Do not include any additional commentary other than the summary itself.`;

// Performs a single web search and returns a summary of the results.
// Uses OpenAI's Responses API (not Chat Completions) because it has
// a built-in "web_search_preview" tool that can search the internet.
// Returns null if the search fails (so one failed search doesn't break the whole pipeline).
export async function searchWeb(
  openai: OpenAI,
  item: WebSearchItem
): Promise<string | null> {
  try {
    // Call the Responses API with web search enabled
    const response = await openai.responses.create({
      model: MODEL,
      instructions: INSTRUCTIONS,
      input: `Search term: ${item.query}\nReason for searching: ${item.reason}`,
      tools: [{ type: "web_search_preview" }], // Built-in OpenAI web search tool
    });

    // The Responses API returns an array of output blocks.
    // We need to find the "message" block that contains GPT's text response.
    const outputMessage = response.output.find((block) => block.type === "message");
    if (outputMessage && outputMessage.type === "message") {
      // Inside the message, find the text content part
      const textPart = outputMessage.content.find((part) => part.type === "output_text");
      if (textPart && textPart.type === "output_text") {
        return textPart.text;
      }
    }

    return null;
  } catch {
    // Silently return null — the research manager will skip failed searches
    return null;
  }
}

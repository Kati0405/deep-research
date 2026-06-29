import OpenAI from "openai";
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import { MODEL } from "../config";

// System prompt — tells GPT to write a detailed research report
const INSTRUCTIONS = `You are a senior researcher tasked with writing a cohesive report for a research query. You will be provided with the original query, and some initial research done by a research assistant.
You should first come up with an outline for the report that describes the structure and flow of the report. Then, generate the report and return that as your final output.
The final output should be in markdown format, and it should be lengthy and detailed. Aim for 3-5 pages of content, at least 500 words.`;

// Schema for the report output — GPT must return all three fields
export const ReportDataSchema = z.object({
  short_summary: z.string().describe("A short 2-3 sentence summary of the findings."),
  markdown_report: z.string().describe("The final report"),
  follow_up_questions: z.array(z.string()).describe("Suggested topics to research further"),
});

// TypeScript type derived from the Zod schema
export type ReportData = z.infer<typeof ReportDataSchema>;

// Takes the original query + all search summaries and generates a full report.
// Uses structured output to guarantee the response has summary, report, and follow-up questions.
export async function writeReport(
  openai: OpenAI,
  query: string,
  searchResults: string[]
): Promise<ReportData> {
  const response = await openai.chat.completions.parse({
    model: MODEL,
    messages: [
      { role: "system", content: INSTRUCTIONS },
      {
        role: "user",
        // Combine the original query with all search summaries as context
        content: `Original query: ${query}\nSummarized search results: ${JSON.stringify(searchResults)}`,
      },
    ],
    // Force GPT to return JSON matching our ReportData schema
    response_format: zodResponseFormat(ReportDataSchema, "report_data"),
  });

  // Extract the parsed, typed result
  const parsed = response.choices[0].message.parsed;
  if (!parsed) {
    throw new Error("Failed to parse report from OpenAI response");
  }

  return parsed;
}

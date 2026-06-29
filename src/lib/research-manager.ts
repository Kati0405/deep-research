import OpenAI from "openai";
import { planSearches, type WebSearchItem } from "./agents/planner";
import { searchWeb } from "./agents/searcher";
import { evaluateSummary } from "./agents/evaluator";
import { writeReport, type ReportData } from "./agents/writer";
import { sendReportEmail } from "./agents/emailer";
import { clarifyQuery, refineQuery } from "./agents/clarificator";
import { withTrace, withAgentSpan, generateTraceId } from "@openai/agents";
import { PIPELINE_TIMEOUT_MS } from "./config";

const MAX_RETRIES = 2;

export type ResearchEvent =
  | { type: "status"; message: string }
  | { type: "clarification"; questions: string[] }
  | { type: "report"; data: ReportData }
  | { type: "trace"; traceId: string }
  | { type: "error"; message: string };

async function searchAndEvaluate(
  openai: OpenAI,
  item: WebSearchItem
): Promise<string | null> {
  return withAgentSpan(async () => {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      const summary = await searchWeb(openai, item);
      if (!summary) continue;

      const evaluation = await evaluateSummary(openai, item.query, summary);
      if (evaluation.is_acceptable) {
        return summary;
      }
    }
    return null;
  }, { data: { name: `search: ${item.query}` } });
}

export async function* runResearch(
  query: string,
  clarification?: { questions: string[]; answers: string[] },
): AsyncGenerator<ResearchEvent> {
  const openai = new OpenAI();
  const traceId = generateTraceId();

  // Channel for streaming events out of the withTrace callback
  let resolve: ((event: ResearchEvent | null) => void) | null = null;
  const pending: (ResearchEvent | null)[] = [];

  function emit(event: ResearchEvent | null) {
    if (resolve) {
      const r = resolve;
      resolve = null;
      r(event);
    } else {
      pending.push(event);
    }
  }

  function next(): Promise<ResearchEvent | null> {
    if (pending.length > 0) {
      return Promise.resolve(pending.shift()!);
    }
    return new Promise((r) => { resolve = r; });
  }

  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("Research timed out")), PIPELINE_TIMEOUT_MS)
  );

  // Run the pipeline in the background, pushing events through the channel
  const pipeline = Promise.race([timeout, withTrace("Research trace", async () => {
    emit({ type: "trace", traceId });

    // Step 0: Clarify the query if needed
    let effectiveQuery = query;
    if (!clarification) {
      emit({ type: "status", message: "Analyzing query..." });
      const result = await withAgentSpan(
        () => clarifyQuery(openai, query),
        { data: { name: "clarificator" } },
      );
      if (result.needs_clarification) {
        emit({ type: "clarification", questions: result.questions });
        return;
      }
      if (result.refined_query) {
        effectiveQuery = result.refined_query;
      }
    } else {
      emit({ type: "status", message: "Refining query with your answers..." });
      effectiveQuery = await withAgentSpan(
        () => refineQuery(openai, query, clarification.questions, clarification.answers),
        { data: { name: "query-refiner" } },
      );
    }

    // Step 1: Plan searches
    emit({ type: "status", message: "Planning searches..." });
    const searchPlan = await withAgentSpan(
      () => planSearches(openai, effectiveQuery),
      { data: { name: "planner" } },
    );
    emit({
      type: "status",
      message: `Planned ${searchPlan.searches.length} searches. Searching...`,
    });

    // Step 2: Search + evaluate in parallel
    const searchPromises = searchPlan.searches.map((item) =>
      searchAndEvaluate(openai, item)
    );
    const results = await Promise.all(searchPromises);
    const searchResults = results.filter((r): r is string => r !== null);
    if (searchResults.length === 0) {
      emit({ type: "error", message: "All searches failed. Please try again." });
      return;
    }
    emit({
      type: "status",
      message: `Completed ${searchResults.length} searches (${results.length - searchResults.length} rejected). Writing report...`,
    });

    // Step 3: Write report
    const report = await withAgentSpan(
      () => writeReport(openai, query, searchResults),
      { data: { name: "writer" } },
    );

    // Step 4: Send email (optional — skipped if SendGrid is not configured)
    if (process.env.SENDGRID_API_KEY) {
      emit({ type: "status", message: "Report written. Sending email..." });
      await withAgentSpan(
        () => sendReportEmail(openai, report.markdown_report),
        { data: { name: "emailer" } },
      );
      emit({ type: "status", message: "Email sent. Research complete!" });
    } else {
      emit({ type: "status", message: "Research complete!" });
    }

    emit({ type: "report", data: report });
  }, { traceId })]).then(
    () => emit(null),
    (err) => {
      emit({ type: "error", message: err instanceof Error ? err.message : "Research failed" });
      emit(null);
    },
  );

  // Yield events as they arrive
  while (true) {
    const event = await next();
    if (event === null) break;
    yield event;
  }

  await pipeline;
}

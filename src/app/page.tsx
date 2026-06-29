"use client";

import { useState, useRef, FormEvent } from "react";
import Markdown from "react-markdown";

type ReportData = {
  short_summary: string;
  markdown_report: string;
  follow_up_questions: string[];
};

export default function Home() {
  const [query, setQuery] = useState("");
  const [statusLog, setStatusLog] = useState<string[]>([]);
  const [report, setReport] = useState<ReportData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [clarificationQuestions, setClarificationQuestions] = useState<string[]>([]);
  const [clarificationAnswers, setClarificationAnswers] = useState<string[]>([]);
  const [traceId, setTraceId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function addStatus(message: string) {
    setStatusLog((prev) => [...prev, message]);
  }

  async function streamResearch(body: Record<string, unknown>) {
    const controller = new AbortController();
    abortRef.current = controller;

    const response = await fetch("/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error("Failed to start research");
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("No response stream");

    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const dataLine = line.replace(/^data: /, "");
        if (!dataLine) continue;

        const event = JSON.parse(dataLine);

        if (event.type === "trace") {
          setTraceId(event.traceId);
        } else if (event.type === "status") {
          addStatus(event.message);
        } else if (event.type === "clarification") {
          setClarificationQuestions(event.questions);
          setClarificationAnswers(new Array(event.questions.length).fill(""));
        } else if (event.type === "report") {
          setReport(event.data);
        } else if (event.type === "error") {
          addStatus(`Error: ${event.message}`);
        }
      }
    }
  }

  function handleCancel() {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsLoading(false);
    addStatus("Research cancelled.");
  }

  async function startResearch(body: Record<string, unknown>) {
    setIsLoading(true);
    setStatusLog([]);
    setReport(null);
    setClarificationQuestions([]);
    setTraceId(null);

    try {
      await streamResearch(body);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      addStatus(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setIsLoading(false);
      abortRef.current = null;
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!query.trim() || isLoading) return;
    await startResearch({ query });
  }

  async function handleClarificationSubmit(e: FormEvent) {
    e.preventDefault();
    setClarificationQuestions([]);
    await startResearch({
      query,
      clarification: {
        questions: clarificationQuestions,
        answers: clarificationAnswers,
      },
    });
  }

  function handleFollowUp(question: string) {
    setQuery(question);
    startResearch({ query: question });
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-12">
      <h1 className="mb-8 text-3xl font-bold">Deep Research</h1>

      <form onSubmit={handleSubmit} className="mb-8">
        <label htmlFor="query" className="mb-2 block text-sm font-medium">
          What topic would you like to research?
        </label>
        <div className="flex gap-3">
          <input
            id="query"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Latest advances in quantum computing"
            className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 dark:border-gray-600 dark:bg-gray-800"
            disabled={isLoading}
          />
          {isLoading ? (
            <button
              type="button"
              onClick={handleCancel}
              className="rounded-lg bg-red-500 px-6 py-2 text-sm font-medium text-white hover:bg-red-600"
            >
              Cancel
            </button>
          ) : (
            <button
              type="submit"
              disabled={!query.trim()}
              className="rounded-lg bg-sky-500 px-6 py-2 text-sm font-medium text-white hover:bg-sky-600 disabled:opacity-50"
            >
              Run
            </button>
          )}
        </div>
      </form>

      {statusLog.length > 0 && (
        <div className="mb-6 rounded-lg bg-sky-50 px-4 py-3 text-sm text-sky-800 dark:bg-sky-900/20 dark:text-sky-200">
          {statusLog.map((msg, i) => (
            <div key={i} className={i > 0 ? "mt-1" : ""}>
              {msg}
            </div>
          ))}
        </div>
      )}

      {traceId && (
        <div className="mb-6 text-xs text-gray-500 dark:text-gray-400">
          <a
            href={`https://platform.openai.com/traces/trace?trace_id=${traceId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:text-gray-700 dark:hover:text-gray-300"
          >
            View trace on OpenAI
          </a>
        </div>
      )}

      {clarificationQuestions.length > 0 && (
        <form onSubmit={handleClarificationSubmit} className="mb-8 rounded-lg border border-amber-300 bg-amber-50 px-5 py-4 dark:border-amber-600 dark:bg-amber-900/20">
          <p className="mb-3 text-sm font-medium text-amber-800 dark:text-amber-200">
            A few questions to improve your results:
          </p>
          {clarificationQuestions.map((question, i) => (
            <div key={i} className="mb-3">
              <label className="mb-1 block text-sm text-gray-700 dark:text-gray-300">
                {question}
              </label>
              <input
                type="text"
                value={clarificationAnswers[i] ?? ""}
                onChange={(e) => {
                  const next = [...clarificationAnswers];
                  next[i] = e.target.value;
                  setClarificationAnswers(next);
                }}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 dark:border-gray-600 dark:bg-gray-800"
              />
            </div>
          ))}
          <div className="flex gap-3">
            <button
              type="submit"
              disabled={isLoading}
              className="rounded-lg bg-sky-500 px-5 py-2 text-sm font-medium text-white hover:bg-sky-600 disabled:opacity-50"
            >
              Continue
            </button>
            <button
              type="button"
              disabled={isLoading}
              onClick={() => {
                setClarificationQuestions([]);
                startResearch({
                  query,
                  clarification: { questions: [], answers: [] },
                });
              }}
              className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Skip
            </button>
          </div>
        </form>
      )}

      {report && (
        <div>
          <div className="mb-6 rounded-lg bg-gray-50 px-4 py-3 dark:bg-gray-800">
            <h2 className="mb-1 text-sm font-semibold">Summary</h2>
            <p className="text-sm text-gray-600 dark:text-gray-300">{report.short_summary}</p>
          </div>

          <article className="prose prose-sm max-w-none dark:prose-invert">
            <Markdown>{report.markdown_report}</Markdown>
          </article>

          {report.follow_up_questions.length > 0 && (
            <div className="mt-8 rounded-lg border border-gray-200 px-4 py-3 dark:border-gray-700">
              <h3 className="mb-2 text-sm font-semibold">Follow-up questions</h3>
              <ul className="list-disc pl-5 text-sm text-gray-600 dark:text-gray-300">
                {report.follow_up_questions.map((q, i) => (
                  <li key={i}>
                    <button
                      type="button"
                      onClick={() => handleFollowUp(q)}
                      className="text-left text-sky-600 underline hover:text-sky-800 dark:text-sky-400 dark:hover:text-sky-200"
                    >
                      {q}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </main>
  );
}

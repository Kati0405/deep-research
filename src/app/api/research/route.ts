import { runResearch } from "@/lib/research-manager";
import { z } from "zod";

const RequestSchema = z.object({
  query: z.string().min(1),
  clarification: z
    .object({
      questions: z.array(z.string()),
      answers: z.array(z.string()),
    })
    .optional(),
});

export async function POST(request: Request) {
  const parsed = RequestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const { query, clarification } = parsed.data;

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of runResearch(query, clarification)) {
          // Format each event as SSE: "data: {json}\n\n"
          const data = JSON.stringify(event);
          controller.enqueue(encoder.encode(`data: ${data}\n\n`));
        }
      } catch (error) {
        // If anything fails, send an error event to the client
        const message = error instanceof Error ? error.message : "Research failed";
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ type: "error", message })}\n\n`)
        );
      } finally {
        // Close the stream when done (tells the browser the SSE connection is finished)
        controller.close();
      }
    },
  });

  // Return the stream with SSE headers
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",  // Tells the browser this is SSE
      "Cache-Control": "no-cache",           // Don't cache streaming responses
      Connection: "keep-alive",              // Keep the connection open for streaming
    },
  });
}

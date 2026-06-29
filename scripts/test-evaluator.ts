import { config } from "dotenv";
import OpenAI from "openai";
import { evaluateSummary } from "../src/lib/agents/evaluator";

// Load environment variables from .env.local (Next.js does this automatically, but tsx doesn't)
config({ path: ".env.local" });

// A good summary — concise, relevant, 2 paragraphs, under 300 words
const goodSummary = `Quantum computing uses qubits that can exist in superposition, enabling parallel computation impossible with classical bits. Major players include IBM, Google, and IonQ. Google's Willow chip demonstrated error correction below threshold in 2024. IBM targets 100k+ qubits by 2033.

Current limitations include decoherence, error rates, and extreme cooling requirements. Most quantum computers operate near absolute zero. Practical applications remain limited to specific optimization, cryptography, and simulation problems. Experts estimate 5-10 years before broad commercial viability.`;

// A bad summary — too vague, has fluff, includes commentary
const badSummary = `Quantum computing is a really fascinating and exciting field that everyone is talking about these days! It's going to change everything we know about technology and the world.

I think this is one of the most important topics of our time. There are lots of companies working on it and they're all doing great things. The future looks very bright and promising for quantum computing and I can't wait to see what happens next. It's truly revolutionary and groundbreaking stuff that will transform society.

In my opinion, anyone interested in technology should definitely learn more about quantum computing because it's the future.`;

async function main() {
  const openai = new OpenAI();

  console.log("=== Testing with GOOD summary ===\n");
  const good = await evaluateSummary(openai, "quantum computing advances 2024", goodSummary);
  console.log("Acceptable:", good.is_acceptable);
  console.log("Feedback:", good.feedback);

  console.log("\n=== Testing with BAD summary ===\n");
  const bad = await evaluateSummary(openai, "quantum computing advances 2024", badSummary);
  console.log("Acceptable:", bad.is_acceptable);
  console.log("Feedback:", bad.feedback);
}

main().catch(console.error);

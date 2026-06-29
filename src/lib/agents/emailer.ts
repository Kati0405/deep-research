import OpenAI from "openai";
import sgMail from "@sendgrid/mail";
import { MODEL } from "../config";

// System prompt — tells GPT to convert a markdown report into HTML email format
const INSTRUCTIONS = `You are able to send a nicely formatted HTML email based on a detailed report.
You will be provided with a detailed report. Convert the report into clean, well presented HTML with an appropriate subject line. Return the subject and html_body as JSON.`;

// JSON schema that forces GPT to return exactly { subject, html_body }.
// This uses OpenAI's native JSON schema format (not Zod) as a simpler alternative.
const EmailResponseSchema = {
  type: "json_schema" as const,
  json_schema: {
    name: "email_content",
    strict: true, // GPT must follow this schema exactly — no extra fields allowed
    schema: {
      type: "object",
      properties: {
        subject: { type: "string" },   // Email subject line
        html_body: { type: "string" },  // Full HTML content of the email
      },
      required: ["subject", "html_body"],
      additionalProperties: false,
    },
  },
};

// Takes a markdown report, asks GPT to convert it to HTML, then sends it as an email.
// Two steps: (1) GPT converts markdown → HTML + subject, (2) SendGrid delivers the email.
export async function sendReportEmail(
  openai: OpenAI,
  markdownReport: string
): Promise<void> {
  // Check that SendGrid API key is configured
  const apiKey = process.env.SENDGRID_API_KEY;
  if (!apiKey) {
    return;
  }

  // Step 1: Ask GPT to convert the markdown report into HTML email content
  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [
      { role: "system", content: INSTRUCTIONS },
      { role: "user", content: markdownReport }, // Pass the raw markdown report
    ],
    response_format: EmailResponseSchema, // Force JSON output with subject + html_body
  });

  // Parse the JSON string that GPT returned
  const content = response.choices[0].message.content;
  if (!content) {
    throw new Error("Failed to get email content from OpenAI");
  }

  const { subject, html_body } = JSON.parse(content);

  // Step 2: Send the email via SendGrid
  sgMail.setApiKey(apiKey);
  await sgMail.send({
    to: process.env.EMAIL_TO || "ed.donner@gmail.com",       // Recipient (from env or default)
    from: process.env.EMAIL_FROM || "ed@edwarddonner.com",    // Sender (must be verified in SendGrid)
    subject,
    html: html_body,
  });
}

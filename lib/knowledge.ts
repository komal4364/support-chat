// Everything the assistant is allowed to state as fact. It hands off anything not covered here.
// REPLACE these sample policies with your real ones, here or in the SUPPORT_FACTS variable
// (one fact per line).
const SAMPLE_FACTS = `
Support hours for human teammates: Monday to Friday, 9am to 6pm.
Orders can be cancelled free of charge within 24 hours of purchase.
Refunds go back to the original payment method in 5 to 10 business days.
Passwords can be reset from the "Forgot password" link on the sign-in page.
`;

// One "- fact" per line, whether or not the dash was typed.
export const KNOWLEDGE = (process.env.SUPPORT_FACTS || SAMPLE_FACTS)
  .split("\n")
  .map((line) => line.replace(/^\s*-?\s*/, "").trim())
  .filter(Boolean)
  .map((fact) => `- ${fact}`)
  .join("\n");

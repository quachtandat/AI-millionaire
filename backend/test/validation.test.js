const test = require("node:test");
const assert = require("node:assert/strict");
const { validateGeneratedQuestions } = require("../src/utils/ai-question.validation");
const { normalizeProfileInput } = require("../src/utils/user-profile.validation");

const validQuestion = () => ({
  question: "Question?", option_a: "Alpha", option_b: "Beta", option_c: "Gamma", option_d: "Delta",
  correct_answer: "A", explanation: "Because."
});

test("AI output accepts valid questions and rejects malformed types and lengths", () => {
  assert.equal(validateGeneratedQuestions({ questions: [validQuestion()] }, 1).questions.length, 1);
  for (const invalid of [null, 3, "text", { questions: [null] }, { questions: [{ ...validQuestion(), option_a: 1 }] }, { questions: [{ ...validQuestion(), question: " " }] }, { questions: [{ ...validQuestion(), option_b: "x".repeat(256) }] }, { questions: [{ ...validQuestion(), correct_answer: "E" }] }]) {
    assert.throws(() => validateGeneratedQuestions(invalid?.questions ? invalid : { questions: [invalid] }, 1));
  }
  assert.throws(() => validateGeneratedQuestions({ questions: [] }, 1), /count does not match/);
});

test("profile values are normalized and invalid types, lengths, and formats are rejected", () => {
  assert.deepEqual(normalizeProfileInput("  Nguyen Van A ", " USER@Example.COM ", " https://example.com/a.png "), {
    username: "Nguyen Van A", email: "user@example.com", avatar_url: "https://example.com/a.png"
  });
  for (const input of [
    [3, "a@example.com"], ["ab", "a@example.com"], ["x".repeat(51), "a@example.com"],
    ["Valid Name", "bad-email"], ["Valid Name", "x".repeat(90) + "@example.com"], ["Valid Name", "a@example.com", {}],
    ["Valid Name", "a@example.com", "x".repeat(501)]
  ]) assert.throws(() => normalizeProfileInput(...input));
});

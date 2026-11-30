const test = require("node:test");
const assert = require("node:assert/strict");
const { validateGeneratedQuestions } = require("../src/utils/ai-question.validation");
const { normalizeProfileInput, buildProfileUpdate } = require("../src/utils/user-profile.validation");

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

test("partial profile updates preserve omitted avatar and allow explicit avatar changes", () => {
  const usernameOnly = buildProfileUpdate({ username: " Nguyen Van A " }, 7);
  assert.deepEqual(usernameOnly.updates, { username: "Nguyen Van A" });
  assert.doesNotMatch(usernameOnly.sql, /avatar_url/);
  assert.deepEqual(usernameOnly.values, ["Nguyen Van A", 7]);

  const emailOnly = buildProfileUpdate({ email: " USER@Example.COM " }, 7);
  assert.deepEqual(emailOnly.updates, { email: "user@example.com" });
  assert.doesNotMatch(emailOnly.sql, /avatar_url/);
  assert.deepEqual(buildProfileUpdate({ avatar_url: " https://example.com/a.png " }, 7).updates, {
    avatar_url: "https://example.com/a.png"
  });
  assert.deepEqual(buildProfileUpdate({ avatar_url: null }, 7).updates, { avatar_url: null });
  assert.throws(() => buildProfileUpdate({}, 7), /At least one profile field/);
});

test("profile fields reject invalid types, lengths, and formats", () => {
  for (const input of [
    { username: 3 }, { username: "ab" }, { username: "x".repeat(51) },
    { email: "bad-email" }, { email: "x".repeat(90) + "@example.com" }, { avatar_url: {} },
    { avatar_url: "x".repeat(501) }, { role: "admin" }, null
  ]) assert.throws(() => normalizeProfileInput(input));
});

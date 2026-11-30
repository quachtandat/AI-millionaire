const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../src/config/db");
const aiClient = require("../src/ai/ai.service").ai;
const aiQuestionService = require("../src/services/ai-question.service");

const question = (prompt = "What is 2 + 2?") => ({
  question: prompt,
  option_a: "Four",
  option_b: "Five",
  option_c: "Six",
  option_d: "Seven",
  correct_answer: "A",
  explanation: "Two plus two equals four."
});

function makeConnection() {
  const state = { commits: 0, rollbacks: 0, releases: 0, inserts: 0 };
  return {
    state,
    connection: {
      async beginTransaction() {},
      async commit() { state.commits += 1; },
      async rollback() { state.rollbacks += 1; },
      release() { state.releases += 1; },
      async query(sql) {
        if (sql.includes("SELECT id FROM categories")) return [[{ id: 1 }]];
        if (sql.includes("INSERT INTO questions")) return [{ insertId: ++state.inserts }];
        throw new Error("Unexpected connection query");
      }
    }
  };
}

test("AI generation retries transient 503 responses and validates the returned payload", async () => {
  const originalGenerate = aiClient.models.generateContent;
  const originalTimeout = globalThis.setTimeout;
  let attempts = 0;
  aiClient.models.generateContent = async () => {
    attempts += 1;
    if (attempts === 1) throw Object.assign(new Error("busy"), { status: 503 });
    return { text: JSON.stringify({ questions: [question()] }) };
  };
  globalThis.setTimeout = (callback) => { callback(); return 0; };
  try {
    const result = await aiQuestionService.generateQuestions({
      topic: "math", difficulty: "easy", prize_level: 1, count: 1, language: "en"
    });
    assert.equal(attempts, 2);
    assert.equal(result.questions[0].correct_answer, "A");
  } finally {
    aiClient.models.generateContent = originalGenerate;
    globalThis.setTimeout = originalTimeout;
  }
});

test("AI question batch commits after all rows are saved", async () => {
  const originalGetConnection = pool.getConnection;
  const originalQuery = pool.query;
  const { connection, state } = makeConnection();
  pool.getConnection = async () => connection;
  pool.query = async () => [[]];
  try {
    const saved = await aiQuestionService.saveAIQuestions([question()], 7, 1, "easy", 1);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].status, "draft");
    assert.equal(state.inserts, 1);
    assert.equal(state.commits, 1);
    assert.equal(state.rollbacks, 0);
    assert.equal(state.releases, 1);
  } finally {
    pool.getConnection = originalGetConnection;
    pool.query = originalQuery;
  }
});

test("AI question batch rolls back when it contains a duplicate prompt", async () => {
  const originalGetConnection = pool.getConnection;
  const originalQuery = pool.query;
  const { connection, state } = makeConnection();
  pool.getConnection = async () => connection;
  pool.query = async () => [[]];
  try {
    await assert.rejects(
      aiQuestionService.saveAIQuestions([question(), question("  WHAT IS 2 + 2?  ")], 7, 1, "easy", 1),
      /duplicate questions in the same batch/
    );
    assert.equal(state.inserts, 1);
    assert.equal(state.commits, 0);
    assert.equal(state.rollbacks, 1);
    assert.equal(state.releases, 1);
  } finally {
    pool.getConnection = originalGetConnection;
    pool.query = originalQuery;
  }
});

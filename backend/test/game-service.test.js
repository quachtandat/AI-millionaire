const test = require("node:test");
const assert = require("node:assert/strict");
const pool = require("../src/config/db");
const gameService = require("../src/services/game.service");

function makeConnection({ availableLevels = 15, answer = "A", responseTime = 5, failOnAnswerInsert = false } = {}) {
  const state = { queries: [], commits: 0, rollbacks: 0, releases: 0 };
  const connection = {
    async beginTransaction() {},
    async commit() { state.commits += 1; },
    async rollback() { state.rollbacks += 1; },
    release() { state.releases += 1; },
    async query(sql, values = []) {
      state.queries.push({ sql, values });
      if (sql.includes("SELECT prize_level, COUNT(*)")) {
        return [[...Array(availableLevels)].map((_, index) => ({ prize_level: index + 1, question_count: 2 }))];
      }
      if (sql.includes("INSERT INTO games")) return [{ insertId: 42 }];
      if (sql.includes("SELECT id") && sql.includes("FROM questions")) return [[{ id: 100 + Number(values[0]) }]];
      if (sql.includes("INSERT INTO game_questions")) return [{ affectedRows: 1 }];
      if (sql.includes("FROM games") && sql.includes("FOR UPDATE")) {
        return [[{ id: 42, user_id: 7, current_level: 1, current_prize: 0, status: "playing", game_mode: "millionaire", total_questions: 15 }]];
      }
      if (sql.includes("TIMESTAMPDIFF(MICROSECOND")) {
        return [[{ id: 101, correct_answer: "A", explanation: "Explanation", response_time_seconds: responseTime, category_id: 1 }]];
      }
      if (sql.includes("INSERT INTO game_answers")) {
        if (failOnAnswerInsert) throw new Error("simulated insert failure");
        return [{ insertId: 9 }];
      }
      if (sql.includes("q.id AS question_id")) return [[{ question_id: 102, question: "Next?" }]];
      return [{ affectedRows: 1 }];
    }
  };
  return { connection, state };
}

test("startGame rolls back before inserting when an approved level is missing", async () => {
  const original = pool.getConnection;
  const { connection, state } = makeConnection({ availableLevels: 14 });
  pool.getConnection = async () => connection;
  try {
    await assert.rejects(gameService.startGame(7), /Thiếu câu hỏi đã duyệt ở level: 15/);
    assert.equal(state.commits, 0);
    assert.equal(state.rollbacks, 1);
    assert.equal(state.releases, 1);
    assert.equal(state.queries.some(({ sql }) => sql.includes("INSERT INTO games")), false);
  } finally {
    pool.getConnection = original;
  }
});

test("startGame assigns 15 level questions in one committed transaction", async () => {
  const original = pool.getConnection;
  const { connection, state } = makeConnection();
  pool.getConnection = async () => connection;
  try {
    const result = await gameService.startGame(7);
    assert.deepEqual(result, { gameId: 42, currentLevel: 1, currentPrize: 0, status: "playing" });
    assert.equal(state.queries.filter(({ sql }) => sql.includes("INSERT INTO game_questions")).length, 15);
    assert.equal(state.commits, 1);
    assert.equal(state.rollbacks, 0);
    assert.equal(state.releases, 1);
  } finally {
    pool.getConnection = original;
  }
});

test("answerCurrentQuestion records a wrong answer and ends the game", async () => {
  const original = pool.getConnection;
  const { connection, state } = makeConnection();
  pool.getConnection = async () => connection;
  try {
    const result = await gameService.answerCurrentQuestion(42, 7, "B", 1);
    assert.equal(result.gameOver, true);
    assert.equal(result.gameStatus, "lost");
    assert.equal(state.queries.filter(({ sql }) => sql.includes("INSERT INTO game_answers")).length, 1);
    assert.equal(state.commits, 1);
    assert.equal(state.rollbacks, 0);
    assert.equal(state.releases, 1);
  } finally {
    pool.getConnection = original;
  }
});

test("answerCurrentQuestion advances to the next level after a correct answer", async () => {
  const original = pool.getConnection;
  const { connection, state } = makeConnection();
  pool.getConnection = async () => connection;
  try {
    const result = await gameService.answerCurrentQuestion(42, 7, "A", 1);
    assert.equal(result.gameOver, false);
    assert.equal(result.isCorrect, true);
    assert.equal(result.currentLevel, 2);
    assert.equal(result.question.question_id, 102);
    assert.equal(state.commits, 1);
    assert.equal(state.rollbacks, 0);
    assert.equal(state.releases, 1);
  } finally {
    pool.getConnection = original;
  }
});

test("answerCurrentQuestion commits timeout without recording an answer", async () => {
  const original = pool.getConnection;
  const { connection, state } = makeConnection({ responseTime: 60 });
  pool.getConnection = async () => connection;
  try {
    const result = await gameService.answerCurrentQuestion(42, 7, "A", 1);
    assert.equal(result.timedOut, true);
    assert.equal(result.gameStatus, "lost");
    assert.equal(state.queries.some(({ sql }) => sql.includes("INSERT INTO game_answers")), false);
    assert.equal(state.commits, 1);
    assert.equal(state.releases, 1);
  } finally {
    pool.getConnection = original;
  }
});

test("answerCurrentQuestion rolls back when answer persistence fails", async () => {
  const original = pool.getConnection;
  const { connection, state } = makeConnection({ failOnAnswerInsert: true });
  pool.getConnection = async () => connection;
  try {
    await assert.rejects(gameService.answerCurrentQuestion(42, 7, "A", 1), /simulated insert failure/);
    assert.equal(state.commits, 0);
    assert.equal(state.rollbacks, 1);
    assert.equal(state.releases, 1);
  } finally {
    pool.getConnection = original;
  }
});

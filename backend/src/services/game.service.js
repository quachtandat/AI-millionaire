const pool = require("../config/db");
const practiceService = require("./practice.service");

const {
    PRIZE_LEVELS,
    DIFFICULTY_BY_LEVEL
} = require("../config/game.config");


async function getRandomQuestionForLevel(connection, level, excludedQuestionIds = []) {
    const difficulty = DIFFICULTY_BY_LEVEL[level];
    const exclusions = excludedQuestionIds.length
        ? `AND id NOT IN (${excludedQuestionIds.map(() => "?").join(",")})`
        : "";

    const [rows] = await connection.query(
        `
        SELECT id
        FROM questions
        WHERE prize_level = ?
          AND difficulty = ?
          AND status = 'approved'
          ${exclusions}
        ORDER BY RAND()
        LIMIT 1
        `,
        [level, difficulty, ...excludedQuestionIds]
    );

    if (rows.length === 0) {
        throw new Error(
            `Không tìm thấy câu hỏi cho level ${level} (${difficulty})`
        );
    }

    return rows[0].id;
}


async function startGame(userId) {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        const [availableRows] = await connection.query(`
            SELECT prize_level, COUNT(*) AS question_count
            FROM questions
            WHERE status = 'approved'
              AND (prize_level <= 4 AND difficulty = 'easy'
                OR prize_level BETWEEN 5 AND 9 AND difficulty = 'medium'
                OR prize_level BETWEEN 10 AND 15 AND difficulty = 'hard')
            GROUP BY prize_level
        `);
        const countsByLevel = new Map(availableRows.map((row) => [Number(row.prize_level), Number(row.question_count)]));
        const missingLevels = Array.from({ length: 15 }, (_, index) => index + 1).filter((level) => !countsByLevel.get(level));
        if (missingLevels.length) throw new Error(`Thiếu câu hỏi đã duyệt ở level: ${missingLevels.join(", ")}`);

        // 1. Tạo game mới
        const [gameResult] = await connection.query(
            `
            INSERT INTO games
            (
                user_id,
                current_level,
                current_prize,
                status
            )
            VALUES (?, 1, 0, 'playing')
            `,
            [userId]
        );

        const gameId = gameResult.insertId;

        // 2. Chọn 15 câu hỏi
        const selectedQuestionIds = [];
        for (let level = 1; level <= 15; level++) {
            const questionId = await getRandomQuestionForLevel(
                connection,
                level,
                selectedQuestionIds
            );
            selectedQuestionIds.push(questionId);

            const prize = PRIZE_LEVELS[level];

            await connection.query(
                `
                INSERT INTO game_questions
                (
                    game_id,
                    question_id,
                    level,
                    order_number
                )
                VALUES (?, ?, ?, ?)
                `,
                [
                    gameId,
                    questionId,
                    level,
                    level
                ]
            );
        }

        // 3. Commit transaction
        await connection.commit();

        return {
            gameId,
            currentLevel: 1,
            currentPrize: 0,
            status: "playing"
        };

    } catch (error) {

        // Có lỗi thì rollback toàn bộ
        await connection.rollback();

        throw error;

    } finally {

        // Luôn trả connection về pool
        connection.release();
    }
}


async function getGameById(gameId, userId) {
    const [rows] = await pool.query(
        `
        SELECT
            id,
            user_id,
            current_level,
            current_prize,
            status,
            game_mode,
            total_questions,
            started_at,
            finished_at
        FROM games
        WHERE id = ?
          AND user_id = ?
        LIMIT 1
        `,
        [gameId, userId]
    );

    if (rows.length === 0) {
        throw new Error("Game không tồn tại");
    }

    return rows[0];
}


async function getCurrentQuestion(gameId, userId) {
    const [rows] = await pool.query(
        `
        SELECT
            g.id AS game_id,
            g.current_level,
            g.current_prize,
            g.status,

            gq.question_id,
            gq.level,

            q.question,
            q.option_a,
            q.option_b,
            q.option_c,
            q.option_d,

            q.category_id,
            c.name AS category_name,
            q.difficulty,
            q.prize_level
            , UNIX_TIMESTAMP(gq.question_started_at) * 1000 AS question_started_at_ms

        FROM games g

        INNER JOIN game_questions gq
            ON g.id = gq.game_id
            AND g.current_level = gq.level

        INNER JOIN questions q
            ON gq.question_id = q.id

        LEFT JOIN categories c
            ON q.category_id = c.id

        WHERE g.id = ?
          AND g.user_id = ?
        LIMIT 1
        `,
        [gameId, userId]
    );

    if (rows.length === 0) {
        throw new Error("Không tìm thấy câu hỏi hiện tại");
    }

    return rows[0];
}

async function advancePracticeGame(connection, game, question, gameId, userId, isCorrect) {
    const currentLevel = Number(game.current_level);
    if (currentLevel >= Number(game.total_questions)) {
        await connection.query("UPDATE games SET status = 'won', finished_at = NOW() WHERE id = ?", [gameId]);
        await connection.commit();
        return { gameOver: true, isCorrect, gameStatus: "won", currentLevel,
            totalQuestions: Number(game.total_questions), correctAnswer: question.correct_answer,
            explanation: question.explanation, message: "Bạn đã hoàn thành lượt luyện tập!" };
    }
    const nextLevel = currentLevel + 1;
    const accuracy = await practiceService.recentAccuracy(connection, userId);
    const difficulty = practiceService.chooseDifficulty(accuracy);
    const selection = await practiceService.chooseQuestion(connection, difficulty, question.category_id, gameId);
    const nextQuestionId = selection.id;
    await connection.query("UPDATE games SET current_level = ? WHERE id = ?", [nextLevel, gameId]);
    await connection.query(`INSERT INTO game_questions (game_id, question_id, level, order_number, question_started_at)
      VALUES (?, ?, ?, ?, NOW(3))`, [gameId, nextQuestionId, nextLevel, nextLevel]);
    const [nextRows] = await connection.query(`SELECT q.id AS question_id, q.question, q.option_a, q.option_b,
      q.option_c, q.option_d, q.category_id, c.name AS category_name, q.difficulty, q.prize_level,
      UNIX_TIMESTAMP(gq.question_started_at) * 1000 AS question_started_at_ms
      FROM questions q JOIN game_questions gq ON gq.question_id = q.id AND gq.game_id = ? AND gq.level = ?
      LEFT JOIN categories c ON c.id = q.category_id WHERE q.id = ?`, [gameId, nextLevel, nextQuestionId]);
    await connection.commit();
    return { gameOver: false, isCorrect, gameStatus: "playing", currentLevel: nextLevel,
        totalQuestions: Number(game.total_questions), adaptiveDifficulty: selection.difficulty,
        correctAnswer: question.correct_answer, explanation: question.explanation, question: nextRows[0] };
}

// Trả lời câu hỏi hiện tại
async function answerCurrentQuestion(gameId, userId, selectedAnswer, expectedLevel) {
    const connection = await pool.getConnection();

    try {
        await connection.beginTransaction();

        // 1. Kiểm tra đáp án hợp lệ
        const validAnswers = ["A", "B", "C", "D"];

        if (!validAnswers.includes(selectedAnswer)) {
            throw new Error(
                "Đáp án không hợp lệ. Chỉ được chọn A, B, C hoặc D."
            );
        }

        // 2. Lấy game hiện tại
        const [games] = await connection.query(
            `
            SELECT
                id,
                user_id,
                current_level,
                current_prize,
                status,
                game_mode,
                total_questions
            FROM games
            WHERE id = ?
              AND user_id = ?
            LIMIT 1
            FOR UPDATE
            `,
            [gameId, userId]
        );


        if (games.length === 0) {
            throw new Error("Game không tồn tại");
        }


        const game = games[0];

        if (expectedLevel !== undefined && Number(game.current_level) !== Number(expectedLevel)) {
            throw new Error("Câu hỏi đã thay đổi. Vui lòng trả lời câu hiện tại.");
        }

        // 3. Kiểm tra game còn đang chơi không
        if (game.status !== "playing") {
            throw new Error("Game đã kết thúc");
        }

        // 4. Lấy câu hỏi hiện tại
        const [questions] = await connection.query(
            `
            SELECT
                q.id,
                q.question,
                q.option_a,
                q.option_b,
                q.option_c,
                q.option_d,
                q.correct_answer,
                q.explanation,
                q.prize_level,
                q.category_id,
                GREATEST(0, TIMESTAMPDIFF(MICROSECOND, gq.question_started_at, NOW(3)) / 1000000) AS response_time_seconds
            FROM game_questions gq

            INNER JOIN questions q
                ON gq.question_id = q.id

            WHERE gq.game_id = ?
              AND gq.level = ?
            LIMIT 1
            `,
            [
                gameId,
                game.current_level
            ]
        );


        if (questions.length === 0) {
            throw new Error(
                "Không tìm thấy câu hỏi hiện tại"
            );
        }

        const question = questions[0];

        if (Number(question.response_time_seconds) >= 60) {
            await connection.query("UPDATE games SET status = 'lost', finished_at = NOW() WHERE id = ?", [gameId]);
            await connection.commit();
            return { gameOver: true, timedOut: true, isCorrect: false, gameStatus: "lost",
                currentLevel: Number(game.current_level), currentPrize: Number(game.current_prize),
                message: "Hết thời gian trả lời câu hỏi." };
        }

        // 5. Kiểm tra đáp án
        const isCorrect =
            selectedAnswer === question.correct_answer;

        // 6. Lưu câu trả lời
        await connection.query(
            `
            INSERT INTO game_answers
            (
                game_id,
                question_id,
                selected_answer,
                is_correct,
                response_time_seconds
            )
            VALUES (?, ?, ?, ?, ?)
            `,
            [
                gameId,
                question.id,
                selectedAnswer,
                isCorrect,
                Number(question.response_time_seconds)
            ]
        );

        if (game.game_mode === "practice") {
            return await advancePracticeGame(connection, game, question, gameId, userId, isCorrect);
        }

        // 7. Nếu trả lời SAI
        if (!isCorrect) {
            await connection.query(
                `
                UPDATE games
                SET
                    status = 'lost',
                    finished_at = NOW()
                WHERE id = ?
                `,
                [gameId]
            );

            await connection.commit();

            return {
                gameOver: true,
                isCorrect: false,
                gameStatus: "lost",
                currentLevel: game.current_level,
                currentPrize: game.current_prize,
                correctAnswer: question.correct_answer,
                explanation: question.explanation
            };
        }

        // 8. Nếu trả lời ĐÚNG
        const currentLevel = game.current_level;

        // 9. Nếu thắng level 15
        if (currentLevel === 15) {
            const finalPrize = PRIZE_LEVELS[15];

            await connection.query(
                `
                UPDATE games
                SET
                    current_prize = ?,
                    status = 'won',
                    finished_at = NOW()
                WHERE id = ?
                `,
                [
                    finalPrize,
                    gameId
                ]
            );

            await connection.commit();

            return {
                gameOver: true,
                isCorrect: true,
                gameStatus: "won",
                currentLevel: 15,
                currentPrize: finalPrize,
                correctAnswer: question.correct_answer,
                explanation: question.explanation,
                message: "Chúc mừng! Bạn đã thắng 1 tỷ đồng!"
            };
        }

        // 10. Sang level tiếp theo
        const nextLevel = currentLevel + 1;
        const nextPrize = PRIZE_LEVELS[nextLevel];

        await connection.query(
            `
            UPDATE games
            SET
                current_level = ?,
                current_prize = ?
            WHERE id = ?
            `,
            [
                nextLevel,
                nextPrize,
                gameId
            ]
        );

        await connection.query(
            `UPDATE game_questions SET question_started_at = NOW(3) WHERE game_id = ? AND level = ?`,
            [gameId, nextLevel]
        );

        // 11. Lấy câu hỏi tiếp theo
        const [nextQuestions] = await connection.query(
            `
            SELECT
                q.id AS question_id,
                q.question,
                q.option_a,
                q.option_b,
                q.option_c,
                q.option_d,
                q.category_id,
                c.name AS category_name,
                q.difficulty,
                q.prize_level
                , UNIX_TIMESTAMP(gq.question_started_at) * 1000 AS question_started_at_ms

            FROM game_questions gq

            INNER JOIN questions q
                ON gq.question_id = q.id

            LEFT JOIN categories c
                ON q.category_id = c.id

            WHERE gq.game_id = ?
              AND gq.level = ?
            LIMIT 1
            `,
            [
                gameId,
                nextLevel
            ]
        );

        if (nextQuestions.length === 0) {
            throw new Error(
                "Không tìm thấy câu hỏi tiếp theo"
            );
        }

        const nextQuestion = nextQuestions[0];

        // 12. Commit
        await connection.commit();

        // 13. Trả kết quả
        return {
            gameOver: false,
            isCorrect: true,
            gameStatus: "playing",
            currentLevel: nextLevel,
            currentPrize: nextPrize,
            question: nextQuestion,
            correctAnswer: question.correct_answer,
            explanation: question.explanation
        };

    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

// End a game as lost when the current question timer expires.
async function timeoutGame(gameId, userId, expectedLevel) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [games] = await connection.query(
      `SELECT g.id, g.current_level, g.current_prize, g.status,
              GREATEST(0, TIMESTAMPDIFF(MICROSECOND, gq.question_started_at, NOW(3)) / 1000000) AS elapsed_seconds
       FROM games g
       JOIN game_questions gq ON gq.game_id = g.id AND gq.level = g.current_level
       WHERE g.id = ? AND g.user_id = ?
       FOR UPDATE`,
      [gameId, userId]
    );

    if (games.length === 0) throw new Error("Game không tồn tại");
    const game = games[0];

    // An answer may have completed while the timeout request was in flight.
    // Never let a stale timer end the next question.
    if (game.status !== "playing" || Number(game.current_level) !== expectedLevel) {
      await connection.commit();
      return { timedOut: false, gameOver: false, status: game.status, currentLevel: game.current_level, currentPrize: game.current_prize };
    }

    if (Number(game.elapsed_seconds) < 60) {
      await connection.commit();
      return { timedOut: false, gameOver: false, status: game.status, currentLevel: game.current_level,
        currentPrize: game.current_prize, remainingSeconds: Math.ceil(60 - Number(game.elapsed_seconds)) };
    }

    await connection.query(
      `UPDATE games SET status = 'lost', finished_at = NOW() WHERE id = ?`,
      [gameId]
    );
    await connection.commit();

    return {
      gameId: game.id,
      timedOut: true,
      gameOver: true,
      gameStatus: "lost",
      currentLevel: game.current_level,
      currentPrize: game.current_prize
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

// stop game
async function stopGame(gameId, userId) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // 1. Tìm game của user hiện tại
    const [games] = await connection.query(
      `
      SELECT
        id,
        user_id,
        current_level,
        current_prize,
        status
      FROM games
      WHERE id = ?
        AND user_id = ?
      FOR UPDATE
      `,
      [gameId, userId]
    );

    if (games.length === 0) {
      throw new Error("Game không tồn tại");
    }

    const game = games[0];

    // 2. Chỉ game đang chơi mới được dừng
    if (game.status !== "playing") {
      throw new Error(
        `Không thể dừng game vì game hiện đang ở trạng thái: ${game.status}`
      );
    }

    // 3. Cập nhật game thành stopped
    await connection.query(
      `
      UPDATE games
      SET
        status = 'stopped',
        finished_at = NOW()
      WHERE id = ?
      `,
      [gameId]
    );

    await connection.commit();

    // 4. Trả kết quả về
    return {
      gameId: game.id,
      status: "stopped",
      currentLevel: game.current_level,
      currentPrize: game.current_prize
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}


// history game
async function getGameHistory(userId) {
  const [games] = await pool.query(
    `
    SELECT
      id,
      current_level,
      current_prize,
      status,
      started_at,
      finished_at
    FROM games
    WHERE user_id = ?
    ORDER BY started_at DESC
    `,
    [userId]
  );

  return games.map((game) => ({
    gameId: game.id,
    currentLevel: game.current_level,
    currentPrize: game.current_prize,
    status: game.status,
    startedAt: game.started_at,
    finishedAt: game.finished_at
  }));
}


// Game detail
async function getGameDetail(gameId, userId) {
  // 1. Lấy thông tin game
  const [games] = await pool.query(
    `
    SELECT
      id,
      current_level,
      current_prize,
      status,
      started_at,
      finished_at
    FROM games
    WHERE id = ?
      AND user_id = ?
    `,
    [gameId, userId]
  );

  // 2. Kiểm tra game có tồn tại không
  if (games.length === 0) {
    throw new Error("Game không tồn tại");
  }
  const game = games[0];

  // 3. Lấy các câu hỏi đã trả lời
  const [answers] = await pool.query(
    `
    SELECT
      ga.question_id,
      gq.level,
      q.question,
      ga.selected_answer,
      ga.is_correct,
      ga.answered_at
    FROM game_answers ga
    INNER JOIN game_questions gq
      ON ga.game_id = gq.game_id
      AND ga.question_id = gq.question_id
    INNER JOIN questions q
      ON ga.question_id = q.id
    WHERE ga.game_id = ?
    ORDER BY gq.level ASC
    `,
    [gameId]
  );

  return {
    game: {
      gameId: game.id,
      currentLevel: game.current_level,
      currentPrize: game.current_prize,
      status: game.status,
      startedAt: game.started_at,
      finishedAt: game.finished_at
    },

    answers: answers.map((answer) => ({
      level: answer.level,
      questionId: answer.question_id,
      question: answer.question,
      selectedAnswer: answer.selected_answer,
      isCorrect: Boolean(answer.is_correct),
      answeredAt: answer.answered_at
    }))
  };
}

//rank
async function getGameRanking(limit = 20) {
  const [ranking] = await pool.query(
    `
    SELECT
      u.id AS user_id,
      u.username,

      COALESCE(MAX(g.current_prize), 0) AS highest_prize,

      COALESCE(MAX(g.current_level), 0) AS highest_level,

      COUNT(g.id) AS games_played

    FROM users u

    LEFT JOIN games g
      ON u.id = g.user_id

    WHERE u.role = 'user'

    GROUP BY u.id, u.username

    ORDER BY
      highest_prize DESC,
      highest_level DESC,
      games_played DESC

    LIMIT ?
    `,
    [Number(limit)]
  );

  return ranking.map((player, index) => ({
    rank: index + 1,
    username: player.username,
    highestPrize: Number(player.highest_prize),
    highestLevel: Number(player.highest_level),
    gamesPlayed: Number(player.games_played)
  }));
}


// Personal Statistics
async function getGameStatistics(userId) {
  // 1. Thống kê game
  const [gameStats] = await pool.query(
    `
    SELECT
      COUNT(*) AS games_played,

      SUM(
        CASE
          WHEN status = 'won' THEN 1
          ELSE 0
        END
      ) AS games_won,

      SUM(
        CASE
          WHEN status = 'lost' THEN 1
          ELSE 0
        END
      ) AS games_lost,

      SUM(
        CASE
          WHEN status = 'stopped' THEN 1
          ELSE 0
        END
      ) AS games_stopped,

      COALESCE(MAX(current_prize), 0) AS highest_prize,

      COALESCE(MAX(current_level), 0) AS highest_level

    FROM games
    WHERE user_id = ?
    `,
    [userId]
  );

  // 2. Thống kê câu trả lời
  const [answerStats] = await pool.query(
    `
    SELECT
      COUNT(*) AS total_questions_answered,

      SUM(
        CASE
          WHEN is_correct = 1 THEN 1
          ELSE 0
        END
      ) AS correct_answers,

      SUM(
        CASE
          WHEN is_correct = 0 THEN 1
          ELSE 0
        END
      ) AS wrong_answers

    FROM game_answers
    WHERE game_id IN (
      SELECT id
      FROM games
      WHERE user_id = ?
    )
    `,
    [userId]
  );

  const game = gameStats[0];
  const answer = answerStats[0];

  return {
    gamesPlayed: Number(game.games_played),
    gamesWon: Number(game.games_won),
    gamesLost: Number(game.games_lost),
    gamesStopped: Number(game.games_stopped),
    totalGames: Number(game.games_played),
    wonGames: Number(game.games_won),
    lostGames: Number(game.games_lost),
    stoppedGames: Number(game.games_stopped),

    highestPrize: Number(game.highest_prize),
    highestLevel: Number(game.highest_level),

    totalQuestionsAnswered: Number(
      answer.total_questions_answered
    ),
    totalQuestions: Number(answer.total_questions_answered),

    correctAnswers: Number(answer.correct_answers),
    wrongAnswers: Number(answer.wrong_answers),
    accuracy: Number(answer.total_questions_answered)
      ? Number((Number(answer.correct_answers) / Number(answer.total_questions_answered) * 100).toFixed(2))
      : 0
  };
}

async function getCategoryStatistics(userId) {
  const [rows] = await pool.query(`
    SELECT c.id AS category_id, c.name AS category_name,
      COUNT(*) AS total_answers,
      SUM(CASE WHEN ga.is_correct = 1 THEN 1 ELSE 0 END) AS correct_answers
    FROM game_answers ga
    JOIN games g ON g.id = ga.game_id
    JOIN questions q ON q.id = ga.question_id
    JOIN categories c ON c.id = q.category_id
    WHERE g.user_id = ?
    GROUP BY c.id, c.name ORDER BY total_answers DESC`, [userId]);
  return rows.map((row) => ({
    categoryId: Number(row.category_id), categoryName: row.category_name,
    totalAnswers: Number(row.total_answers), correctAnswers: Number(row.correct_answers),
    accuracy: Number((Number(row.correct_answers) / Number(row.total_answers) * 100).toFixed(2))
  }));
}

async function getDifficultyStatistics(userId) {
  const [rows] = await pool.query(`
    SELECT q.difficulty, COUNT(*) AS total_answers,
      SUM(CASE WHEN ga.is_correct = 1 THEN 1 ELSE 0 END) AS correct_answers,
      AVG(ga.response_time_seconds) AS average_response_time
    FROM game_answers ga
    JOIN games g ON g.id = ga.game_id
    JOIN questions q ON q.id = ga.question_id
    WHERE g.user_id = ?
    GROUP BY q.difficulty`, [userId]);
  return rows.map((row) => ({
    difficulty: row.difficulty, totalAnswers: Number(row.total_answers),
    correctAnswers: Number(row.correct_answers),
    accuracy: Number((Number(row.correct_answers) / Number(row.total_answers) * 100).toFixed(2)),
    averageResponseTime: row.average_response_time === null ? null : Number(Number(row.average_response_time).toFixed(2))
  }));
}

async function getResponseTimeStatistics(userId) {
  const [summaryRows] = await pool.query(`
    SELECT AVG(ga.response_time_seconds) AS average_time,
      MIN(ga.response_time_seconds) AS fastest_time,
      MAX(ga.response_time_seconds) AS slowest_time
    FROM game_answers ga JOIN games g ON g.id = ga.game_id
    WHERE g.user_id = ? AND ga.response_time_seconds IS NOT NULL`, [userId]);
  const byDifficulty = await getDifficultyStatistics(userId);
  const row = summaryRows[0];
  const numeric = (value) => value === null ? null : Number(Number(value).toFixed(2));
  return {
    averageResponseTime: numeric(row.average_time), fastestAnswer: numeric(row.fastest_time),
    slowestAnswer: numeric(row.slowest_time),
    byDifficulty: byDifficulty.map(({ difficulty, averageResponseTime }) => ({ difficulty, averageResponseTime }))
  };
}


//50:50
async function useFiftyFifty(gameId, userId) {
  const connection = await pool.getConnection();

  try {
    // Bắt đầu transaction
    await connection.beginTransaction();

    // 1. Kiểm tra game
    const [games] = await connection.query(
      `
      SELECT
        id,
        user_id,
        current_level,
        status
      FROM games
      WHERE id = ?
        AND user_id = ?
      FOR UPDATE
      `,
      [gameId, userId]
    );

    if (games.length === 0) {
      throw new Error("Game không tồn tại");
    }

    const game = games[0];

    // 2. Game phải đang chơi
    if (game.status !== "playing") {
      throw new Error(
        `Không thể sử dụng 50:50 vì game đang ở trạng thái: ${game.status}`
      );
    }

    // 3. Kiểm tra 50:50 đã được sử dụng chưa
    const [usedLifelines] = await connection.query(
      `
      SELECT id
      FROM game_lifelines
      WHERE game_id = ?
        AND lifeline_type = 'fifty_fifty'
      `,
      [gameId]
    );

    if (usedLifelines.length > 0) {
      throw new Error(
        "Quyền trợ giúp 50:50 đã được sử dụng"
      );
    }

    // 4. Lấy câu hỏi hiện tại
    const [questions] = await connection.query(
      `
      SELECT
        q.id,
        q.option_a,
        q.option_b,
        q.option_c,
        q.option_d,
        q.correct_answer
      FROM game_questions gq
      INNER JOIN questions q
        ON gq.question_id = q.id
      WHERE gq.game_id = ?
        AND gq.level = ?
      `,
      [gameId, game.current_level]
    );

    if (questions.length === 0) {
      throw new Error("Không tìm thấy câu hỏi hiện tại");
    }

    const question = questions[0];

    // 5. Danh sách 4 đáp án
    const answers = ["A", "B", "C", "D"];

    // 6. Lấy các đáp án sai
    const wrongAnswers = answers.filter(
      (answer) => answer !== question.correct_answer
    );

    // 7. Chọn ngẫu nhiên 1 đáp án sai để giữ lại
    const randomIndex = Math.floor(
      Math.random() * wrongAnswers.length
    );

    const keepWrongAnswer = wrongAnswers[randomIndex];

    // 8. Hai đáp án sai còn lại sẽ bị loại
    const removedOptions = wrongAnswers.filter(
      (answer) => answer !== keepWrongAnswer
    );

    // 9. Lưu việc sử dụng 50:50
    await connection.query(
      `
      INSERT INTO game_lifelines (
        game_id,
        lifeline_type
      )
      VALUES (?, 'fifty_fifty')
      `,
      [gameId]
    );

    // 10. Commit transaction
    await connection.commit();

    // 11. Chỉ trả về các đáp án bị loại
    // Không trả correct_answer
    return {
      lifeline: "fifty_fifty",
      removedOptions
    };
  } catch (error) {
    // Nếu có lỗi thì rollback
    await connection.rollback();

    throw error;
  } finally {
    // Luôn giải phóng connection
    connection.release();
  }
}


// Audience
function generateAudiencePercentages(correctAnswer) {
  const answers = ["A", "B", "C", "D"];

  const percentages = {
    A: 0,
    B: 0,
    C: 0,
    D: 0
  };

  // Đáp án đúng sẽ nhận từ 45% đến 70%
  const correctPercentage =
    Math.floor(Math.random() * 26) + 45;

  percentages[correctAnswer] = correctPercentage;

  // Lấy 3 đáp án sai
  const wrongAnswers = answers.filter(
    (answer) => answer !== correctAnswer
  );

  let remaining = 100 - correctPercentage;

  // Chia phần trăm còn lại cho 3 đáp án sai
  for (let i = 0; i < wrongAnswers.length; i++) {
    if (i === wrongAnswers.length - 1) {
      percentages[wrongAnswers[i]] = remaining;
    } else {
      const max =
        remaining - (wrongAnswers.length - i - 1);

      const value =
        Math.floor(Math.random() * max) + 1;

      percentages[wrongAnswers[i]] = value;

      remaining -= value;
    }
  }

  return percentages;
}

async function useAudience(gameId, userId) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // 1. Kiểm tra game
    const [games] = await connection.query(
      `
      SELECT
        id,
        user_id,
        current_level,
        status
      FROM games
      WHERE id = ?
        AND user_id = ?
      FOR UPDATE
      `,
      [gameId, userId]
    );

    if (games.length === 0) {
      throw new Error("Game không tồn tại");
    }

    const game = games[0];

    // 2. Game phải đang chơi
    if (game.status !== "playing") {
      throw new Error(
        `Không thể sử dụng Audience vì game đang ở trạng thái: ${game.status}`
      );
    }

    // 3. Kiểm tra Audience đã dùng chưa
    const [usedLifelines] = await connection.query(
      `
      SELECT id
      FROM game_lifelines
      WHERE game_id = ?
        AND lifeline_type = 'audience'
      `,
      [gameId]
    );

    if (usedLifelines.length > 0) {
      throw new Error(
        "Quyền trợ giúp Audience đã được sử dụng"
      );
    }

    // 4. Lấy câu hỏi hiện tại
    const [questions] = await connection.query(
      `
      SELECT
        q.id,
        q.correct_answer
      FROM game_questions gq
      INNER JOIN questions q
        ON gq.question_id = q.id
      WHERE gq.game_id = ?
        AND gq.level = ?
      `,
      [gameId, game.current_level]
    );

    if (questions.length === 0) {
      throw new Error("Không tìm thấy câu hỏi hiện tại");
    }

    const question = questions[0];

    // 5. Lấy đáp án đúng ở backend
    const correctAnswer = question.correct_answer;

    // 6. Tạo tỷ lệ khán giả
    const percentages =
      generateAudiencePercentages(correctAnswer);

    // 7. Lưu quyền trợ giúp
    await connection.query(
      `
      INSERT INTO game_lifelines (
        game_id,
        lifeline_type
      )
      VALUES (?, 'audience')
      `,
      [gameId]
    );

    // 8. Commit
    await connection.commit();

    // 9. Không trả correctAnswer
    return {
      lifeline: "audience",
      percentages
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}


// phone
function generatePhoneAdvice(correctAnswer) {
  const answers = ["A", "B", "C", "D"];

  // Phone có khoảng 75% khả năng đoán đúng
  const isCorrect = Math.random() < 0.75;

  let suggestedAnswer;

  if (isCorrect) {
    suggestedAnswer = correctAnswer;
  } else {
    // Lấy các đáp án sai
    const wrongAnswers = answers.filter(
      (answer) => answer !== correctAnswer
    );

    // Chọn ngẫu nhiên một đáp án sai
    const randomIndex = Math.floor(
      Math.random() * wrongAnswers.length
    );

    suggestedAnswer = wrongAnswers[randomIndex];
  }

  // Confidence từ 60% đến 90%
  const confidence =
    Math.floor(Math.random() * 31) + 60;

  return {
    suggestedAnswer,
    confidence
  };
}

async function usePhone(gameId, userId) {
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    // 1. Kiểm tra game
    const [games] = await connection.query(
      `
      SELECT
        id,
        user_id,
        current_level,
        status
      FROM games
      WHERE id = ?
        AND user_id = ?
      FOR UPDATE
      `,
      [gameId, userId]
    );

    if (games.length === 0) {
      throw new Error("Game không tồn tại");
    }

    const game = games[0];

    // 2. Game phải đang chơi
    if (game.status !== "playing") {
      throw new Error(
        `Không thể sử dụng Phone vì game đang ở trạng thái: ${game.status}`
      );
    }

    // 3. Kiểm tra Phone đã được sử dụng chưa
    const [usedLifelines] = await connection.query(
      `
      SELECT id
      FROM game_lifelines
      WHERE game_id = ?
        AND lifeline_type = 'phone'
      `,
      [gameId]
    );

    if (usedLifelines.length > 0) {
      throw new Error(
        "Quyền trợ giúp Phone đã được sử dụng"
      );
    }

    // 4. Lấy câu hỏi hiện tại
    const [questions] = await connection.query(
      `
      SELECT
        q.id,
        q.correct_answer
      FROM game_questions gq
      INNER JOIN questions q
        ON gq.question_id = q.id
      WHERE gq.game_id = ?
        AND gq.level = ?
      `,
      [gameId, game.current_level]
    );

    if (questions.length === 0) {
      throw new Error("Không tìm thấy câu hỏi hiện tại");
    }

    const question = questions[0];

    // 5. Lấy đáp án đúng ở backend
    const correctAnswer = question.correct_answer;

    // 6. Tạo lời khuyên
    const adviceResult =
      generatePhoneAdvice(correctAnswer);

    // 7. Tạo message
    const advice =
      `Tôi nghĩ đáp án ${adviceResult.suggestedAnswer} ` +
      `có vẻ đúng. Tôi khá tự tin khoảng ` +
      `${adviceResult.confidence}%.`;

    // 8. Lưu việc sử dụng Phone
    await connection.query(
      `
      INSERT INTO game_lifelines (
        game_id,
        lifeline_type
      )
      VALUES (?, 'phone')
      `,
      [gameId]
    );

    // 9. Commit
    await connection.commit();

    // 10. Trả kết quả
    return {
      lifeline: "phone",
      advice,
      suggestedAnswer: adviceResult.suggestedAnswer,
      confidence: adviceResult.confidence
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
    startGame,
    getGameById,
    getCurrentQuestion,
    answerCurrentQuestion,
    timeoutGame,
    stopGame,
    getGameHistory,
    getGameDetail,
    getGameRanking,
    getGameStatistics,
    getCategoryStatistics,
    getDifficultyStatistics,
    getResponseTimeStatistics,
    useFiftyFifty,
    useAudience,
    usePhone
};

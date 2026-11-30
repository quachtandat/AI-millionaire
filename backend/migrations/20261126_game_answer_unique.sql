-- Check and resolve duplicate (game_id, question_id) rows before applying this migration:
-- SELECT game_id, question_id, COUNT(*) AS attempts
-- FROM game_answers
-- GROUP BY game_id, question_id
-- HAVING COUNT(*) > 1;
-- Each assigned question may be answered once per game; attempts belong in a separate table.
-- Safe after a fresh schema install and safe to rerun on an existing database.
SET @has_unique_game_answer_question = (
    SELECT COUNT(*) FROM information_schema.statistics
    WHERE table_schema = DATABASE()
      AND table_name = 'game_answers'
      AND index_name = 'unique_game_answer_question'
);
SET @add_unique_game_answer_question = IF(
    @has_unique_game_answer_question = 0,
    'ALTER TABLE game_answers ADD UNIQUE KEY unique_game_answer_question (game_id, question_id)',
    'SELECT "unique_game_answer_question already exists"'
);
PREPARE add_unique_game_answer_question_stmt FROM @add_unique_game_answer_question;
EXECUTE add_unique_game_answer_question_stmt;
DEALLOCATE PREPARE add_unique_game_answer_question_stmt;

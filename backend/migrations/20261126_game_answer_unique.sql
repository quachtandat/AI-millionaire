-- Check and resolve duplicate (game_id, question_id) rows before applying this migration:
-- SELECT game_id, question_id, COUNT(*) AS attempts
-- FROM game_answers
-- GROUP BY game_id, question_id
-- HAVING COUNT(*) > 1;
-- Each assigned question may be answered once per game; attempts belong in a separate table.
ALTER TABLE game_answers
    ADD UNIQUE KEY unique_game_answer_question (game_id, question_id);

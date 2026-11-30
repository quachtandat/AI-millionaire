-- One-time upgrade for existing databases. Resolve orphan answer pairs before applying:
-- SELECT ga.game_id, ga.question_id FROM game_answers ga
-- LEFT JOIN game_questions gq ON gq.game_id = ga.game_id AND gq.question_id = ga.question_id
-- WHERE gq.game_id IS NULL;
SET @has_game_question_pair = (
    SELECT COUNT(*) FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'game_questions'
      AND index_name = 'unique_game_question_pair'
);
SET @add_game_question_pair = IF(@has_game_question_pair = 0,
    'ALTER TABLE game_questions ADD UNIQUE KEY unique_game_question_pair (game_id, question_id)',
    'SELECT "unique_game_question_pair already exists"');
PREPARE add_game_question_pair_stmt FROM @add_game_question_pair;
EXECUTE add_game_question_pair_stmt;
DEALLOCATE PREPARE add_game_question_pair_stmt;

SET @has_game_answer_pair_fk = (
    SELECT COUNT(*) FROM information_schema.referential_constraints
    WHERE constraint_schema = DATABASE() AND table_name = 'game_answers'
      AND constraint_name = 'fk_game_answers_game_question'
);
SET @add_game_answer_pair_fk = IF(@has_game_answer_pair_fk = 0,
    'ALTER TABLE game_answers ADD CONSTRAINT fk_game_answers_game_question FOREIGN KEY (game_id, question_id) REFERENCES game_questions (game_id, question_id) ON DELETE CASCADE ON UPDATE CASCADE',
    'SELECT "fk_game_answers_game_question already exists"');
PREPARE add_game_answer_pair_fk_stmt FROM @add_game_answer_pair_fk;
EXECUTE add_game_answer_pair_fk_stmt;
DEALLOCATE PREPARE add_game_answer_pair_fk_stmt;

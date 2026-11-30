-- Back up the database and run during a maintenance window.
-- This migration makes no data changes. It aborts before DDL if legacy data
-- contains duplicate game/question assignments or answer pairs with no assignment.
-- After a successful run, rollback only by dropping the FK and, if this migration
-- created it, the unique index. Never drop a pre-existing index as rollback.
DELIMITER $$
DROP PROCEDURE IF EXISTS validate_game_answer_pair_migration$$
CREATE PROCEDURE validate_game_answer_pair_migration()
BEGIN
    DECLARE duplicate_pairs BIGINT DEFAULT 0;
    DECLARE orphan_answers BIGINT DEFAULT 0;

    SELECT COUNT(*) INTO duplicate_pairs
    FROM (
        SELECT game_id, question_id
        FROM game_questions
        GROUP BY game_id, question_id
        HAVING COUNT(*) > 1
    ) AS duplicates_found;

    IF duplicate_pairs > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Migration stopped: duplicate (game_id, question_id) pairs in game_questions; inspect and resolve them before retrying';
    END IF;

    SELECT COUNT(*) INTO orphan_answers
    FROM game_answers AS ga
    LEFT JOIN game_questions AS gq
      ON gq.game_id = ga.game_id AND gq.question_id = ga.question_id
    WHERE gq.game_id IS NULL;

    IF orphan_answers > 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Migration stopped: game_answers contains pairs absent from game_questions; inspect and resolve them before retrying';
    END IF;
END$$
CALL validate_game_answer_pair_migration()$$
DROP PROCEDURE validate_game_answer_pair_migration$$
DELIMITER ;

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

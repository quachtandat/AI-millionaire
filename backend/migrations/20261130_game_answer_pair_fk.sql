-- Back up the database and run during a maintenance window.
-- This migration makes no data changes. It aborts before DDL if legacy data
-- contains duplicate assignments, orphan answers, or conflicting index/FK names.
-- After success, rollback by dropping the composite FK and only indexes created here.
DELIMITER $$
DROP PROCEDURE IF EXISTS validate_game_answer_pair_migration$$
CREATE PROCEDURE validate_game_answer_pair_migration()
BEGIN
    DECLARE duplicate_pairs BIGINT DEFAULT 0;
    DECLARE orphan_answers BIGINT DEFAULT 0;
    DECLARE named_index_parts BIGINT DEFAULT 0;
    DECLARE named_index_valid BIGINT DEFAULT 0;
    DECLARE matching_unique_indexes BIGINT DEFAULT 0;
    DECLARE named_fk_count BIGINT DEFAULT 0;
    DECLARE named_fk_valid BIGINT DEFAULT 0;
    DECLARE matching_fks BIGINT DEFAULT 0;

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

    SELECT COUNT(*) INTO named_index_parts
    FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'game_questions'
      AND index_name = 'unique_game_question_pair';
    SELECT COUNT(*) INTO named_index_valid
    FROM (
        SELECT index_name
        FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'game_questions'
          AND index_name = 'unique_game_question_pair'
          AND non_unique = 0
        GROUP BY index_name
        HAVING COUNT(*) = 2
          AND SUM(CASE WHEN seq_in_index = 1 AND column_name = 'game_id' THEN 1
                       WHEN seq_in_index = 2 AND column_name = 'question_id' THEN 1 ELSE 0 END) = 2
    ) AS valid_named_indexes;
    IF named_index_parts > 0 AND named_index_valid = 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Migration stopped: unique_game_question_pair exists with the wrong columns, order, or uniqueness';
    END IF;

    SELECT COUNT(*) INTO matching_unique_indexes
    FROM (
        SELECT index_name
        FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'game_questions'
          AND non_unique = 0
        GROUP BY index_name
        HAVING COUNT(*) = 2
          AND SUM(CASE WHEN seq_in_index = 1 AND column_name = 'game_id' THEN 1
                       WHEN seq_in_index = 2 AND column_name = 'question_id' THEN 1 ELSE 0 END) = 2
    ) AS equivalent_indexes;

    SELECT COUNT(*) INTO named_fk_count
    FROM information_schema.referential_constraints
    WHERE constraint_schema = DATABASE() AND table_name = 'game_answers'
      AND constraint_name = 'fk_game_answers_game_question';
    SELECT COUNT(*) INTO named_fk_valid
    FROM (
        SELECT kcu.constraint_name
        FROM information_schema.key_column_usage AS kcu
        JOIN information_schema.referential_constraints AS rc
          ON rc.constraint_schema = kcu.constraint_schema
         AND rc.constraint_name = kcu.constraint_name
        WHERE kcu.constraint_schema = DATABASE() AND kcu.table_name = 'game_answers'
          AND kcu.constraint_name = 'fk_game_answers_game_question'
          AND kcu.referenced_table_schema = DATABASE()
          AND kcu.referenced_table_name = 'game_questions'
          AND rc.delete_rule = 'CASCADE' AND rc.update_rule = 'CASCADE'
        GROUP BY kcu.constraint_name
        HAVING COUNT(*) = 2
          AND SUM(CASE WHEN kcu.ordinal_position = 1 AND kcu.column_name = 'game_id'
                            AND kcu.referenced_column_name = 'game_id' THEN 1
                       WHEN kcu.ordinal_position = 2 AND kcu.column_name = 'question_id'
                            AND kcu.referenced_column_name = 'question_id' THEN 1 ELSE 0 END) = 2
    ) AS valid_named_fks;
    IF named_fk_count > 0 AND named_fk_valid = 0 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Migration stopped: fk_game_answers_game_question exists with the wrong table, columns, order, or actions';
    END IF;

    SELECT COUNT(*) INTO matching_fks
    FROM (
        SELECT kcu.constraint_name
        FROM information_schema.key_column_usage AS kcu
        JOIN information_schema.referential_constraints AS rc
          ON rc.constraint_schema = kcu.constraint_schema
         AND rc.constraint_name = kcu.constraint_name
        WHERE kcu.constraint_schema = DATABASE() AND kcu.table_name = 'game_answers'
          AND kcu.referenced_table_schema = DATABASE()
          AND kcu.referenced_table_name = 'game_questions'
          AND rc.delete_rule = 'CASCADE' AND rc.update_rule = 'CASCADE'
        GROUP BY kcu.constraint_name
        HAVING COUNT(*) = 2
          AND SUM(CASE WHEN kcu.ordinal_position = 1 AND kcu.column_name = 'game_id'
                            AND kcu.referenced_column_name = 'game_id' THEN 1
                       WHEN kcu.ordinal_position = 2 AND kcu.column_name = 'question_id'
                            AND kcu.referenced_column_name = 'question_id' THEN 1 ELSE 0 END) = 2
    ) AS equivalent_fks;

    SET @has_game_question_pair = matching_unique_indexes;
    SET @has_game_answer_pair_fk = matching_fks;
END$$
CALL validate_game_answer_pair_migration()$$
DROP PROCEDURE validate_game_answer_pair_migration$$
DELIMITER ;

SET @add_game_question_pair = IF(@has_game_question_pair = 0,
    'ALTER TABLE game_questions ADD UNIQUE KEY unique_game_question_pair (game_id, question_id)',
    'SELECT "equivalent unique game/question index already exists"');
PREPARE add_game_question_pair_stmt FROM @add_game_question_pair;
EXECUTE add_game_question_pair_stmt;
DEALLOCATE PREPARE add_game_question_pair_stmt;

SET @add_game_answer_pair_fk = IF(@has_game_answer_pair_fk = 0,
    'ALTER TABLE game_answers ADD CONSTRAINT fk_game_answers_game_question FOREIGN KEY (game_id, question_id) REFERENCES game_questions (game_id, question_id) ON DELETE CASCADE ON UPDATE CASCADE',
    'SELECT "equivalent game/question foreign key already exists"');
PREPARE add_game_answer_pair_fk_stmt FROM @add_game_answer_pair_fk;
EXECUTE add_game_answer_pair_fk_stmt;
DEALLOCATE PREPARE add_game_answer_pair_fk_stmt;

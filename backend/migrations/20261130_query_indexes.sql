-- Query-driven indexes for the hot paths found in game/question services.
-- Review EXPLAIN on representative production-like data before treating these
-- candidates as a measured performance improvement. No data is changed.
DELIMITER $$
DROP PROCEDURE IF EXISTS apply_query_indexes_20261130$$
CREATE PROCEDURE apply_query_indexes_20261130()
BEGIN
    DECLARE named_parts BIGINT DEFAULT 0;
    DECLARE named_match BIGINT DEFAULT 0;
    DECLARE equivalent_match BIGINT DEFAULT 0;

    -- Game history: WHERE user_id = ? ORDER BY started_at DESC.
    SELECT COUNT(*) INTO named_parts FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'games' AND index_name = 'idx_games_user_started_at';
    SELECT COUNT(*) INTO named_match FROM (
        SELECT index_name FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'games' AND index_name = 'idx_games_user_started_at'
        GROUP BY index_name HAVING COUNT(*) = 2
          AND SUM(CASE WHEN seq_in_index = 1 AND column_name = 'user_id' AND sub_part IS NULL THEN 1
                       WHEN seq_in_index = 2 AND column_name = 'started_at' AND sub_part IS NULL THEN 1 ELSE 0 END) = 2
    ) AS named_games_index;
    IF named_parts > 0 AND named_match = 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'idx_games_user_started_at exists with an unexpected definition';
    END IF;
    SELECT COUNT(*) INTO equivalent_match FROM (
        SELECT index_name FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'games'
        GROUP BY index_name HAVING MAX(seq_in_index) >= 2
          AND SUM(CASE WHEN seq_in_index = 1 AND column_name = 'user_id' AND sub_part IS NULL THEN 1
                       WHEN seq_in_index = 2 AND column_name = 'started_at' AND sub_part IS NULL THEN 1 ELSE 0 END) = 2
    ) AS equivalent_games_index;
    IF equivalent_match = 0 THEN ALTER TABLE games ADD INDEX idx_games_user_started_at (user_id, started_at); END IF;

    -- Question selection: equality filters on status, prize level and difficulty.
    SELECT COUNT(*) INTO named_parts FROM information_schema.statistics
    WHERE table_schema = DATABASE() AND table_name = 'questions' AND index_name = 'idx_questions_status_prize_difficulty';
    SELECT COUNT(*) INTO named_match FROM (
        SELECT index_name FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'questions' AND index_name = 'idx_questions_status_prize_difficulty'
        GROUP BY index_name HAVING COUNT(*) = 3
          AND SUM(CASE WHEN seq_in_index = 1 AND column_name = 'status' AND sub_part IS NULL THEN 1
                       WHEN seq_in_index = 2 AND column_name = 'prize_level' AND sub_part IS NULL THEN 1
                       WHEN seq_in_index = 3 AND column_name = 'difficulty' AND sub_part IS NULL THEN 1 ELSE 0 END) = 3
    ) AS named_questions_index;
    IF named_parts > 0 AND named_match = 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'idx_questions_status_prize_difficulty exists with an unexpected definition';
    END IF;
    SELECT COUNT(*) INTO equivalent_match FROM (
        SELECT index_name FROM information_schema.statistics
        WHERE table_schema = DATABASE() AND table_name = 'questions'
        GROUP BY index_name HAVING MAX(seq_in_index) >= 3
          AND SUM(CASE WHEN seq_in_index = 1 AND column_name = 'status' AND sub_part IS NULL THEN 1
                       WHEN seq_in_index = 2 AND column_name = 'prize_level' AND sub_part IS NULL THEN 1
                       WHEN seq_in_index = 3 AND column_name = 'difficulty' AND sub_part IS NULL THEN 1 ELSE 0 END) = 3
    ) AS equivalent_questions_index;
    IF equivalent_match = 0 THEN
        ALTER TABLE questions ADD INDEX idx_questions_status_prize_difficulty (status, prize_level, difficulty);
    END IF;
END$$
CALL apply_query_indexes_20261130()$$
DROP PROCEDURE apply_query_indexes_20261130$$
DELIMITER ;

# Backend deployment notes

## Rate limiting

The current rate limiter stores counters in a process-local `Map`. It is suitable only when running a single backend instance. Restarting that instance resets the counters, and separate instances do not share quotas. Before scaling horizontally, replace the in-memory store with a shared store such as Redis. Expired entries are periodically removed during incoming requests.

## Avatar uploads

Avatar uploads are held in memory and limited to 5 MiB per file. Keep upload concurrency bounded at the reverse proxy/application layer; use streaming or external processing if upload volume grows. The middleware checks JPEG, PNG, and WebP signatures. It does not currently decode images or enforce pixel dimensions.

## Database setup and upgrades

For a new database, create the schema from `migrations/db.sql`; it includes the unique game-answer index and the composite game/question relationship. For existing databases, apply migrations in filename order, including `20261126_game_answer_unique.sql` and `20261130_game_answer_pair_fk.sql`. These two migrations check for their index/constraint before adding them and can be rerun. The composite-FK migration requires resolving any existing `game_answers` rows whose `(game_id, question_id)` pair is absent from `game_questions`; see its commented orphan query first.

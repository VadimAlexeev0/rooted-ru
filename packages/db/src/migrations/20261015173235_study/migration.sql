CREATE TABLE `learner_profile` (
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`daily_goal` integer DEFAULT 1 NOT NULL,
	`level_signals` integer DEFAULT 0 NOT NULL,
	`level_theta` real,
	`session_length` text DEFAULT 'standard' NOT NULL,
	`starting_point` text,
	`target_recall` real DEFAULT 0.9 NOT NULL,
	`time_zone` text DEFAULT 'UTC' NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`user_id` text PRIMARY KEY,
	CONSTRAINT `fk_learner_profile_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `practice_log` (
	`correct` integer NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`duration_ms` integer,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`mode` text NOT NULL,
	`user_id` text NOT NULL,
	`word_id` integer,
	CONSTRAINT `fk_practice_log_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_practice_log_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `review_log` (
	`answer` text,
	`attempt` integer NOT NULL,
	`before` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`duration_ms` integer,
	`elapsed_days` real,
	`engine_version` text NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`kind` text NOT NULL,
	`level_before` text,
	`prompt` text NOT NULL,
	`rating` text,
	`reviewed_at` integer NOT NULL,
	`seq` integer NOT NULL,
	`session_id` text NOT NULL,
	`state` text,
	`state_applied` integer NOT NULL,
	`user_id` text NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `fk_review_log_session_id_study_session_id_fk` FOREIGN KEY (`session_id`) REFERENCES `study_session`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_review_log_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_review_log_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `study_queue` (
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`position` integer NOT NULL,
	`user_id` text NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `study_queue_pk` PRIMARY KEY(`user_id`, `word_id`),
	CONSTRAINT `fk_study_queue_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_study_queue_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `study_session` (
	`completed_at` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`engine_version` text NOT NULL,
	`expires_at` integer NOT NULL,
	`id` text PRIMARY KEY,
	`length` text NOT NULL,
	`local_date` text NOT NULL,
	`planned_cards` integer NOT NULL,
	`repeat_budget` integer NOT NULL,
	`repeats_used` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`user_id` text NOT NULL,
	CONSTRAINT `fk_study_session_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `study_session_card` (
	`added_by` integer,
	`answered_at` integer,
	`claimed_known` integer DEFAULT false NOT NULL,
	`options` text,
	`planned` integer DEFAULT false NOT NULL,
	`prompt` text NOT NULL,
	`seq` integer NOT NULL,
	`session_id` text NOT NULL,
	`sort_key` real NOT NULL,
	`source` text NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `study_session_card_pk` PRIMARY KEY(`session_id`, `seq`),
	CONSTRAINT `fk_study_session_card_session_id_study_session_id_fk` FOREIGN KEY (`session_id`) REFERENCES `study_session`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_study_session_card_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `user_word_state` (
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`difficulty` real NOT NULL,
	`due` integer NOT NULL,
	`engine_version` text NOT NULL,
	`lapses` integer NOT NULL,
	`last_review` integer NOT NULL,
	`learning_step` integer NOT NULL,
	`phase` text NOT NULL,
	`reps` integer NOT NULL,
	`row_version` integer DEFAULT 1 NOT NULL,
	`scheduled_days` integer NOT NULL,
	`stability` real NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`user_id` text NOT NULL,
	`word_id` integer NOT NULL,
	`write_key` text NOT NULL,
	CONSTRAINT `user_word_state_pk` PRIMARY KEY(`user_id`, `word_id`),
	CONSTRAINT `fk_user_word_state_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_user_word_state_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `practice_log_user_idx` ON `practice_log` (`user_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `review_log_key_idx` ON `review_log` (`session_id`,`seq`,`attempt`,`kind`);--> statement-breakpoint
CREATE INDEX `review_log_user_idx` ON `review_log` (`user_id`,`reviewed_at`);--> statement-breakpoint
CREATE INDEX `review_log_word_idx` ON `review_log` (`user_id`,`word_id`);--> statement-breakpoint
CREATE INDEX `study_queue_order_idx` ON `study_queue` (`user_id`,`position`);--> statement-breakpoint
CREATE INDEX `study_session_user_idx` ON `study_session` (`user_id`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `study_session_active_idx` ON `study_session` (`user_id`) WHERE "study_session"."status" = 'active';--> statement-breakpoint
CREATE INDEX `study_session_card_order_idx` ON `study_session_card` (`session_id`,`sort_key`);--> statement-breakpoint
CREATE INDEX `user_word_state_due_idx` ON `user_word_state` (`user_id`,`due`);--> statement-breakpoint
CREATE INDEX `user_word_state_word_idx` ON `user_word_state` (`word_id`);
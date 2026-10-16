CREATE TABLE `ai_run` (
	`applied` integer DEFAULT 0 NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`error` text,
	`estimate_usd` real DEFAULT 0 NOT NULL,
	`failed` integer DEFAULT 0 NOT NULL,
	`finished_at` integer,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`instance_id` text,
	`kind` text NOT NULL,
	`model` text NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`reverted_at` integer,
	`scope` text NOT NULL,
	`started_by` text,
	`status` text DEFAULT 'running' NOT NULL,
	`word_ids` text NOT NULL,
	CONSTRAINT `fk_ai_run_started_by_user_id_fk` FOREIGN KEY (`started_by`) REFERENCES `user`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `word_enrichment` (
	`card_sentence_id` integer,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`current` integer DEFAULT true NOT NULL,
	`glosses` text NOT NULL,
	`hidden_sentence_ids` text NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`reverted_at` integer,
	`run_id` integer NOT NULL,
	`usage_note` text,
	`word_id` integer NOT NULL,
	CONSTRAINT `fk_word_enrichment_card_sentence_id_sentence_id_fk` FOREIGN KEY (`card_sentence_id`) REFERENCES `sentence`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_word_enrichment_run_id_ai_run_id_fk` FOREIGN KEY (`run_id`) REFERENCES `ai_run`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_word_enrichment_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `word_flag` (
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`kind` text NOT NULL,
	`note` text NOT NULL,
	`resolved_at` integer,
	`run_id` integer,
	`status` text DEFAULT 'open' NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `fk_word_flag_run_id_ai_run_id_fk` FOREIGN KEY (`run_id`) REFERENCES `ai_run`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_word_flag_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `ai_run_created_idx` ON `ai_run` (`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `word_enrichment_run_word_idx` ON `word_enrichment` (`run_id`,`word_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `word_enrichment_current_idx` ON `word_enrichment` (`word_id`) WHERE "word_enrichment"."current" = 1;--> statement-breakpoint
CREATE INDEX `word_flag_status_idx` ON `word_flag` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `word_flag_word_idx` ON `word_flag` (`word_id`);
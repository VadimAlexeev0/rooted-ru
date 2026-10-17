CREATE TABLE `ai_response` (
	`batch_id` text,
	`content` text DEFAULT '' NOT NULL,
	`cost_usd` real DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`custom_id` text,
	`error` text,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`input_tokens` integer DEFAULT 0 NOT NULL,
	`output_tokens` integer DEFAULT 0 NOT NULL,
	`request` text DEFAULT '' NOT NULL,
	`run_id` integer NOT NULL,
	`status` text NOT NULL,
	`stop_reason` text,
	`word_ids` text NOT NULL,
	CONSTRAINT `fk_ai_response_run_id_ai_run_id_fk` FOREIGN KEY (`run_id`) REFERENCES `ai_run`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `ai_response_run_idx` ON `ai_response` (`run_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `ai_response_batch_idx` ON `ai_response` (`batch_id`,`custom_id`);
CREATE TABLE `word_report` (
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`note` text,
	`reason` text NOT NULL,
	`resolved_at` integer,
	`status` text DEFAULT 'open' NOT NULL,
	`user_id` text NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `fk_word_report_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_word_report_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `word_report_status_idx` ON `word_report` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `word_report_user_idx` ON `word_report` (`user_id`,`created_at`);
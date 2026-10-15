CREATE TABLE `saved_word` (
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`user_id` text NOT NULL,
	`word_id` integer NOT NULL,
	CONSTRAINT `saved_word_pk` PRIMARY KEY(`user_id`, `word_id`),
	CONSTRAINT `fk_saved_word_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_saved_word_word_id_word_id_fk` FOREIGN KEY (`word_id`) REFERENCES `word`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `saved_word_recent_idx` ON `saved_word` (`user_id`,`created_at`);
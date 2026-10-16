ALTER TABLE `audio` ADD `run_id` integer;--> statement-breakpoint
CREATE INDEX `audio_run_idx` ON `audio` (`run_id`);
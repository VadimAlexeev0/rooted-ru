ALTER TABLE `learner_profile` ADD `email_reminders` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `learner_profile` ADD `reminded_on` text;--> statement-breakpoint
ALTER TABLE `learner_profile` ADD `reminder_hour` integer DEFAULT 18 NOT NULL;
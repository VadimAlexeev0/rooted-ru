ALTER TABLE `learner_profile` ADD `fsrs_weights` text;--> statement-breakpoint
ALTER TABLE `learner_profile` ADD `fsrs_fitted_at` integer;--> statement-breakpoint
ALTER TABLE `learner_profile` ADD `fsrs_reviews` integer;--> statement-breakpoint
ALTER TABLE `learner_profile` ADD `fsrs_tuned` integer DEFAULT true NOT NULL;
CREATE TABLE `subscription` (
	`billing_interval` text,
	`cancel_at` integer,
	`cancel_at_period_end` integer DEFAULT false,
	`canceled_at` integer,
	`ended_at` integer,
	`id` text PRIMARY KEY,
	`period_end` integer,
	`period_start` integer,
	`plan` text NOT NULL,
	`reference_id` text NOT NULL,
	`seats` integer,
	`status` text DEFAULT 'incomplete',
	`stripe_customer_id` text,
	`stripe_schedule_id` text,
	`stripe_subscription_id` text,
	`trial_end` integer,
	`trial_start` integer
);
--> statement-breakpoint
ALTER TABLE `user` ADD `stripe_customer_id` text;--> statement-breakpoint
CREATE INDEX `subscription_referenceId_idx` ON `subscription` (`reference_id`);--> statement-breakpoint
CREATE INDEX `subscription_stripeSubscriptionId_idx` ON `subscription` (`stripe_subscription_id`);
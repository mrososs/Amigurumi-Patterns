CREATE TABLE `reminder_runs` (
	`reminder_id` text NOT NULL,
	`fire_key` text NOT NULL,
	`created_at` text NOT NULL,
	PRIMARY KEY(`reminder_id`, `fire_key`),
	FOREIGN KEY (`reminder_id`) REFERENCES `reminders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user_avatars` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`r2_key` text NOT NULL,
	`mime_type` text NOT NULL,
	`bytes` integer NOT NULL,
	`width` integer NOT NULL,
	`height` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_avatars_user_uq` ON `user_avatars` (`user_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `user_avatars_key_uq` ON `user_avatars` (`r2_key`);--> statement-breakpoint
ALTER TABLE `devices` ADD `token_ciphertext` text;--> statement-breakpoint
ALTER TABLE `users` ADD `email_verified_at` integer;
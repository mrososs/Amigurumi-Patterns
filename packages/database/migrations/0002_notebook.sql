CREATE TABLE `notebook_items` (
	`id` text PRIMARY KEY NOT NULL,
	`note_id` text NOT NULL,
	`position` integer NOT NULL,
	`text` text NOT NULL,
	`done` integer DEFAULT false NOT NULL,
	`quantity` text,
	FOREIGN KEY (`note_id`) REFERENCES `notebook_notes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notebook_items_note_idx` ON `notebook_items` (`note_id`,`position`);--> statement-breakpoint
CREATE TABLE `notebook_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`customer_name` text,
	`category` text NOT NULL,
	`color` text NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`due_date` text,
	`reminder_date` text,
	`reminder_time` text,
	`reminder_tz` text,
	`completed` integer DEFAULT false NOT NULL,
	`completed_at` text,
	`archived_at` text,
	`search_text` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `notebook_user_list_idx` ON `notebook_notes` (`user_id`,`archived_at`,`pinned`,`updated_at`);--> statement-breakpoint
CREATE INDEX `notebook_user_due_idx` ON `notebook_notes` (`user_id`,`due_date`);--> statement-breakpoint
CREATE INDEX `notebook_user_category_idx` ON `notebook_notes` (`user_id`,`category`);--> statement-breakpoint
ALTER TABLE `reminders` ADD `notebook_note_id` text REFERENCES notebook_notes(id) ON DELETE CASCADE;--> statement-breakpoint
CREATE INDEX `reminders_notebook_idx` ON `reminders` (`notebook_note_id`);--> statement-breakpoint
-- The app protects every pattern; make the stored flag match (new patterns already default to true).
UPDATE `patterns` SET `protected` = 1;

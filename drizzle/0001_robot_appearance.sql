ALTER TABLE "users" ADD COLUMN "robot_color" varchar(50) DEFAULT 'cyan' NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "robot_shape" varchar(50) DEFAULT 'default' NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "robot_symbol" varchar(50) DEFAULT 'default' NOT NULL;

-- Ship/robot piece shape choice (arrow | dart | bulwark).
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "robot_shape" text;

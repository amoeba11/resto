CREATE TABLE "mailbox_connections" (
	"id" text PRIMARY KEY NOT NULL,
	"org_id" text NOT NULL,
	"provider" text NOT NULL,
	"email_address" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"refresh_token" text NOT NULL,
	"access_token" text,
	"access_token_expires_at" timestamp with time zone,
	"scopes" text DEFAULT '' NOT NULL,
	"sync_cursor" text,
	"watch_expires_at" timestamp with time zone,
	"last_synced_at" timestamp with time zone,
	"last_error" text,
	"connected_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD COLUMN "subject" text;--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD COLUMN "thread_id" text;--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD COLUMN "internet_message_id" text;--> statement-breakpoint
ALTER TABLE "supplier_messages" ADD COLUMN "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mailbox_connections" ADD CONSTRAINT "mailbox_connections_org_id_organisations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organisations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mailbox_connections_org_provider_uq" ON "mailbox_connections" USING btree ("org_id","provider");--> statement-breakpoint
CREATE INDEX "mailbox_connections_address_idx" ON "mailbox_connections" USING btree ("email_address");--> statement-breakpoint
CREATE INDEX "supplier_messages_thread_idx" ON "supplier_messages" USING btree ("org_id","thread_id");--> statement-breakpoint
CREATE INDEX "supplier_messages_external_idx" ON "supplier_messages" USING btree ("org_id","provider","external_id");
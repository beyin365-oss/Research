import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const usersTable = pgTable("patternai_users", {
  id: serial("id").primaryKey(),
  clerkUserId: text("clerk_user_id").notNull().unique(),
  displayName: text("display_name").notNull().default("PatternAI user"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const learningSessionsTable = pgTable("learning_sessions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  title: text("title").notNull(),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const exampleDocumentsTable = pgTable("example_documents", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull().references(() => learningSessionsTable.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  fileType: text("file_type").notNull(),
  objectPath: text("object_path"),
  content: text("content").notNull().default(""),
  status: text("status").notNull().default("uploaded"),
  processingStatus: text("processing_status").notNull().default("queued"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const patternProfilesTable = pgTable("pattern_profiles", {
  id: serial("id").primaryKey(),
  sessionId: integer("session_id").notNull().references(() => learningSessionsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  summary: text("summary").notNull(),
  structure: jsonb("structure").notNull().default({}),
  writingStyle: jsonb("writing_style").notNull().default({}),
  formatting: jsonb("formatting").notNull().default({}),
  depth: jsonb("depth").notNull().default({}),
  reasoningPatterns: jsonb("reasoning_patterns").notNull().default({}),
  methodology: jsonb("methodology").notNull().default({}),
  isSaved: boolean("is_saved").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const generatedDocumentsTable = pgTable("generated_documents", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => usersTable.id),
  profileId: integer("profile_id").notNull().references(() => patternProfilesTable.id),
  title: text("title").notNull(),
  topic: text("topic").notNull(),
  workType: text("work_type").notNull(),
  instructions: text("instructions").notNull().default(""),
  content: text("content").notNull().default(""),
  status: text("status").notNull().default("ready"),
  quality: jsonb("quality").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
});

export const evaluationsTable = pgTable("evaluations", {
  id: serial("id").primaryKey(),
  generatedDocumentId: integer("generated_document_id").notNull().references(() => generatedDocumentsTable.id, { onDelete: "cascade" }),
  patternMatch: integer("pattern_match").notNull(),
  topicCompliance: integer("topic_compliance").notNull(),
  originality: integer("originality").notNull(),
  completeness: integer("completeness").notNull(),
  notes: jsonb("notes").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertUserSchema = createInsertSchema(usersTable).omit({ id: true, createdAt: true });
export const insertLearningSessionSchema = createInsertSchema(learningSessionsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertExampleDocumentSchema = createInsertSchema(exampleDocumentsTable).omit({ id: true, createdAt: true });
export const insertPatternProfileSchema = createInsertSchema(patternProfilesTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertGeneratedDocumentSchema = createInsertSchema(generatedDocumentsTable).omit({ id: true, createdAt: true, updatedAt: true });
export const insertEvaluationSchema = createInsertSchema(evaluationsTable).omit({ id: true, createdAt: true });

export type User = typeof usersTable.$inferSelect;
export type LearningSession = typeof learningSessionsTable.$inferSelect;
export type ExampleDocument = typeof exampleDocumentsTable.$inferSelect;
export type PatternProfile = typeof patternProfilesTable.$inferSelect;
export type GeneratedDocument = typeof generatedDocumentsTable.$inferSelect;
export type Evaluation = typeof evaluationsTable.$inferSelect;
export type JsonRecord = Record<string, unknown>;
export type Quality = {
  patternMatch: number;
  topicCompliance: number;
  originality: number;
  completeness: number;
  notes: string[];
};

export const profileJsonSchema = z.record(z.string(), z.unknown());
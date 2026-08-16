import { MongoClient, type Db } from "mongodb";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import {
  type Evaluation,
  type ExampleDocument,
  type GeneratedDocument,
  type JsonRecord,
  type LearningSession,
  type PatternProfile,
  type Quality,
  type User,
  exampleDocumentsTable,
  evaluationsTable,
  generatedDocumentsTable,
  learningSessionsTable,
  patternProfilesTable,
  usersTable,
} from "./schema";
import { getPostgresDb } from "./postgres";

export type DatabaseProviderName = "mongodb" | "postgres";

export type DashboardData = {
  sessions: number;
  examples: number;
  profiles: number;
  generations: number;
  recentActivity: Array<{
    id: number;
    label: string;
    detail: string;
    createdAt: Date;
  }>;
};

export type PatternRepository = {
  provider: DatabaseProviderName;
  ensureUser(clerkUserId: string): Promise<User>;
  getDashboard(userId: number): Promise<DashboardData>;
  listSessions(userId: number): Promise<LearningSession[]>;
  createSession(userId: number, title: string): Promise<LearningSession>;
  getSession(userId: number, sessionId: number): Promise<LearningSession | null>;
  listExamples(sessionId: number): Promise<ExampleDocument[]>;
  addExample(input: {
    sessionId: number;
    filename: string;
    fileType: string;
    content: string;
    objectPath: string | null;
    processingStatus: string;
  }): Promise<ExampleDocument>;
  updateExample(
    id: number,
    values: Partial<Pick<ExampleDocument, "content" | "processingStatus">>,
  ): Promise<ExampleDocument | null>;
  updateSessionStatus(
    id: number,
    status: string,
  ): Promise<LearningSession | null>;
  getProfileForSession(sessionId: number): Promise<PatternProfile | null>;
  upsertProfile(
    sessionId: number,
    values: Omit<PatternProfile, "id" | "sessionId" | "createdAt" | "updatedAt">,
  ): Promise<PatternProfile>;
  getOwnedProfile(userId: number, profileId: number): Promise<PatternProfile | null>;
  listProfiles(userId: number): Promise<PatternProfile[]>;
  updateProfile(
    id: number,
    values: Partial<Pick<PatternProfile, "name" | "summary" | "structure" | "writingStyle" | "formatting" | "depth" | "reasoningPatterns" | "methodology" | "isSaved">>,
  ): Promise<PatternProfile | null>;
  listGenerations(userId: number): Promise<GeneratedDocument[]>;
  createGeneration(input: {
    userId: number;
    profileId: number;
    title: string;
    topic: string;
    workType: string;
    instructions: string;
    content: string;
    status: string;
    quality: Quality;
  }): Promise<GeneratedDocument>;
  getOwnedGeneration(userId: number, id: number): Promise<GeneratedDocument | null>;
  updateGeneration(
    id: number,
    values: Partial<Pick<GeneratedDocument, "title" | "content" | "status" | "quality">>,
  ): Promise<GeneratedDocument | null>;
  addEvaluation(input: Omit<Evaluation, "id" | "createdAt">): Promise<Evaluation>;
};

type MongoDocument = Record<string, unknown> & { id: number };

function now(): Date {
  return new Date();
}

function withoutMongoId<T extends Record<string, unknown>>(document: T): Omit<T, "_id"> {
  const { _id: _ignored, ...result } = document;
  return result;
}

class MongoPatternRepository implements PatternRepository {
  readonly provider = "mongodb" as const;
  private readonly client: MongoClient;
  private readonly databaseName: string;
  private databasePromise: Promise<Db> | undefined;

  constructor() {
    const uri = process.env.MONGODB_URI;
    if (!uri) {
      throw new Error(
        "MONGODB_URI must be set when DATABASE_PROVIDER=mongodb.",
      );
    }
    this.client = new MongoClient(uri);
    this.databaseName = process.env.MONGODB_DB_NAME || "patternai";
  }

  private database(): Promise<Db> {
    this.databasePromise ??= this.connect();
    return this.databasePromise;
  }

  private async connect(): Promise<Db> {
    await this.client.connect();
    const database = this.client.db(this.databaseName);
    await Promise.all([
      database.collection("users").createIndex({ clerkUserId: 1 }, { unique: true }),
      database.collection("learningSessions").createIndex({ userId: 1, updatedAt: -1 }),
      database.collection("patternProfiles").createIndex({ sessionId: 1, updatedAt: -1 }),
      database.collection("generatedDocuments").createIndex({ userId: 1, updatedAt: -1 }),
    ]);
    return database;
  }

  private async nextId(collectionName: string): Promise<number> {
    const database = await this.database();
    const result = await database.collection<{ _id: string; value: number }>("counters").findOneAndUpdate(
      { _id: collectionName },
      { $inc: { value: 1 } },
      { upsert: true, returnDocument: "after" },
    );
    if (!result) throw new Error(`Unable to allocate an ID for ${collectionName}.`);
    return result.value;
  }

  private async collection<T extends MongoDocument>(name: string) {
    const database = await this.database();
    return database.collection<T>(name);
  }

  async ensureUser(clerkUserId: string): Promise<User> {
    const users = await this.collection<User & MongoDocument>("users");
    let user = await users.findOne({ clerkUserId });
    if (!user) {
      await users.updateOne(
        { clerkUserId },
        {
          $setOnInsert: {
            id: await this.nextId("users"),
            clerkUserId,
            displayName: "PatternAI user",
            createdAt: now(),
          },
        },
        { upsert: true },
      );
      user = await users.findOne({ clerkUserId });
    }
    if (!user) throw new Error("Unable to provision local user.");
    return withoutMongoId(user) as User;
  }

  async getDashboard(userId: number): Promise<DashboardData> {
    const [sessions, examples, profiles, generations, recentActivity] = await Promise.all([
      (await this.collection<LearningSession & MongoDocument>("learningSessions")).countDocuments({ userId }),
      (await this.collection<ExampleDocument & MongoDocument>("exampleDocuments")).countDocuments({ sessionId: { $in: await this.sessionIds(userId) } }),
      (await this.collection<PatternProfile & MongoDocument>("patternProfiles")).countDocuments({ sessionId: { $in: await this.sessionIds(userId) } }),
      (await this.collection<GeneratedDocument & MongoDocument>("generatedDocuments")).countDocuments({ userId }),
      (await this.collection<GeneratedDocument & MongoDocument>("generatedDocuments"))
        .find({ userId }, { projection: { id: 1, title: 1, workType: 1, createdAt: 1 } })
        .sort({ createdAt: -1 })
        .limit(5)
        .toArray(),
    ]);
    return {
      sessions,
      examples,
      profiles,
      generations,
      recentActivity: recentActivity.map((item) => ({
        id: item.id,
        label: item.title,
        detail: item.workType,
        createdAt: item.createdAt,
      })),
    };
  }

  private async sessionIds(userId: number): Promise<number[]> {
    const sessions = await (await this.collection<LearningSession & MongoDocument>("learningSessions"))
      .find({ userId }, { projection: { id: 1 } })
      .toArray();
    return sessions.map((session) => session.id);
  }

  async listSessions(userId: number): Promise<LearningSession[]> {
    const sessions = await (await this.collection<LearningSession & MongoDocument>("learningSessions"))
      .find({ userId })
      .sort({ updatedAt: -1 })
      .toArray();
    return sessions.map((session) => withoutMongoId(session) as LearningSession);
  }

  async createSession(userId: number, title: string): Promise<LearningSession> {
    const session: LearningSession = {
      id: await this.nextId("learningSessions"),
      userId,
      title,
      status: "draft",
      createdAt: now(),
      updatedAt: now(),
    };
    await (await this.collection<LearningSession & MongoDocument>("learningSessions")).insertOne(session);
    return session;
  }

  async getSession(userId: number, sessionId: number): Promise<LearningSession | null> {
    const session = await (await this.collection<LearningSession & MongoDocument>("learningSessions")).findOne({ id: sessionId, userId });
    return session ? (withoutMongoId(session) as LearningSession) : null;
  }

  async listExamples(sessionId: number): Promise<ExampleDocument[]> {
    const examples = await (await this.collection<ExampleDocument & MongoDocument>("exampleDocuments"))
      .find({ sessionId })
      .sort({ createdAt: -1 })
      .toArray();
    return examples.map((example) => withoutMongoId(example) as ExampleDocument);
  }

  async addExample(input: {
    sessionId: number;
    filename: string;
    fileType: string;
    content: string;
    objectPath: string | null;
    processingStatus: string;
  }): Promise<ExampleDocument> {
    const example: ExampleDocument = {
      id: await this.nextId("exampleDocuments"),
      ...input,
      status: "uploaded",
      createdAt: now(),
    };
    await (await this.collection<ExampleDocument & MongoDocument>("exampleDocuments")).insertOne(example);
    return example;
  }

  async updateExample(id: number, values: Partial<Pick<ExampleDocument, "content" | "processingStatus">>): Promise<ExampleDocument | null> {
    const examples = await this.collection<ExampleDocument & MongoDocument>("exampleDocuments");
    await examples.updateOne({ id }, { $set: values });
    const example = await examples.findOne({ id });
    return example ? (withoutMongoId(example) as ExampleDocument) : null;
  }

  async updateSessionStatus(id: number, status: string): Promise<LearningSession | null> {
    const sessions = await this.collection<LearningSession & MongoDocument>("learningSessions");
    await sessions.updateOne({ id }, { $set: { status, updatedAt: now() } });
    const session = await sessions.findOne({ id });
    return session ? (withoutMongoId(session) as LearningSession) : null;
  }

  async getProfileForSession(sessionId: number): Promise<PatternProfile | null> {
    const profile = await (await this.collection<PatternProfile & MongoDocument>("patternProfiles"))
      .findOne({ sessionId }, { sort: { updatedAt: -1 } });
    return profile ? (withoutMongoId(profile) as PatternProfile) : null;
  }

  async upsertProfile(
    sessionId: number,
    values: Omit<PatternProfile, "id" | "sessionId" | "createdAt" | "updatedAt">,
  ): Promise<PatternProfile> {
    const profiles = await this.collection<PatternProfile & MongoDocument>("patternProfiles");
    const existing = await profiles.findOne({ sessionId });
    const updatedAt = now();
    if (existing) {
      await profiles.updateOne({ id: existing.id }, { $set: { ...values, updatedAt } });
      return { ...(withoutMongoId(existing) as PatternProfile), ...values, updatedAt };
    }
    const profile: PatternProfile = { id: await this.nextId("patternProfiles"), sessionId, ...values, createdAt: now(), updatedAt };
    await profiles.insertOne(profile);
    return profile;
  }

  async getOwnedProfile(userId: number, profileId: number): Promise<PatternProfile | null> {
    const profile = await (await this.collection<PatternProfile & MongoDocument>("patternProfiles")).findOne({ id: profileId });
    if (!profile) return null;
    const session = await (await this.collection<LearningSession & MongoDocument>("learningSessions")).findOne({ id: profile.sessionId, userId });
    return session ? (withoutMongoId(profile) as PatternProfile) : null;
  }

  async listProfiles(userId: number): Promise<PatternProfile[]> {
    const ids = await this.sessionIds(userId);
    const profiles = await (await this.collection<PatternProfile & MongoDocument>("patternProfiles"))
      .find({ sessionId: { $in: ids } })
      .sort({ updatedAt: -1 })
      .toArray();
    return profiles.map((profile) => withoutMongoId(profile) as PatternProfile);
  }

  async updateProfile(id: number, values: Partial<Pick<PatternProfile, "name" | "summary" | "structure" | "writingStyle" | "formatting" | "depth" | "reasoningPatterns" | "methodology" | "isSaved">>): Promise<PatternProfile | null> {
    const profiles = await this.collection<PatternProfile & MongoDocument>("patternProfiles");
    const updatedAt = now();
    await profiles.updateOne({ id }, { $set: { ...values, updatedAt } });
    const profile = await profiles.findOne({ id });
    return profile ? (withoutMongoId(profile) as PatternProfile) : null;
  }

  async listGenerations(userId: number): Promise<GeneratedDocument[]> {
    const documents = await (await this.collection<GeneratedDocument & MongoDocument>("generatedDocuments"))
      .find({ userId })
      .sort({ updatedAt: -1 })
      .toArray();
    return documents.map((document) => withoutMongoId(document) as GeneratedDocument);
  }

  async createGeneration(input: {
    userId: number;
    profileId: number;
    title: string;
    topic: string;
    workType: string;
    instructions: string;
    content: string;
    status: string;
    quality: Quality;
  }): Promise<GeneratedDocument> {
    const document: GeneratedDocument = {
      id: await this.nextId("generatedDocuments"),
      ...input,
      createdAt: now(),
      updatedAt: now(),
    };
    await (await this.collection<GeneratedDocument & MongoDocument>("generatedDocuments")).insertOne(document);
    return document;
  }

  async getOwnedGeneration(userId: number, id: number): Promise<GeneratedDocument | null> {
    const document = await (await this.collection<GeneratedDocument & MongoDocument>("generatedDocuments")).findOne({ id, userId });
    return document ? (withoutMongoId(document) as GeneratedDocument) : null;
  }

  async updateGeneration(id: number, values: Partial<Pick<GeneratedDocument, "title" | "content" | "status" | "quality">>): Promise<GeneratedDocument | null> {
    const documents = await this.collection<GeneratedDocument & MongoDocument>("generatedDocuments");
    const updatedAt = now();
    await documents.updateOne({ id }, { $set: { ...values, updatedAt } });
    const document = await documents.findOne({ id });
    return document ? (withoutMongoId(document) as GeneratedDocument) : null;
  }

  async addEvaluation(input: Omit<Evaluation, "id" | "createdAt">): Promise<Evaluation> {
    const evaluation: Evaluation = { id: await this.nextId("evaluations"), ...input, createdAt: now() };
    await (await this.collection<Evaluation & MongoDocument>("evaluations")).insertOne(evaluation);
    return evaluation;
  }
}

class PostgresPatternRepository implements PatternRepository {
  readonly provider = "postgres" as const;

  async ensureUser(clerkUserId: string): Promise<User> {
    const db = getPostgresDb();
    const [user] = await db.insert(usersTable).values({ clerkUserId }).onConflictDoUpdate({
      target: usersTable.clerkUserId,
      set: { clerkUserId },
    }).returning();
    return user;
  }

  async getDashboard(userId: number): Promise<DashboardData> {
    const db = getPostgresDb();
    const [sessionRows, profileRows, generationRows, exampleRows] = await Promise.all([
      db.select({ value: count() }).from(learningSessionsTable).where(eq(learningSessionsTable.userId, userId)),
      db.select({ value: count() }).from(patternProfilesTable).innerJoin(learningSessionsTable, eq(patternProfilesTable.sessionId, learningSessionsTable.id)).where(eq(learningSessionsTable.userId, userId)),
      db.select({ value: count() }).from(generatedDocumentsTable).where(eq(generatedDocumentsTable.userId, userId)),
      db.select({ value: count() }).from(exampleDocumentsTable).innerJoin(learningSessionsTable, eq(exampleDocumentsTable.sessionId, learningSessionsTable.id)).where(eq(learningSessionsTable.userId, userId)),
    ]);
    const recentActivity = await db.select({
      id: generatedDocumentsTable.id,
      label: generatedDocumentsTable.title,
      detail: generatedDocumentsTable.workType,
      createdAt: generatedDocumentsTable.createdAt,
    }).from(generatedDocumentsTable).where(eq(generatedDocumentsTable.userId, userId)).orderBy(desc(generatedDocumentsTable.createdAt)).limit(5);
    return {
      sessions: Number(sessionRows[0]?.value || 0),
      examples: Number(exampleRows[0]?.value || 0),
      profiles: Number(profileRows[0]?.value || 0),
      generations: Number(generationRows[0]?.value || 0),
      recentActivity,
    };
  }

  async listSessions(userId: number) {
    const db = getPostgresDb();
    return db.select().from(learningSessionsTable).where(eq(learningSessionsTable.userId, userId)).orderBy(desc(learningSessionsTable.updatedAt));
  }

  async createSession(userId: number, title: string) {
    const db = getPostgresDb();
    const [session] = await db.insert(learningSessionsTable).values({ userId, title }).returning();
    return session;
  }

  async getSession(userId: number, sessionId: number) {
    const db = getPostgresDb();
    const [session] = await db.select().from(learningSessionsTable).where(and(eq(learningSessionsTable.id, sessionId), eq(learningSessionsTable.userId, userId)));
    return session || null;
  }

  async listExamples(sessionId: number) {
    const db = getPostgresDb();
    return db.select().from(exampleDocumentsTable).where(eq(exampleDocumentsTable.sessionId, sessionId)).orderBy(desc(exampleDocumentsTable.createdAt));
  }

  async addExample(input: Parameters<PatternRepository["addExample"]>[0]) {
    const db = getPostgresDb();
    const [example] = await db.insert(exampleDocumentsTable).values(input).returning();
    return example;
  }

  async updateExample(id: number, values: Partial<Pick<ExampleDocument, "content" | "processingStatus">>) {
    const db = getPostgresDb();
    const [example] = await db.update(exampleDocumentsTable).set(values).where(eq(exampleDocumentsTable.id, id)).returning();
    return example || null;
  }

  async updateSessionStatus(id: number, status: string) {
    const db = getPostgresDb();
    const [session] = await db.update(learningSessionsTable).set({ status, updatedAt: now() }).where(eq(learningSessionsTable.id, id)).returning();
    return session || null;
  }

  async getProfileForSession(sessionId: number) {
    const db = getPostgresDb();
    const [profile] = await db.select().from(patternProfilesTable).where(eq(patternProfilesTable.sessionId, sessionId)).orderBy(desc(patternProfilesTable.updatedAt)).limit(1);
    return profile || null;
  }

  async upsertProfile(sessionId: number, values: Omit<PatternProfile, "id" | "sessionId" | "createdAt" | "updatedAt">) {
    const db = getPostgresDb();
    const existing = await this.getProfileForSession(sessionId);
    if (existing) {
      const [profile] = await db.update(patternProfilesTable).set({ ...values, updatedAt: now() }).where(eq(patternProfilesTable.id, existing.id)).returning();
      return profile;
    }
    const [profile] = await db.insert(patternProfilesTable).values({ sessionId, ...values }).returning();
    return profile;
  }

  async getOwnedProfile(userId: number, profileId: number) {
    const db = getPostgresDb();
    const [row] = await db.select({ profile: patternProfilesTable }).from(patternProfilesTable).innerJoin(learningSessionsTable, eq(patternProfilesTable.sessionId, learningSessionsTable.id)).where(and(eq(patternProfilesTable.id, profileId), eq(learningSessionsTable.userId, userId)));
    return row?.profile || null;
  }

  async listProfiles(userId: number) {
    const db = getPostgresDb();
    const rows = await db.select({ profile: patternProfilesTable }).from(patternProfilesTable).innerJoin(learningSessionsTable, eq(patternProfilesTable.sessionId, learningSessionsTable.id)).where(eq(learningSessionsTable.userId, userId)).orderBy(desc(patternProfilesTable.updatedAt));
    return rows.map((row) => row.profile);
  }

  async updateProfile(id: number, values: Parameters<PatternRepository["updateProfile"]>[1]) {
    const db = getPostgresDb();
    const [profile] = await db.update(patternProfilesTable).set({ ...values, updatedAt: now() }).where(eq(patternProfilesTable.id, id)).returning();
    return profile || null;
  }

  async listGenerations(userId: number) {
    const db = getPostgresDb();
    return db.select().from(generatedDocumentsTable).where(eq(generatedDocumentsTable.userId, userId)).orderBy(desc(generatedDocumentsTable.updatedAt));
  }

  async createGeneration(input: Parameters<PatternRepository["createGeneration"]>[0]) {
    const db = getPostgresDb();
    const [document] = await db.insert(generatedDocumentsTable).values(input).returning();
    return document;
  }

  async getOwnedGeneration(userId: number, id: number) {
    const db = getPostgresDb();
    const [document] = await db.select().from(generatedDocumentsTable).where(and(eq(generatedDocumentsTable.id, id), eq(generatedDocumentsTable.userId, userId)));
    return document || null;
  }

  async updateGeneration(id: number, values: Parameters<PatternRepository["updateGeneration"]>[1]) {
    const db = getPostgresDb();
    const [document] = await db.update(generatedDocumentsTable).set({ ...values, updatedAt: now() }).where(eq(generatedDocumentsTable.id, id)).returning();
    return document || null;
  }

  async addEvaluation(input: Omit<Evaluation, "id" | "createdAt">) {
    const db = getPostgresDb();
    const [evaluation] = await db.insert(evaluationsTable).values(input).returning();
    return evaluation;
  }
}

const configuredProvider = (process.env.DATABASE_PROVIDER ||
  (process.env.MONGODB_URI ? "mongodb" : "postgres")) as DatabaseProviderName;

if (configuredProvider !== "mongodb" && configuredProvider !== "postgres") {
  throw new Error("DATABASE_PROVIDER must be either mongodb or postgres.");
}

export const databaseProvider: DatabaseProviderName = configuredProvider;
export const repository: PatternRepository =
  configuredProvider === "mongodb"
    ? new MongoPatternRepository()
    : new PostgresPatternRepository();
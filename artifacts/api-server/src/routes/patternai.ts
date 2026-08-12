import { Router, type IRouter } from "express";
import { and, count, desc, eq, inArray } from "drizzle-orm";
import {
  db,
  exampleDocumentsTable,
  generatedDocumentsTable,
  evaluationsTable,
  learningSessionsTable,
  patternProfilesTable,
} from "@workspace/db";
import {
  AddExampleBody,
  AddExampleParams,
  AddExampleResponse,
  AnalyzeSessionParams,
  AnalyzeSessionResponse,
  ApplySectionActionBody,
  ApplySectionActionParams,
  ApplySectionActionResponse,
  CreateGenerationBody,
  CreateGenerationResponse,
  CreateSessionBody,
  CreateSessionResponse,
  GetDashboardResponse,
  GetSessionParams,
  GetSessionResponse,
  ListGenerationsResponse,
  ListProfilesResponse,
  ListSessionsResponse,
  UpdateGenerationBody,
  UpdateGenerationParams,
  UpdateGenerationResponse,
  UpdateProfileBody,
  UpdateProfileParams,
  UpdateProfileResponse,
  SaveProfileParams,
  SaveProfileResponse,
} from "@workspace/api-zod";
import { aiProvider, type PatternProfileData, type QualityResult } from "../lib/aiProvider";
import { extractDocumentText } from "../lib/documentParser";
import { ObjectStorageService } from "../lib/objectStorage";
import { localUserId, requireAuth } from "../middlewares/auth";

const router: IRouter = Router();
const storage = new ObjectStorageService();

function asProfileData(value: Record<string, unknown>): PatternProfileData {
  return {
    structure: (value.structure || {}) as Record<string, unknown>,
    writingStyle: (value.writingStyle || {}) as Record<string, unknown>,
    formatting: (value.formatting || {}) as Record<string, unknown>,
    depth: (value.depth || {}) as Record<string, unknown>,
    reasoningPatterns: (value.reasoningPatterns || {}) as Record<string, unknown>,
    methodology: (value.methodology || {}) as Record<string, unknown>,
  };
}

function asQuality(value: unknown): QualityResult {
  const source = (value || {}) as Record<string, unknown>;
  return {
    patternMatch: Number(source.patternMatch) || 0,
    topicCompliance: Number(source.topicCompliance) || 0,
    originality: Number(source.originality) || 0,
    completeness: Number(source.completeness) || 0,
    notes: Array.isArray(source.notes) ? source.notes.filter((item): item is string => typeof item === "string") : [],
  };
}

function profileSummary(profile: PatternProfileData): string {
  const structure = profile.structure;
  const style = profile.writingStyle;
  const depth = profile.depth;
  const formatting = profile.formatting;
  const reasoning = profile.reasoningPatterns;
  const first = (value: Record<string, unknown>, keys: string[]) => {
    for (const key of keys) if (typeof value[key] === "string") return value[key] as string;
    return "";
  };
  return [
    first(structure, ["summary", "organization", "description"]) || "A deliberate, repeatable document structure.",
    first(style, ["summary", "tone", "formality"]) || "A consistent professional writing voice.",
    first(depth, ["summary", "level", "description"]) || "Moderate, well-supported depth.",
    first(formatting, ["summary", "description"]) || "Clear hierarchy and scannable formatting.",
    first(reasoning, ["summary", "sequence", "pattern"]) || "A coherent progression from problem to conclusion.",
  ].join(" ");
}

async function getOwnedProfile(userId: number, id: number) {
  const [profile] = await db
    .select({ profile: patternProfilesTable })
    .from(patternProfilesTable)
    .innerJoin(learningSessionsTable, eq(patternProfilesTable.sessionId, learningSessionsTable.id))
    .where(and(eq(patternProfilesTable.id, id), eq(learningSessionsTable.userId, userId)));
  return profile?.profile;
}

async function getSourceExcerpts(profileId: number): Promise<string[]> {
  const [profile] = await db.select().from(patternProfilesTable).where(eq(patternProfilesTable.id, profileId));
  if (!profile) return [];
  const examples = await db.select().from(exampleDocumentsTable).where(eq(exampleDocumentsTable.sessionId, profile.sessionId));
  return examples
    .map((example) => example.content.trim().slice(0, 1800))
    .filter(Boolean);
}

router.use(requireAuth);

router.get("/dashboard", async (req, res): Promise<void> => {
  const userId = localUserId(req);
  const [sessionRows, profileRows, generationRows, exampleRows] = await Promise.all([
    db.select({ value: count() }).from(learningSessionsTable).where(eq(learningSessionsTable.userId, userId)),
    db.select({ value: count() }).from(patternProfilesTable).innerJoin(learningSessionsTable, eq(patternProfilesTable.sessionId, learningSessionsTable.id)).where(eq(learningSessionsTable.userId, userId)),
    db.select({ value: count() }).from(generatedDocumentsTable).where(eq(generatedDocumentsTable.userId, userId)),
    db.select({ value: count() }).from(exampleDocumentsTable).innerJoin(learningSessionsTable, eq(exampleDocumentsTable.sessionId, learningSessionsTable.id)).where(eq(learningSessionsTable.userId, userId)),
  ]);
  const activities = await db
    .select({ id: generatedDocumentsTable.id, label: generatedDocumentsTable.title, detail: generatedDocumentsTable.workType, createdAt: generatedDocumentsTable.createdAt })
    .from(generatedDocumentsTable)
    .where(eq(generatedDocumentsTable.userId, userId))
    .orderBy(desc(generatedDocumentsTable.createdAt))
    .limit(5);
  res.json(GetDashboardResponse.parse({
    sessions: Number(sessionRows[0]?.value || 0),
    examples: Number(exampleRows[0]?.value || 0),
    profiles: Number(profileRows[0]?.value || 0),
    generations: Number(generationRows[0]?.value || 0),
    recentActivity: activities,
  }));
});

router.get("/sessions", async (req, res): Promise<void> => {
  const sessions = await db.select().from(learningSessionsTable).where(eq(learningSessionsTable.userId, localUserId(req))).orderBy(desc(learningSessionsTable.updatedAt));
  const ids = sessions.map((session) => session.id);
  const counts = ids.length
    ? await db.select({ sessionId: exampleDocumentsTable.sessionId, value: count() }).from(exampleDocumentsTable).where(inArray(exampleDocumentsTable.sessionId, ids)).groupBy(exampleDocumentsTable.sessionId)
    : [];
  const countMap = new Map(counts.map((item) => [item.sessionId, Number(item.value)]));
  res.json(ListSessionsResponse.parse(sessions.map((session) => ({ ...session, exampleCount: countMap.get(session.id) || 0 }))));
});

router.post("/sessions", async (req, res): Promise<void> => {
  const parsed = CreateSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [session] = await db.insert(learningSessionsTable).values({ userId: localUserId(req), title: parsed.data.title }).returning();
  res.status(201).json(CreateSessionResponse.parse({ ...session, exampleCount: 0 }));
});

router.get("/sessions/:id", async (req, res): Promise<void> => {
  const params = GetSessionParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const [session] = await db.select().from(learningSessionsTable).where(and(eq(learningSessionsTable.id, params.data.id), eq(learningSessionsTable.userId, localUserId(req))));
  if (!session) { res.status(404).json({ error: "Learning session not found" }); return; }
  const examples = await db.select().from(exampleDocumentsTable).where(eq(exampleDocumentsTable.sessionId, session.id)).orderBy(desc(exampleDocumentsTable.createdAt));
  const [profile] = await db.select().from(patternProfilesTable).where(eq(patternProfilesTable.sessionId, session.id)).orderBy(desc(patternProfilesTable.updatedAt)).limit(1);
  res.json(GetSessionResponse.parse({ ...session, exampleCount: examples.length, examples, profile: profile || null }));
});

router.post("/sessions/:id/examples", async (req, res): Promise<void> => {
  const params = AddExampleParams.safeParse(req.params);
  const parsed = AddExampleBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Invalid example" }); return; }
  const [session] = await db.select().from(learningSessionsTable).where(and(eq(learningSessionsTable.id, params.data.id), eq(learningSessionsTable.userId, localUserId(req))));
  if (!session) { res.status(404).json({ error: "Learning session not found" }); return; }
  const [example] = await db.insert(exampleDocumentsTable).values({
    sessionId: session.id,
    filename: parsed.data.filename,
    fileType: parsed.data.fileType,
    content: parsed.data.content,
    objectPath: parsed.data.objectPath || null,
    processingStatus: parsed.data.content ? "ready" : "queued",
  }).returning();
  res.status(201).json(AddExampleResponse.parse(example));
});

router.post("/sessions/:id/analyze", async (req, res): Promise<void> => {
  const params = AnalyzeSessionParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const [session] = await db.select().from(learningSessionsTable).where(and(eq(learningSessionsTable.id, params.data.id), eq(learningSessionsTable.userId, localUserId(req))));
  if (!session) { res.status(404).json({ error: "Learning session not found" }); return; }
  const examples = await db.select().from(exampleDocumentsTable).where(eq(exampleDocumentsTable.sessionId, session.id));
  if (!examples.length) { res.status(400).json({ error: "Upload at least one example before analyzing" }); return; }

  const documents: string[] = [];
  for (const example of examples) {
    let content = example.content;
    if (!content && example.objectPath) {
      const file = await storage.getObjectEntityFile(example.objectPath);
      const [buffer] = await file.download();
      content = await extractDocumentText(buffer, example.fileType);
      await db.update(exampleDocumentsTable).set({ content, processingStatus: "ready" }).where(eq(exampleDocumentsTable.id, example.id));
    }
    if (content) documents.push(`DOCUMENT: ${example.filename}\n${content.slice(0, 14000)}`);
  }
  if (!documents.length) { res.status(400).json({ error: "The examples could not be parsed" }); return; }
  await db.update(learningSessionsTable).set({ status: "analyzing" }).where(eq(learningSessionsTable.id, session.id));
  const analysis = await aiProvider.analyze(documents.join("\n\n---\n\n").slice(0, 52000));
  const profileData = await aiProvider.extractPatterns(analysis);
  const [existing] = await db.select().from(patternProfilesTable).where(eq(patternProfilesTable.sessionId, session.id)).limit(1);
  const profile = existing
    ? (await db.update(patternProfilesTable).set({ summary: profileSummary(profileData), ...profileData, updatedAt: new Date() }).where(eq(patternProfilesTable.id, existing.id)).returning())[0]
    : (await db.insert(patternProfilesTable).values({ sessionId: session.id, name: `${session.title} profile`, summary: profileSummary(profileData), ...profileData }).returning())[0];
  await db.update(learningSessionsTable).set({ status: "analyzed" }).where(eq(learningSessionsTable.id, session.id));
  res.json(AnalyzeSessionResponse.parse(profile));
});

router.get("/profiles", async (req, res): Promise<void> => {
  const profiles = await db.select({ profile: patternProfilesTable }).from(patternProfilesTable).innerJoin(learningSessionsTable, eq(patternProfilesTable.sessionId, learningSessionsTable.id)).where(eq(learningSessionsTable.userId, localUserId(req))).orderBy(desc(patternProfilesTable.updatedAt));
  res.json(ListProfilesResponse.parse(profiles.map((item) => item.profile)));
});

router.patch("/profiles/:id", async (req, res): Promise<void> => {
  const params = UpdateProfileParams.safeParse(req.params);
  const parsed = UpdateProfileBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Invalid profile update" }); return; }
  const profile = await getOwnedProfile(localUserId(req), params.data.id);
  if (!profile) { res.status(404).json({ error: "Pattern profile not found" }); return; }
  const [updated] = await db.update(patternProfilesTable).set({ ...parsed.data, updatedAt: new Date() }).where(eq(patternProfilesTable.id, profile.id)).returning();
  res.json(UpdateProfileResponse.parse(updated));
});

router.post("/profiles/:id/save", async (req, res): Promise<void> => {
  const params = SaveProfileParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: params.error.message }); return; }
  const profile = await getOwnedProfile(localUserId(req), params.data.id);
  if (!profile) { res.status(404).json({ error: "Pattern profile not found" }); return; }
  const [updated] = await db.update(patternProfilesTable).set({ isSaved: true, updatedAt: new Date() }).where(eq(patternProfilesTable.id, profile.id)).returning();
  res.json(SaveProfileResponse.parse(updated));
});

router.get("/generations", async (req, res): Promise<void> => {
  const generations = await db.select().from(generatedDocumentsTable).where(eq(generatedDocumentsTable.userId, localUserId(req))).orderBy(desc(generatedDocumentsTable.updatedAt));
  res.json(ListGenerationsResponse.parse(generations.map((item) => ({ ...item, quality: asQuality(item.quality) }))));
});

router.post("/generations", async (req, res): Promise<void> => {
  const parsed = CreateGenerationBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.message }); return; }
  const profile = await getOwnedProfile(localUserId(req), parsed.data.profileId);
  if (!profile) { res.status(404).json({ error: "Pattern profile not found" }); return; }
  let generated = await aiProvider.generate({ topic: parsed.data.topic, workType: parsed.data.workType, instructions: parsed.data.instructions, profile: asProfileData(profile) });
  const excerpts = await getSourceExcerpts(profile.id);
  let quality = await aiProvider.evaluate({ topic: parsed.data.topic, content: generated.content, profile: asProfileData(profile), sourceExcerpts: excerpts });
  if (quality.originality < 85) {
    generated = await aiProvider.generate({ topic: parsed.data.topic, workType: parsed.data.workType, instructions: `${parsed.data.instructions}\n\nOriginality requirement: rewrite any distinctive phrasing or examples; use fresh reasoning and no source-specific claims.`, profile: asProfileData(profile) });
    quality = await aiProvider.evaluate({ topic: parsed.data.topic, content: generated.content, profile: asProfileData(profile), sourceExcerpts: excerpts });
  }
  const [document] = await db.insert(generatedDocumentsTable).values({
    userId: localUserId(req), profileId: profile.id, title: generated.title, topic: parsed.data.topic, workType: parsed.data.workType,
    instructions: parsed.data.instructions, content: generated.content, status: "ready", quality,
  }).returning();
  await db.insert(evaluationsTable).values({ generatedDocumentId: document.id, ...quality, notes: quality.notes });
  res.status(201).json(CreateGenerationResponse.parse({ ...document, quality }));
});

router.patch("/generations/:id", async (req, res): Promise<void> => {
  const params = UpdateGenerationParams.safeParse(req.params);
  const parsed = UpdateGenerationBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Invalid document update" }); return; }
  const [document] = await db.update(generatedDocumentsTable).set({ title: parsed.data.title, content: parsed.data.content, status: "edited", updatedAt: new Date() }).where(and(eq(generatedDocumentsTable.id, params.data.id), eq(generatedDocumentsTable.userId, localUserId(req)))).returning();
  if (!document) { res.status(404).json({ error: "Generated document not found" }); return; }
  res.json(UpdateGenerationResponse.parse({ ...document, quality: asQuality(document.quality) }));
});

router.post("/generations/:id/section-action", async (req, res): Promise<void> => {
  const params = ApplySectionActionParams.safeParse(req.params);
  const parsed = ApplySectionActionBody.safeParse(req.body);
  if (!params.success || !parsed.success) { res.status(400).json({ error: "Invalid section action" }); return; }
  const [document] = await db.select().from(generatedDocumentsTable).where(and(eq(generatedDocumentsTable.id, params.data.id), eq(generatedDocumentsTable.userId, localUserId(req))));
  if (!document) { res.status(404).json({ error: "Generated document not found" }); return; }
  const profile = await getOwnedProfile(localUserId(req), document.profileId);
  if (!profile) { res.status(404).json({ error: "Pattern profile not found" }); return; }
  const revised = await aiProvider.generate({
    topic: document.topic,
    workType: document.workType,
    instructions: `${document.instructions}\nApply ${parsed.data.action} to the section named "${parsed.data.section}". ${parsed.data.instruction || ""}\nPreserve all other sections and return the complete document.`,
    profile: asProfileData(profile),
  });
  const quality = await aiProvider.evaluate({ topic: document.topic, content: revised.content, profile: asProfileData(profile), sourceExcerpts: await getSourceExcerpts(profile.id) });
  const [updated] = await db.update(generatedDocumentsTable).set({ title: revised.title || document.title, content: revised.content, status: "edited", quality, updatedAt: new Date() }).where(eq(generatedDocumentsTable.id, document.id)).returning();
  await db.insert(evaluationsTable).values({ generatedDocumentId: document.id, ...quality, notes: quality.notes });
  res.json(ApplySectionActionResponse.parse({ ...updated, quality }));
});

export default router;
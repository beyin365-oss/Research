import { Router, type IRouter } from "express";
import { repository } from "@workspace/db";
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
    notes: Array.isArray(source.notes)
      ? source.notes.filter((item): item is string => typeof item === "string")
      : [],
  };
}

function profileSummary(profile: PatternProfileData): string {
  const first = (value: Record<string, unknown>, keys: string[]) => {
    for (const key of keys) if (typeof value[key] === "string") return value[key] as string;
    return "";
  };
  return [
    first(profile.structure, ["summary", "organization", "description"]) || "A deliberate, repeatable document structure.",
    first(profile.writingStyle, ["summary", "tone", "formality"]) || "A consistent professional writing voice.",
    first(profile.depth, ["summary", "level", "description"]) || "Moderate, well-supported depth.",
    first(profile.formatting, ["summary", "description"]) || "Clear hierarchy and scannable formatting.",
    first(profile.reasoningPatterns, ["summary", "sequence", "pattern"]) || "A coherent progression from problem to conclusion.",
  ].join(" ");
}

async function getSourceExcerpts(userId: number, profileId: number): Promise<string[]> {
  const profile = await repository.getOwnedProfile(userId, profileId);
  if (!profile) return [];
  const examples = await repository.listExamples(profile.sessionId);
  return examples.map((example) => example.content.trim().slice(0, 1800)).filter(Boolean);
}

router.use(requireAuth);

router.get("/dashboard", async (req, res): Promise<void> => {
  res.json(GetDashboardResponse.parse(await repository.getDashboard(localUserId(req))));
});

router.get("/sessions", async (req, res): Promise<void> => {
  const sessions = await repository.listSessions(localUserId(req));
  const withCounts = await Promise.all(sessions.map(async (session) => ({
    ...session,
    exampleCount: (await repository.listExamples(session.id)).length,
  })));
  res.json(ListSessionsResponse.parse(withCounts));
});

router.post("/sessions", async (req, res): Promise<void> => {
  const parsed = CreateSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const session = await repository.createSession(localUserId(req), parsed.data.title);
  res.status(201).json(CreateSessionResponse.parse({ ...session, exampleCount: 0 }));
});

router.get("/sessions/:id", async (req, res): Promise<void> => {
  const params = GetSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const session = await repository.getSession(localUserId(req), params.data.id);
  if (!session) {
    res.status(404).json({ error: "Learning session not found" });
    return;
  }
  const examples = await repository.listExamples(session.id);
  const profile = await repository.getProfileForSession(session.id);
  res.json(GetSessionResponse.parse({ ...session, exampleCount: examples.length, examples, profile }));
});

router.post("/sessions/:id/examples", async (req, res): Promise<void> => {
  const params = AddExampleParams.safeParse(req.params);
  const parsed = AddExampleBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Invalid example" });
    return;
  }
  const session = await repository.getSession(localUserId(req), params.data.id);
  if (!session) {
    res.status(404).json({ error: "Learning session not found" });
    return;
  }
  const example = await repository.addExample({
    sessionId: session.id,
    filename: parsed.data.filename,
    fileType: parsed.data.fileType,
    content: parsed.data.content,
    objectPath: parsed.data.objectPath || null,
    processingStatus: parsed.data.content ? "ready" : "queued",
  });
  res.status(201).json(AddExampleResponse.parse(example));
});

router.post("/sessions/:id/analyze", async (req, res): Promise<void> => {
  const params = AnalyzeSessionParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const session = await repository.getSession(localUserId(req), params.data.id);
  if (!session) {
    res.status(404).json({ error: "Learning session not found" });
    return;
  }
  const examples = await repository.listExamples(session.id);
  if (!examples.length) {
    res.status(400).json({ error: "Upload at least one example before analyzing" });
    return;
  }

  const documents: string[] = [];
  for (const example of examples) {
    let content = example.content;
    if (!content && example.objectPath) {
      const file = await storage.getObjectEntityFile(example.objectPath);
      const [buffer] = await file.download();
      content = await extractDocumentText(buffer, example.fileType);
      await repository.updateExample(example.id, { content, processingStatus: "ready" });
    }
    if (content) documents.push(`DOCUMENT: ${example.filename}\n${content.slice(0, 14000)}`);
  }
  if (!documents.length) {
    res.status(400).json({ error: "The examples could not be parsed" });
    return;
  }

  await repository.updateSessionStatus(session.id, "analyzing");
  const analysis = await aiProvider.analyze(documents.join("\n\n---\n\n").slice(0, 52000));
  const profileData = await aiProvider.extractPatterns(analysis);
  const existingProfile = await repository.getProfileForSession(session.id);
  const profile = await repository.upsertProfile(session.id, {
    name: `${session.title} profile`,
    summary: profileSummary(profileData),
    ...profileData,
    isSaved: existingProfile?.isSaved ?? false,
  });
  await repository.updateSessionStatus(session.id, "analyzed");
  res.json(AnalyzeSessionResponse.parse(profile));
});

router.get("/profiles", async (req, res): Promise<void> => {
  res.json(ListProfilesResponse.parse(await repository.listProfiles(localUserId(req))));
});

router.patch("/profiles/:id", async (req, res): Promise<void> => {
  const params = UpdateProfileParams.safeParse(req.params);
  const parsed = UpdateProfileBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Invalid profile update" });
    return;
  }
  const profile = await repository.getOwnedProfile(localUserId(req), params.data.id);
  if (!profile) {
    res.status(404).json({ error: "Pattern profile not found" });
    return;
  }
  const updated = await repository.updateProfile(profile.id, parsed.data);
  res.json(UpdateProfileResponse.parse(updated));
});

router.post("/profiles/:id/save", async (req, res): Promise<void> => {
  const params = SaveProfileParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const profile = await repository.getOwnedProfile(localUserId(req), params.data.id);
  if (!profile) {
    res.status(404).json({ error: "Pattern profile not found" });
    return;
  }
  const updated = await repository.updateProfile(profile.id, { isSaved: true });
  res.json(SaveProfileResponse.parse(updated));
});

router.get("/generations", async (req, res): Promise<void> => {
  const generations = await repository.listGenerations(localUserId(req));
  res.json(ListGenerationsResponse.parse(generations.map((item) => ({ ...item, quality: asQuality(item.quality) }))));
});

router.post("/generations", async (req, res): Promise<void> => {
  const parsed = CreateGenerationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const profile = await repository.getOwnedProfile(localUserId(req), parsed.data.profileId);
  if (!profile) {
    res.status(404).json({ error: "Pattern profile not found" });
    return;
  }
  let generated = await aiProvider.generate({
    topic: parsed.data.topic,
    workType: parsed.data.workType,
    instructions: parsed.data.instructions,
    profile: asProfileData(profile),
  });
  const excerpts = await getSourceExcerpts(localUserId(req), profile.id);
  let quality = await aiProvider.evaluate({
    topic: parsed.data.topic,
    content: generated.content,
    profile: asProfileData(profile),
    sourceExcerpts: excerpts,
  });
  if (quality.originality < 85) {
    generated = await aiProvider.generate({
      topic: parsed.data.topic,
      workType: parsed.data.workType,
      instructions: `${parsed.data.instructions}\n\nOriginality requirement: rewrite any distinctive phrasing or examples; use fresh reasoning and no source-specific claims.`,
      profile: asProfileData(profile),
    });
    quality = await aiProvider.evaluate({
      topic: parsed.data.topic,
      content: generated.content,
      profile: asProfileData(profile),
      sourceExcerpts: excerpts,
    });
  }
  const document = await repository.createGeneration({
    userId: localUserId(req),
    profileId: profile.id,
    title: generated.title,
    topic: parsed.data.topic,
    workType: parsed.data.workType,
    instructions: parsed.data.instructions,
    content: generated.content,
    status: "ready",
    quality,
  });
  await repository.addEvaluation({ generatedDocumentId: document.id, ...quality, notes: quality.notes });
  res.status(201).json(CreateGenerationResponse.parse({ ...document, quality }));
});

router.patch("/generations/:id", async (req, res): Promise<void> => {
  const params = UpdateGenerationParams.safeParse(req.params);
  const parsed = UpdateGenerationBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Invalid document update" });
    return;
  }
  const document = await repository.getOwnedGeneration(localUserId(req), params.data.id);
  if (!document) {
    res.status(404).json({ error: "Generated document not found" });
    return;
  }
  const updated = await repository.updateGeneration(document.id, {
    title: parsed.data.title,
    content: parsed.data.content,
    status: "edited",
  });
  res.json(UpdateGenerationResponse.parse({ ...updated, quality: asQuality(updated?.quality) }));
});

router.post("/generations/:id/section-action", async (req, res): Promise<void> => {
  const params = ApplySectionActionParams.safeParse(req.params);
  const parsed = ApplySectionActionBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Invalid section action" });
    return;
  }
  const document = await repository.getOwnedGeneration(localUserId(req), params.data.id);
  if (!document) {
    res.status(404).json({ error: "Generated document not found" });
    return;
  }
  const profile = await repository.getOwnedProfile(localUserId(req), document.profileId);
  if (!profile) {
    res.status(404).json({ error: "Pattern profile not found" });
    return;
  }
  const revised = await aiProvider.generate({
    topic: document.topic,
    workType: document.workType,
    instructions: `${document.instructions}\nApply ${parsed.data.action} to the section named "${parsed.data.section}". ${parsed.data.instruction || ""}\nPreserve all other sections and return the complete document.`,
    profile: asProfileData(profile),
  });
  const quality = await aiProvider.evaluate({
    topic: document.topic,
    content: revised.content,
    profile: asProfileData(profile),
    sourceExcerpts: await getSourceExcerpts(localUserId(req), profile.id),
  });
  const updated = await repository.updateGeneration(document.id, {
    title: revised.title || document.title,
    content: revised.content,
    status: "edited",
    quality,
  });
  await repository.addEvaluation({ generatedDocumentId: document.id, ...quality, notes: quality.notes });
  res.json(ApplySectionActionResponse.parse({ ...updated, quality }));
});

export default router;
import OpenAI from "openai";

export type PatternProfileData = {
  structure: Record<string, unknown>;
  writingStyle: Record<string, unknown>;
  formatting: Record<string, unknown>;
  depth: Record<string, unknown>;
  reasoningPatterns: Record<string, unknown>;
  methodology: Record<string, unknown>;
};

export type QualityResult = {
  patternMatch: number;
  topicCompliance: number;
  originality: number;
  completeness: number;
  notes: string[];
};

export interface AIProvider {
  analyze(input: string): Promise<Record<string, unknown>>;
  extractPatterns(analysis: Record<string, unknown>): Promise<PatternProfileData>;
  generate(input: { topic: string; workType: string; instructions: string; profile: PatternProfileData }): Promise<{ title: string; content: string }>;
  evaluate(input: { topic: string; content: string; profile: PatternProfileData; sourceExcerpts: string[] }): Promise<QualityResult>;
}

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL || "gpt-4.1-mini";

async function jsonCompletion(system: string, user: string): Promise<Record<string, unknown>> {
  const response = await openai.chat.completions.create({
    model: MODEL,
    response_format: { type: "json_object" },
    max_tokens: 8192,
    messages: [{ role: "system", content: system }, { role: "user", content: user }],
  });
  const content = response.choices[0]?.message?.content;
  if (!content) throw new Error("AI returned an empty response");
  return JSON.parse(content) as Record<string, unknown>;
}

export const aiProvider: AIProvider = {
  async analyze(input) {
    return jsonCompletion(
      "You analyze documents for transferable construction patterns, never for copying. Return JSON only. Focus on structure, style, formatting, depth, reasoning, and methodology. Do not reproduce distinctive phrases or source claims.",
      `Analyze these examples as a corpus. Treat their subject matter as irrelevant source content and describe only how the work is made.\n\n${input}`,
    );
  },
  async extractPatterns(analysis) {
    const result = await jsonCompletion(
      "Convert analysis into a reusable Pattern Profile. Return JSON only with exactly these keys: structure, writingStyle, formatting, depth, reasoningPatterns, methodology. Each value should be a useful object with concise human-readable fields. Never include copied source sentences.",
      JSON.stringify(analysis),
    );
    return {
      structure: (result.structure || {}) as Record<string, unknown>,
      writingStyle: (result.writingStyle || {}) as Record<string, unknown>,
      formatting: (result.formatting || {}) as Record<string, unknown>,
      depth: (result.depth || {}) as Record<string, unknown>,
      reasoningPatterns: (result.reasoningPatterns || {}) as Record<string, unknown>,
      methodology: (result.methodology || {}) as Record<string, unknown>,
    };
  },
  async generate({ topic, workType, instructions, profile }) {
    const result = await jsonCompletion(
      "You create original work. Transfer the construction patterns in the profile, but never copy or paraphrase source material. The new topic is the only source of subject matter. Return JSON with title and content. Use the requested work type and make the document complete.",
      `New topic: ${topic}\nWork type: ${workType}\nAdditional instructions: ${instructions || "None"}\nPattern Profile (how to write, not what to say): ${JSON.stringify(profile)}`,
    );
    return {
      title: typeof result.title === "string" ? result.title : topic,
      content: typeof result.content === "string" ? result.content : "",
    };
  },
  async evaluate({ topic, content, profile, sourceExcerpts }) {
    const result = await jsonCompletion(
      "Evaluate generated work against the new topic and a pattern profile. Check originality against source excerpts. Return JSON only with integer percentages from 0-100: patternMatch, topicCompliance, originality, completeness, and a notes array. If originality is below 85, identify weak sections in notes.",
      `Topic: ${topic}\nProfile: ${JSON.stringify(profile)}\nGenerated work:\n${content}\n\nSource excerpts used only for similarity checking (do not suggest copying):\n${sourceExcerpts.join("\n---\n")}`,
    );
    return {
      patternMatch: Math.round(Number(result.patternMatch) || 0),
      topicCompliance: Math.round(Number(result.topicCompliance) || 0),
      originality: Math.round(Number(result.originality) || 0),
      completeness: Math.round(Number(result.completeness) || 0),
      notes: Array.isArray(result.notes) ? result.notes.filter((item): item is string => typeof item === "string") : [],
    };
  },
};
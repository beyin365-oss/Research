import type { PatternProfileData, QualityResult } from "./aiProvider";

export function profileSummary(profile: PatternProfileData): string {
  const structure = JSON.stringify(profile.structure);
  const style = JSON.stringify(profile.writingStyle);
  const depth = JSON.stringify(profile.depth);
  const formatting = JSON.stringify(profile.formatting);
  const reasoning = JSON.stringify(profile.reasoningPatterns);
  return `Structure: ${structure}\nWriting style: ${style}\nDepth: ${depth}\nFormatting: ${formatting}\nReasoning: ${reasoning}`;
}

export function defaultQuality(): QualityResult {
  return { patternMatch: 0, topicCompliance: 0, originality: 0, completeness: 0, notes: [] };
}
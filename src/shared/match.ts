import * as v from "valibot";

const MatchSchema = v.object({ date: v.string(), snippet: v.string() });
export type Match = v.InferOutput<typeof MatchSchema>;

export const MatchesSchema = v.object({ matches: v.array(MatchSchema), more: v.boolean() });
export type Matches = v.InferOutput<typeof MatchesSchema>;

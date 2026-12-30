import * as v from "valibot";
import { MatchesSchema } from "../shared/match";
import { TextSchema } from "../shared/text";
import type { Text } from "../shared/text";
import { call } from "./transport";
import type { Options } from "./transport";

export const loadText = (input: { date: string }) => call("loadText", input, TextSchema);

export const saveText = (input: { date: string; text: Text }, options: Options) =>
  call("saveText", input, TextSchema, options);

export const findDates = (input: { month: string }, options: Options) =>
  call("findDates", input, v.array(v.string()), options);

export const findEntries = (
  input: { text: string; before?: string | undefined },
  options: Options,
) => call("findEntries", input, MatchesSchema, options);

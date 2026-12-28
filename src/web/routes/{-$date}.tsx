import { createFileRoute } from "@tanstack/solid-router";
import { App } from "../App";

// Not a loader for the entry: `session.ts` loads it, keeps it over a lost connection, and saves it.
export const Route = createFileRoute("/{-$date}")({ component: App });

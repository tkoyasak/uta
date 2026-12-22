import { defineHandler } from "void";
import { todayIn } from "../../src/libraries/date";

export const GET = defineHandler(() => ({ today: todayIn() }));

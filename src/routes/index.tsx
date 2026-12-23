import { createFileRoute } from "@tanstack/react-router";
import { formatEntryDate, todayIn } from "../libraries/date";

export const Route = createFileRoute("/")({
  component: TodayPage,
});

function TodayPage() {
  return <h1>{formatEntryDate(todayIn())}</h1>;
}

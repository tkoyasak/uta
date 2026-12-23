import { createFileRoute, redirect, useNavigate } from "@tanstack/react-router";
import { EntryEditor } from "../features/editor/EntryEditor";
import { formatEntryDate, isEntryDate } from "../libraries/date";
import "./$date.css";

export const Route = createFileRoute("/$date")({
  // Only the format: whether a date is later than today is the server's call.
  beforeLoad: ({ params }) => {
    if (!isEntryDate(params.date)) {
      throw redirect({ to: "/" });
    }
  },
  head: ({ params }) => ({ meta: [{ title: `Uta – ${params.date}` }] }),
  component: EntryPage,
});

function EntryPage() {
  const { date } = Route.useParams();
  const navigate = useNavigate();
  return (
    <div className="entry">
      <header className="entry-header">
        <h1 className="entry-heading">
          <span className="entry-heading-mark" aria-hidden="true">
            ######{" "}
          </span>
          {formatEntryDate(date)}
        </h1>
      </header>
      <EntryEditor
        key={date}
        date={date}
        onTooLate={() => void navigate({ to: "/", replace: true })}
      />
    </div>
  );
}

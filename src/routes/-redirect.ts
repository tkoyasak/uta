import { redirect } from "@tanstack/solid-router";

export const redirectToToday = () =>
  redirect({ to: "/{-$date}", params: { date: undefined }, replace: true });

import { TanStackDevtools } from "@tanstack/solid-devtools";
import { hotkeysDevtoolsPlugin } from "@tanstack/solid-hotkeys-devtools";
import { HeadContent, Outlet, createRootRoute } from "@tanstack/solid-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/solid-router-devtools";

export const Route = createRootRoute({
  component: RootLayout,
});

function RootLayout() {
  return (
    <>
      <HeadContent />
      <Outlet />
      <TanStackDevtools
        plugins={[
          { name: "TanStack Router", render: () => <TanStackRouterDevtoolsPanel /> },
          hotkeysDevtoolsPlugin(),
        ]}
      />
    </>
  );
}

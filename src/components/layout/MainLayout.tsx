import type { ReactNode } from "react";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";
import type { ComponentProps } from "react";

interface MainLayoutProps {
  header: ComponentProps<typeof Header>;
  sidebar: ComponentProps<typeof Sidebar>;
  children: ReactNode;
}

export function MainLayout({ header, sidebar, children }: MainLayoutProps) {
  return (
    <div className="app-shell">
      <Header {...header} />
      <div className="app-body">
        <Sidebar {...sidebar} />
        <main className="workspace">{children}</main>
      </div>
    </div>
  );
}

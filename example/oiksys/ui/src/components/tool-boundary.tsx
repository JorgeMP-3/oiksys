import * as React from "react";
import es from "../es";
import { Button } from "./button";
import { EmptyState } from "./empty-state";

/* What goes round the whole tool, in src/main.tsx. If a screen fails while it is drawn, React takes everything away and
   leaves a blank page. This says it to whoever opened the tool, with a way to try again: the tool starts from nothing and
   reads its data again. It does not load the page again, because OikSys closes the frame of a tool that does. The error
   itself goes where whoever made the tool looks for it: React writes it in the console of the browser. */
export class ToolBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div data-tool-error="" className="px-page py-8">
        <EmptyState
          tone="error"
          title={es.failed.title}
          description={es.failed.description}
          action={<Button onClick={() => this.setState({ failed: false })}>{es.failed.retry}</Button>}
        />
      </div>
    );
  }
}

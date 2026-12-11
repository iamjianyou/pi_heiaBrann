import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  /** What is inside, for the log: the module's name, say "weather". */
  name: string;
  /** How long to wait before trying it again, ms. Default a minute. */
  retryMs?: number;
  children: ReactNode;
}

interface State {
  failed: boolean;
}

/**
 * Keeps one part's crash to that part. Without it an error thrown while
 * any module draws takes the whole mirror down with it — a black screen on
 * the wall until someone restarts it. With it, that one module steps aside
 * (nothing in its place), the error goes to the log, and a minute later it
 * is drawn afresh: a passing fault (a feed answering with something odd)
 * mends itself, a lasting one keeps its part empty while everything else
 * runs on. It adds no element of its own, so the page is the same as
 * without it until something fails.
 *
 * React only routes errors from drawing (rendering and lifecycles) here;
 * a failed fetch or a throw inside a timer is each module's own to handle.
 */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };
  private retry: ReturnType<typeof setTimeout> | undefined;

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    const wait = this.props.retryMs ?? 60_000;
    console.error(
      `[MagicMirror] ${this.props.name} failed; trying again in ${Math.round(wait / 1000)}s`,
      error,
      info.componentStack,
    );
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.setState({ failed: false }), wait);
  }

  componentWillUnmount(): void {
    clearTimeout(this.retry);
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

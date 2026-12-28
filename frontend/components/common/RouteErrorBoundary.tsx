import React from 'react';
import { Button } from '../ui';
import { isPrivatePath } from '../../config/site';
import { usePageMeta } from '../../features/public/usePageMeta';

const PrivateFailureMeta = () => {
  usePageMeta({ title: 'Page unavailable', noindex: true });
  return null;
};

function RouteFailure({ pathname }: { pathname: string }) {
  return <main id="main-content" tabIndex={-1} className="flex min-h-[70vh] items-center justify-center px-4 pb-12 pt-24 text-ink">
    {isPrivatePath(pathname) && <PrivateFailureMeta />}
    <section role="alert" className="w-full max-w-lg rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
      <h1 className="text-page text-ink">This page could not load</h1>
      <p className="mt-3 text-body text-ink-2">A connection issue or a recent application update may have interrupted loading. Check your connection before reloading.</p>
      <p className="mt-3 text-body text-ink"><strong>If you were taking a test:</strong> a reload can interrupt changes that have not reached the server. Note the problem and return to your existing attempt rather than starting another. This screen cannot confirm that answers were saved or submitted.</p>
      <Button className="mt-6" onClick={() => window.location.reload()}>Reload page</Button>
    </section>
  </main>;
}

type Props = { pathname: string; children: React.ReactNode; fallback?: React.ReactNode };
type State = { failed: boolean };

/**
 * Failed lazy chunks must not blank the application or force an unattended
 * page reload. Keep healthy route children mounted across navigation: reset
 * the boundary only after a failure and a different route.
 */
export class RouteErrorBoundary extends React.Component<Props, State> {
  state: State = { failed: false };
  static getDerivedStateFromError(): State { return { failed: true }; }
  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.pathname !== this.props.pathname) {
      this.setState({ failed: false });
    }
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.fallback ?? <RouteFailure pathname={this.props.pathname} />;
  }
}

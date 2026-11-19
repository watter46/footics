'use client';

import dynamic from 'next/dynamic';

const AgentationDynamic = dynamic(
  () => import('agentation').then((m) => m.Agentation),
  { ssr: false },
);

export function AgentationDevOverlay() {
  if (process.env.NODE_ENV !== 'development') {
    return null;
  }

  return <AgentationDynamic />;
}

import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AgentationDevOverlay } from './agentation-dev-overlay';

describe('AgentationDevOverlay', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('renders nothing when NODE_ENV is production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const { container } = render(<AgentationDevOverlay />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when NODE_ENV is test', () => {
    vi.stubEnv('NODE_ENV', 'test');
    const { container } = render(<AgentationDevOverlay />);
    expect(container.firstChild).toBeNull();
  });

  it('renders without crashing when NODE_ENV is development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(() => render(<AgentationDevOverlay />)).not.toThrow();
  });
});

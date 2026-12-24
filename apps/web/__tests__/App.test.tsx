import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { App } from '../src/App';

beforeEach(() => {
  globalThis.fetch = jest.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ data: [] }),
    }),
  ) as unknown as typeof fetch;
});

describe('FaultLab Web Shell (Phase 0)', () => {
  it('renders FaultLab dashboard and toggles between English (LTR) and Arabic (RTL)', async () => {
    render(<App />);

    expect(await screen.findByText('Control Plane Ready')).toBeInTheDocument();
    expect(screen.getByText('Good morning')).toBeInTheDocument();
    expect(document.documentElement.dir).toBe('ltr');

    const langBtn = screen.getByRole('button', { name: /العربية/i });
    fireEvent.click(langBtn);

    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByText('صباح الخير')).toBeInTheDocument();
  });
});

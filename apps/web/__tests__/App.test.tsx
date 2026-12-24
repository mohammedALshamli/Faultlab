import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { App } from '../src/App';

beforeEach(() => {
  globalThis.fetch = jest.fn((url: string) => {
    if (String(url).includes('/health/ready')) {
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            status: 'ready',
            mode: 'offline-lightweight-local',
            offline_lightweight_mode: true,
            planes: { control_plane: 'up', execution_contract: 'v1.0.0' },
            fx_reference_date: '2026-12-24',
          }),
      });
    }
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ data: [] }),
    });
  }) as unknown as typeof fetch;
});

describe('FaultLab Web Shell (Full Module Suite)', () => {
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

  it('navigates across Testing & Benchmark, Interactive Lab, Estimation, Deploy & Repurposed Devices', async () => {
    render(<App />);
    expect(await screen.findByText('Control Plane Ready')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Repurposed Devices/i }));
    expect(screen.getByText(/Pair Old Device/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Interactive Lab/i }));
    expect(screen.getByText(/Interactive Load Ramp/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Estimation Engine/i }));
    expect(screen.getByText(/Full Minimal-Cost Estimation Engine/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Deploy Intelligence/i }));
    expect(screen.getByText(/Firebase Notification Lab/i)).toBeInTheDocument();
  });
});

import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { AppRoutes, createAppQueryClient } from '@/App';
import { buildScreeningReportPdf } from '@/lib/pdfReport';

function renderAt(route: string) {
  const client = createAppQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[route]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Particles, Alerts, and Report PDF Export', () => {
  it('filters particles and opens the inspection drawer with Grad-CAM toggle', async () => {
    const user = userEvent.setup();
    renderAt('/particles');

    expect(await screen.findByText('Particle Classification Registry')).toBeInTheDocument();
    expect(await screen.findByText('PT-9041')).toBeInTheDocument();

    const searchInput = screen.getByLabelText('Filter particles');
    await user.type(searchInput, 'PT-9041');

    const inspectBtn = await screen.findByRole('button', { name: /Details/i });
    await user.click(inspectBtn);

    expect(await screen.findByText('Particle PT-9041')).toBeInTheDocument();
    expect(screen.getByText(/Measured Optical & Settling Signature/i)).toBeInTheDocument();

    const gradCamToggle = screen.getByRole('switch', {
      name: /Toggle Grad-CAM attention overlay/i,
    });
    expect(gradCamToggle).toBeChecked();
    await user.click(gradCamToggle);
    expect(gradCamToggle).not.toBeChecked();
  });

  it('acknowledges an active alert via MSW REST endpoint', async () => {
    const user = userEvent.setup();
    renderAt('/alerts');

    expect(
      await screen.findByText(/High gas-vesicle cyanobacteria density/i),
    ).toBeInTheDocument();

    const ackButtons = await screen.findAllByRole('button', { name: 'Acknowledge' });
    const initialCount = ackButtons.length;
    await user.click(ackButtons[0]);

    await waitFor(() => {
      const remaining = screen.queryAllByRole('button', { name: 'Acknowledge' });
      expect(remaining.length).toBe(initialCount - 1);
    });
  });

  it('builds a valid PDF 1.4 Blob for screening reports', async () => {
    const blob = buildScreeningReportPdf({
      title: 'Test Audit',
      dateRangeLabel: '2026-12-01 to 2026-12-11',
      stationLabel: 'Station Alpha',
      rows: [
        {
          cycleId: 'CY-AL-1048',
          stationId: 'st-alpha',
          stationName: 'Station Alpha',
          latitude: 44.9182,
          longitude: -93.2614,
          timestamp: '2026-12-11T12:00:00.000Z',
          cellsPerMl: 18400,
          toxicFractionPct: 21.4,
          pulseSuccessPct: 94.2,
          riskLevel: 'elevated',
          labConfirmation: 'pending_elisa',
        },
      ],
    });

    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(300);
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('CY-AL-1048');
    expect(text).toContain('44.9182,-93.2614');
  });
});

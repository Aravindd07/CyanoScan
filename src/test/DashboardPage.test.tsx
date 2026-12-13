import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppRoutes, createAppQueryClient } from '@/App';
import { useAppStore } from '@/store/useAppStore';

function renderApp(initialRoute = '/') {
  const client = createAppQueryClient();
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <AppRoutes />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('CyanoScan Dashboard', () => {
  beforeEach(() => {
    useAppStore.setState({
      selectedStationId: 'st-alpha',
      selectedParticleId: null,
      drawerParticleId: null,
      searchQuery: '',
    });
  });

  it('renders Chamber Bench Upload, zero-dummy-data widgets, and AI Safety Analysis card', async () => {
    renderApp('/');

    expect(await screen.findByText('Chamber Bench Upload')).toBeInTheDocument();
    const beforeInput = screen.getByLabelText(/Before pressure/i);
    const afterInput = screen.getByLabelText(/After pressure/i);
    expect(beforeInput).toHaveAttribute(
      'accept',
      'video/mp4,video/webm,image/jpeg,image/png,image/jpg',
    );
    expect(afterInput).toHaveAttribute(
      'accept',
      'video/mp4,video/webm,image/jpeg,image/png,image/jpg',
    );

    expect(screen.getByText('Detections per cycle')).toBeInTheDocument();
    expect(screen.getByText('Live cells/mL')).toBeInTheDocument();
    expect(screen.getByText('Featured Particle')).toBeInTheDocument();
    expect(screen.getByText('Classification Records')).toBeInTheDocument();
    expect(screen.getByText('AI Safety Analysis & Measures')).toBeInTheDocument();

    expect(screen.queryByText('72-hour Forecast')).not.toBeInTheDocument();
    expect(screen.queryByText('Water Quality')).not.toBeInTheDocument();
    expect(screen.queryByText('Active Station')).not.toBeInTheDocument();
  });
});

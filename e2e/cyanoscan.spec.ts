import { expect, test } from '@playwright/test';

test('CyanoScan operator screening flow across dashboard, particles, and alerts', async ({
  page,
}) => {
  await page.goto('/');

  // Verify dashboard loads via MSW
  await expect(page.getByRole('heading', { name: 'Active Station' })).toBeVisible();
  await expect(page.getByText('Detections per cycle')).toBeVisible();
  await expect(page.getByText('Featured Particle')).toBeVisible();

  // Select Station Delta to verify offline state banner
  await page.getByRole('button', { name: /Station Delta/i }).click();
  await expect(page.getByText(/Station Offline — Station Delta/i)).toBeVisible();

  // Switch to Station Beta (High Risk)
  await page.getByRole('button', { name: /Station Beta/i }).click();
  await expect(page.getByRole('button', { name: /Station Beta/i })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByLabel('Risk status: High Risk')).toBeVisible();

  // Navigate to Particles and open detail drawer
  await page.getByRole('link', { name: 'Particles' }).click();
  await expect(
    page.getByRole('heading', { name: 'Particle Classification Registry' }),
  ).toBeVisible();

  await page.getByRole('button', { name: /Details/i }).first().click();
  await expect(page.getByText(/Measured Optical & Settling Signature/i)).toBeVisible();

  const gradCamSwitch = page.getByRole('switch', {
    name: /Toggle Grad-CAM attention overlay/i,
  });
  await gradCamSwitch.click();
  await page.getByRole('button', { name: 'Close particle details' }).click();

  // Navigate to Alerts and acknowledge one alert
  await page.getByRole('link', { name: 'Alerts' }).click();
  const ackButtons = page.getByRole('button', { name: 'Acknowledge', exact: true });
  const beforeCount = await ackButtons.count();
  expect(beforeCount).toBeGreaterThan(0);
  await ackButtons.first().click();
  await expect(ackButtons).toHaveCount(beforeCount - 1);
});

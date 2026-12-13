import { FlaskConical, HelpCircle, Keyboard, Microscope, Sparkles } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export function HelpPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#1B2B27] dark:text-[#E6F5EA]">
          How CyanoScan Works &amp; Scientific Scope
        </h1>
        <p className="text-xs text-[#8A9A95]">
          Software prototype using simulated optical responses
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="space-y-3">
          <CardHeader className="mb-0">
            <div className="flex items-center gap-2">
              <Microscope className="h-4 w-4 text-[#1E3A8A] dark:text-[#3B82F6]" />
              <CardTitle>Pressure-Pulse Optical Principle</CardTitle>
            </div>
            <Badge tone="green">Core Mechanism</Badge>
          </CardHeader>
          <ol className="list-decimal space-y-2 pl-4 text-xs leading-relaxed text-[#5E706A] dark:text-[#96B0A8]">
            <li>
              <strong>Flow Capture:</strong> The proposed chamber would image a small water sample. This version uses uploaded files.
            </li>
            <li>
              <strong>Pre-Pulse Baseline:</strong> The detector finds candidate particles in the first image. Buoyant cyanobacteria such as <em>Microcystis</em> contain gas vesicles (tiny gas-filled protein pockets).
            </li>
            <li>
              <strong>Short Pressure Pulse:</strong> The demo uses synthetic image pairs to illustrate a possible change in light scattering after a pressure pulse.
            </li>
            <li>
              <strong>Post-Pulse Tracking:</strong> The dashboard matches particles by position and box overlap. The paired CNN checks the same window in each frame. Review disagreements and changes in lighting.
            </li>
          </ol>
        </Card>

        <Card className="space-y-3">
          <CardHeader className="mb-0">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-[#1E3A8A] dark:text-[#3B82F6]" />
              <CardTitle>Honest Scope &amp; Lab Confirmation</CardTitle>
            </div>
            <Badge tone="warning">Confirmation Required</Badge>
          </CardHeader>
          <ul className="space-y-2 text-xs leading-relaxed text-[#5E706A] dark:text-[#96B0A8]">
            <li>
              <strong>Potential Toxin Screening:</strong> Predictions describe image changes. They cannot establish biological identity or toxicity. Not every <em>Microcystis</em> strain produces cyanotoxins.
            </li>
            <li>
              <strong>Confirmatory Testing:</strong> Any flagged alert still requires confirmatory toxin analysis via <strong>ELISA</strong> or <strong>LC-MS</strong> before issuing regulatory toxin advisories.
            </li>
            <li>
              <strong>Experimental Validation Path:</strong> The model has been evaluated on synthetic crops. Validation with independently labelled <em>Microcystis</em> samples is still pending.
            </li>
            <li>
              <strong>Measured Signature:</strong> Real instrumentation would require calibration. The simulation uses illustrative brightness and movement changes.
            </li>
          </ul>
        </Card>

        <Card className="space-y-3">
          <CardHeader className="mb-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#1E3A8A] dark:text-[#3B82F6]" />
              <CardTitle>Future validation</CardTitle>
            </div>
            <Badge tone="teal">Roadmap</Badge>
          </CardHeader>
          <p className="text-xs leading-relaxed text-[#5E706A] dark:text-[#96B0A8]">
            Compare the models against independent recordings and evaluate camera drift, glare and lookalike particles before making field claims.
          </p>
        </Card>

        <Card className="space-y-3">
          <CardHeader className="mb-0">
            <div className="flex items-center gap-2">
              <Keyboard className="h-4 w-4 text-[#1E3A8A] dark:text-[#3B82F6]" />
              <CardTitle>Accessibility &amp; Keyboard Shortcuts</CardTitle>
            </div>
            <HelpCircle className="h-4 w-4 text-[#8A9A95]" />
          </CardHeader>
          <div className="space-y-2 text-xs text-[#5E706A] dark:text-[#96B0A8]">
            <p>
              • Every risk dot, bounding box, and status badge pairs color with explicit icons and text labels.
            </p>
            <p>
              • Use <kbd className="rounded bg-[#DBEAFE] px-1.5 py-0.5 font-mono text-[#1E3A8A]">Tab</kbd> to navigate widgets, <kbd className="rounded bg-[#DBEAFE] px-1.5 py-0.5 font-mono text-[#1E3A8A]">←</kbd>/<kbd className="rounded bg-[#DBEAFE] px-1.5 py-0.5 font-mono text-[#1E3A8A]">→</kbd> on before/after sliders, and <kbd className="rounded bg-[#DBEAFE] px-1.5 py-0.5 font-mono text-[#1E3A8A]">Esc</kbd> to close particle drawers.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

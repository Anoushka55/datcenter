'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import CommandCenterPage from '@/components/command-center/CommandCenterPage';
import CCLayout from '@/components/command-center/CCLayout';
import FacilityTwin from '@/components/eaiq/cc/FacilityTwin';

// ?facility=DC-01 opens the Command Centre on that one facility (its twin, built from
// the DC01 handover); without it, the portfolio overview.
function CommandCenterRoute() {
  const facility = useSearchParams().get('facility');
  if (facility === 'DC-01') return <CCLayout title="Command Center · DC-01"><FacilityTwin /></CCLayout>;
  return <CommandCenterPage />;
}

export default function CommandCenter() {
  return <Suspense fallback={null}><CommandCenterRoute /></Suspense>;
}

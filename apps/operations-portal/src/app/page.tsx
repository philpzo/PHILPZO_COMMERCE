import React from 'react';
import { BrandShell, StatePanel, StatusBadge } from '@philpzo/ui-web';

export default function OperationsHomePage() {
  return (
    <BrandShell
      portalTitle="Store & Warehouse Operations"
      realmLabel="operations"
      subtitle="Location-scoped pick, pack, receiving, and transfer workflows"
      navLinks={[
        { href: '/operations', label: 'Overview' },
        { href: '/operations/login', label: 'Staff Sign In' },
        { href: '/operations/location', label: 'Location Context' },
      ]}
    >
      <div style={{ display: 'grid', gap: '1.25rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <StatusBadge tone="brand">OPERATIONS REALM</StatusBadge>
          <StatusBadge tone="neutral">STORE & WAREHOUSE SCOPED</StatusBadge>
        </div>
        <StatePanel
          state="empty"
          title="Operations Portal Foundation Ready"
          description="Receiving, transfers, cycle counts, and store pick/pack workflows activate in Phases 5 and 10. Staff authentication activates in Phase 2."
          actionHref="/operations/login"
          actionLabel="Operations Sign In"
        />
      </div>
    </BrandShell>
  );
}

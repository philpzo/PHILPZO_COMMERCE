import React from 'react';
import { BrandShell, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { ADMIN_NAV_LINKS } from '../lib/bff-proxy';

export default function AdminConsoleHomePage() {
  return (
    <BrandShell
      portalTitle="Admin Console"
      realmLabel="admin"
      subtitle="Least-privilege governance · Mandatory MFA for privileged routes"
      navLinks={ADMIN_NAV_LINKS}
    >
      <div style={{ display: 'grid', gap: '1.25rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <StatusBadge tone="danger">MFA MANDATORY FOR PRIVILEGED ACCESS</StatusBadge>
          <StatusBadge tone="neutral">NO HARDCODED METRICS</StatusBadge>
        </div>
        <StatePanel
          state="empty"
          title="Admin Governance & Moderation Console"
          description="Verify Admin MFA to review catalog submissions, vendor onboarding & private KYC documents, vendor lifecycle suspensions, vendor INR offers, and append-only audit logs."
          actionHref="/admin/login"
          actionLabel="Admin Sign In"
        />
      </div>
    </BrandShell>
  );
}

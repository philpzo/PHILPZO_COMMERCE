import React from 'react';
import { BrandShell, Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';
import { VENDOR_NAV_LINKS } from '../lib/bff-proxy';

export default function VendorPortalHomePage() {
  return (
    <BrandShell
      portalTitle="Vendor Portal"
      realmLabel="vendor"
      subtitle="Tenant-isolated seller operations & onboarding platform"
      navLinks={VENDOR_NAV_LINKS}
    >
      <div style={{ display: 'grid', gap: '1.25rem' }}>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <StatusBadge tone="brand">VENDOR REALM · TENANT ISOLATED</StatusBadge>
          <StatusBadge tone="warning">DEVELOPMENT STAGE · NO REAL COMMERCIAL SELLERS</StatusBadge>
        </div>

        <StatePanel
          state="empty"
          title="PHILPZO Seller Operations Portal"
          description="Submit business onboarding applications and private KYC documents, manage scoped vendor team members, and list INR offers against approved master catalog variants. Inventory reservations, checkout, and settlements activate in Phases 5–8."
          actionHref="/vendor/workspace"
          actionLabel="Open Seller Dashboard"
        />

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '1rem',
          }}
        >
          {[
            {
              title: 'Onboarding & Private KYC',
              desc: 'Draft business details, upload PDF/JPEG/PNG/WebP compliance files to private storage, and track moderation.',
              href: '/vendor/application',
              cta: 'Manage Application',
            },
            {
              title: 'Team & Scoped RBAC',
              desc: 'Invite vendor administrators, catalog managers, offer managers, or read-only staff with strict revocation.',
              href: '/vendor/staff',
              cta: 'Manage Staff',
            },
            {
              title: 'Catalog Offers (INR)',
              desc: 'Attach vendor INR offers to approved master product variants after merchant KYC approval.',
              href: '/vendor/offers',
              cta: 'Manage Offers',
            },
          ].map((card) => (
            <div
              key={card.href}
              style={{
                backgroundColor: PHILPZO_COLORS.white,
                border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                borderRadius: '0.75rem',
                padding: '1.15rem',
                display: 'grid',
                gap: '0.65rem',
                alignContent: 'space-between',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '1.02rem' }}>{card.title}</h2>
                <p
                  style={{
                    margin: '0.4rem 0 0',
                    fontSize: '0.86rem',
                    color: PHILPZO_COLORS.charcoalMuted,
                  }}
                >
                  {card.desc}
                </p>
              </div>
              <Button asChild variant="secondary">
                <a href={card.href} style={{ textDecoration: 'none' }}>
                  {card.cta}
                </a>
              </Button>
            </div>
          ))}
        </div>
      </div>
    </BrandShell>
  );
}

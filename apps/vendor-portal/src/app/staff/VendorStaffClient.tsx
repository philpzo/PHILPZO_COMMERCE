'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, StatePanel, StatusBadge } from '@philpzo/ui-web';
import { PHILPZO_COLORS } from '@philpzo/design-tokens';

interface MembershipItem {
  id: string;
  userId: string;
  roleKey: string;
  status: string;
  invitedAt: string;
  user: {
    id: string;
    email: string | null;
    fullName: string;
    status: string;
  };
}

const ASSIGNABLE_ROLES = [
  'vendor_admin',
  'vendor_catalog_manager',
  'vendor_offer_manager',
  'vendor_readonly',
] as const;

export function VendorStaffClient({
  canManage,
  currentUserId,
  initialMembers,
}: {
  canManage: boolean;
  currentUserId: string;
  initialMembers: MembershipItem[];
}) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [roleEdits, setRoleEdits] = useState<Record<string, string>>({});
  const [fullName, setFullName] = useState('');
  const [roleKey, setRoleKey] = useState<string>('vendor_offer_manager');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const payload: Record<string, unknown> = { email, fullName, roleKey };
      if (temporaryPassword.trim()) payload.temporaryPassword = temporaryPassword.trim();
      const res = await fetch('/vendor/api/vendor/memberships', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Failed to invite vendor staff.');
        return;
      }
      setSuccess('Staff member added with scoped vendor role.');
      router.refresh();
    } catch {
      setError('Unable to reach staff membership service.');
    } finally {
      setLoading(false);
    }
  }

  async function updateMember(id: string, body: Record<string, unknown>) {
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await fetch(`/vendor/api/vendor/memberships/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Unable to update staff membership.');
        return;
      }
      setSuccess('Membership updated.');
      router.refresh();
    } catch {
      setError('Unable to update staff membership.');
    } finally {
      setLoading(false);
    }
  }

  async function revokeMember(id: string) {
    setError(null);
    setSuccess(null);
    setLoading(true);
    try {
      const res = await fetch(`/vendor/api/vendor/memberships/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? 'Unable to revoke membership.');
        return;
      }
      setSuccess('Membership revoked immediately.');
      router.refresh();
    } catch {
      setError('Unable to revoke membership.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: 'grid', gap: '1.25rem' }}>
      {error ? <StatePanel state="error" title="Staff Action Denied" description={error} /> : null}
      {success ? <StatePanel state="success" title="Updated" description={success} /> : null}

      {canManage ? (
        <form
          onSubmit={handleInvite}
          style={{
            backgroundColor: PHILPZO_COLORS.white,
            border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
            borderRadius: '0.75rem',
            padding: '1.25rem',
            display: 'grid',
            gap: '0.85rem',
          }}
        >
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Invite Scoped Vendor Staff</h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '0.75rem',
            }}
          >
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
              <span>Staff Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                required
                style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
              />
            </label>
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
              <span>Full Name</span>
              <input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={loading}
                required
                style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
              />
            </label>
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
              <span>Scoped Role</span>
              <select
                value={roleKey}
                onChange={(e) => setRoleKey(e.target.value)}
                disabled={loading}
                style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
              >
                {ASSIGNABLE_ROLES.map((rk) => (
                  <option key={rk} value={rk}>
                    {rk}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: 'grid', gap: '0.25rem', fontSize: '0.85rem' }}>
              <span>Initial Local Password (min 12 chars, optional)</span>
              <input
                type="password"
                value={temporaryPassword}
                onChange={(e) => setTemporaryPassword(e.target.value)}
                disabled={loading}
                placeholder="For direct local testing"
                style={{ padding: '0.55rem', borderRadius: '0.4rem', border: '1px solid #C9BDA8' }}
              />
            </label>
          </div>
          <div>
            <Button type="submit" disabled={loading}>
              {loading ? 'Adding...' : 'Invite Staff Member'}
            </Button>
          </div>
        </form>
      ) : (
        <StatePanel
          state="permission-denied"
          title="Staff Management Restricted"
          description="You can inspect team memberships, but inviting or revoking staff requires vendor:staff:manage permission."
        />
      )}

      {initialMembers.length === 0 ? (
        <StatePanel
          state="empty"
          title="No Team Members Found"
          description="Only the primary vendor owner exists for this workspace."
        />
      ) : (
        <div style={{ display: 'grid', gap: '0.75rem' }}>
          {initialMembers.map((m) => {
            const protectedRow =
              m.roleKey === 'vendor_owner' || m.userId === currentUserId || m.status === 'REVOKED';
            return (
              <div
                key={m.id}
                style={{
                  backgroundColor: PHILPZO_COLORS.white,
                  border: `1px solid ${PHILPZO_COLORS.borderWarm}`,
                  borderRadius: '0.75rem',
                  padding: '1rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'grid', gap: '0.25rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      gap: '0.45rem',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                    }}
                  >
                    <strong>{m.user.fullName}</strong>
                    <StatusBadge tone="brand">{m.roleKey}</StatusBadge>
                    <StatusBadge
                      tone={
                        m.status === 'ACTIVE'
                          ? 'success'
                          : m.status === 'REVOKED'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {m.status}
                    </StatusBadge>
                  </div>
                  <div style={{ fontSize: '0.82rem', color: PHILPZO_COLORS.charcoalMuted }}>
                    {m.user.email} · Account: {m.user.status}
                  </div>
                </div>

                {canManage && !protectedRow ? (
                  <div
                    style={{
                      display: 'flex',
                      gap: '0.45rem',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                    }}
                  >
                    <select
                      value={roleEdits[m.id] ?? m.roleKey}
                      onChange={(e) => setRoleEdits({ ...roleEdits, [m.id]: e.target.value })}
                      disabled={loading}
                      style={{
                        padding: '0.4rem',
                        borderRadius: '0.35rem',
                        border: '1px solid #C9BDA8',
                      }}
                    >
                      {ASSIGNABLE_ROLES.map((rk) => (
                        <option key={rk} value={rk}>
                          {rk}
                        </option>
                      ))}
                    </select>
                    {roleEdits[m.id] && roleEdits[m.id] !== m.roleKey ? (
                      <Button
                        type="button"
                        variant="primary"
                        disabled={loading}
                        onClick={() => updateMember(m.id, { roleKey: roleEdits[m.id] })}
                      >
                        Save
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={loading}
                        onClick={() =>
                          updateMember(m.id, {
                            status: m.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                          })
                        }
                      >
                        {m.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={loading}
                      onClick={() =>
                        updateMember(m.id, {
                          status: m.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                        })
                      }
                    >
                      {m.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                    </Button>
                    <Button
                      type="button"
                      variant="danger"
                      disabled={loading}
                      onClick={() => revokeMember(m.id)}
                    >
                      Revoke
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

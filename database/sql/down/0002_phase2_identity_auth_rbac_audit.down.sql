-- Reversible rollback for 0002_phase2_identity_auth_rbac_audit.sql
DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
DROP FUNCTION IF EXISTS prevent_audit_logs_mutation();

DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS locations;
DROP TABLE IF EXISTS vendor_memberships;
DROP TABLE IF EXISTS vendors;
DROP TABLE IF EXISTS user_role_assignments;
DROP TABLE IF EXISTS role_permissions;
DROP TABLE IF EXISTS permissions;
DROP TABLE IF EXISTS roles;
DROP TABLE IF EXISTS admin_mfa_enrollments;
DROP TABLE IF EXISTS otp_challenges;
DROP TABLE IF EXISTS refresh_tokens;
DROP TABLE IF EXISTS auth_sessions;
DROP TABLE IF EXISTS users;

DROP TYPE IF EXISTS location_type;
DROP TYPE IF EXISTS mfa_status;
DROP TYPE IF EXISTS otp_purpose;
DROP TYPE IF EXISTS otp_channel;
DROP TYPE IF EXISTS scope_type;
DROP TYPE IF EXISTS user_status;
DROP TYPE IF EXISTS auth_realm;

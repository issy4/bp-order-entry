# ERP integration — implementation plan

Status: design only. No production changes are authorized by this document.

## Scope
- Preserve existing order-entry UI, order list, file management, export and notification behavior.
- Add centralized enterprise authentication and server-side authorization before business operations.
- Keep database and storage access behind narrow server-side interfaces; never expose privileged credentials.
- Use stable record IDs to associate orders and attachments; retain compatibility with legacy links only when the target is unambiguous.
- Distinguish failed list requests from empty results; preserve failed uploads for retry.
- Validate upload intent, file size/type, object identity and completion; use private storage and authorized short-lived access.
- Keep test notification delivery disabled by default.

## Delivery gates
1. Verify isolation of the development deployment and test configuration.
2. Implement authentication and authorization with default-deny behavior, including server-rendered pages and APIs.
3. Test identity, session expiry/revocation, permissions, file upload and retrieval, duplicate IDs and error handling.
4. Review data reconciliation, rollback and cutover separately.
5. Obtain explicit approval before production deployment or configuration changes.

Internal environment details, operational access policies and migration inventories are maintained in the restricted ERP project documentation. Do not include credentials, real customer records, or infrastructure audit results in this repository.

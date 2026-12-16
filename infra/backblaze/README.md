# Backblaze B2 Configuration for PHILPZO Commerce

## Buckets Required

### 1. philpzo-media (Public Media)
- **Purpose**: Product images, category banners, vendor logos
- **Access**: Public read for CDN delivery
- **CORS**: Configured for philpzo.com, vendor.philpzo.com, admin.philpzo.com
- **Lifecycle**: Keep all versions

### 2. philpzo-kyc-private (Private KYC Documents)
- **Purpose**: Vendor KYC documents (PAN, GST, bank statements, ID proofs)
- **Access**: Private - only accessible via signed URLs
- **Encryption**: SSE-B2 (server-side encryption)
- **Lifecycle**: Keep 7 years for compliance, then delete
- **Access Control**: Application-level signed URLs with 1-hour expiry

## Application Key Permissions
Create application key with:
- `listBuckets`
- `listFiles`
- `readFiles` (for philpzo-media)
- `writeFiles` (for both buckets)
- `deleteFiles` (for both buckets)
- `readBucketEncryption`
- `writeBucketEncryption`

## CORS Configuration (philpzo-media)
```json
[
  {
    "allowedOrigins": [
      "https://philpzo.com",
      "https://vendor.philpzo.com",
      "https://admin.philpzo.com",
      "https://ops.philpzo.com"
    ],
    "allowedHeaders": ["*"],
    "allowedOperations": ["s3_get", "s3_head", "s3_put"],
    "maxAgeSeconds": 3600
  }
]
```

## Signed URL Generation
- Media uploads: 15-minute expiry
- KYC document access: 1-hour expiry (admin/vendor only)
- Private document downloads: 5-minute expiry

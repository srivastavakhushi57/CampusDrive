# CampusDrive – Multi-Tenant Campus File Storage

A secure, cloud-based file management platform designed for educational institutions. CampusDrive enables different departments and workspaces to upload, manage, share, and maintain versions of their files independently.

## Problem Statement

Educational institutions need a centralized file storage solution that supports multiple departments, secure file sharing, storage limits, and version management.

CampusDrive addresses these needs through a multi-tenant cloud storage platform.

## Key Features

- **Multi-Tenant Workspaces:** Separate workspaces for different institutions or departments.
- **Authentication:** User authentication using Supabase Auth.
- **File Upload:** Upload supported PDF, PNG, JPG/JPEG, and DOCX files.
- **Storage Quota:** Configurable 15 MB storage quota per tenant.
- **Version History:** Maintain file version history and retain the latest three versions.
- **Secure File Sharing:** Generate shareable links with approximately 10-minute expiry.
- **Private Cloud Storage:** Store files in a private Supabase Storage bucket.
- **Activity Logs:** Record file-related activities.
- **Tenant Isolation:** Database Row Level Security (RLS) policies restrict access to authorized workspace members.

## Technology Stack

| Component | Technology |
|---|---|
| Frontend | React 19, Vite |
| Backend | Node.js, Express |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| File Storage | Supabase Storage |
| Frontend Hosting | Vercel |
| Backend Hosting | Render |
| Version Control | Git and GitHub |

## Architecture

1. Users access the React frontend hosted on Vercel.
2. Supabase Auth manages authentication.
3. The frontend communicates with Supabase for database and storage operations.
4. PostgreSQL stores tenant, membership, file, version, sharing, and activity information.
5. Row Level Security policies restrict database access.
6. Supabase Storage stores uploaded files in a private bucket.
7. The Express backend provides health-check endpoints and Supabase connectivity checks.

## Database Design

The application uses the following PostgreSQL tables:

- `tenants`
- `profiles`
- `memberships`
- `files`
- `file_versions`
- `share_links`
- `activity_logs`
- `invite_codes`

Row Level Security is enabled on these public tables.

## Storage Configuration

The Supabase Storage bucket is named `campusdrive-files`.

Configuration:
- Private bucket
- Maximum individual file size: 15 MB
- Supported MIME types: PDF, PNG, JPEG, DOCX

The application also checks workspace storage usage before new file and version uploads.

## Local Setup

### Prerequisites

- Node.js and npm
- Git
- Supabase project

### 1. Clone the repository

```bash
git clone https://github.com/srivastavakhushi57/CampusDrive.git
cd CampusDrive
```

### 2. Install frontend dependencies

```bash
cd frontend
npm install
```

### 3. Configure environment variables

Create `frontend/.env`:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Never commit private keys or service-role credentials.

### 4. Start the frontend

```bash
npm run dev
```

### 5. Build for production

```bash
npm run build
```

### Backend Setup

```bash
cd backend
npm install
```

Configure the backend environment variables:

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_ANON_KEY=your_supabase_anon_key
```

Start the backend using its configured npm start script.

## Live Links

- **Live Application:** https://campus-drive-flax.vercel.app/
- **GitHub Repository:** https://github.com/srivastavakhushi57/CampusDrive
- **Backend Health:** https://campusdrive-backend.onrender.com/health
- **Demo Video:** https://drive.google.com/file/d/1CsnYcDCuV2wRDh5sEbAmTg9hVlIgvKYZ/view?usp=sharing
- **Architecture Diagram:** https://drive.google.com/file/d/1-YJ-DQ6oXc4TL7vpkx71EonmpLM4D7wZ/view?usp=sharing

## Testing and Limitations

The application has been manually tested for file uploads, version history, latest-three-version retention, file-type restrictions, sharing-link creation, expiry configuration, and workspace separation.

Important implementation notes:

- Frontend quota checks are not a substitute for atomic server-side quota enforcement.
- Simultaneous uploads have not been tested for quota race conditions.
- Large-scale performance testing for 800 concurrent users has not been completed.
- Sharing-link expiry configuration has been checked in the database; expiry behavior should also be tested after the expiration time.
- Database RLS and storage policies should be reviewed before production deployment.

## Future Improvements

- Server-side atomic storage quota enforcement.
- Automated background cleanup and storage reconciliation.
- Improved administrative dashboard.
- Load testing and performance optimization.
- Expanded audit logging and security testing.

## Project

**CampusDrive – Cloud Hackathon 2026**

Built to provide educational institutions with organized, isolated, and reliable cloud file management.
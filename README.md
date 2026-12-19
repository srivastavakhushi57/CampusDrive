# CampusDrive – Cloud Hackathon 2026

A secure, multi-tenant cloud file management platform designed for educational institutions.

---

## 1. Project Overview

### Problem Statement

Educational institutions need a centralized cloud-based file management system that provides secure storage, controlled file sharing, version management, storage quota enforcement, and data isolation between departments or workspaces.

### Our Solution

**CampusDrive** is a cloud-based file management platform that enables educational institutions to securely upload, organize, manage, share, and restore files.

It provides:

- Multi-tenant workspace management.
- User authentication and membership-based access.
- Secure cloud file upload and download.
- File version history.
- Previous-version restoration.
- Secure shareable links with 10-minute expiration.
- Share-link revocation.
- Tenant-specific storage quota enforcement.
- Activity logging for important file operations.
- Private cloud object storage.

### Participant Details

| Field | Details |
|---|---|
| Name | Khushi Srivastava |
| Roll Number | 2500320100634 |
| Branch/Section | CSE 21 |
| Institution | ABES Engineering College |
| Project Name | CampusDrive |
| Hackathon | Cloud Hackathon 2026 |
| Problem Number | 3 |

---

## 2. System Parameters

| Parameter | Configuration |
|---|---|
| Storage quota per tenant | 15 MB |
| Maximum individual file size | 15 MB |
| Share-link validity | 10 minutes |
| Version management | Version history and restoration |
| Storage bucket | `campusdrive-files` |
| Authentication | Supabase Auth |
| Database | PostgreSQL |
| Object Storage | Supabase Storage |
| File access | Private cloud storage |
| Supported file formats | PDF, PNG, JPG, JPEG, DOCX |
| Backend framework | Express 5 |
| Frontend framework | React 19 |

Storage quota is enforced against active file records. Actual storage-provider usage can differ because retained versions and other stored objects also consume storage.

---

## 3. Technical Architecture

### Technology Stack

| Component | Technology |
|---|---|
| Frontend | React 19 |
| Build Tool | Vite |
| Backend | Node.js |
| API Framework | Express 5 |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| Cloud Storage | Supabase Storage |
| Frontend Hosting | Vercel |
| Backend Hosting | Render |
| Version Control | GitHub |

### Architecture Overview

1. Users access the CampusDrive frontend hosted on Vercel.
2. Supabase Auth handles user authentication.
3. The frontend communicates with the Express backend through REST APIs.
4. The backend validates authentication using Supabase.
5. PostgreSQL stores tenant, membership, file, version, sharing, and activity information.
6. Supabase Storage stores uploaded files in a private storage bucket.
7. Membership checks and database access policies help enforce tenant-level data isolation.
8. Share links use cryptographically generated tokens and expiration validation.
9. Temporary signed URLs provide controlled file downloads.

### Database Tables

The application uses the following database tables:

- `tenants`
- `profiles`
- `memberships`
- `files`
- `file_versions`
- `share_links`
- `activity_logs`
- `invite_codes`

### File Version Management

CampusDrive maintains file version records and supports restoring previous versions.

When a previous version is restored, it becomes the current file version. Subsequent uploads continue the version sequence.

### Secure Sharing

- Share tokens are generated using cryptographically secure random values.
- Only hashed share tokens are stored in the database.
- Share links expire after 10 minutes.
- Revoked links are rejected.
- Downloads use short-lived signed URLs.

---

## 4. Proof of Zero Cost

CampusDrive was developed using cloud services that offer free-tier resources.

| Service | Purpose |
|---|---|
| Vercel | Frontend deployment |
| Render | Backend deployment |
| Supabase | Authentication, database, and object storage |
| GitHub | Source code management |

The project uses free-tier resources where available.

Actual charges depend on provider pricing, account configuration, resource consumption, and applicable usage limits. Free-tier availability does not independently guarantee zero billing.

### Deployment Information

- Frontend: https://campus-drive-flax.vercel.app/
- Backend Health Check: https://campusdrive-backend.onrender.com/health

---

## 5. Scaling to 800 Users

CampusDrive follows a multi-tenant architecture intended to support growth across multiple educational departments and workspaces.

### Scaling Strategy

**1. Multi-Tenant Architecture**

Each workspace has separate tenant records, and membership checks restrict access to authorized users.

**2. Cloud Object Storage**

Files are stored in Supabase Storage rather than directly on the application server.

**3. Backend Scalability**

The Express backend can be deployed with additional application instances when supported by the hosting infrastructure.

**4. Database Optimization**

PostgreSQL indexing and optimized queries can help improve database performance.

**5. Storage Quota Management**

Tenant-specific storage limits help control storage consumption.

**6. Security and Access Control**

Authentication, membership validation, and database access policies help protect workspace data.

**7. Activity Monitoring**

Activity logs provide visibility into important file operations.

### Scaling Status

The architecture provides a foundation for scaling toward 800 users.

However, a load test involving 800 concurrent users has not yet been completed. Actual performance and capacity must be established through load testing and infrastructure monitoring.

---

## 6. Setup and API Documentation

### Prerequisites

- Node.js
- npm
- Git
- A Supabase project

### Step 1: Clone the Repository

```bash
git clone https://github.com/srivastavakhushi57/CampusDrive.git
cd CampusDrive
```

### Step 2: Configure the Frontend

```bash
cd frontend
npm install
```

Create a file named `.env` inside the `frontend` directory.

Add:

```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Start the frontend development server:

```bash
npm run dev
```

Create a production build:

```bash
npm run build
```

### Step 3: Configure the Backend

Open another terminal from the project root.

```bash
cd backend
npm install
```

Create a file named `.env` inside the `backend` directory.

Add:

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SECRET_KEY=your_supabase_secret_key
```

Start the backend:

```bash
npm start
```

The backend runs on the configured `PORT`, or port 5000 by default.

### Important Security Notes

- Never commit actual `.env` files to GitHub.
- Never expose the Supabase secret key in frontend code.
- Keep server-side secret keys in backend environment variables.
- Use appropriate Row Level Security policies and access controls.
- Use placeholder values in public documentation.

### REST API Documentation

The following endpoints are implemented in the backend.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Backend health check |
| GET | `/api/health/supabase` | Supabase connection check |
| POST | `/api/files` | Upload a file |
| GET | `/api/files?tenant_id=ID` | Retrieve workspace files |
| POST | `/api/files/:id/share` | Generate a share link |
| GET | `/api/s/:token` | Access a shared file |
| GET | `/api/tenants/:id/usage` | Retrieve tenant storage usage |

### Authentication

Authenticated API endpoints require a valid Supabase access token.

Pass the token through the HTTP Authorization header:

```http
Authorization: Bearer YOUR_ACCESS_TOKEN
```

The public share endpoint uses its generated share token instead of requiring normal user authentication.

### File Upload

The file upload endpoint accepts:

- `tenant_id`
- `file`

The file is uploaded using multipart form data.

The backend checks workspace membership, file type, file size, and available tenant quota before storing the file.

---

## 7. Important Links

| Resource | Link |
|---|---|
| Live Application | https://campus-drive-flax.vercel.app/ |
| GitHub Repository | https://github.com/srivastavakhushi57/CampusDrive |
| Backend Health Check | https://campusdrive-backend.onrender.com/health |
| Demo Video | https://drive.google.com/file/d/1vLSof2P1_pZz5dMYTE_Z-mJ7lgrebc__/view?usp=sharing |
| Architecture Diagram | https://drive.google.com/file/d/1-YJ-DQ6oXc4TL7vpkx71EonmpLM4D7wZ/view?usp=sharing |

---

## 8. Declaration

I hereby declare that CampusDrive is developed as my Cloud Hackathon 2026 project for Problem Statement 3.

The project demonstrates the implementation of a multi-tenant cloud file management platform with authentication, file uploads, cloud storage, version management, secure sharing, storage quota enforcement, and activity logging.

The project documentation reflects the implemented functionality and the testing completed at the time of submission.

Performance under 800 concurrent users and zero-cost billing have not been independently certified.

### Participant Information

- **Name:** Khushi Srivastava
- **Roll Number:** 2500320100634
- **Branch/Section:** CSE 21
- **Institution:** ABES Engineering College
- **Project:** CampusDrive

---

**CampusDrive – Secure. Organized. Connected.**
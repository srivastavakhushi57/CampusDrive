
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const router = express.Router();

const authenticateUser = require('../middleware/auth');

const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 15 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const allowedTypes = [
            'application/pdf',
            'image/png',
            'image/jpeg',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        ];

        if (!allowedTypes.includes(file.mimetype)) {
            return cb(new Error('File type not allowed'));
        }

        cb(null, true);
    }
});

function handleUpload(req, res, next) {
    upload.single('file')(req, res, (error) => {
        if (error) {
            return res.status(400).json({
                error: error.message || 'File upload failed'
            });
        }
        next();
    });
}

function safeFilename(name) {
    return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

// GET /api/files?tenant_id=TENANT_ID
router.get('/', authenticateUser, async (req, res) => {
    try {
        const { tenant_id } = req.query;

        if (!tenant_id) {
            return res.status(400).json({
                error: 'tenant_id is required'
            });
        }

        const { data: membership, error: membershipError } =
            await req.supabase
                .from('memberships')
                .select('id')
                .eq('tenant_id', tenant_id)
                .eq('user_id', req.user.id)
                .maybeSingle();

        if (membershipError) throw membershipError;

        if (!membership) {
            return res.status(403).json({
                error: 'You are not a member of this workspace'
            });
        }

        const { data: files, error } = await req.supabase
            .from('files')
            .select(`
                id,
                tenant_id,
                name,
                mime_type,
                size_bytes,
                current_version,
                created_at,
                updated_at
            `)
            .eq('tenant_id', tenant_id)
            .is('deleted_at', null)
            .order('created_at', { ascending: false });

        if (error) throw error;

        return res.status(200).json({
            success: true,
            count: files.length,
            files
        });

    } catch (error) {
        console.error('GET /api/files:', error.message);
        return res.status(500).json({
            error: 'Failed to retrieve files'
        });
    }
});

// POST /api/files
router.post(
    '/',
    authenticateUser,
    handleUpload,
    async (req, res) => {
        let storagePath;

        try {
            const { tenant_id } = req.body;
            const file = req.file;

            if (!tenant_id || !file) {
                return res.status(400).json({
                    error: 'tenant_id and file are required'
                });
            }

            // Verify workspace membership
            const { data: membership, error: membershipError } =
                await req.supabase
                    .from('memberships')
                    .select('id')
                    .eq('tenant_id', tenant_id)
                    .eq('user_id', req.user.id)
                    .maybeSingle();

            if (membershipError) throw membershipError;

            if (!membership) {
                return res.status(403).json({
                    error: 'You are not a member of this workspace'
                });
            }

            // Get workspace quota
            const { data: tenant, error: tenantError } =
                await req.supabase
                    .from('tenants')
                    .select('storage_quota_bytes')
                    .eq('id', tenant_id)
                    .single();

            if (tenantError) throw tenantError;

            // Calculate current active file usage
            const { data: existingFiles, error: usageError } =
                await req.supabase
                    .from('files')
                    .select('size_bytes')
                    .eq('tenant_id', tenant_id)
                    .is('deleted_at', null);

            if (usageError) throw usageError;

            const usedBytes = existingFiles.reduce(
                (total, item) => total + Number(item.size_bytes || 0),
                0
            );

            const quota = Number(tenant.storage_quota_bytes);

            if (usedBytes + file.size > quota) {
                return res.status(413).json({
                    error: 'Workspace storage quota exceeded',
                    used_bytes: usedBytes,
                    quota_bytes: quota
                });
            }

            // Generate unique file ID and storage path
            const fileId = crypto.randomUUID();

            storagePath =
                `${tenant_id}/${fileId}/${safeFilename(file.originalname)}`;

            // Upload to private Supabase Storage
            const { error: storageError } =
                await req.supabase.storage
                    .from('campusdrive-files')
                    .upload(storagePath, file.buffer, {
                        contentType: file.mimetype,
                        upsert: false
                    });

            if (storageError) throw storageError;

            // Insert file record
            const { data: savedFile, error: fileError } =
                await req.supabase
                    .from('files')
                    .insert({
                        id: fileId,
                        tenant_id,
                        uploaded_by: req.user.id,
                        name: file.originalname,
                        mime_type: file.mimetype,
                        size_bytes: file.size,
                        storage_path: storagePath,
                        current_version: 1
                    })
                    .select()
                    .single();

            if (fileError) throw fileError;

            // Insert initial version record
            const { error: versionError } =
                await req.supabase
                    .from('file_versions')
                    .insert({
                        file_id: fileId,
                        version_number: 1,
                        storage_path: storagePath,
                        size_bytes: file.size,
                        uploaded_by: req.user.id
                    });

            if (versionError) {
                await req.supabase.from('files')
                    .delete()
                    .eq('id', fileId);

                throw versionError;
            }

            // Record activity
            await req.supabase
                .from('activity_logs')
                .insert({
                    tenant_id,
                    actor_id: req.user.id,
                    action: 'file_uploaded',
                    file_id: fileId,
                    details: {
                        filename: file.originalname,
                        size_bytes: file.size
                    }
                });

            return res.status(201).json({
                success: true,
                message: 'File uploaded successfully',
                file: savedFile
            });

        } catch (error) {
            console.error('POST /api/files:', error.message);

            // Clean up uploaded storage object if a later step failed
            if (storagePath) {
                await req.supabase.storage
                    .from('campusdrive-files')
                    .remove([storagePath]);
            }

            return res.status(500).json({
                error: 'File upload failed'
            });
        }
    }
);

// POST /api/files/:id/share
router.post('/:id/share', authenticateUser, async (req, res) => {
    try {
        const { id } = req.params;

        // Check that the file exists and user belongs to its workspace
        const { data: file, error: fileError } = await req.supabase
            .from('files')
            .select('id, tenant_id, name, deleted_at')
            .eq('id', id)
            .is('deleted_at', null)
            .maybeSingle();

        if (fileError) throw fileError;

        if (!file) {
            return res.status(404).json({ error: 'File not found' });
        }

        const { data: membership, error: membershipError } =
            await req.supabase
                .from('memberships')
                .select('id')
                .eq('tenant_id', file.tenant_id)
                .eq('user_id', req.user.id)
                .maybeSingle();

        if (membershipError) throw membershipError;

        if (!membership) {
            return res.status(403).json({
                error: 'You are not a member of this workspace'
            });
        }

        // Generate a secure, random share token
        const token = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto
            .createHash('sha256')
            .update(token)
            .digest('hex');

        const expiresAt = new Date(
            Date.now() + 10 * 60 * 1000
        ).toISOString();

        // Store only the token hash, never the raw token
        const { error: shareError } = await req.supabase
            .from('share_links')
            .insert({
                file_id: id,
                token_hash: tokenHash,
                created_by: req.user.id,
                expires_at: expiresAt,
                access_count: 0
            });

        if (shareError) throw shareError;

        // Record activity
        await req.supabase
            .from('activity_logs')
            .insert({
                tenant_id: file.tenant_id,
                actor_id: req.user.id,
                action: 'file_shared',
                file_id: id,
                details: {
                    expires_at: expiresAt
                }
            });

        const shareUrl =
            `${req.protocol}://${req.get('host')}/s/${token}`;

        return res.status(201).json({
            success: true,
            message: 'Share link created successfully',
            share_url: shareUrl,
            expires_at: expiresAt
        });

    } catch (error) {
        console.error('SHARE API ERROR:', error);

        return res.status(500).json({
    error: error.message
});
    }
});


const { createClient } = require('@supabase/supabase-js');

// GET /s/:token — Public access to a shared file
router.get('/s/:token', async (req, res) => {
    try {
        const { token } = req.params;

        if (!/^[a-f0-9]{64}$/i.test(token)) {
            return res.status(400).json({
                error: 'Invalid share token'
            });
        }

        const tokenHash = crypto
            .createHash('sha256')
            .update(token)
            .digest('hex');

        // Server-only client. Never expose this key to the frontend.
        const adminSupabase = createClient(
            process.env.SUPABASE_URL,
            process.env.SUPABASE_SECRET_KEY,
            {
                auth: {
                    persistSession: false,
                    autoRefreshToken: false
                }
            }
        );

        // Find a valid, active share link
        const { data: share, error: shareError } = await adminSupabase
            .from('share_links')
            .select(`
                id,
                file_id,
                expires_at,
                revoked_at,
                files (
                    id,
                    name,
                    storage_path,
                    deleted_at
                )
            `)
            .eq('token_hash', tokenHash)
            .is('revoked_at', null)
            .gt('expires_at', new Date().toISOString())
            .maybeSingle();

        if (shareError) throw shareError;

        if (!share || !share.files || share.files.deleted_at) {
            return res.status(404).json({
                error: 'Share link is invalid, expired, or revoked'
            });
        }

        // Create a short-lived download URL
        const { data: signedUrl, error: signedUrlError } =
            await adminSupabase.storage
                .from('campusdrive-files')
                .createSignedUrl(
                    share.files.storage_path,
                    60
                );

        if (signedUrlError) throw signedUrlError;

        // Increment access count
        const { error: updateError } = await adminSupabase
            .from('share_links')
            .update({
                access_count: (share.access_count || 0) + 1
            })
            .eq('id', share.id);

        if (updateError) throw updateError;

        return res.status(200).json({
            success: true,
            filename: share.files.name,
            download_url: signedUrl.signedUrl,
            expires_at: share.expires_at
        });

    } catch (error) {
        console.error('GET /s/:token:', error);
        return res.status(500).json({
            error: 'Unable to access shared file'
        });
    }
});


// GET /api/tenants/:id/usage
router.get('/tenants/:id/usage', authenticateUser, async (req, res) => {
    try {
        const { id } = req.params;

        // Verify workspace membership
        const { data: membership, error: membershipError } =
            await req.supabase
                .from('memberships')
                .select('id')
                .eq('tenant_id', id)
                .eq('user_id', req.user.id)
                .maybeSingle();

        if (membershipError) throw membershipError;

        if (!membership) {
            return res.status(403).json({
                error: 'You are not a member of this workspace'
            });
        }

        // Get workspace quota
        const { data: tenant, error: tenantError } =
            await req.supabase
                .from('tenants')
                .select('id, name, storage_quota_bytes')
                .eq('id', id)
                .single();

        if (tenantError) throw tenantError;

        // Calculate active file usage
        const { data: files, error: filesError } =
            await req.supabase
                .from('files')
                .select('size_bytes')
                .eq('tenant_id', id)
                .is('deleted_at', null);

        if (filesError) throw filesError;

        const usedBytes = files.reduce(
            (total, file) => total + Number(file.size_bytes || 0),
            0
        );

        const quotaBytes = Number(tenant.storage_quota_bytes);

        return res.status(200).json({
            success: true,
            tenant_id: tenant.id,
            tenant_name: tenant.name,
            used_bytes: usedBytes,
            quota_bytes: quotaBytes,
            remaining_bytes: Math.max(0, quotaBytes - usedBytes),
            used_mb: Number((usedBytes / 1048576).toFixed(2)),
            quota_mb: Number((quotaBytes / 1048576).toFixed(2)),
            usage_percentage: Number(
                ((usedBytes / quotaBytes) * 100).toFixed(2)
            )
        });

    } catch (error) {
        console.error('GET tenant usage:', error);

        return res.status(500).json({
            error: 'Failed to retrieve tenant usage'
        });
    }
});


module.exports = router;

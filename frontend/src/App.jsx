import { useEffect, useRef, useState } from 'react';
import { supabase } from './config/supabase';
import './App.css';

const BUCKET = 'campusdrive-files';

async function hashShareToken(token) {
  const bytes = new TextEncoder().encode(token);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function createRawShareToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  if (!bytes) return 'Unknown';

  const units = ['Bytes', 'KB', 'MB', 'GB'];
  const index = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );

  return `${(bytes / Math.pow(1024, index)).toFixed(2)} ${units[index]}`;
}

function safeFilename(name) {
  return name
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 150) || 'file';
}

function App() {
  // Authentication
  const [session, setSession] = useState(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [isSignup, setIsSignup] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');

  // Profile
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState('');

  // Workspaces
  const [workspaceName, setWorkspaceName] = useState('');
  const [workspaceMessage, setWorkspaceMessage] = useState('');
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const [workspacesLoading, setWorkspacesLoading] = useState(false);
  const [workspacesError, setWorkspacesError] = useState('');
  const [workspaceRefresh, setWorkspaceRefresh] = useState(0);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState(null);

  // Invite management
  const [expiryHours, setExpiryHours] = useState('24');
  const [maxUses, setMaxUses] = useState('5');
  const [inviteLoading, setInviteLoading] = useState({});
  const [inviteCodes, setInviteCodes] = useState({});
  const [inviteMessages, setInviteMessages] = useState({});

  // Join workspace
  const [joinCode, setJoinCode] = useState('');
  const [joinLoading, setJoinLoading] = useState(false);
  const [joinMessage, setJoinMessage] = useState('');

  // Members
  const [members, setMembers] = useState({});
  const [membersLoading, setMembersLoading] = useState({});
  const [membersError, setMembersError] = useState({});
  const [showMembers, setShowMembers] = useState({});

  // File management
  const [workspaceFiles, setWorkspaceFiles] = useState({});
  const [filesLoading, setFilesLoading] = useState({});
  const [fileMessages, setFileMessages] = useState({});
  const [uploading, setUploading] = useState({});
  const [fileActionLoading, setFileActionLoading] = useState({});
  const [fileVersions, setFileVersions] = useState({});
  const [versionsLoading, setVersionsLoading] = useState({});
  const [showVersions, setShowVersions] = useState({});
  const [versionMessages, setVersionMessages] = useState({});

  // Member-only file sharing
  const [shareLinks, setShareLinks] = useState({});
  const [shareLoading, setShareLoading] = useState({});
  const [shareListLoading, setShareListLoading] = useState({});
  const [showShareLinks, setShowShareLinks] = useState({});
  const [shareMessages, setShareMessages] = useState({});
  const [incomingShareMessage, setIncomingShareMessage] = useState('');

  // Activity log viewer
  const [activityLogs, setActivityLogs] = useState({});
  const [activityLoading, setActivityLoading] = useState({});
  const [activityErrors, setActivityErrors] = useState({});
  const [showActivity, setShowActivity] = useState({});
  const handledShareToken = useRef(false);

  // Activity logging is best-effort: a logging issue must not block file actions.
  const logActivity = async (tenantId, action, fileId = null, details = {}) => {
    if (!session?.user?.id || !tenantId) return;
    try {
      const { error } = await supabase.from('activity_logs').insert({
        tenant_id: tenantId,
        actor_id: session.user.id,
        action,
        file_id: fileId,
        details
      });
      if (error) console.warn('Activity log could not be saved:', error.message);
    } catch (logError) {
      console.warn('Activity log could not be saved:', logError.message);
    }
  };

  // Load recent activity for a workspace
  const loadActivityLogs = async (workspaceId) => {
    setShowActivity((prev) => ({ ...prev, [workspaceId]: true }));
    setActivityLoading((prev) => ({ ...prev, [workspaceId]: true }));
    setActivityErrors((prev) => ({ ...prev, [workspaceId]: '' }));

    try {
      const { data, error } = await supabase
        .from('activity_logs')
        .select('id, actor_id, action, file_id, details, created_at')
        .eq('tenant_id', workspaceId)
        .order('created_at', { ascending: false })
        .limit(30);

      if (error) throw error;
      setActivityLogs((prev) => ({ ...prev, [workspaceId]: data || [] }));
    } catch (error) {
      setActivityErrors((prev) => ({ ...prev, [workspaceId]: error.message }));
    } finally {
      setActivityLoading((prev) => ({ ...prev, [workspaceId]: false }));
    }
  };

  // Initial session
  useEffect(() => {
    let active = true;

    const getSession = async () => {
      const { data, error } = await supabase.auth.getSession();

      if (!active) return;

      if (error) setMessage(error.message);

      setSession(data?.session ?? null);
      setInitialLoading(false);
    };

    getSession();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  // Profile
  useEffect(() => {
    if (!session) {
      setProfile(null);
      setProfileError('');
      return;
    }

    let active = true;

    const fetchProfile = async () => {
      setProfileLoading(true);
      setProfileError('');

      const { data, error } = await supabase
        .from('profiles')
        .select('full_name')
        .eq('id', session.user.id)
        .maybeSingle();

      if (!active) return;

      if (error) {
        setProfileError(error.message);
      } else {
        setProfile(data);
      }

      setProfileLoading(false);
    };

    fetchProfile();

    return () => {
      active = false;
    };
  }, [session]);

  // Workspaces
  useEffect(() => {
    if (!session) {
      setWorkspaces([]);
      return;
    }

    let active = true;

    const fetchWorkspaces = async () => {
      setWorkspacesLoading(true);
      setWorkspacesError('');

      const { data, error } = await supabase
        .from('tenants')
        .select('id, name, created_at, storage_quota_bytes')
        .order('created_at', { ascending: false });

      if (!active) return;

      if (error) {
        setWorkspacesError(error.message);
      } else {
        setWorkspaces(data || []);
      }

      setWorkspacesLoading(false);
    };

    fetchWorkspaces();

    return () => {
      active = false;
    };
  }, [session, workspaceRefresh]);

  // Load files for all visible workspaces
  useEffect(() => {
    if (!session || workspaces.length === 0) {
      setWorkspaceFiles({});
      return;
    }

    let active = true;

    const fetchAllFiles = async () => {
      const ids = workspaces.map((workspace) => workspace.id);

      const { data, error } = await supabase
        .from('files')
        .select(
          'id, tenant_id, uploaded_by, name, mime_type, size_bytes, storage_path, current_version, created_at'
        )
        .in('tenant_id', ids)
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (!active) return;

      if (error) {
        setFileMessages((prev) => ({
          ...prev,
          general: error.message
        }));
        return;
      }

      const grouped = {};

      ids.forEach((id) => {
        grouped[id] = [];
      });

      (data || []).forEach((file) => {
        if (!grouped[file.tenant_id]) {
          grouped[file.tenant_id] = [];
        }

        grouped[file.tenant_id].push(file);
      });

      setWorkspaceFiles(grouped);
    };

    fetchAllFiles();

    return () => {
      active = false;
    };
  }, [session, workspaces]);

  // Authentication
  const handleAuth = async (e) => {
    e.preventDefault();
    setMessage('');
    setAuthLoading(true);

    try {
      if (isSignup) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: name }
          }
        });

        if (error) throw error;

        if (!data.session) {
          setMessage(
            'Signup successful! Please check your email to verify your account.'
          );
        } else {
          setMessage('Account created successfully!');
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;
      }
    } catch (error) {
      setMessage(error.message);
    } finally {
      setAuthLoading(false);
    }
  };

  // Logout
  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      setMessage(error.message);
    } else {
      setProfile(null);
      setWorkspaces([]);
      setInviteCodes({});
      setMembers({});
      setWorkspaceFiles({});
      setMessage('Logged out successfully.');
    }
  };

  // Create workspace
  const handleCreateWorkspace = async (e) => {
    e.preventDefault();

    if (!workspaceName.trim()) {
      setWorkspaceMessage('Please enter a workspace name.');
      return;
    }

    setWorkspaceLoading(true);
    setWorkspaceMessage('');

    try {
      const { error } = await supabase.rpc('create_workspace', {
        workspace_name: workspaceName.trim()
      });

      if (error) throw error;

      setWorkspaceMessage('Workspace created successfully!');
      setWorkspaceName('');
      setWorkspaceRefresh((prev) => prev + 1);
    } catch (error) {
      setWorkspaceMessage(error.message);
    } finally {
      setWorkspaceLoading(false);
    }
  };

  // Generate invite code
  const handleGenerateInvite = async (workspaceId) => {
    setInviteLoading((prev) => ({ ...prev, [workspaceId]: true }));

    setInviteMessages((prev) => ({
      ...prev,
      [workspaceId]: ''
    }));

    try {
      const { data, error } = await supabase.rpc(
        'create_invite_code',
        {
          p_tenant_id: workspaceId,
          p_expiry_hours: Number(expiryHours),
          p_max_uses: Number(maxUses)
        }
      );

      if (error) throw error;

      setInviteCodes((prev) => ({
        ...prev,
        [workspaceId]: data
      }));

      setInviteMessages((prev) => ({
        ...prev,
        [workspaceId]: 'Invite code generated successfully!'
      }));
    } catch (error) {
      setInviteMessages((prev) => ({
        ...prev,
        [workspaceId]: error.message
      }));
    } finally {
      setInviteLoading((prev) => ({
        ...prev,
        [workspaceId]: false
      }));
    }
  };

  // Copy invite code
  const handleCopyInvite = async (workspaceId) => {
    const code = inviteCodes[workspaceId];

    try {
      await navigator.clipboard.writeText(code);

      setInviteMessages((prev) => ({
        ...prev,
        [workspaceId]: 'Invite code copied!'
      }));
    } catch {
      setInviteMessages((prev) => ({
        ...prev,
        [workspaceId]: 'Could not copy. Please copy manually.'
      }));
    }
  };

  // Join workspace
  const handleJoinWorkspace = async (e) => {
    e.preventDefault();

    if (!joinCode.trim()) {
      setJoinMessage('Please enter an invite code.');
      return;
    }

    setJoinLoading(true);
    setJoinMessage('');

    try {
      const { error } = await supabase.rpc(
        'join_workspace_with_code',
        {
          p_code: joinCode.trim()
        }
      );

      if (error) throw error;

      setJoinMessage('You successfully joined the workspace!');
      setJoinCode('');
      setWorkspaceRefresh((prev) => prev + 1);
    } catch (error) {
      setJoinMessage(error.message);
    } finally {
      setJoinLoading(false);
    }
  };

  // Load workspace members
  const handleLoadMembers = async (workspaceId) => {
    if (showMembers[workspaceId]) {
      setShowMembers((prev) => ({
        ...prev,
        [workspaceId]: false
      }));
      return;
    }

    setShowMembers((prev) => ({
      ...prev,
      [workspaceId]: true
    }));

    setMembersLoading((prev) => ({
      ...prev,
      [workspaceId]: true
    }));

    setMembersError((prev) => ({
      ...prev,
      [workspaceId]: ''
    }));

    const { data, error } = await supabase.rpc(
      'get_workspace_members',
      {
        p_tenant_id: workspaceId
      }
    );

    if (error) {
      setMembersError((prev) => ({
        ...prev,
        [workspaceId]: error.message
      }));
    } else {
      setMembers((prev) => ({
        ...prev,
        [workspaceId]: data || []
      }));
    }

    setMembersLoading((prev) => ({
      ...prev,
      [workspaceId]: false
    }));
  };

  // Refresh files for one workspace
  const loadWorkspaceFiles = async (workspaceId) => {
    setFilesLoading((prev) => ({
      ...prev,
      [workspaceId]: true
    }));

    const { data, error } = await supabase
      .from('files')
      .select(
        'id, tenant_id, uploaded_by, name, mime_type, size_bytes, storage_path, current_version, created_at'
      )
      .eq('tenant_id', workspaceId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      setFileMessages((prev) => ({
        ...prev,
        [workspaceId]: error.message
      }));
    } else {
      setWorkspaceFiles((prev) => ({
        ...prev,
        [workspaceId]: data || []
      }));
    }

    setFilesLoading((prev) => ({
      ...prev,
      [workspaceId]: false
    }));
  };

  // Upload file
  const handleFileUpload = async (workspaceId, selectedFile, inputElement) => {
    if (!selectedFile || !session) return;

    const fileId = crypto.randomUUID();
    const storagePath =
      `${workspaceId}/${fileId}/${safeFilename(selectedFile.name)}`;

    setUploading((prev) => ({
      ...prev,
      [workspaceId]: true
    }));

    setFileMessages((prev) => ({
      ...prev,
      [workspaceId]: ''
    }));

    let storageUploaded = false;
    let databaseFileCreated = false;

    try {
      // Check workspace storage quota before uploading
      const { data: workspace, error: workspaceError } = await supabase
        .from('tenants')
        .select('storage_quota_bytes')
        .eq('id', workspaceId)
        .single();

      if (workspaceError) throw workspaceError;

      const { data: existingFiles, error: filesError } = await supabase
        .from('files')
        .select('size_bytes')
        .eq('tenant_id', workspaceId)
        .is('deleted_at', null);

      if (filesError) throw filesError;

      const usedBytes = (existingFiles || []).reduce(
        (total, file) => total + Number(file.size_bytes || 0),
        0
      );

      const quotaBytes = Number(workspace.storage_quota_bytes);

      if (usedBytes + selectedFile.size > quotaBytes) {
        throw new Error(
          `Storage quota exceeded! You have ${formatBytes(
            Math.max(0, quotaBytes - usedBytes)
          )} remaining.`
        );
      }

      // Upload file to Supabase Storage
      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, selectedFile, {
          cacheControl: '3600',
          upsert: false,
          contentType: selectedFile.type || 'application/octet-stream'
        });

      if (uploadError) throw uploadError;

      storageUploaded = true;

      // Create file database record
      const { error: fileError } = await supabase
        .from('files')
        .insert({
          id: fileId,
          tenant_id: workspaceId,
          uploaded_by: session.user.id,
          name: selectedFile.name,
          mime_type: selectedFile.type || 'application/octet-stream',
          size_bytes: selectedFile.size,
          storage_path: storagePath,
          current_version: 1
        });

      if (fileError) throw fileError;

      databaseFileCreated = true;

      // Save version history
      const { error: versionError } = await supabase
        .from('file_versions')
        .insert({
          file_id: fileId,
          version_number: 1,
          storage_path: storagePath,
          size_bytes: selectedFile.size,
          uploaded_by: session.user.id
        });

      if (versionError) throw versionError;

      await logActivity(workspaceId, 'upload', fileId, {
        file_name: selectedFile.name,
        size_bytes: selectedFile.size,
        version: 1
      });

      setFileMessages((prev) => ({
        ...prev,
        [workspaceId]: 'File uploaded successfully!'
      }));

      await loadWorkspaceFiles(workspaceId);
    } catch (error) {
      // Clean up incomplete upload
      if (storageUploaded) {
        await supabase.storage
          .from(BUCKET)
          .remove([storagePath]);
      }

      if (databaseFileCreated) {
        await supabase
          .from('files')
          .delete()
          .eq('id', fileId);
      }

      setFileMessages((prev) => ({
        ...prev,
        [workspaceId]: `Upload failed: ${error.message}`
      }));
    } finally {
      setUploading((prev) => ({
        ...prev,
        [workspaceId]: false
      }));

      if (inputElement) inputElement.value = '';
    }
  };

  // Load version history for a file
  const loadFileVersions = async (fileId) => {
    setVersionsLoading((prev) => ({ ...prev, [fileId]: true }));
    setVersionMessages((prev) => ({ ...prev, [fileId]: '' }));

    const { data, error } = await supabase
      .from('file_versions')
      .select('id, file_id, version_number, storage_path, size_bytes, uploaded_by, created_at')
      .eq('file_id', fileId)
      .order('version_number', { ascending: false });

    if (error) {
      setVersionMessages((prev) => ({
        ...prev,
        [fileId]: `Could not load version history: ${error.message}`
      }));
    } else {
      setFileVersions((prev) => ({ ...prev, [fileId]: data || [] }));
    }

    setVersionsLoading((prev) => ({ ...prev, [fileId]: false }));
  };

  // Show or hide version history
  const handleToggleVersions = async (fileId) => {
    const willShow = !showVersions[fileId];
    setShowVersions((prev) => ({ ...prev, [fileId]: willShow }));

    if (willShow) {
      await loadFileVersions(fileId);
    }
  };

  
  
  
  // Upload a newer version of an existing file
  const handleUploadNewVersion = async (file, selectedFile, inputElement) => {
    if (!selectedFile || !session) return;

    let nextVersion = Number(file.current_version || 1) + 1;
    let storagePath = '';

    setFileActionLoading((prev) => ({ ...prev, [file.id]: 'version' }));
    setVersionMessages((prev) => ({ ...prev, [file.id]: '' }));

    let storageUploaded = false;
    let versionRecordCreated = false;
    let versionCommitted = false;

    try {
      // Always use a number higher than every retained version.
      // This also works after restoring an older version.
      const { data: latestVersionRows, error: latestVersionError } = await supabase
        .from('file_versions')
        .select('version_number')
        .eq('file_id', file.id)
        .order('version_number', { ascending: false })
        .limit(1);

      if (latestVersionError) throw latestVersionError;

      nextVersion = Math.max(
        Number(file.current_version || 0),
        Number(latestVersionRows?.[0]?.version_number || 0)
      ) + 1;
      storagePath =
        `${file.tenant_id}/${file.id}/v${nextVersion}_${safeFilename(selectedFile.name)}`;

      // 1. Get workspace quota
      const { data: workspace, error: workspaceError } = await supabase
        .from('tenants')
        .select('storage_quota_bytes')
        .eq('id', file.tenant_id)
        .single();

      if (workspaceError) throw workspaceError;

      // 2. Get active files in this workspace
      const { data: activeFiles, error: filesError } = await supabase
        .from('files')
        .select('id')
        .eq('tenant_id', file.tenant_id)
        .is('deleted_at', null);

      if (filesError) throw filesError;

      // 3. Count all retained versions, including older versions
      const activeFileIds = (activeFiles || []).map((item) => item.id);
      let usedBytes = 0;

      if (activeFileIds.length > 0) {
        const { data: versions, error: versionsError } = await supabase
          .from('file_versions')
          .select('size_bytes')
          .in('file_id', activeFileIds);

        if (versionsError) throw versionsError;

        usedBytes = (versions || []).reduce(
          (total, version) => total + Number(version.size_bytes || 0),
          0
        );
      }

      const quotaBytes = Number(workspace.storage_quota_bytes || 0);

      if (usedBytes + selectedFile.size > quotaBytes) {
        throw new Error(
          `Storage quota exceeded! You have ${formatBytes(
            Math.max(0, quotaBytes - usedBytes)
          )} remaining.`
        );
      }

      // 4. Upload new version to storage
      const { error: uploadError } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, selectedFile, {
          cacheControl: '3600',
          upsert: false,
          contentType: selectedFile.type || 'application/octet-stream'
        });

      if (uploadError) throw uploadError;
      storageUploaded = true;

      // 5. Save version history
      const { error: versionError } = await supabase
        .from('file_versions')
        .insert({
          file_id: file.id,
          version_number: nextVersion,
          storage_path: storagePath,
          size_bytes: selectedFile.size,
          uploaded_by: session.user.id
        });

      if (versionError) throw versionError;
      versionRecordCreated = true;

      // 6. Update current file information
      const { error: updateError } = await supabase
        .from('files')
        .update({
          current_version: nextVersion,
          storage_path: storagePath,
          size_bytes: selectedFile.size,
          mime_type: selectedFile.type || 'application/octet-stream',
          updated_at: new Date().toISOString()
        })
        .eq('id', file.id);

      if (updateError) throw updateError;

      versionCommitted = true;

      await logActivity(file.tenant_id, 'new_version', file.id, {
        file_name: file.name,
        version: nextVersion,
        size_bytes: selectedFile.size
      });

      // 7. Keep only the latest 3 versions
      const { data: allVersions, error: historyError } = await supabase
        .from('file_versions')
        .select('version_number, storage_path')
        .eq('file_id', file.id)
        .order('version_number', { ascending: false });

      if (historyError) throw historyError;

      const oldVersions = (allVersions || []).slice(3);

      if (oldVersions.length > 0) {
        const oldPaths = oldVersions.map((version) => version.storage_path);

        // Delete old storage files
        const { error: removeError } = await supabase.storage
          .from(BUCKET)
          .remove(oldPaths);

        if (removeError) throw removeError;

        // Delete old history records
        const oldNumbers = oldVersions.map(
          (version) => version.version_number
        );

        const { error: deleteError } = await supabase
          .from('file_versions')
          .delete()
          .eq('file_id', file.id)
          .in('version_number', oldNumbers);

        if (deleteError) throw deleteError;
      }

      setVersionMessages((prev) => ({
        ...prev,
        [file.id]: `Version ${nextVersion} uploaded successfully!`
      }));

    } catch (error) {
      if (!versionCommitted) {
        if (versionRecordCreated) {
          await supabase
            .from('file_versions')
            .delete()
            .eq('file_id', file.id)
            .eq('version_number', nextVersion);
        }

        if (storageUploaded) {
          await supabase.storage
            .from(BUCKET)
            .remove([storagePath]);
        }

        setVersionMessages((prev) => ({
          ...prev,
          [file.id]: `New version upload failed: ${error.message}`
        }));
      } else {
        setVersionMessages((prev) => ({
          ...prev,
          [file.id]: `Version ${nextVersion} uploaded, but cleanup needs attention: ${error.message}`
        }));
      }

    } finally {
      setFileActionLoading((prev) => ({ ...prev, [file.id]: '' }));

      if (inputElement) inputElement.value = '';

      await loadWorkspaceFiles(file.tenant_id);

      if (showVersions[file.id]) {
        await loadFileVersions(file.id);
      }
    }
  };



  // Download a specific older or current version
  const handleDownloadVersion = async (version) => {
    const loadingKey = `version-${version.id}`;
    setFileActionLoading((prev) => ({ ...prev, [loadingKey]: 'download' }));

    try {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(version.storage_path, 60);

      if (error) throw error;

      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
      const parentFile = Object.values(workspaceFiles).flat().find((item) => item.id === version.file_id);
      if (parentFile) {
        await logActivity(parentFile.tenant_id, 'download_version', parentFile.id, {
          file_name: parentFile.name,
          version: version.version_number
        });
      }
    } catch (error) {
      alert(`Version download failed: ${error.message}`);
    } finally {
      setFileActionLoading((prev) => ({ ...prev, [loadingKey]: '' }));
    }
  };

  // Restore a retained version by pointing the file record to its stored object.
  // No duplicate storage object is created, so restoring does not consume extra quota.
  const handleRestoreVersion = async (file, version) => {
    if (!session || !version) return;

    if (Number(version.version_number) === Number(file.current_version)) {
      setVersionMessages((prev) => ({
        ...prev,
        [file.id]: 'This version is already the current version.'
      }));
      return;
    }

    const confirmed = window.confirm(
      `Restore version ${version.version_number} of "${file.name}"?`
    );
    if (!confirmed) return;

    setFileActionLoading((prev) => ({ ...prev, [file.id]: 'restore' }));
    setVersionMessages((prev) => ({ ...prev, [file.id]: '' }));

    try {
      const { error } = await supabase
        .from('files')
        .update({
          storage_path: version.storage_path,
          size_bytes: version.size_bytes,
          current_version: version.version_number,
          updated_at: new Date().toISOString()
        })
        .eq('id', file.id)
        .eq('tenant_id', file.tenant_id);

      if (error) throw error;

      await logActivity(file.tenant_id, 'restore_version', file.id, {
        file_name: file.name,
        restored_version: version.version_number
      });

      setVersionMessages((prev) => ({
        ...prev,
        [file.id]: `Version ${version.version_number} restored successfully!`
      }));
    } catch (error) {
      setVersionMessages((prev) => ({
        ...prev,
        [file.id]: `Restore failed: ${error.message}`
      }));
    } finally {
      setFileActionLoading((prev) => ({ ...prev, [file.id]: '' }));
      await loadWorkspaceFiles(file.tenant_id);
      await loadFileVersions(file.id);
    }
  };

  // Download file from private bucket
  const handleDownloadFile = async (file) => {
    setFileActionLoading((prev) => ({
      ...prev,
      [file.id]: 'download'
    }));

    try {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(file.storage_path, 60);

      if (error) throw error;

      window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
      await logActivity(file.tenant_id, 'download', file.id, {
        file_name: file.name,
        version: file.current_version
      });
    } catch (error) {
      alert(`Download failed: ${error.message}`);
    } finally {
      setFileActionLoading((prev) => ({
        ...prev,
        [file.id]: ''
      }));
    }
  };

  // Delete file
  const handleDeleteFile = async (file) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete "${file.name}"?`
    );

    if (!confirmed) return;

    setFileActionLoading((prev) => ({
      ...prev,
      [file.id]: 'delete'
    }));

    try {
      // Remove object first while its database record is still active
      const { error: storageError } = await supabase.storage
        .from(BUCKET)
        .remove([file.storage_path]);

      if (storageError) throw storageError;

      // Soft-delete the database record
      const { error: databaseError } = await supabase
        .from('files')
        .update({
          deleted_at: new Date().toISOString()
        })
        .eq('id', file.id);

      if (databaseError) {
        throw new Error(
          `Storage object was deleted, but database update failed: ${databaseError.message}`
        );
      }

      await logActivity(file.tenant_id, 'delete', file.id, {
        file_name: file.name
      });

      setFileMessages((prev) => ({
        ...prev,
        [file.tenant_id]: 'File deleted successfully!'
      }));

      await loadWorkspaceFiles(file.tenant_id);
    } catch (error) {
      setFileMessages((prev) => ({
        ...prev,
        [file.tenant_id]: `Delete failed: ${error.message}`
      }));
    } finally {
      setFileActionLoading((prev) => ({
        ...prev,
        [file.id]: ''
      }));
    }
  };

  // Create a private share link that works only for logged-in workspace members.
  const handleCreateShareLink = async (file) => {
    setShareLoading((prev) => ({ ...prev, [file.id]: true }));
    setShareMessages((prev) => ({ ...prev, [file.id]: '' }));

    try {
      const token = createRawShareToken();
      const tokenHash = await hashShareToken(token);
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      const { error } = await supabase.from('share_links').insert({
        file_id: file.id,
        token_hash: tokenHash,
        created_by: session.user.id,
        expires_at: expiresAt
      });
      if (error) throw error;

      await logActivity(file.tenant_id, 'share_link_created', file.id, {
        file_name: file.name,
        expires_at: expiresAt
      });

      const shareUrl = `${window.location.origin}${window.location.pathname}?share=${token}`;
      await navigator.clipboard.writeText(shareUrl);
      setShareMessages((prev) => ({
        ...prev,
        [file.id]: 'Secure link copied. It expires in 10 minutes and requires workspace membership.'
      }));
      await loadShareLinks(file.id);
    } catch (error) {
      setShareMessages((prev) => ({
        ...prev,
        [file.id]: `Share link creation failed: ${error.message}`
      }));
    } finally {
      setShareLoading((prev) => ({ ...prev, [file.id]: false }));
    }
  };

  const loadShareLinks = async (fileId) => {
    setShowShareLinks((prev) => ({ ...prev, [fileId]: true }));
    setShareListLoading((prev) => ({ ...prev, [fileId]: true }));
    setShareMessages((prev) => ({ ...prev, [fileId]: '' }));

    try {
      const { data, error } = await supabase
        .from('share_links')
        .select('id, file_id, created_by, expires_at, revoked_at, access_count, created_at')
        .eq('file_id', fileId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setShareLinks((prev) => ({ ...prev, [fileId]: data || [] }));
    } catch (error) {
      setShareMessages((prev) => ({
        ...prev,
        [fileId]: `Could not load links: ${error.message}`
      }));
    } finally {
      setShareListLoading((prev) => ({ ...prev, [fileId]: false }));
    }
  };

  const handleRevokeShareLink = async (fileId, linkId) => {
    const { error } = await supabase
      .from('share_links')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', linkId);

    if (error) {
      setShareMessages((prev) => ({ ...prev, [fileId]: `Could not revoke link: ${error.message}` }));
      return;
    }
    const parentFile = Object.values(workspaceFiles).flat().find((item) => item.id === fileId);
    if (parentFile) {
      await logActivity(parentFile.tenant_id, 'share_link_revoked', fileId, {
        file_name: parentFile.name
      });
    }
    setShareMessages((prev) => ({ ...prev, [fileId]: 'Share link revoked.' }));
    await loadShareLinks(fileId);
  };

  // Open an incoming share only after login; the RPC verifies expiry, revocation and membership.
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('share');
    if (!token || !session || handledShareToken.current) return;

    handledShareToken.current = true;
    const openSharedFile = async () => {
      setIncomingShareMessage('Checking secure share link...');
      try {
        const tokenHash = await hashShareToken(token);
        const { data: fileId, error: rpcError } = await supabase.rpc('use_share_link', {
          p_token_hash: tokenHash
        });
        if (rpcError) throw rpcError;

        const { data: file, error: fileError } = await supabase
          .from('files')
          .select('id, name, storage_path')
          .eq('id', fileId)
          .is('deleted_at', null)
          .single();
        if (fileError) throw fileError;

        const { data: signed, error: signedError } = await supabase.storage
          .from(BUCKET)
          .createSignedUrl(file.storage_path, 60);
        if (signedError) throw signedError;

        setIncomingShareMessage(`Access approved for ${file.name}. Opening file...`);
        window.location.assign(signed.signedUrl);
      } catch (error) {
        setIncomingShareMessage(`Unable to open shared file: ${error.message}`);
      }
    };
    openSharedFile();
  }, [session]);

  // Loading
  if (initialLoading) {
    return <div className="loading">Loading CampusDrive...</div>;
  }

  // Dashboard
  if (session) {
    const displayName =
      profile?.full_name ||
      session.user.user_metadata?.full_name ||
      'CampusDrive User';

    return (
      <div className="dashboard">
        <nav className="navbar">
          <h2>
            Campus<span>Drive</span>
          </h2>
          <button onClick={handleLogout}>Logout</button>
        </nav>

        <main className="welcome">
          <h1>Welcome, <span className="welcome-name">{displayName}</span>!</h1>
          <p>You are successfully logged in.</p>
          {incomingShareMessage && <p className="workspace-message">{incomingShareMessage}</p>}

          <div className="user-card">
            <h3>Account Information</h3>
            <p><strong>Full Name:</strong> {displayName}</p>
            <p><strong>Email:</strong> {session.user.email}</p>
            <p><strong>User ID:</strong> {session.user.id}</p>

            {profileLoading && <p>Loading profile...</p>}
            {profileError && (
              <p className="workspace-message">
                Profile issue: {profileError}
              </p>
            )}
          </div>

          {/* Create workspace */}
          <div className="workspace-card">
            <h2>Create Your Workspace</h2>
            <p>Create a workspace for your college club or department.</p>

            <form onSubmit={handleCreateWorkspace}>
              <input
                type="text"
                placeholder="Enter workspace name"
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                required
              />

              <button type="submit" disabled={workspaceLoading}>
                {workspaceLoading ? 'Creating...' : 'Create Workspace'}
              </button>
            </form>

            {workspaceMessage && (
              <p className="workspace-message">{workspaceMessage}</p>
            )}
          </div>

          {/* Join workspace */}
          <div className="workspace-card">
            <h2>Join a Workspace</h2>
            <p>Enter an invite code to join another workspace.</p>

            <form onSubmit={handleJoinWorkspace}>
              <input
                type="text"
                placeholder="Enter workspace invite code"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                required
              />

              <button type="submit" disabled={joinLoading}>
                {joinLoading ? 'Joining...' : 'Join Workspace'}
              </button>
            </form>

            {joinMessage && (
              <p className="workspace-message">{joinMessage}</p>
            )}
          </div>

          {/* Workspaces */}
          <div className="workspace-card">
            <h2>My Workspaces</h2>

            {workspacesLoading && <p>Loading workspaces...</p>}

            {workspacesError && (
              <p className="workspace-message">{workspacesError}</p>
            )}

            {!workspacesLoading &&
              !workspacesError &&
              workspaces.length === 0 && (
                <p>
                  No workspaces yet. Create one or join using an invite code.
                </p>
              )}

            {workspaces.map((workspace) => (
              <div className="workspace-item" key={workspace.id}>
                <h3>{workspace.name}</h3>

                <p>
                  <strong>Workspace ID:</strong> {workspace.id}
                </p>

                <p>
                  <strong>Created:</strong>{' '}
                  {workspace.created_at
                    ? new Date(workspace.created_at).toLocaleDateString()
                    : 'Unknown'}
                </p>

                <button
                  type="button"
                  className="workspace-open-button"
                  aria-expanded={selectedWorkspaceId === workspace.id}
                  onClick={() => setSelectedWorkspaceId((current) =>
                    current === workspace.id ? null : workspace.id
                  )}
                >
                  {selectedWorkspaceId === workspace.id
                    ? 'Close Workspace'
                    : 'Open Workspace'}
                  <span aria-hidden="true">{selectedWorkspaceId === workspace.id ? '−' : '→'}</span>
                </button>

                {selectedWorkspaceId === workspace.id && (
                  <div className="workspace-details">
                    <hr />

                {/* Invite management */}
                <h3>Invite Members</h3>
                <p>Generate a code to invite people into this workspace.</p>

                <div className="invite-settings">
                  <label>
                    Expiry:
                    <select
                      value={expiryHours}
                      onChange={(e) => setExpiryHours(e.target.value)}
                    >
                      <option value="1">1 hour</option>
                      <option value="24">24 hours</option>
                      <option value="72">3 days</option>
                      <option value="168">7 days</option>
                      <option value="720">30 days</option>
                    </select>
                  </label>

                  <label>
                    Maximum uses:
                    <input
                      type="number"
                      min="1"
                      max="1000"
                      value={maxUses}
                      onChange={(e) => setMaxUses(e.target.value)}
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => handleGenerateInvite(workspace.id)}
                  disabled={!!inviteLoading[workspace.id]}
                >
                  {inviteLoading[workspace.id]
                    ? 'Generating...'
                    : 'Generate Invite Code'}
                </button>

                {inviteCodes[workspace.id] && (
                  <div className="invite-code-box">
                    <p><strong>Your invite code:</strong></p>
                    <code>{inviteCodes[workspace.id]}</code>

                    <button
                      type="button"
                      onClick={() => handleCopyInvite(workspace.id)}
                    >
                      Copy Code
                    </button>

                    <p>
                      Expires in {expiryHours} hour(s). Maximum uses: {maxUses}.
                    </p>
                  </div>
                )}

                {inviteMessages[workspace.id] && (
                  <p className="workspace-message">
                    {inviteMessages[workspace.id]}
                  </p>
                )}

                <hr />

                {/* Members */}
                <h3>Workspace Members</h3>

                <button
                  type="button"
                  onClick={() => handleLoadMembers(workspace.id)}
                >
                  {showMembers[workspace.id] ? 'Hide Members' : 'View Members'}
                </button>

                {showMembers[workspace.id] && (
                  <div className="members-list">
                    {membersLoading[workspace.id] && (
                      <p>Loading members...</p>
                    )}

                    {membersError[workspace.id] && (
                      <p className="workspace-message">
                        {membersError[workspace.id]}
                      </p>
                    )}

                    {(members[workspace.id] || []).map((member) => (
                      <div className="member-item" key={member.user_id}>
                        <div>
                          <strong>
                            {member.full_name || 'Unnamed member'}
                          </strong>
                          <p>{member.user_id}</p>
                          <p>
                            Joined:{' '}
                            {member.joined_at
                              ? new Date(member.joined_at).toLocaleDateString()
                              : 'Unknown'}
                          </p>
                        </div>

                        <span className="member-role">{member.role}</span>
                      </div>
                    ))}
                  </div>
                )}

                <hr />

                {/* Activity Log */}
                <section className="activity-log-section" style={{ margin: '16px 0' }}>
                  <h3>Workspace Activity</h3>
                  <p>Recent file and sharing activity in this workspace.</p>
                  <button
                    type="button"
                    onClick={() => {
                      if (showActivity[workspace.id]) {
                        setShowActivity((prev) => ({ ...prev, [workspace.id]: false }));
                      } else {
                        loadActivityLogs(workspace.id);
                      }
                    }}
                    disabled={!!activityLoading[workspace.id]}
                  >
                    {activityLoading[workspace.id]
                      ? 'Loading activity...'
                      : showActivity[workspace.id]
                        ? 'Hide Activity'
                        : 'View Activity Log'}
                  </button>

                  {showActivity[workspace.id] && (
                    <div className="activity-log-list" style={{ marginTop: '12px' }}>
                      {activityLoading[workspace.id] && <p>Loading activity...</p>}
                      {activityErrors[workspace.id] && (
                        <p className="workspace-message">{activityErrors[workspace.id]}</p>
                      )}
                      {!activityLoading[workspace.id] && !activityErrors[workspace.id] &&
                        (activityLogs[workspace.id] || []).length === 0 && (
                          <p>No activity has been recorded yet.</p>
                        )}
                      {(activityLogs[workspace.id] || []).map((entry) => (
                        <div key={entry.id} className="activity-log-item" style={{ padding: '10px 0', borderBottom: '1px solid #e5e7eb' }}>
                          <strong>{String(entry.action || 'activity').replaceAll('_', ' ')}</strong>
                          <p style={{ margin: '4px 0' }}>
                            {entry.details?.file_name || 'Workspace activity'}
                          </p>
                          <small>By: {entry.actor_id === session.user.id ? 'You' : entry.actor_id}</small>
                          <br />
                          <small>{entry.created_at ? new Date(entry.created_at).toLocaleString() : 'Time unavailable'}</small>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <hr />

                {/* File management */}
                <div className="file-section">
                  <h3>Workspace Files</h3>
                  <p>Upload, view and download your workspace documents.</p>
                  {(() => {
                    const usedBytes = (workspaceFiles[workspace.id] || []).reduce(
                      (total, item) => total + Number(item.size_bytes || 0), 0
                    );
                    const quotaBytes = Number(workspace.storage_quota_bytes || 0);
                    const percentage = quotaBytes > 0
                      ? Math.min(100, (usedBytes / quotaBytes) * 100)
                      : null;
                    return (
                      <div className="storage-usage" style={{ margin: '12px 0 18px', padding: '12px', border: '1px solid #dbe2ea', borderRadius: '10px' }}>
                        <strong>Storage Usage</strong>
                        <p style={{ margin: '6px 0' }}>
                          {formatBytes(usedBytes)} used
                          {quotaBytes > 0 ? ` of ${formatBytes(quotaBytes)}` : ' · quota not configured'}
                        </p>
                        {percentage !== null && (
                          <div style={{ height: '8px', background: '#e5e7eb', borderRadius: '99px', overflow: 'hidden' }}>
                            <div style={{ width: `${percentage}%`, height: '100%', background: percentage >= 90 ? '#dc2626' : '#2563eb', borderRadius: '99px' }} />
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <label className="file-upload-label">
                    {uploading[workspace.id]
                      ? 'Uploading file...'
                      : 'Choose a file to upload'}

                    <input
                      type="file"
                      disabled={!!uploading[workspace.id]}
                      onChange={(e) =>
                        handleFileUpload(
                          workspace.id,
                          e.target.files?.[0],
                          e.target
                        )
                      }
                    />
                  </label>

                  {fileMessages[workspace.id] && (
                    <p className="workspace-message">
                      {fileMessages[workspace.id]}
                    </p>
                  )}

                  <div className="file-list-heading">
                    <h4>Uploaded Files</h4>
                    <button
                      type="button"
                      onClick={() => loadWorkspaceFiles(workspace.id)}
                      disabled={!!filesLoading[workspace.id]}
                    >
                      {filesLoading[workspace.id] ? 'Refreshing...' : 'Refresh'}
                    </button>
                  </div>

                  {filesLoading[workspace.id] && (
                    <p>Loading files...</p>
                  )}

                  {!filesLoading[workspace.id] &&
                    (workspaceFiles[workspace.id] || []).length === 0 && (
                      <p>No files uploaded to this workspace yet.</p>
                    )}

                  <div className="file-list">
                    {(workspaceFiles[workspace.id] || []).map((file) => (
                      <div className="file-item" key={file.id}>
                        <div className="file-info">
                          <strong>{file.name}</strong>
                          <p>{file.mime_type || 'Unknown file type'}</p>
                          <p>{formatBytes(Number(file.size_bytes))}</p>
                          <p>
                            Uploaded:{' '}
                            {file.created_at
                              ? new Date(file.created_at).toLocaleString()
                              : 'Unknown'}
                          </p>
                          <p>Version: {file.current_version}</p>
                        </div>

                        <div className="file-actions">
                          <button
                            type="button"
                            onClick={() => handleDownloadFile(file)}
                            disabled={!!fileActionLoading[file.id]}
                          >
                            {fileActionLoading[file.id] === 'download'
                              ? 'Preparing...'
                              : 'Download'}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleCreateShareLink(file)}
                            disabled={!!shareLoading[file.id]}
                          >
                            {shareLoading[file.id] ? 'Creating link...' : 'Create Share Link'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (showShareLinks[file.id]) {
                                setShowShareLinks((prev) => ({ ...prev, [file.id]: false }));
                              } else {
                                loadShareLinks(file.id);
                              }
                            }}
                            disabled={!!shareListLoading[file.id]}
                          >
                            {shareListLoading[file.id]
                              ? 'Loading links...'
                              : showShareLinks[file.id]
                                ? 'Hide Share Links'
                                : 'View Share Links'}
                          </button>

                          {(file.uploaded_by === session.user.id) && (
                            <label className="version-upload-label">
                              {fileActionLoading[file.id] === 'version'
                                ? 'Uploading version...'
                                : 'Upload New Version'}
                              <input
                                type="file"
                                disabled={!!fileActionLoading[file.id]}
                                onChange={(e) =>
                                  handleUploadNewVersion(
                                    file,
                                    e.target.files?.[0],
                                    e.target
                                  )
                                }
                              />
                            </label>
                          )}

                          <button
                            type="button"
                            onClick={() => handleToggleVersions(file.id)}
                            disabled={!!versionsLoading[file.id]}
                          >
                            {versionsLoading[file.id]
                              ? 'Loading...'
                              : showVersions[file.id]
                                ? 'Hide History'
                                : 'Version History'}
                          </button>

                          {(file.uploaded_by === session.user.id) && (
                            <button
                              type="button"
                              className="delete-file-button"
                              onClick={() => handleDeleteFile(file)}
                              disabled={!!fileActionLoading[file.id]}
                            >
                              {fileActionLoading[file.id] === 'delete'
                                ? 'Deleting...'
                                : 'Delete'}
                            </button>
                          )}
                        </div>

                        {shareMessages[file.id] && (
                          <p className="workspace-message">{shareMessages[file.id]}</p>
                        )}

                        {showShareLinks[file.id] && (
                          <div className="version-history share-links-panel">
                            <h4>Member-only Share Links</h4>
                            {shareListLoading[file.id] ? (
                              <p>Loading your share links...</p>
                            ) : (shareLinks[file.id] || []).length === 0 ? (
                              <p>No share links have been created for this file yet. Select “Create Share Link” to make one.</p>
                            ) : (
                              (shareLinks[file.id] || []).map((link) => {
                                const expired = new Date(link.expires_at).getTime() <= Date.now();
                                const inactive = !!link.revoked_at || expired;
                                return (
                                  <div className="version-item" key={link.id}>
                                    <div>
                                      <strong>{link.revoked_at ? 'Revoked' : expired ? 'Expired' : 'Active'}</strong>
                                      <p>Expires: {new Date(link.expires_at).toLocaleString()}</p>
                                      <p>Opened: {link.access_count} time(s)</p>
                                    </div>
                                    {!inactive && (
                                      <button type="button" onClick={() => handleRevokeShareLink(file.id, link.id)}>
                                        Revoke Link
                                      </button>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        )}

                        {versionMessages[file.id] && (
                          <p className="workspace-message">
                            {versionMessages[file.id]}
                          </p>
                        )}

                        {showVersions[file.id] && (
                          <div className="version-history">
                            <h4>Version History</h4>

                            {versionsLoading[file.id] && (
                              <p>Loading version history...</p>
                            )}

                            {!versionsLoading[file.id] &&
                              (fileVersions[file.id] || []).length === 0 && (
                                <p>No version history found.</p>
                              )}

                            {(fileVersions[file.id] || []).map((version) => (
                              <div className="version-item" key={version.id}>
                                <div>
                                  <strong>
                                    Version {version.version_number}
                                    {Number(version.version_number) ===
                                      Number(file.current_version)
                                      ? ' (Current)'
                                      : ''}
                                  </strong>
                                  <p>{formatBytes(Number(version.size_bytes))}</p>
                                  <p>
                                    Uploaded:{' '}
                                    {version.created_at
                                      ? new Date(version.created_at).toLocaleString()
                                      : 'Unknown'}
                                  </p>
                                </div>

                                <div className="version-actions">
                                  <button
                                    type="button"
                                    onClick={() => handleDownloadVersion(version)}
                                    disabled={
                                      !!fileActionLoading[`version-${version.id}`] ||
                                      !!fileActionLoading[file.id]
                                    }
                                  >
                                    {fileActionLoading[`version-${version.id}`]
                                      ? 'Preparing...'
                                      : 'Download'}
                                  </button>

                                  {file.uploaded_by === session.user.id &&
                                    Number(version.version_number) !== Number(file.current_version) && (
                                      <button
                                        type="button"
                                        onClick={() => handleRestoreVersion(file, version)}
                                        disabled={!!fileActionLoading[file.id]}
                                      >
                                        {fileActionLoading[file.id] === 'restore'
                                          ? 'Restoring...'
                                          : 'Restore'}
                                      </button>
                                    )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </main>
      </div>
    );
  }

  // Login and signup
  return (
    <div className="auth-container">
      <div className="auth-card">
        <h1>
          Campus<span>Drive</span>
        </h1>

        <p className="subtitle">Your Campus Workspace, Simplified.</p>

        <h2>{isSignup ? 'Create Account' : 'Welcome Back!'}</h2>

        <p className="description">
          {isSignup
            ? 'Join your campus workspace today.'
            : 'Login to access your workspace.'}
        </p>

        <form onSubmit={handleAuth}>
          {isSignup && (
            <div className="form-group">
              <label>Full Name</label>
              <input
                type="text"
                placeholder="Enter your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>
          )}

          <div className="form-group">
            <label>Email Address</label>
            <input
              type="email"
              placeholder="Enter your email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label>Password</label>
            <input
              type="password"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
            />
          </div>

          {new URLSearchParams(window.location.search).has('share') && (
            <p className="auth-message">Log in with a workspace member account to open this shared file.</p>
          )}
          {message && <p className="auth-message">{message}</p>}

          <button
            type="submit"
            className="auth-button"
            disabled={authLoading}
          >
            {authLoading
              ? 'Please wait...'
              : isSignup
                ? 'Create Account'
                : 'Login'}
          </button>
        </form>

        <p className="switch-auth">
          {isSignup
            ? 'Already have an account?'
            : "Don't have an account?"}

          <button
            type="button"
            onClick={() => {
              setIsSignup(!isSignup);
              setMessage('');
            }}
          >
            {isSignup ? 'Login' : 'Sign Up'}
          </button>
        </p>
      </div>
    </div>
  );
}

export default App;

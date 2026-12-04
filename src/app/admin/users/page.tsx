'use client';

import * as React from 'react';
import { Mail, Plus, Upload, UserCheck, UserX } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  DialogContent,
  ErrorState,
  FormField,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
  Textarea,
} from '@/components/ui';
import { useToast } from '@/components/providers/ToastProvider';

interface UserRow {
  id: string;
  email: string;
  displayName: string;
  status: string;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: Array<{ roleId: string; roleKey: string; roleName: string }>;
}

interface RoleOption {
  id: string;
  key: string;
  name: string;
}

export default function AdminUsersPage() {
  const { toast } = useToast();
  const [users, setUsers] = React.useState<UserRow[] | null>(null);
  const [roles, setRoles] = React.useState<RoleOption[]>([]);
  const [error, setError] = React.useState('');

  const [createOpen, setCreateOpen] = React.useState(false);
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [csvOpen, setCsvOpen] = React.useState(false);

  const [newName, setNewName] = React.useState('');
  const [newEmail, setNewEmail] = React.useState('');
  const [newPassword, setNewPassword] = React.useState('');
  const [selectedRoleId, setSelectedRoleId] = React.useState('');

  const [inviteEmail, setInviteEmail] = React.useState('');
  const [inviteLink, setInviteLink] = React.useState('');

  const [csvText, setCsvText] = React.useState('email,display_name,role\n');
  const [submitting, setSubmitting] = React.useState(false);

  const load = React.useCallback(async () => {
    setError('');
    try {
      const [uRes, rRes] = await Promise.all([fetch('/api/v1/users'), fetch('/api/v1/roles')]);
      const uData = await uRes.json();
      const rData = await rRes.json();
      if (!uRes.ok) {
        setError(uData.error ?? 'Failed to load users');
        return;
      }
      setUsers(uData.users ?? []);
      const rList = (rData.roles ?? []) as RoleOption[];
      setRoles(rList);
      if (rList.length > 0 && !selectedRoleId) {
        const studentRole = rList.find((r) => r.key === 'student') ?? rList[0]!;
        setSelectedRoleId(studentRole.id);
      }
    } catch {
      setError('Failed to fetch user directory');
    }
  }, [selectedRoleId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await fetch('/api/v1/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: newName,
        email: newEmail,
        password: newPassword || undefined,
        roleId: selectedRoleId || undefined,
      }),
    });
    const d = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      toast({ title: 'Could not create user', description: d.error, variant: 'error' });
      return;
    }
    toast({ title: 'User created', variant: 'success' });
    setCreateOpen(false);
    setNewName('');
    setNewEmail('');
    setNewPassword('');
    load();
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await fetch('/api/v1/users/invite', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: inviteEmail, roleId: selectedRoleId }),
    });
    const d = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      toast({ title: 'Invitation failed', description: d.error, variant: 'error' });
      return;
    }
    setInviteLink(d.inviteUrl);
    toast({ title: 'Invitation generated', variant: 'success' });
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await fetch('/api/v1/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ csvText }),
    });
    const d = await res.json();
    setSubmitting(false);
    if (!res.ok) {
      toast({ title: 'CSV import failed', description: d.error, variant: 'error' });
      return;
    }
    toast({
      title: `Imported ${d.createdCount} users`,
      description: d.errors?.length ? `${d.errors.length} rows skipped` : undefined,
      variant: 'success',
    });
    setCsvOpen(false);
    load();
  };

  const toggleStatus = async (user: UserRow) => {
    const nextStatus = user.status === 'suspended' ? 'active' : 'suspended';
    const res = await fetch(`/api/v1/users/${user.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      toast({ title: `User ${nextStatus === 'active' ? 'activated' : 'suspended'}`, variant: 'success' });
      load();
    } else {
      toast({ title: 'Status update failed', variant: 'error' });
    }
  };

  if (error) return <ErrorState description={error} onRetry={load} />;
  if (!users) return <PageSkeleton />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Manage institutional accounts, invitations, bulk CSV imports, and status."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setCsvOpen(true)}>
              <Upload className="h-4 w-4" />
              Bulk CSV Import
            </Button>
            <Button variant="outline" size="sm" onClick={() => { setInviteLink(''); setInviteOpen(true); }}>
              <Mail className="h-4 w-4" />
              Invite User
            </Button>
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Add User
            </Button>
          </>
        }
      />

      <DataTable
        data={users}
        keyField={(u) => u.id}
        searchable
        searchPlaceholder="Search by name or email..."
        searchFilter={(u, q) => u.displayName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)}
        emptyTitle="No users in directory"
        emptyDescription="Add users directly, send an invitation, or import via CSV."
        columns={[
          {
            key: 'name',
            header: 'User',
            sortable: true,
            sortValue: (u) => u.displayName.toLowerCase(),
            render: (u) => (
              <div>
                <p className="font-medium text-[var(--acedra-text-primary)]">{u.displayName}</p>
                <p className="text-xs text-[var(--acedra-text-secondary)]">{u.email}</p>
              </div>
            ),
          },
          {
            key: 'roles',
            header: 'Roles',
            render: (u) => (
              <div className="flex flex-wrap gap-1">
                {u.roles.length === 0 ? (
                  <Badge variant="neutral">Unassigned</Badge>
                ) : (
                  u.roles.map((r) => (
                    <Badge key={r.roleId} variant="primary">
                      {r.roleName}
                    </Badge>
                  ))
                )}
              </div>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            render: (u) => (
              <Badge variant={u.status === 'active' ? 'success' : u.status === 'suspended' ? 'error' : 'warning'}>
                {u.status}
              </Badge>
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            align: 'right',
            render: (u) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="sm" onClick={() => toggleStatus(u)}>
                  {u.status === 'suspended' ? (
                    <>
                      <UserCheck className="h-3.5 w-3.5" /> Activate
                    </>
                  ) : (
                    <>
                      <UserX className="h-3.5 w-3.5" /> Suspend
                    </>
                  )}
                </Button>
              </div>
            ),
          },
        ]}
      />

      {/* Create User Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent title="Create User" description="Provision a new institutional account immediately.">
          <form onSubmit={handleCreateUser} className="space-y-4">
            <FormField label="Full name" required>
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} required />
            </FormField>
            <FormField label="Email" required>
              <Input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} required />
            </FormField>
            <FormField label="Initial password" hint="Optional; generates random secure password if blank">
              <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </FormField>
            <FormField label="Primary role">
              <Select
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
                options={roles.map((r) => ({ value: r.id, label: r.name }))}
              />
            </FormField>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting}>
                Create User
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Invite User Dialog */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent title="Invite User" description="Send an invitation link with a pre-assigned role.">
          <form onSubmit={handleInvite} className="space-y-4">
            <FormField label="Email address" required>
              <Input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} required />
            </FormField>
            <FormField label="Assigned role">
              <Select
                value={selectedRoleId}
                onChange={(e) => setSelectedRoleId(e.target.value)}
                options={roles.map((r) => ({ value: r.id, label: r.name }))}
              />
            </FormField>
            {inviteLink ? (
              <div className="rounded-[var(--acedra-radius-sm)] border border-[var(--acedra-border)] bg-[var(--acedra-surface-subtle)] p-3 text-xs break-all">
                <p className="font-medium mb-1">Invitation Link:</p>
                <code>{inviteLink}</code>
              </div>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Close
              </Button>
              <Button type="submit" loading={submitting}>
                Send Invitation
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* CSV Import Dialog */}
      <Dialog open={csvOpen} onOpenChange={setCsvOpen}>
        <DialogContent
          title="Bulk CSV User Import"
          description="Paste CSV rows with columns: email, display_name, role (role key such as student or instructor)."
        >
          <form onSubmit={handleCsvImport} className="space-y-4">
            <Textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCsvOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={submitting}>
                Import Users
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
